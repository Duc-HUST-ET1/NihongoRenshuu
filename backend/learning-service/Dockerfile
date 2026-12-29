# Build from the repository root: docker build -f backend/learning-service/Dockerfile .
FROM node:24.24.0-alpine3.25

ENV NODE_ENV=production HOST=0.0.0.0 PORT=3001 LEARNING_DB_PATH=/data/learning.sqlite
# The same layout as in the repository.
WORKDIR /app/backend/learning-service
COPY backend/learning-service/package.json ./
COPY backend/learning-service/src ./src
COPY backend/learning-service/migrations ./migrations
COPY backend/learning-service/seeds ./seeds

# A new volume mounted here takes over this owner, so the service can write without root.
RUN install -d -o node -g node /data

USER node
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s \
  CMD wget -q -O /dev/null "http://127.0.0.1:$PORT/health" || exit 1
CMD ["node", "src/cli.mjs", "serve"]
