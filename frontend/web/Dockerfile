# Build from the repository root: docker build -f frontend/web/Dockerfile .
FROM node:24.24.0-alpine3.25 AS build
WORKDIR /app
COPY frontend/web/package.json frontend/web/package-lock.json ./
RUN npm ci
COPY frontend/web/index.html frontend/web/tsconfig.json frontend/web/vite.config.ts ./
COPY frontend/web/public ./public
COPY frontend/web/src ./src
RUN npm run build

# Only the built files reach this image, which runs as the nginx user and has no Node.js.
FROM nginxinc/nginx-unprivileged:1.30.6-alpine3.24
# The entrypoint fills in the resolver of whatever network the container runs in.
ENV GATEWAY_API_TARGET=http://gateway:3000 NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY infrastructure/reverse-proxy/web.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --start-interval=1s \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1
