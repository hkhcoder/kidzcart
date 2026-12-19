#!/usr/bin/env bash
# =============================================================================
# KidzCart — frontend VM provisioner
# Installs: Node.js 24 LTS, Nginx
# Does NOT configure Nginx, install npm deps, or build Angular — see docs/setup-guide.md Step 4
# =============================================================================
set -euo pipefail

echo "==> [frontend] System update"
apt-get update -qq
# DEBIAN_FRONTEND=noninteractive apt-get upgrade -y -qq

# =============================================================================
# 1. Node.js 24 LTS (needed for ng build)
# =============================================================================
echo "==> [frontend] Installing Node.js 24 LTS"
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt-get install -y -qq nodejs

node -v
npm -v

# Angular 22.3.x on Node 24 requires 24.15.0 or later (see package.json "engines").
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (!(major > 24 || (major === 24 && minor >= 15))) process.exit(1)' || {
  echo "ERROR: Angular 22 requires Node.js 24.15.0 or later. Installed: $(node -v)"
  exit 1
}

# =============================================================================
# 2. Nginx
# =============================================================================
echo "==> [frontend] Installing Nginx"
apt-get install -y -qq nginx
systemctl enable nginx
# Nginx site config and proxy rules are applied manually — see docs/setup-guide.md Step 4.

echo "==> [frontend] Provisioning complete"
echo "    Node : $(node -v)"
echo "    npm  : $(npm -v)"
echo "    Nginx: installed (not yet configured)"
echo ""
echo "    Next: follow docs/setup-guide.md Step 4 to configure Nginx, build, and serve the Angular app."
