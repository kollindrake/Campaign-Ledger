# syntax=docker/dockerfile:1
# Campaign Ledger: one image, two roles (web; ops CLI for migrate/import/export).
# Base images are pinned to exact versions; bump them deliberately.

ARG NODE_IMAGE=node:22.23.5-bookworm-slim

# ---- build: install everything from the lockfile and build server + CLI ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# .npmrc installs WebAssembly tool builds (cpu=wasm32): the same tooling as on
# Windows machines that block native binaries. No install scripts run.
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- prod-deps: runtime dependencies only ----
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---- runtime ----
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    LEDGER_UPLOADS=/data/uploads \
    LEDGER_KEY_FILE=/data/keys/secret.key \
    LEDGER_BACKUP_DIR=/backups
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/build-cli ./build-cli
COPY --chown=node:node package.json ./
COPY --chown=node:node scripts/start.js ./scripts/start.js
RUN mkdir -p /data/uploads /data/keys /backups && chown -R node:node /data /backups
# Run as the unprivileged "node" user (uid 1000) from the base image.
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# adapter-node shuts down gracefully on SIGTERM; the store then commits queued
# changes and disconnects (see src/lib/server/store.ts).
STOPSIGNAL SIGTERM
CMD ["node", "scripts/start.js"]
