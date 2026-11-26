# Multi-stage production Dockerfile for @timeos/worker
# Build from repository root: docker build -f docker/worker.Dockerfile -t timeos-worker:latest .

FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/validation/package.json ./packages/validation/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/attendance-engine/package.json ./packages/attendance-engine/package.json
COPY apps/worker/package.json ./apps/worker/package.json

RUN pnpm install --frozen-lockfile --filter @timeos/worker...

COPY packages ./packages
COPY apps/worker ./apps/worker

RUN pnpm --filter @timeos/shared build \
  && pnpm --filter @timeos/validation build \
  && pnpm --filter @timeos/database build \
  && pnpm --filter @timeos/attendance-engine build \
  && pnpm --filter @timeos/worker build \
  && pnpm --filter @timeos/worker --prod deploy /prod/app \
  && rm -rf /prod/app/dist && cp -R /app/apps/worker/dist /prod/app/dist \
  && for pkg in shared validation database attendance-engine; do \
       if [ -d "/app/packages/$pkg/dist" ] && [ -d "/prod/app/node_modules/@timeos/$pkg" ]; then \
         rm -rf "/prod/app/node_modules/@timeos/$pkg/dist" && \
         cp -R "/app/packages/$pkg/dist" "/prod/app/node_modules/@timeos/$pkg/dist"; \
       fi; \
     done

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup -g 1001 -S nodejs && adduser -S timeos -u 1001 -G nodejs
COPY --from=builder --chown=timeos:nodejs /prod/app ./

USER timeos

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "const fs=require('node:fs'); if (!fs.existsSync('dist/main.js')) process.exit(1); process.exit(0);"

CMD ["node", "dist/main.js"]
