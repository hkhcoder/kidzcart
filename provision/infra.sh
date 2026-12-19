#!/usr/bin/env bash
# =============================================================================
# KidzCart — infra VM provisioner
# Installs: MySQL 8.4, MongoDB 8.0, Redis 8, RabbitMQ 4 (Erlang 29)
# Configures each service to listen on 0.0.0.0 and start on boot.
# =============================================================================
set -euo pipefail

MYSQL_ADMIN_USER="admin"
MYSQL_ADMIN_PASS="Admin@1234"
PRIVATE_NET="192.168.56.%"

echo "==> [infra] System update"
# Remove any stale MySQL repo that may have been left from a previous run
rm -f /etc/apt/sources.list.d/mysql.list
apt-get update -qq
# DEBIAN_FRONTEND=noninteractive apt-get upgrade -y -qq

# =============================================================================
# 1. MySQL 8.4 LTS
# =============================================================================
echo "==> [infra] Installing MySQL 8.4 LTS"

apt-get install -y -qq wget gnupg ca-certificates lsb-release

# Fetch the current mysql-apt-config package name dynamically to avoid
# hardcoding a version with an expired GPG key
MYSQL_APT=$(wget -qO- https://dev.mysql.com/downloads/repo/apt/ \
    | grep -oE "mysql-apt-config_[0-9.]+-[0-9]+_all\.deb" | head -1)

wget -q "https://dev.mysql.com/get/${MYSQL_APT}" -O /tmp/mysql-apt-config.deb

# Pre-select mysql-8.4-lts to skip the interactive prompt
echo "mysql-apt-config mysql-apt-config/select-server select mysql-8.4-lts" \
    | debconf-set-selections

DEBIAN_FRONTEND=noninteractive dpkg -i /tmp/mysql-apt-config.deb
rm /tmp/mysql-apt-config.deb

apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq mysql-server

# Listen on all interfaces
sed -i 's/^bind-address\s*=.*/bind-address = 0.0.0.0/' \
    /etc/mysql/mysql.conf.d/mysqld.cnf

systemctl enable --now mysql

echo "==> [infra] Creating databases and admin user"
mysql -u root <<SQL
CREATE DATABASE IF NOT EXISTS kids_marketplace_auth
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE DATABASE IF NOT EXISTS kids_marketplace_order
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS '${MYSQL_ADMIN_USER}'@'localhost'
  IDENTIFIED BY '${MYSQL_ADMIN_PASS}';
CREATE USER IF NOT EXISTS '${MYSQL_ADMIN_USER}'@'${PRIVATE_NET}'
  IDENTIFIED BY '${MYSQL_ADMIN_PASS}';

GRANT ALL PRIVILEGES ON kids_marketplace_auth.*  TO '${MYSQL_ADMIN_USER}'@'localhost';
GRANT ALL PRIVILEGES ON kids_marketplace_order.* TO '${MYSQL_ADMIN_USER}'@'localhost';
GRANT ALL PRIVILEGES ON kids_marketplace_auth.*  TO '${MYSQL_ADMIN_USER}'@'${PRIVATE_NET}';
GRANT ALL PRIVILEGES ON kids_marketplace_order.* TO '${MYSQL_ADMIN_USER}'@'${PRIVATE_NET}';

FLUSH PRIVILEGES;
SQL

systemctl restart mysql

# =============================================================================
# 2. MongoDB 8.0
# =============================================================================
echo "==> [infra] Installing MongoDB 8.0"
curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc \
    | gpg -o /usr/share/keyrings/mongodb-server-8.0.gpg --dearmor

echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] \
https://repo.mongodb.org/apt/ubuntu noble/mongodb-org/8.0 multiverse" \
    | tee /etc/apt/sources.list.d/mongodb-org-8.0.list

apt-get update -qq
apt-get install -y -qq mongodb-org

# Listen on all interfaces
sed -i 's/bindIp:.*/bindIp: 0.0.0.0/' /etc/mongod.conf

systemctl enable --now mongod

# =============================================================================
# 3. Redis 8
# =============================================================================
# Ubuntu 24.04 ships Redis 7.0, which is past upstream end of life. Install from
# the official Redis apt repo instead, pinned to the 8.x series.
echo "==> [infra] Installing Redis 8"
curl -fsSL 'https://keyserver.ubuntu.com/pks/lookup?op=get&options=mr&search=0x7D18B3118601AE8E7164060C1DAFBC586C45B649' \
    | gpg --dearmor --yes -o /usr/share/keyrings/redis-archive-keyring.gpg
chmod 644 /usr/share/keyrings/redis-archive-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/redis-archive-keyring.gpg] https://packages.redis.io/deb $(lsb_release -cs) main" \
    | tee /etc/apt/sources.list.d/redis.list
tee /etc/apt/preferences.d/redis <<EOF
Package: redis redis-server redis-tools
Pin: version 6:8.*
Pin-Priority: 1001
EOF
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq redis

# Listen on all interfaces, disable protected-mode
sed -i 's/^bind .*/bind 0.0.0.0/' /etc/redis/redis.conf
sed -i 's/^protected-mode yes/protected-mode no/' /etc/redis/redis.conf

systemctl enable --now redis-server
systemctl restart redis-server

# =============================================================================
# 4. RabbitMQ 4 (Erlang 29)
# =============================================================================
echo "==> [infra] Installing Erlang + RabbitMQ 4"
apt-get install -y -qq curl gnupg apt-transport-https software-properties-common

# Detect architecture
SYS_ARCH=$(dpkg --print-architecture)

# Clean up any old RabbitMQ repo files
rm -f /etc/apt/sources.list.d/rabbitmq.list
rm -f /etc/apt/preferences.d/rabbitmq
add-apt-repository --remove -y ppa:rabbitmq/rabbitmq-erlang    || true
add-apt-repository --remove -y ppa:rabbitmq/rabbitmq-erlang-26 || true

if [ "$SYS_ARCH" = "arm64" ]; then
    echo "==> [infra] ARM64 detected — using Launchpad for Erlang + RabbitMQ repo for server"

    # Signing keys
    curl -1sLf "https://keys.openpgp.org/vks/v1/by-fingerprint/0A9AF2115F4687BD29803A206B73A36E6026DFCA" \
        | gpg --dearmor \
        | tee /usr/share/keyrings/com.rabbitmq.team.gpg > /dev/null

    curl -1sLf "https://keyserver.ubuntu.com/pks/lookup?op=get&search=0xf77f1eda57ebb1cc" \
        | gpg --dearmor \
        | tee /usr/share/keyrings/net.launchpad.ppa.rabbitmq.erlang.gpg > /dev/null

    # Erlang from Launchpad (supports arm64)
    tee /etc/apt/sources.list.d/erlang.list <<EOF
deb [arch=arm64 signed-by=/usr/share/keyrings/net.launchpad.ppa.rabbitmq.erlang.gpg] http://ppa.launchpad.net/rabbitmq/rabbitmq-erlang/ubuntu noble main
EOF

    # RabbitMQ server repo
    tee /etc/apt/sources.list.d/rabbitmq.list <<EOF
deb [arch=arm64 signed-by=/usr/share/keyrings/com.rabbitmq.team.gpg] https://deb1.rabbitmq.com/rabbitmq-server/ubuntu/noble noble main
deb [arch=arm64 signed-by=/usr/share/keyrings/com.rabbitmq.team.gpg] https://deb2.rabbitmq.com/rabbitmq-server/ubuntu/noble noble main
EOF

    # Pin Erlang from Launchpad
    tee /etc/apt/preferences.d/erlang <<EOF
Package: erlang*
Pin: origin ppa.launchpad.net
Pin-Priority: 1001
EOF

else
    echo "==> [infra] AMD64 detected — using Team RabbitMQ repos for Erlang + server"

    # Single signing key for both Erlang and server repos
    curl -1sLf "https://keys.openpgp.org/vks/v1/by-fingerprint/0A9AF2115F4687BD29803A206B73A36E6026DFCA" \
        | gpg --dearmor \
        | tee /usr/share/keyrings/com.rabbitmq.team.gpg > /dev/null

    tee /etc/apt/sources.list.d/rabbitmq.list <<EOF
deb [arch=amd64 signed-by=/usr/share/keyrings/com.rabbitmq.team.gpg] https://deb1.rabbitmq.com/rabbitmq-erlang/ubuntu/noble noble main
deb [arch=amd64 signed-by=/usr/share/keyrings/com.rabbitmq.team.gpg] https://deb2.rabbitmq.com/rabbitmq-erlang/ubuntu/noble noble main
deb [arch=amd64 signed-by=/usr/share/keyrings/com.rabbitmq.team.gpg] https://deb1.rabbitmq.com/rabbitmq-server/ubuntu/noble noble main
deb [arch=amd64 signed-by=/usr/share/keyrings/com.rabbitmq.team.gpg] https://deb2.rabbitmq.com/rabbitmq-server/ubuntu/noble noble main
EOF
fi

apt-get update -qq

apt-get install -y -qq \
    erlang-base erlang-asn1 erlang-crypto erlang-eldap \
    erlang-ftp erlang-inets erlang-mnesia erlang-os-mon \
    erlang-parsetools erlang-public-key erlang-runtime-tools \
    erlang-snmp erlang-ssl erlang-syntax-tools erlang-tftp \
    erlang-tools erlang-xmerl

apt-get install -y --fix-missing rabbitmq-server

rabbitmq-plugins enable rabbitmq_management
systemctl enable --now rabbitmq-server

# guest user is created by default in RabbitMQ 4 but only allows localhost access.
# Update it to allow remote access and set it as administrator.
rabbitmqctl set_user_tags guest administrator
rabbitmqctl set_permissions -p / guest ".*" ".*" ".*"

# Create dedicated admin user for remote access
rabbitmqctl add_user admin admin || true
rabbitmqctl set_user_tags admin administrator
rabbitmqctl set_permissions -p / admin ".*" ".*" ".*"

echo "==> [infra] Provisioning complete"
echo "    MySQL    : infra:3306  (${MYSQL_ADMIN_USER} / ${MYSQL_ADMIN_PASS})"
echo "               Databases created. Run DB init scripts manually — see docs/setup-guide.md Step 0."
echo "    MongoDB  : infra:27017"
echo "               Run seed script manually — see docs/setup-guide.md Step 0."
echo "    Redis    : infra:6379"
echo "    RabbitMQ : infra:5672  (AMQP) | http://infra:15672 (UI — admin/admin)"
