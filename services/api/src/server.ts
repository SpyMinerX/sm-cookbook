import { serve } from "@hono/node-server";
import { createDb } from "@sm/db";
import { createApp } from "./app";
import { createOidcVerifier } from "./auth";
import { loadEnv } from "./env";

const env = loadEnv();
const { db, client } = createDb(env.DATABASE_URL, { max: env.DATABASE_POOL_MAX });

const app = createApp({
  db,
  verifyToken: await createOidcVerifier(env.OIDC_ISSUER, env.OIDC_AUDIENCE),
  publicBaseUrl: env.S3_PUBLIC_BASE_URL,
  freeImportLimit: env.FREE_IMPORT_LIMIT,
  corsOrigins: env.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
  log: true,
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`api listening on :${info.port}`);
});

const shutdown = () => {
  server.close(async () => {
    await client.end({ timeout: 5 });
    process.exit(0);
  });
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
