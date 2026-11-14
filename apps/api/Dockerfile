# SMART CRICKET API — multi-stage build for Railway / any container host.
# Build context must be the repository root (the API bundles workspace packages from source).
FROM node:20-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/types/package.json packages/types/
COPY packages/cricket-engine/package.json packages/cricket-engine/
COPY packages/config/package.json packages/config/
COPY database/package.json database/
RUN pnpm install --frozen-lockfile --filter @smart-cricket/api... --filter @smart-cricket/database

FROM deps AS build
COPY packages ./packages
COPY apps/api ./apps/api
COPY database ./database
RUN pnpm --filter @smart-cricket/api build

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo/apps/api/dist ./apps/api/dist
COPY --from=build /repo/apps/api/package.json ./apps/api/package.json
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /repo/database/migrations ./database/migrations
EXPOSE 4000
# Secrets (DATABASE_URL, SUPABASE_*, etc.) come from the platform's environment — never baked into the image.
# Declare environment variables
ENV DATABASE_URL=""
ENV SUPABASE_URL=""
ENV SUPABASE_SERVICE_ROLE_KEY=""
CMD ["node", "apps/api/dist/server.mjs"]
