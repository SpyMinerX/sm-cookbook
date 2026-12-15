import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";

export interface AuthUser {
  id: string;
  email: string | null;
  name: string | null;
}

export type VerifyToken = (token: string) => Promise<AuthUser>;

/** Thrown for any token that is missing, malformed, expired or signed by someone else. */
export class AuthError extends Error {}

/**
 * Build a verifier for access tokens issued by the AegisMesh Identity Manager (standard OIDC).
 * Keys come from the issuer's JWKS and are cached and rotated by jose.
 */
export async function createOidcVerifier(issuer: string, audience?: string): Promise<VerifyToken> {
  const base = issuer.replace(/\/$/, "");
  const res = await fetch(`${base}/.well-known/openid-configuration`);
  if (!res.ok) throw new Error(`OIDC discovery failed for ${base}: HTTP ${res.status}`);
  const config = (await res.json()) as { issuer: string; jwks_uri: string };
  return createVerifier(createRemoteJWKSet(new URL(config.jwks_uri)), config.issuer, audience);
}

export function createVerifier(
  keys: JWTVerifyGetKey,
  issuer: string,
  audience?: string,
): VerifyToken {
  return async (token) => {
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, keys, {
        issuer,
        audience: audience || undefined,
        clockTolerance: 30,
      }));
    } catch (err) {
      throw new AuthError(err instanceof Error ? err.message : "invalid token");
    }
    if (!payload.sub) throw new AuthError("token has no subject");
    return {
      id: payload.sub,
      email: typeof payload.email === "string" ? payload.email : null,
      name:
        typeof payload.name === "string"
          ? payload.name
          : typeof payload.preferred_username === "string"
            ? payload.preferred_username
            : null,
    };
  };
}
