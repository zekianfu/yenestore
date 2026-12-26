# syntax=docker/dockerfile:1.7
# Yene Store Mini App: production image (R7). The built app is static files served by Caddy.
#
# VITE_API_URL is compiled into the bundle, so it is a build argument, not a runtime setting.
# AletCloud builds this Dockerfile but does NOT pass app variables as build arguments, so the
# default below is what production gets: the API on AletCloud. When the API moves (for example
# to yenestore.net), change it here; an empty value stops the build with a clear message.
#   docker build --build-arg VITE_API_URL=https://api.example.et -t yenestore-app .
# Set it in ONE place: the line just below. Both stages read it from there (the app's bundle and
# the Content-Security-Policy must name the same address).
ARG VITE_API_URL=https://yenestore.app.aletcloud.com

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY . .
ARG VITE_API_URL
RUN test -n "$VITE_API_URL" \
  || { echo "Set VITE_API_URL (the API's https address) in this Dockerfile or as a build argument" >&2; exit 1; }
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

FROM caddy:2-alpine
ARG VITE_API_URL
RUN test -n "$VITE_API_URL" || { echo "VITE_API_URL is empty in the Caddy stage" >&2; exit 1; }
# Origins the Content-Security-Policy allows; both can be changed at runtime with -e.
#   CSP_CONNECT_SRC: the API, and the storage host that photo uploads go to.
#   CSP_IMG_SRC:     where photos are shown from (the public bucket's host).
ENV CSP_CONNECT_SRC="${VITE_API_URL} https://s3.aletcloud.com" \
    CSP_IMG_SRC=https://s3.aletcloud.com
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
# Listens on $PORT (set by AletCloud), 80 by default.
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-80}/healthz" >/dev/null || exit 1
