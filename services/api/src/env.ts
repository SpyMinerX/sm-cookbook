import { z } from "zod";

const Env = z.object({
  PORT: z.coerce.number().int().default(8080),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  /** AegisMesh Identity Manager issuer URL (its /.well-known/openid-configuration is used). */
  OIDC_ISSUER: z.url(),
  /** Expected `aud` of access tokens. Leave empty to skip the audience check. */
  OIDC_AUDIENCE: z.string().optional(),
  /** Public CDN base URL of the thumbnails bucket, e.g. https://cdn.aegismesh.xyz/<bucket>. */
  S3_PUBLIC_BASE_URL: z.string().default(""),
  FREE_IMPORT_LIMIT: z.coerce.number().int().positive().default(5),
  CORS_ORIGINS: z.string().default(""),
});
export type Env = z.infer<typeof Env>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = Env.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
