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

# Nginx as a non-root user: this image listens on 8080 instead of 80.
FROM nginxinc/nginx-unprivileged:1.30-alpine AS runtime

COPY --from=builder /app/dist/kids-marketplace-ui/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
