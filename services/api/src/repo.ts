import {
  type Tx,
  ingredients,
  profiles,
  recipeNotes,
  recipes,
  steps,
} from "@sm/db";
import type {
  Ingredient,
  Me,
  Note,
  Page,
  Recipe,
  RecipeInputParsed,
  RecipeSummary,
  Step,
} from "@sm/shared";
import { RecipeQuery } from "@sm/shared";
import { type SQL, and, asc, desc, eq, sql } from "drizzle-orm";
import type { z } from "zod";

type RecipeRow = typeof recipes.$inferSelect;

export interface RepoOptions {
  publicBaseUrl: string;
  freeImportLimit: number;
}

/**
 * Data access for one user. Every method runs inside a `withUser` transaction, so RLS applies;
 * the explicit user_id filters are kept anyway for index use and as a second guard.
 */
export class Repo {
  constructor(
    private readonly tx: Tx,
    private readonly userId: string,
    private readonly opts: RepoOptions,
  ) {}

  // ---------- profile ----------

  async ensureProfile(email: string | null, name: string | null): Promise<void> {
    await this.tx
      .insert(profiles)
      .values({ id: this.userId, email, displayName: name })
      .onConflictDoNothing();
  }

  async me(): Promise<Me> {
    const [p] = await this.tx.select().from(profiles).where(eq(profiles.id, this.userId));
    if (!p) throw new Error("profile missing");
    return {
      id: p.id,
      displayName: p.displayName,
      plan: p.plan,
      importsThisPeriod: p.importsThisPeriod,
      importLimit: p.plan === "pro" ? null : this.opts.freeImportLimit,
    };
  }

  /** Deletes the profile; every recipe, note, job and device cascades with it. */
  async deleteMe(): Promise<void> {
    await this.tx.delete(profiles).where(eq(profiles.id, this.userId));
  }

  // ---------- recipes ----------

  async listRecipes(query: z.output<typeof RecipeQuery>): Promise<Page<RecipeSummary>> {
    const where: SQL[] = [eq(recipes.userId, this.userId)];
    const tsQuery = query.q ? toPrefixTsQuery(query.q) : null;

    if (query.q) {
      const like = `%${escapeLike(query.q)}%`;
      where.push(
        tsQuery
          ? sql`(${recipes.searchTsv} @@ to_tsquery('simple', ${tsQuery}) OR ${recipes.title} ILIKE ${like})`
          : sql`${recipes.title} ILIKE ${like}`,
      );
    }
    if (query.platform) where.push(eq(recipes.platform, query.platform));
    if (query.minRating) where.push(sql`${recipes.rating} >= ${query.minRating}`);
    if (query.maxTime) where.push(sql`${totalTimeExpr} <= ${query.maxTime}`);
    if (query.tag) where.push(sql`${recipes.tags} @> ARRAY[${query.tag}]::text[]`);
    if (query.ingredient) {
      const like = `%${escapeLike(query.ingredient)}%`;
      where.push(
        sql`EXISTS (SELECT 1 FROM ${ingredients} WHERE ${ingredients.recipeId} = ${recipes.id} AND ${ingredients.item} ILIKE ${like})`,
      );
    }

    const sort = query.sort ?? (tsQuery ? "relevance" : "recent");
    const orderBy: SQL[] = [];
    switch (sort) {
      case "relevance":
        if (tsQuery) {
          orderBy.push(sql`ts_rank(${recipes.searchTsv}, to_tsquery('simple', ${tsQuery})) DESC`);
        }
        break;
      case "rating":
        orderBy.push(sql`${recipes.rating} DESC NULLS LAST`);
        break;
      case "title":
        orderBy.push(asc(recipes.title));
        break;
      case "time":
        orderBy.push(sql`${totalTimeExpr} ASC NULLS LAST`);
        break;
      case "recent":
        break;
    }
    orderBy.push(desc(recipes.createdAt), asc(recipes.id));

    const rows = await this.tx
      .select()
      .from(recipes)
      .where(and(...where))
      .orderBy(...orderBy)
      .limit(query.limit + 1)
      .offset(query.cursor);

    const hasMore = rows.length > query.limit;
    return {
      items: rows.slice(0, query.limit).map((r) => this.toSummary(r)),
      nextCursor: hasMore ? query.cursor + query.limit : null,
    };
  }

  async getRecipe(id: string): Promise<Recipe | null> {
    const [row] = await this.tx
      .select()
      .from(recipes)
      .where(and(eq(recipes.id, id), eq(recipes.userId, this.userId)));
    if (!row) return null;

    const [ings, stps, notes] = await Promise.all([
      this.tx
        .select()
        .from(ingredients)
        .where(eq(ingredients.recipeId, id))
        .orderBy(asc(ingredients.position)),
      this.tx.select().from(steps).where(eq(steps.recipeId, id)).orderBy(asc(steps.position)),
      this.tx
        .select()
        .from(recipeNotes)
        .where(eq(recipeNotes.recipeId, id))
        .orderBy(desc(recipeNotes.createdAt)),
    ]);

    return {
      ...this.toSummary(row),
      description: row.description,
      servings: row.servings,
      prepMin: row.prepMin,
      cookMin: row.cookMin,
      cuisine: row.cuisine,
      sourceUrl: row.sourceUrl,
      aiConfidence: row.aiConfidence ?? null,
      updatedAt: row.updatedAt.toISOString(),
      ingredients: ings.map(
        (i): Ingredient => ({
          id: i.id,
          position: i.position,
          groupName: i.groupName,
          quantity: i.quantity,
          unit: i.unit,
          item: i.item,
          note: i.note,
          rawText: i.rawText,
        }),
      ),
      steps: stps.map(
        (s): Step => ({ id: s.id, position: s.position, text: s.text, timerSec: s.timerSec }),
      ),
      notes: notes.map(toNote),
    };
  }

  async createRecipe(input: RecipeInputParsed): Promise<string> {
    const [row] = await this.tx
      .insert(recipes)
      .values({ ...recipeColumns(input), userId: this.userId, platform: "manual", status: "ready" })
      .returning({ id: recipes.id });
    if (!row) throw new Error("insert failed");
    await this.writeChildren(row.id, input);
    return row.id;
  }

  /** Full replace of a recipe's editable fields, ingredients and steps. Notes and rating stay. */
  async replaceRecipe(id: string, input: RecipeInputParsed): Promise<boolean> {
    const updated = await this.tx
      .update(recipes)
      .set({
        ...recipeColumns(input),
        // A user edit counts as a review of AI output.
        status: sql`CASE WHEN ${recipes.status} = 'needs_review' THEN 'ready' ELSE ${recipes.status} END`,
      })
      .where(and(eq(recipes.id, id), eq(recipes.userId, this.userId)))
      .returning({ id: recipes.id });
    if (updated.length === 0) return false;
    await this.tx.delete(ingredients).where(eq(ingredients.recipeId, id));
    await this.tx.delete(steps).where(eq(steps.recipeId, id));
    await this.writeChildren(id, input);
    return true;
  }

  async deleteRecipe(id: string): Promise<boolean> {
    const deleted = await this.tx
      .delete(recipes)
      .where(and(eq(recipes.id, id), eq(recipes.userId, this.userId)))
      .returning({ id: recipes.id });
    return deleted.length > 0;
  }

  async setRating(id: string, rating: number | null): Promise<boolean> {
    const updated = await this.tx
      .update(recipes)
      .set({ rating })
      .where(and(eq(recipes.id, id), eq(recipes.userId, this.userId)))
      .returning({ id: recipes.id });
    return updated.length > 0;
  }

  // ---------- notes ----------

  async addNote(recipeId: string, body: string): Promise<Note | null> {
    if (!(await this.recipeExists(recipeId))) return null;
    const [row] = await this.tx
      .insert(recipeNotes)
      .values({ recipeId, userId: this.userId, body })
      .returning();
    return row ? toNote(row) : null;
  }

  async updateNote(recipeId: string, noteId: string, body: string): Promise<Note | null> {
    const [row] = await this.tx
      .update(recipeNotes)
      .set({ body })
      .where(
        and(
          eq(recipeNotes.id, noteId),
          eq(recipeNotes.recipeId, recipeId),
          eq(recipeNotes.userId, this.userId),
        ),
      )
      .returning();
    return row ? toNote(row) : null;
  }

  async deleteNote(recipeId: string, noteId: string): Promise<boolean> {
    const deleted = await this.tx
      .delete(recipeNotes)
      .where(
        and(
          eq(recipeNotes.id, noteId),
          eq(recipeNotes.recipeId, recipeId),
          eq(recipeNotes.userId, this.userId),
        ),
      )
      .returning({ id: recipeNotes.id });
    return deleted.length > 0;
  }

  // ---------- export ----------

  async exportAll(): Promise<{ profile: Me; recipes: Recipe[] }> {
    const ids = await this.tx
      .select({ id: recipes.id })
      .from(recipes)
      .where(eq(recipes.userId, this.userId))
      .orderBy(asc(recipes.createdAt));
    const all: Recipe[] = [];
    for (const { id } of ids) {
      const r = await this.getRecipe(id);
      if (r) all.push(r);
    }
    return { profile: await this.me(), recipes: all };
  }

  // ---------- helpers ----------

  private async recipeExists(id: string): Promise<boolean> {
    const rows = await this.tx
      .select({ id: recipes.id })
      .from(recipes)
      .where(and(eq(recipes.id, id), eq(recipes.userId, this.userId)));
    return rows.length > 0;
  }

  private async writeChildren(recipeId: string, input: RecipeInputParsed): Promise<void> {
    if (input.ingredients.length > 0) {
      await this.tx.insert(ingredients).values(
        input.ingredients.map((i, position) => ({
          recipeId,
          userId: this.userId,
          position,
          groupName: i.groupName ?? null,
          quantity: i.quantity ?? null,
          unit: i.unit ?? null,
          item: i.item,
          note: i.note ?? null,
          rawText: i.rawText ?? null,
        })),
      );
    }
    if (input.steps.length > 0) {
      await this.tx.insert(steps).values(
        input.steps.map((s, position) => ({
          recipeId,
          userId: this.userId,
          position,
          text: s.text,
          timerSec: s.timerSec ?? null,
        })),
      );
    }
  }

  private toSummary(r: RecipeRow): RecipeSummary {
    return {
      id: r.id,
      title: r.title,
      platform: r.platform,
      sourceAuthor: r.sourceAuthor,
      thumbnailUrl:
        r.thumbnailKey && this.opts.publicBaseUrl
          ? `${this.opts.publicBaseUrl.replace(/\/$/, "")}/${r.thumbnailKey}`
          : null,
      totalMin: r.totalMin ?? sumMinutes(r.prepMin, r.cookMin),
      rating: r.rating,
      tags: r.tags,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    };
  }
}

const totalTimeExpr = sql`COALESCE(${recipes.totalMin}, ${recipes.prepMin} + ${recipes.cookMin})`;

function recipeColumns(input: RecipeInputParsed) {
  return {
    title: input.title,
    description: input.description ?? null,
    servings: input.servings ?? null,
    prepMin: input.prepMin ?? null,
    cookMin: input.cookMin ?? null,
    totalMin: input.totalMin ?? null,
    cuisine: input.cuisine ?? null,
    tags: [...new Set(input.tags.map((t) => t.toLowerCase()))],
    sourceUrl: input.sourceUrl ?? null,
    sourceAuthor: input.sourceAuthor ?? null,
  };
}

function toNote(n: typeof recipeNotes.$inferSelect): Note {
  return {
    id: n.id,
    body: n.body,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  };
}

function sumMinutes(a: number | null, b: number | null): number | null {
  return a == null && b == null ? null : (a ?? 0) + (b ?? 0);
}

/** "garlic pas" -> "garlic:* & pas:*"; strips tsquery operators. Null if no usable words. */
export function toPrefixTsQuery(q: string): string | null {
  const words = q
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 8);
  return words.length ? words.map((w) => `${w}:*`).join(" & ") : null;
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
