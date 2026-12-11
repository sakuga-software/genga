# syntax=docker/dockerfile:1
# The documentation site, served as static files on port 8080. Build from the repository root:
#   docker build -f apps/docs/Dockerfile -t genga-docs .
# The site reads the Markdown files of the whole repository: Dockerfile.dockerignore replaces the
# root .dockerignore, which leaves out docs/.
ARG NODE_IMAGE=node:22-alpine3.24
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.31.7-alpine3.24@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e

FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
ARG PNPM_VERSION=12.15.0
ARG DOCS_SITE=https://gengacms.dev
RUN npm install --global "pnpm@${PNPM_VERSION}"
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/docs/package.json apps/docs/
RUN pnpm install --frozen-lockfile --filter "genga-docs..."
COPY . .
RUN DOCS_SITE="${DOCS_SITE}" pnpm --filter genga-docs build \
  && pnpm --filter genga-docs check:links

FROM ${NGINX_IMAGE}
# The upstream image stops at nginx 1.31.7 with old Alpine packages (SEC-37).
# Remove these three lines when upstream publishes nginx 1.31.10 or later.
USER root
RUN apk upgrade --no-cache
USER 101
LABEL org.opencontainers.image.title="Genga documentation" \
  org.opencontainers.image.source="https://github.com/sakuga-software/genga" \
  org.opencontainers.image.licenses="MIT"
COPY apps/docs/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY apps/docs/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /repo/apps/docs/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
