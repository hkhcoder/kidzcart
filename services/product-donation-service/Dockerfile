# syntax=docker/dockerfile:1
# Multi-platform: docker buildx build --platform linux/amd64,linux/arm64 ...
# All dependencies are plain JavaScript (no native addons), so npm runs on the
# build machine's own platform and the node_modules folder works on both.
FROM --platform=$BUILDPLATFORM node:24-alpine AS deps

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine AS runtime

WORKDIR /app

# CA bundle for Amazon DocumentDB (TLS is mandatory there). The MONGO_URI on AWS
# points at it: ...?tls=true&tlsCAFile=/app/certs/global-bundle.pem
# Not used locally (Docker Compose's MongoDB has no TLS).
# The folder is created first: one made by ADD would not be readable by the node user.
RUN mkdir -p /app/certs && chmod 755 /app/certs
ADD --chmod=644 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /app/certs/global-bundle.pem

COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src

# Non-root user that the official Node images provide.
USER node

EXPOSE 4002

CMD ["node", "src/server.js"]
