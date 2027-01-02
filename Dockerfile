# Portfolioapp for Kubernetes. No secrets in here: all settings come from environment variables at start.
FROM node:24-trixie-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Git does not keep an empty public folder, so make sure that it is there.
RUN mkdir -p public && npm run build && npm prune --omit=dev --no-audit --no-fund && rm -rf .next/cache

FROM node:24-trixie-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/package.json /app/next.config.ts ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/scripts ./scripts
COPY --from=build --chown=node:node /app/.next ./.next
# The user "node", as a number so that Kubernetes can check that it is not root.
USER 1000
EXPOSE 3000
# Starts the web server and applies the database migrations.
CMD ["node", "scripts/start.mjs"]
