#!/usr/bin/env bash
# =============================================================================
# KidzCart — product VM provisioner
# Installs: Node.js 24 LTS, PM2
# Does NOT install app dependencies or start the service — see docs/setup-guide.md Step 2
# =============================================================================
set -euo pipefail

echo "==> [product] System update"
apt-get update -qq
# DEBIAN_FRONTEND=noninteractive apt-get upgrade -y -qq

# =============================================================================
# 1. Node.js 24 LTS
# =============================================================================
echo "==> [product] Installing Node.js 24 LTS"
curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
apt-get install -y -qq nodejs

node -v
npm -v

# =============================================================================
# 2. PM2
# =============================================================================
echo "==> [product] Installing PM2"
npm install -g pm2

pm2 -v

echo "==> [product] Provisioning complete"
echo "    Node : $(node -v)"
echo "    npm  : $(npm -v)"
echo "    PM2  : $(pm2 -v)"
echo ""
echo "    Next: follow docs/setup-guide.md Step 2 to configure and start the service."
