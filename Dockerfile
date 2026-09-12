# Hokm Arena — single-container production image.
# One Node process serves both the API (SSE, Telegram polling, match engine)
# and the built hokm-arena frontend (SPA with fallback routing).
# Required env at runtime: PORT (injected by the platform), DATABASE_URL,
# TELEGRAM_BOT_TOKEN, SESSION_SECRET.

FROM node:22-alpine

# Deterministic pnpm: corepack honors the "packageManager" field in package.json.
RUN corepack enable

WORKDIR /app

# Full workspace context (see .dockerignore); frozen lockfile keeps versions exact.
COPY . .

# Install, then build the API server and the frontend bundle
# (lib/ packages are consumed from source; only these two have build steps).
RUN pnpm install --frozen-lockfile --prefer-offline \
 && pnpm --filter @workspace/api-server run build \
 && PORT=3000 BASE_PATH=/ pnpm --filter @workspace/hokm-arena run build

ENV NODE_ENV=production \
    TELEGRAM_BOT_MODE=polling

# The container listens on the platform-provided PORT.
ENV PORT=3000
EXPOSE 3000

# Migrate the database, then start the single-service API + frontend server.
CMD ["sh", "-c", "node --enable-source-maps artifacts/api-server/dist/migrate.mjs && exec node --enable-source-maps artifacts/api-server/dist/index.mjs"]
