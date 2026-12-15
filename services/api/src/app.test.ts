import { createDb } from "@sm/db";
import type { Note, Page, Recipe, RecipeSummary } from "@sm/shared";
import { sql } from "drizzle-orm";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { createVerifier } from "./auth";
import { toPrefixTsQuery } from "./repo";

// Needs a migrated Postgres, e.g. TEST_DATABASE_URL=postgres://app:app@localhost:54329/smcookbook
const url = process.env.TEST_DATABASE_URL;
const ISSUER = "https://id.test.local";

describe("toPrefixTsQuery", () => {
  it("builds a prefix AND query and strips operators", () => {
    expect(toPrefixTsQuery("Garlic pas")).toBe("garlic:* & pas:*");
    expect(toPrefixTsQuery("a & b | !c")).toBe("a:* & b:* & c:*");
    expect(toPrefixTsQuery("crème brûlée")).toBe("crème:* & brûlée:*");
    expect(toPrefixTsQuery("&&&")).toBeNull();
  });
});

describe.skipIf(!url)("API (integration)", () => {
  const { db, client } = createDb(url ?? "postgres://unused", { max: 4 });
  let app: ReturnType<typeof createApp>;
  let sign: (sub: string) => Promise<string>;
  const tokens: Record<string, string> = {};

  const call = async <T = unknown>(
    who: string | null,
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; json: T }> => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (who) headers.authorization = `Bearer ${tokens[who]}`;
    const res = await app.request(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, json: (text ? JSON.parse(text) : null) as T };
  };

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
    sign = (sub) =>
      new SignJWT({ email: `${sub}@example.com`, name: sub })
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setIssuer(ISSUER)
        .setAudience("sm-cookbook")
        .setSubject(sub)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
    app = createApp({
      db,
      verifyToken: createVerifier(createLocalJWKSet({ keys: [jwk] }), ISSUER, "sm-cookbook"),
      publicBaseUrl: "https://cdn.example.com/thumbs",
      freeImportLimit: 5,
    });
    tokens.alice = await sign("alice");
    tokens.bob = await sign("bob");
  });

  beforeEach(async () => {
    await db.execute(
      sql`TRUNCATE profiles, recipes, ingredients, steps, recipe_notes, import_jobs, devices CASCADE`,
    );
  });

  afterAll(async () => {
    await client.end();
  });

  const pasta = {
    title: "Creamy Garlic Pasta",
    servings: 2,
    prepMin: 5,
    cookMin: 15,
    tags: ["Dinner", "quick"],
    ingredients: [
      { quantity: 200, unit: "g", item: "spaghetti" },
      { quantity: 3, unit: "clove", item: "garlic", note: "minced" },
      { quantity: 0.5, unit: "cup", item: "parmesan" },
    ],
    steps: [{ text: "Boil pasta", timerSec: 600 }, { text: "Make the sauce" }],
  };

  it("serves /health without auth and rejects missing or bad tokens", async () => {
    expect((await call(null, "GET", "/health")).status).toBe(200);
    expect((await call(null, "GET", "/recipes")).status).toBe(401);
    tokens.forged = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ4In0.bad";
    expect((await call("forged", "GET", "/recipes")).status).toBe(401);
  });

  it("creates a profile on first request", async () => {
    const me = await call<{ id: string; plan: string; importLimit: number }>("alice", "GET", "/me");
    expect(me.status).toBe(200);
    expect(me.json).toMatchObject({ id: "alice", plan: "free", importLimit: 5 });
  });

  it("creates, reads, edits and deletes a recipe", async () => {
    const created = await call<Recipe>("alice", "POST", "/recipes", pasta);
    expect(created.status).toBe(201);
    expect(created.json).toMatchObject({
      title: "Creamy Garlic Pasta",
      platform: "manual",
      totalMin: 20,
      tags: ["dinner", "quick"],
    });
    expect(created.json.ingredients.map((i) => i.item)).toEqual(["spaghetti", "garlic", "parmesan"]);
    expect(created.json.steps[0]).toMatchObject({ position: 0, timerSec: 600 });

    const id = created.json.id;
    const edited = await call<Recipe>("alice", "PUT", `/recipes/${id}`, {
      ...pasta,
      title: "Garlic Pasta",
      ingredients: [{ item: "linguine" }],
    });
    expect(edited.status).toBe(200);
    expect(edited.json.title).toBe("Garlic Pasta");
    expect(edited.json.ingredients).toHaveLength(1);

    expect((await call("alice", "DELETE", `/recipes/${id}`)).status).toBe(204);
    expect((await call("alice", "GET", `/recipes/${id}`)).status).toBe(404);
  });

  it("validates input", async () => {
    const bad = await call<{ error: string }>("alice", "POST", "/recipes", { title: "" });
    expect(bad.status).toBe(400);
    expect(bad.json.error).toBe("invalid_request");
    expect((await call("alice", "GET", "/recipes/not-a-uuid")).status).toBe(400);
  });

  it("rates and annotates a recipe", async () => {
    const { json: r } = await call<Recipe>("alice", "POST", "/recipes", pasta);
    expect((await call("alice", "PUT", `/recipes/${r.id}/rating`, { rating: 4 })).status).toBe(200);
    expect((await call("alice", "PUT", `/recipes/${r.id}/rating`, { rating: 9 })).status).toBe(400);

    const note = await call<Note>("alice", "POST", `/recipes/${r.id}/notes`, {
      body: "Add chili flakes next time",
    });
    expect(note.status).toBe(201);
    const upd = await call<Note>("alice", "PUT", `/recipes/${r.id}/notes/${note.json.id}`, {
      body: "Add more chili flakes",
    });
    expect(upd.json.body).toBe("Add more chili flakes");

    const full = await call<Recipe>("alice", "GET", `/recipes/${r.id}`);
    expect(full.json.rating).toBe(4);
    expect(full.json.notes).toHaveLength(1);

    expect(
      (await call("alice", "DELETE", `/recipes/${r.id}/notes/${note.json.id}`)).status,
    ).toBe(204);
  });

  it("searches across title, ingredients and notes with filters and sorting", async () => {
    const { json: a } = await call<Recipe>("alice", "POST", "/recipes", pasta);
    await call("alice", "POST", "/recipes", {
      title: "Banana Bread",
      totalMin: 70,
      tags: ["baking"],
      ingredients: [{ item: "banana" }, { item: "flour" }],
    });
    await call("alice", "PUT", `/recipes/${a.id}/rating`, { rating: 5 });
    await call("alice", "POST", `/recipes/${a.id}/notes`, { body: "the kids devoured it" });

    const titles = async (qs: string) =>
      (await call<Page<RecipeSummary>>("alice", "GET", `/recipes?${qs}`)).json.items.map(
        (i) => i.title,
      );

    expect(await titles("q=garl")).toEqual(["Creamy Garlic Pasta"]);
    expect(await titles("q=parmesan")).toEqual(["Creamy Garlic Pasta"]);
    expect(await titles("q=devoured")).toEqual(["Creamy Garlic Pasta"]);
    expect(await titles("q=bread")).toEqual(["Banana Bread"]);
    expect(await titles("ingredient=flou")).toEqual(["Banana Bread"]);
    expect(await titles("tag=baking")).toEqual(["Banana Bread"]);
    expect(await titles("minRating=4")).toEqual(["Creamy Garlic Pasta"]);
    expect(await titles("maxTime=30")).toEqual(["Creamy Garlic Pasta"]);
    expect(await titles("sort=title")).toEqual(["Banana Bread", "Creamy Garlic Pasta"]);
    expect(await titles("q=100%25")).toEqual([]);

    const page = await call<Page<RecipeSummary>>("alice", "GET", "/recipes?limit=1");
    expect(page.json.items).toHaveLength(1);
    expect(page.json.nextCursor).toBe(1);
  });

  it("isolates users from each other", async () => {
    const { json: r } = await call<Recipe>("alice", "POST", "/recipes", pasta);

    expect((await call<Page<RecipeSummary>>("bob", "GET", "/recipes")).json.items).toEqual([]);
    expect((await call("bob", "GET", `/recipes/${r.id}`)).status).toBe(404);
    expect((await call("bob", "PUT", `/recipes/${r.id}`, pasta)).status).toBe(404);
    expect((await call("bob", "PUT", `/recipes/${r.id}/rating`, { rating: 1 })).status).toBe(404);
    expect((await call("bob", "POST", `/recipes/${r.id}/notes`, { body: "hi" })).status).toBe(404);
    expect((await call("bob", "DELETE", `/recipes/${r.id}`)).status).toBe(404);

    const still = await call<Recipe>("alice", "GET", `/recipes/${r.id}`);
    expect(still.json.rating).toBeNull();
    expect(still.json.notes).toEqual([]);
  });

  it("exports and deletes the account with all its data", async () => {
    await call("alice", "POST", "/recipes", pasta);
    const exp = await call<{ recipes: Recipe[] }>("alice", "GET", "/me/export");
    expect(exp.json.recipes).toHaveLength(1);

    expect((await call("alice", "DELETE", "/me")).status).toBe(204);
    // The next request recreates an empty profile.
    expect((await call<Page<RecipeSummary>>("alice", "GET", "/recipes")).json.items).toEqual([]);
  });
});
