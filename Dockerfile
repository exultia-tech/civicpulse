FROM node:22-slim

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --omit=dev

COPY src ./src
COPY public ./public
COPY deploy ./deploy

RUN mkdir -p /app/data /app/seed-data /app/uploads \
  && CIVICPULSE_DB=/app/seed-data/civicpulse.sqlite node src/db/seed.mjs --force \
  && CIVICPULSE_DB=/app/seed-data/civicpulse.sqlite node -e "import('./src/db/crm-seed.mjs').then(m => m.seedCrmAndPrograms())" \
  && chmod 0444 /app/seed-data/civicpulse.sqlite \
  && chown -R node:node /app/data /app/uploads

USER node

ENV NODE_ENV=production
ENV PORT=8080
ENV HOST=0.0.0.0
ENV DEMO_MODE=1
ENV DEMO_RESET_MINUTES=60
ENV CIVICPULSE_GOLDEN_DB=/app/seed-data/civicpulse.sqlite
ENV CIVICPULSE_DB=/app/data/demo-runtime.sqlite

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/api/v1/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.mjs"]
