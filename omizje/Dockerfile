# syntax=docker/dockerfile:1.7
# Omizje – production image (Next.js standalone server + migrations on start).

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && npm run build:scripts

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    UPLOAD_DIR=/app/uploads
RUN groupadd --system --gid 1001 omizje && useradd --system --uid 1001 --gid omizje --no-create-home omizje
COPY --from=build --chown=omizje:omizje /app/.next/standalone ./
COPY --from=build --chown=omizje:omizje /app/.next/static ./.next/static
COPY --from=build --chown=omizje:omizje /app/public ./public
COPY --from=build --chown=omizje:omizje /app/drizzle ./drizzle
COPY --from=build --chown=omizje:omizje /app/dist/scripts ./scripts
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/omizje-entrypoint
RUN mkdir -p /app/uploads && chown omizje:omizje /app/uploads
USER omizje
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["omizje-entrypoint"]
CMD ["node", "server.js"]
