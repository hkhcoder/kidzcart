# KidzCart UI (Angular 22)

The shop's web pages: products, cart, checkout, donations, achievements and profile.

## How it runs

`ng build` turns the Angular code into plain static files (HTML, JavaScript, CSS,
images) in `dist/kids-marketplace-ui/browser/`. **Nginx** serves those files on
**port 4000**, the same port in every branch (Vagrant VM, Docker and AWS).

Nginx is also the reverse proxy: the pages call everything under `/api/...`, and
`nginx.conf` sends each `/api/...` path to the right backend service.

## Build

```bash
npm ci
npx ng build
# Output: dist/kids-marketplace-ui/browser/
```

On a small VM, give Node a memory limit:
`node --max-old-space-size=400 ./node_modules/@angular/cli/bin/ng.js build`

## Unit tests

Vitest with jsdom, through the Angular CLI:

```bash
npm ci
npx ng test --watch=false
```
