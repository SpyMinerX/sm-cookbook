# SM Cookbook

Share an Instagram, TikTok or Facebook recipe video to this app and keep it as a real recipe
(ingredients, steps, times, servings) in a searchable library with ratings and notes.
Expo app (iOS + Android) with a Node API on AegisMesh (managed Postgres, Identity Manager, S3).

Full design and build phases: see the approved plan (`~/.claude/plans/plan-an-expo-app-*.md`).

## Layout
| Path | What |
| --- | --- |
| `apps/mobile` | Expo Router app |
| `services/api` | Hono REST API, verifies Identity Manager (OIDC) tokens |
| `packages/db` | Drizzle schema + SQL migrations (search triggers, row-level security) |
| `packages/shared` | Zod schemas, API types, quantity parsing and scaling |

## Develop
```bash
npm install
cp .env.example services/api/.env        # then edit
cp apps/mobile/.env.example apps/mobile/.env
DATABASE_URL=postgres://… npm run db:migrate
npm run dev:api
npm run mobile
```
`docker compose up postgres minio keycloak` gives a local stand-in for AegisMesh (untested so far).
Keycloak still needs a realm `smcookbook` with a public client `sm-cookbook-mobile`
(redirect URI `smcookbook://auth`, PKCE on).

## Test
```bash
npm run typecheck
npm test                                              # shared unit tests; API tests skip without a DB
TEST_DATABASE_URL=postgres://… npm test               # also runs the API integration tests
```
The API tests need a migrated Postgres where the connecting role is **not** a superuser
(superusers bypass row-level security).

## Status
Phase 1 (foundation) is done: schema, API, auth, library with search, recipe view/edit, rating,
notes, servings scaler. Phase 2 (share intake and the import pipeline) is next.
