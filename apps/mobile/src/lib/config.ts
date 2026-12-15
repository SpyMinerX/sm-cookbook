/** Runtime config, injected at build time through EXPO_PUBLIC_* variables (see apps/mobile/.env.example). */
export const config = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8080",
  oidcIssuer: process.env.EXPO_PUBLIC_OIDC_ISSUER ?? "",
  oidcClientId: process.env.EXPO_PUBLIC_OIDC_CLIENT_ID ?? "sm-cookbook-mobile",
  scheme: "smcookbook",
} as const;
