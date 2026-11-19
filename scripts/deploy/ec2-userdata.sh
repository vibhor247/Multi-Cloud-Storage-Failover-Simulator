#!/bin/bash
# ==============================================================================
# CloudVault Multi-Cloud Storage Failover Simulator
# Production EC2 Instance Bootstrap User Data Script
# Target OS: Ubuntu 22.04 LTS / 24.04 LTS (AWS Free-Tier t2.micro / t3.micro)
# ==============================================================================

set -euo pipefail
IFS=$'\n\t'

echo "=========================================================="
echo "Starting CloudVault Production EC2 Provisioning..."
echo "=========================================================="

# ------------------------------------------------------------------------------
# 1. System Updates & Prerequisites
# ------------------------------------------------------------------------------
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get upgrade -y
apt-get install -y \
    ca-certificates \
    curl \
    gnupg \
    lsb-release \
    nginx \
    certbot \
    python3-certbot-nginx \
    ufw \
    fail2ban \
    htop \
    jq

# ------------------------------------------------------------------------------
# 2. Configure 2GB Swap Space (Critical for Free-Tier 1GB RAM instances)
# ------------------------------------------------------------------------------
if ! swapon --show | grep -q "/swapfile"; then
    echo "Creating 2GB swapfile for t2.micro memory stability..."
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
    sysctl vm.swappiness=10
    echo 'vm.swappiness=10' >> /etc/sysctl.conf
fi

# ------------------------------------------------------------------------------
# 3. Install Official Docker Engine & Compose Plugin
# ------------------------------------------------------------------------------
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  tee /etc/apt/sources.list.d/docker.list > /dev/null

apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

systemctl enable docker
systemctl start docker

# Add ubuntu user to docker group
usermod -aG docker ubuntu

# ------------------------------------------------------------------------------
# 4. Configure Uncomplicated Firewall (UFW)
# ------------------------------------------------------------------------------
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 'Nginx Full' # Ports 80 & 443
# Internal services (5000, 9000, 9001) remain strictly internal
ufw --force enable

# ------------------------------------------------------------------------------
# 5. Application Directory Setup & Deployment Service
# ------------------------------------------------------------------------------
APP_DIR="/opt/cloudvault"
mkdir -p "${APP_DIR}"
chown -R ubuntu:ubuntu "${APP_DIR}"

cat <<'EOF' > /etc/systemd/system/cloudvault.service
[Unit]
Description=CloudVault Multi-Cloud Failover Stack
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/opt/cloudvault
ExecStart=/usr/bin/docker compose up -d --build
ExecStop=/usr/bin/docker compose down
TimeoutStartSec=300
User=ubuntu
Group=docker

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
echo "=========================================================="
echo "CloudVault EC2 Provisioning Complete!"
echo "Next step: Clone repository into /opt/cloudvault, configure .env, and start service."
echo "=========================================================="

