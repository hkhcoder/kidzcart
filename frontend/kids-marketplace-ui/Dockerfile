# syntax=docker/dockerfile:1
# Multi-platform: docker buildx build --platform linux/amd64,linux/arm64 ...
# The Angular build output is static files, so it is built once on the build
# machine's own platform and copied into the per-platform Nginx image.
# (On AWS the same files go to S3 + CloudFront; this image is for Docker Compose.)
FROM --platform=$BUILDPLATFORM node:24-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build -- --configuration production

# Nginx as a non-root user. Non-root processes cannot use ports below 1024;
# nginx.conf listens on 4000, the same port as in every other branch.
FROM nginxinc/nginx-unprivileged:1.30-alpine AS runtime

COPY --from=builder /app/dist/kids-marketplace-ui/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 4000

CMD ["nginx", "-g", "daemon off;"]
