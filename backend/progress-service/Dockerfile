# Build from the repository root: docker build -f backend/progress-service/Dockerfile .
FROM node:24.24.0-alpine3.25

ENV NODE_ENV=production HOST=0.0.0.0 PORT=3004 PROGRESS_DB_PATH=/data/progress.sqlite
# The same layout as in the repository: the service reads two contracts by relative path.
WORKDIR /app/backend/progress-service
COPY backend/progress-service/package.json ./
COPY backend/progress-service/src ./src
COPY backend/progress-service/migrations ./migrations
COPY shared/api-contracts/practice-n5-mixed/questions.json /app/shared/api-contracts/practice-n5-mixed/
COPY shared/api-contracts/mock-n5/exam.json /app/shared/api-contracts/mock-n5/

# A new volume mounted here takes over this owner, so the service can write without root.
RUN install -d -o node -g node /data

USER node
EXPOSE 3004
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s \
  CMD wget -q -O /dev/null "http://127.0.0.1:$PORT/health" || exit 1
CMD ["node", "src/cli.mjs", "serve"]
