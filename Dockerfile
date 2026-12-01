# syntax=docker/dockerfile:1.7
#
# Seat map (employee-seats) — production image.
#
#   docker build -t employee-seats .
#   docker build --build-arg NEXT_BASE_PATH=/seats -t employee-seats .   # served under a subpath
#
# Stages: deps (pnpm install) → builder (prisma generate + next build, standalone output)
#         → migrator (prisma CLI only, for `migrate deploy` on start) → runner (small runtime).
# The `builder` stage keeps the full source + dev dependencies, so it doubles as a one-shot
# tool image for seeding demo data (see the `seed` service in docker-compose.yml).

ARG NODE_VERSION=22
ARG PNPM_VERSION=11.1.2
ARG PRISMA_VERSION=7.10.0
ARG DOTENV_VERSION=17.4.2

# ── base ─────────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS base
ARG PNPM_VERSION
# openssl: Prisma detects the platform's OpenSSL to pick its schema-engine binary.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN npm install -g "pnpm@${PNPM_VERSION}" --no-audit --no-fund
WORKDIR /app

# ── deps ─────────────────────────────────────────────────────────────────────
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

# ── builder ──────────────────────────────────────────────────────────────────
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Subpath deployment: "/seats" (leading slash, no trailing slash) or empty for the root.
# It is baked into the client bundle, so changing it requires a rebuild.
ARG NEXT_BASE_PATH=""
ENV NEXT_BASE_PATH=${NEXT_BASE_PATH}
# prisma.config.ts reads DATABASE_URL when the client is generated; nothing connects during the
# build. The real value is read from the container environment at runtime.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build?schema=employee_seats" pnpm build

# ── migrator: just the Prisma CLI, so the runtime image can `migrate deploy` ──
FROM base AS migrator
ARG PRISMA_VERSION
ARG DOTENV_VERSION
WORKDIR /opt/migrate
RUN echo '{"name":"employee-seats-migrate","private":true}' > package.json \
 && npm install --omit=dev --no-audit --no-fund --no-package-lock \
      "prisma@${PRISMA_VERSION}" "dotenv@${DOTENV_VERSION}" \
 && npm cache clean --force
COPY prisma.config.ts ./
COPY prisma ./prisma

# ── runner ───────────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS runner
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ARG NEXT_BASE_PATH=""
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_BASE_PATH=${NEXT_BASE_PATH} \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    UPLOAD_DIR=/data/uploads

COPY --from=migrator --chown=node:node /opt/migrate /opt/migrate
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public

COPY --chmod=755 <<'EOF' /usr/local/bin/docker-entrypoint.sh
#!/bin/sh
set -e
if [ -z "$AUTH_SECRET" ]; then
  echo "AUTH_SECRET is not set. Generate one with: openssl rand -base64 32" >&2
  exit 1
fi
mkdir -p "$UPLOAD_DIR"
if [ "${SKIP_MIGRATIONS:-false}" != "true" ]; then
  echo "Applying database migrations…"
  (cd /opt/migrate && node node_modules/prisma/build/index.js migrate deploy)
fi
exec "$@"
EOF

RUN mkdir -p /data/uploads && chown -R node:node /data
VOLUME ["/data/uploads"]
USER node
EXPOSE 3000

# Healthy once the server answers anything below 500 (unauthenticated requests redirect to the login page).
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+(process.env.NEXT_BASE_PATH||'')+'/',{redirect:'manual'}).then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--", "docker-entrypoint.sh"]
CMD ["node", "server.js"]
