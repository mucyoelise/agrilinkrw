# AgriLink web image: the built React app served by Caddy, which also proxies the API and serves
# Django static files and uploaded photos from shared volumes (read-only).
# Build from the repository root:  docker build -f deploy/web.Dockerfile -t agrilink-web .
FROM node:22-alpine AS build
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Pinned Caddy release; bump it when a new one ships (2.10 contained critical CVEs in bundled Go
# libraries, see docs/security-review.md). `apk upgrade` pulls the latest Alpine security fixes
# at build time, so rebuild the image regularly.
FROM caddy:2.11.9-alpine
RUN apk upgrade --no-cache
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/dist /srv/app
