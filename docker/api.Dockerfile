# Multi-stage production Dockerfile for @timeos/api
# Build from repository root: docker build -f docker/api.Dockerfile -t timeos-api:latest .

FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/validation/package.json ./packages/validation/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/device-adapters/package.json ./packages/device-adapters/package.json
COPY packages/attendance-engine/package.json ./packages/attendance-engine/package.json
COPY apps/api/package.json ./apps/api/package.json

RUN pnpm install --frozen-lockfile --filter @timeos/api...

COPY packages ./packages
COPY apps/api ./apps/api

RUN pnpm --filter @timeos/shared build \
  && pnpm --filter @timeos/validation build \
  && pnpm --filter @timeos/database build \
  && pnpm --filter @timeos/device-adapters build \
  && pnpm --filter @timeos/attendance-engine build \
  && pnpm --filter @timeos/api build \
  && pnpm --filter @timeos/api --prod deploy /prod/app \
  && rm -rf /prod/app/dist && cp -R /app/apps/api/dist /prod/app/dist \
  && for pkg in shared validation database device-adapters attendance-engine; do \
       if [ -d "/app/packages/$pkg/dist" ] && [ -d "/prod/app/node_modules/@timeos/$pkg" ]; then \
         rm -rf "/prod/app/node_modules/@timeos/$pkg/dist" && \
         cp -R "/app/packages/$pkg/dist" "/prod/app/node_modules/@timeos/$pkg/dist"; \
       fi; \
     done

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0

RUN addgroup -g 1001 -S nodejs && adduser -S timeos -u 1001 -G nodejs
COPY --from=builder --chown=timeos:nodejs /prod/app ./

USER timeos
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/v1/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/main.js"]
