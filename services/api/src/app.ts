import { zValidator } from "@hono/zod-validator";
import { type Db, withUser } from "@sm/db";
import { NoteInput, RatingInput, RecipeInput, RecipeQuery } from "@sm/shared";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import { AuthError, type AuthUser, type VerifyToken } from "./auth";
import { Repo, type RepoOptions } from "./repo";

export interface AppDeps extends RepoOptions {
  db: Db;
  verifyToken: VerifyToken;
  corsOrigins?: string[];
  log?: boolean;
}

type Env = { Variables: { user: AuthUser } };

const IdParam = z.object({ id: z.uuid() });
const NoteParam = z.object({ id: z.uuid(), noteId: z.uuid() });

/** Turn Zod validation failures into a consistent 400 body. */
const validationHook = (result: { success: boolean; error?: unknown }, c: Context) => {
  if (!result.success) {
    const issues = result.error instanceof z.ZodError ? result.error.issues : [];
    return c.json({ error: "invalid_request", issues }, 400);
  }
};

export function createApp(deps: AppDeps) {
  const app = new Hono<Env>();

  if (deps.log) app.use(logger());
  app.use(secureHeaders());
  if (deps.corsOrigins?.length) app.use(cors({ origin: deps.corsOrigins }));

  app.get("/health", (c) => c.json({ ok: true }));

  // Everything below needs a valid Identity Manager access token.
  app.use("*", async (c, next) => {
    const header = c.req.header("authorization") ?? "";
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) throw new HTTPException(401, { message: "missing bearer token" });
    let user: AuthUser;
    try {
      user = await deps.verifyToken(match[1]);
    } catch (err) {
      if (err instanceof AuthError) throw new HTTPException(401, { message: "invalid token" });
      throw err;
    }
    c.set("user", user);
    await next();
  });

  /**
   * Run a handler's queries as the signed-in user (RLS-scoped transaction). The profile row is
   * created on demand in the same transaction, so a first request, or one after account
   * deletion on another instance, never hits a missing-profile foreign key.
   */
  const asUser = <T>(c: Context<Env>, fn: (repo: Repo) => Promise<T>) => {
    const user = c.get("user");
    return withUser(deps.db, user.id, async (tx) => {
      const repo = new Repo(tx, user.id, deps);
      await repo.ensureProfile(user.email, user.name);
      return fn(repo);
    });
  };

  const notFound = () => new HTTPException(404, { message: "not found" });

  // ---------- me ----------

  app.get("/me", async (c) => c.json(await asUser(c, (r) => r.me())));

  app.get("/me/export", async (c) => {
    const data = await asUser(c, (r) => r.exportAll());
    c.header("content-disposition", 'attachment; filename="sm-cookbook-export.json"');
    return c.json({ exportedAt: new Date().toISOString(), ...data });
  });

  app.delete("/me", async (c) => {
    await asUser(c, (r) => r.deleteMe());
    // TODO(phase 5): also delete the user from AegisMesh Identity Manager once its admin API
    // is confirmed, and delete their thumbnails from object storage.
    return c.body(null, 204);
  });

  // ---------- recipes ----------

  app.get("/recipes", zValidator("query", RecipeQuery, validationHook), async (c) =>
    c.json(await asUser(c, (r) => r.listRecipes(c.req.valid("query")))),
  );

  app.post("/recipes", zValidator("json", RecipeInput, validationHook), async (c) => {
    const recipe = await asUser(c, async (r) => {
      const id = await r.createRecipe(c.req.valid("json"));
      return r.getRecipe(id);
    });
    return c.json(recipe, 201);
  });

  app.get("/recipes/:id", zValidator("param", IdParam, validationHook), async (c) => {
    const recipe = await asUser(c, (r) => r.getRecipe(c.req.valid("param").id));
    if (!recipe) throw notFound();
    return c.json(recipe);
  });

  app.put(
    "/recipes/:id",
    zValidator("param", IdParam, validationHook),
    zValidator("json", RecipeInput, validationHook),
    async (c) => {
      const { id } = c.req.valid("param");
      const recipe = await asUser(c, async (r) =>
        (await r.replaceRecipe(id, c.req.valid("json"))) ? r.getRecipe(id) : null,
      );
      if (!recipe) throw notFound();
      return c.json(recipe);
    },
  );

  app.delete("/recipes/:id", zValidator("param", IdParam, validationHook), async (c) => {
    const ok = await asUser(c, (r) => r.deleteRecipe(c.req.valid("param").id));
    if (!ok) throw notFound();
    return c.body(null, 204);
  });

  app.put(
    "/recipes/:id/rating",
    zValidator("param", IdParam, validationHook),
    zValidator("json", RatingInput, validationHook),
    async (c) => {
      const { rating } = c.req.valid("json");
      const ok = await asUser(c, (r) => r.setRating(c.req.valid("param").id, rating));
      if (!ok) throw notFound();
      return c.json({ rating });
    },
  );

  // ---------- notes ----------

  app.post(
    "/recipes/:id/notes",
    zValidator("param", IdParam, validationHook),
    zValidator("json", NoteInput, validationHook),
    async (c) => {
      const note = await asUser(c, (r) =>
        r.addNote(c.req.valid("param").id, c.req.valid("json").body),
      );
      if (!note) throw notFound();
      return c.json(note, 201);
    },
  );

  app.put(
    "/recipes/:id/notes/:noteId",
    zValidator("param", NoteParam, validationHook),
    zValidator("json", NoteInput, validationHook),
    async (c) => {
      const { id, noteId } = c.req.valid("param");
      const note = await asUser(c, (r) => r.updateNote(id, noteId, c.req.valid("json").body));
      if (!note) throw notFound();
      return c.json(note);
    },
  );

  app.delete(
    "/recipes/:id/notes/:noteId",
    zValidator("param", NoteParam, validationHook),
    async (c) => {
      const { id, noteId } = c.req.valid("param");
      const ok = await asUser(c, (r) => r.deleteNote(id, noteId));
      if (!ok) throw notFound();
      return c.body(null, 204);
    },
  );

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      return c.json({ error: err.message }, err.status);
    }
    console.error(err);
    return c.json({ error: "internal_error" }, 500);
  });

  return app;
}
