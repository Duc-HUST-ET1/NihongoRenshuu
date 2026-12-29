# Build from the repository root: docker build -f backend/listening-service/Dockerfile .
FROM node:24.24.0-alpine3.25

ENV NODE_ENV=production HOST=0.0.0.0 PORT=3002 LISTENING_DB_PATH=/data/listening.sqlite
# The same layout as in the repository.
WORKDIR /app/backend/listening-service
COPY backend/listening-service/package.json ./
COPY backend/listening-service/src ./src
COPY backend/listening-service/migrations ./migrations
COPY backend/listening-service/seeds ./seeds

# A new volume mounted here takes over this owner, so the service can write without root.
RUN install -d -o node -g node /data

USER node
EXPOSE 3002
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s \
  CMD wget -q -O /dev/null "http://127.0.0.1:$PORT/health" || exit 1
CMD ["node", "src/cli.mjs", "serve"]
