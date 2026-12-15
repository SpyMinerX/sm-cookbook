# Build from the repo root:  docker buildx build -f services/api/Dockerfile -t registry.aegismesh.xyz/<user>/sm-cookbook-api:1.0.0 .
FROM node:24-slim AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY services/api/package.json services/api/
RUN npm ci --workspace @sm/api --workspace @sm/db --workspace @sm/shared --include-workspace-root
COPY packages packages
COPY services/api services/api
RUN npm run build -w @sm/api

FROM node:24-slim
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY --from=build /repo/package.json /repo/package-lock.json ./
COPY --from=build /repo/packages/db/package.json packages/db/package.json
COPY --from=build /repo/packages/shared/package.json packages/shared/package.json
COPY --from=build /repo/services/api/package.json services/api/package.json
RUN npm ci --omit=dev --workspace @sm/api --workspace @sm/db --workspace @sm/shared --include-workspace-root \
 && npm install --no-save tsx@^4 \
 && npm cache clean --force
COPY --from=build /repo/services/api/dist services/api/dist
COPY packages/db/migrations packages/db/migrations
COPY packages/db/src packages/db/src
USER node
EXPOSE 8080
# Apply migrations, then start. Migrations are idempotent and tracked by drizzle.
CMD ["sh", "-c", "node_modules/.bin/tsx packages/db/src/migrate.ts && node --enable-source-maps services/api/dist/server.mjs"]
