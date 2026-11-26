# Multi-stage production Dockerfile for @timeos/adms-gateway
# Build from repository root: docker build -f docker/adms-gateway.Dockerfile -t timeos-adms-gateway:latest .

FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/validation/package.json ./packages/validation/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/device-adapters/package.json ./packages/device-adapters/package.json
COPY apps/adms-gateway/package.json ./apps/adms-gateway/package.json

RUN pnpm install --frozen-lockfile --filter @timeos/adms-gateway...

COPY packages ./packages
COPY apps/adms-gateway ./apps/adms-gateway

RUN pnpm --filter @timeos/shared build \
  && pnpm --filter @timeos/validation build \
  && pnpm --filter @timeos/database build \
  && pnpm --filter @timeos/device-adapters build \
  && pnpm --filter @timeos/adms-gateway build \
  && pnpm --filter @timeos/adms-gateway --prod deploy /prod/app \
  && rm -rf /prod/app/dist && cp -R /app/apps/adms-gateway/dist /prod/app/dist \
  && for pkg in shared validation database device-adapters; do \
       if [ -d "/app/packages/$pkg/dist" ] && [ -d "/prod/app/node_modules/@timeos/$pkg" ]; then \
         rm -rf "/prod/app/node_modules/@timeos/$pkg/dist" && \
         cp -R "/app/packages/$pkg/dist" "/prod/app/node_modules/@timeos/$pkg/dist"; \
       fi; \
     done

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4100
ENV HOST=0.0.0.0

RUN addgroup -g 1001 -S nodejs && adduser -S timeos -u 1001 -G nodejs
COPY --from=builder --chown=timeos:nodejs /prod/app ./

USER timeos
EXPOSE 4100

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4100) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/main.js"]
