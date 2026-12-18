#!/usr/bin/env bash
# =============================================================================
# KidzCart — assistant VM provisioner (AI Gift Helper)
# Installs: Python 3.12 + venv, Ollama (local LLM runtime) and the default model
# Does NOT install app dependencies or start the service — see docs/setup-guide.md Step 4
# =============================================================================
set -euo pipefail

# Model the Gift Helper uses (must match OLLAMA_MODEL in services/assistant-service/.env).
# qwen2.5:1.5b: Apache 2.0 licence, ~1 GB download, ~1.3 GB RAM when loaded.
OLLAMA_MODEL="${OLLAMA_MODEL:-qwen2.5:1.5b}"

echo "==> [assistant] System update"
apt-get update -qq
# DEBIAN_FRONTEND=noninteractive apt-get upgrade -y -qq

# =============================================================================
# 1. Python 3.12 (Ubuntu 24.04's own) + venv
# =============================================================================
echo "==> [assistant] Installing Python 3 and venv"
apt-get install -y -qq python3 python3-venv python3-pip curl zstd

python3 --version

# =============================================================================
# 2. Ollama (runs the model on the CPU; no GPU needed)
# =============================================================================
# The official installer adds the `ollama` user and the `ollama` systemd service,
# listening on 127.0.0.1:11434 (this VM only — not reachable from other VMs).
echo "==> [assistant] Installing Ollama"
curl -fsSL https://ollama.com/install.sh | sh

# One model, one request at a time: keeps RAM use predictable on a 2.5 GB VM.
mkdir -p /etc/systemd/system/ollama.service.d
tee /etc/systemd/system/ollama.service.d/kidzcart.conf <<'CONF'
[Service]
Environment=OLLAMA_MAX_LOADED_MODELS=1
Environment=OLLAMA_NUM_PARALLEL=1
CONF
systemctl daemon-reload
systemctl enable ollama
systemctl restart ollama

# Wait for the Ollama API before pulling the model.
for i in $(seq 1 30); do
  curl -sf http://127.0.0.1:11434/api/version >/dev/null && break
  sleep 2
done

echo "==> [assistant] Downloading model ${OLLAMA_MODEL} (about 1 GB)"
ollama pull "${OLLAMA_MODEL}"
ollama list

# =============================================================================
# 3. Dedicated system user + systemd unit for the FastAPI service
# =============================================================================
echo "==> [assistant] Creating assistant system user and systemd unit"
useradd --system --no-create-home --shell /usr/sbin/nologin assistant || true

tee /etc/systemd/system/assistant.service <<'UNIT'
[Unit]
Description=KidzCart Gift Helper (FastAPI / uvicorn)
After=network-online.target ollama.service
Wants=network-online.target

[Service]
WorkingDirectory=/opt/kidzcart/services/assistant-service
# Settings come from .env (copied from .env.example in setup-guide Step 4).
EnvironmentFile=-/opt/kidzcart/services/assistant-service/.env
Environment=PYTHONUNBUFFERED=1
Environment=PYTHONDONTWRITEBYTECODE=1
ExecStart=/opt/kidzcart/services/assistant-service/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 4008
Restart=always
RestartSec=5
User=assistant
SyslogIdentifier=assistant-service

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
# Registered but NOT enabled/started — the app must be installed first.
# See docs/setup-guide.md Step 4.

echo "==> [assistant] Provisioning complete"
echo "    Python : $(python3 --version)"
echo "    Ollama : $(ollama --version 2>/dev/null | tail -1)"
echo "    Model  : ${OLLAMA_MODEL}"
echo ""
echo "    Next: follow docs/setup-guide.md Step 4 to install and start the Gift Helper."
