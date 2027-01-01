# Build from the repository root: docker build -f backend/api-gateway/Dockerfile .
FROM node:24.24.0-alpine3.25

# Name lookups may use half of these threads: one for each of the four services.
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 UV_THREADPOOL_SIZE=8
# The same layout as in the repository.
WORKDIR /app/backend/api-gateway
COPY backend/api-gateway/package.json ./
COPY backend/api-gateway/src ./src

USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s \
  CMD wget -q -O /dev/null "http://127.0.0.1:$PORT/health" || exit 1
CMD ["node", "src/cli.mjs"]
