import { sql } from "drizzle-orm";
import {
  check,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** One row per Identity Manager user; id is the OIDC `sub` claim. */
export const profiles = pgTable("profiles", {
  id: text("id").primaryKey(),
  displayName: text("display_name"),
  email: text("email"),
  plan: text("plan", { enum: ["free", "pro"] }).notNull().default("free"),
  importsThisPeriod: integer("imports_this_period").notNull().default(0),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull().defaultNow(),
  ...timestamps,
});

export const devices = pgTable(
  "devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    expoPushToken: text("expo_push_token").notNull(),
    platform: text("platform", { enum: ["ios", "android"] }).notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("devices_token_uq").on(t.expoPushToken)],
);

export const recipes = pgTable(
  "recipes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    sourceUrl: text("source_url"),
    platform: text("platform", { enum: ["instagram", "tiktok", "facebook", "manual"] })
      .notNull()
      .default("manual"),
    sourceAuthor: text("source_author"),
    thumbnailKey: text("thumbnail_key"),
    title: text("title").notNull(),
    description: text("description"),
    servings: smallint("servings"),
    prepMin: integer("prep_min"),
    cookMin: integer("cook_min"),
    totalMin: integer("total_min"),
    cuisine: text("cuisine"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    rating: smallint("rating"),
    status: text("status", { enum: ["processing", "ready", "failed", "needs_review"] })
      .notNull()
      .default("ready"),
    aiConfidence: jsonb("ai_confidence").$type<Record<string, number>>(),
    // Maintained by the recipes_search trigger (see migrations/*_search_rls.sql).
    searchTsv: tsvector("search_tsv"),
    ...timestamps,
  },
  (t) => [
    index("recipes_user_created_idx").on(t.userId, t.createdAt.desc()),
    index("recipes_search_idx").using("gin", t.searchTsv),
    index("recipes_tags_idx").using("gin", t.tags),
    check("recipes_rating_ck", sql`${t.rating} IS NULL OR ${t.rating} BETWEEN 1 AND 5`),
  ],
);

export const ingredients = pgTable(
  "ingredients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    position: integer("position").notNull(),
    groupName: text("group_name"),
    quantity: numeric("quantity", { mode: "number" }),
    unit: text("unit"),
    item: text("item").notNull(),
    note: text("note"),
    rawText: text("raw_text"),
  },
  (t) => [index("ingredients_recipe_idx").on(t.recipeId, t.position)],
);

export const steps = pgTable(
  "steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    timerSec: integer("timer_sec"),
  },
  (t) => [index("steps_recipe_idx").on(t.recipeId, t.position)],
);

export const recipeNotes = pgTable(
  "recipe_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipeId: uuid("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    body: text("body").notNull(),
    ...timestamps,
  },
  (t) => [index("recipe_notes_recipe_idx").on(t.recipeId, t.createdAt)],
);

export const importJobs = pgTable(
  "import_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    platform: text("platform", { enum: ["instagram", "tiktok", "facebook"] }).notNull(),
    status: text("status", { enum: ["queued", "running", "done", "failed"] })
      .notNull()
      .default("queued"),
    stage: text("stage"),
    error: text("error"),
    recipeId: uuid("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
    stageTimings: jsonb("stage_timings").$type<Record<string, number>>(),
    ...timestamps,
  },
  (t) => [index("import_jobs_user_idx").on(t.userId, t.createdAt.desc())],
);

/**
 * Shared extraction results keyed by canonical post URL, so re-importing a popular reel is cheap.
 * Not user data: no RLS, only the worker reads and writes it.
 */
export const sourceCache = pgTable("source_cache", {
  canonicalUrl: text("canonical_url").primaryKey(),
  platform: text("platform").notNull(),
  caption: text("caption"),
  transcript: text("transcript"),
  frameText: text("frame_text"),
  structuredJson: jsonb("structured_json"),
  thumbnailKey: text("thumbnail_key"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});
