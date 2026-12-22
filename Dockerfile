# syntax=docker/dockerfile:1

FROM node:22-slim AS base
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/

# Everything needed to build the web app and bundle the server.
FROM base AS build
RUN npm ci
COPY . .
RUN npm run build

# Only what the server needs at run time.
FROM base AS runtime-deps
RUN npm ci --omit=dev --workspace @krikbuzz/server

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=runtime-deps /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/apps/server/package.json ./apps/server/
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/server/drizzle ./apps/server/drizzle
COPY --from=build /app/apps/web/dist ./apps/web/dist
USER node
EXPOSE 3000
# Run node directly, not through npm, so SIGTERM reaches it and it can shut down cleanly.
CMD ["node", "apps/server/dist/index.js"]
