# Build from the repository root: docker build -f backend/auth-service/Dockerfile .
FROM node:24.24.0-alpine3.25

ENV NODE_ENV=production HOST=0.0.0.0 PORT=3003 AUTH_DB_PATH=/data/auth.sqlite
# The same layout as in the repository.
WORKDIR /app/backend/auth-service
COPY backend/auth-service/package.json ./
COPY backend/auth-service/src ./src
COPY backend/auth-service/migrations ./migrations

# A new volume mounted here takes over this owner, so the service can write without root.
RUN install -d -o node -g node /data

USER node
EXPOSE 3003
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s \
  CMD wget -q -O /dev/null "http://127.0.0.1:$PORT/health" || exit 1
CMD ["node", "src/cli.mjs", "serve"]
