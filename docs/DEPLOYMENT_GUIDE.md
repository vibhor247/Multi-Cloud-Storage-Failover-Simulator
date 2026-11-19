# CloudVault — Production Deployment Guide

This guide details the complete deployment lifecycle for **CloudVault (Multi-Cloud Storage Failover Simulator)** across three deployment targets:
1. **Local Development (Bare-Metal + Docker MinIO)**
2. **Local Containerized Production (Full-Stack Docker Compose)**
3. **AWS EC2 Production (Ubuntu 22.04 LTS + Nginx Reverse Proxy + Systemd + Dockerized MinIO)**

---

## 1. System Requirements & Prerequisites

| Component | Minimum Specification | Recommended Production |
| :--- | :--- | :--- |
| **Operating System** | Ubuntu 22.04 LTS / Debian 12 / Windows 11 WSL2 | Ubuntu 22.04 LTS (HVM) |
| **Compute (vCPU)** | 1 vCPU (x86_64 or arm64) | 2 vCPU (AWS `t3.medium` or `c6g.medium`) |
| **RAM** | 2 GB | 4 GB |
| **Disk Storage** | 10 GB free space | 30 GB EBS gp3 SSD |
| **Node.js** | v20.x or v22.x LTS | v22.x LTS |
| **Docker Engine** | Docker Desktop 4.x / Engine 24.x | Docker Engine 26.x + Docker Compose v2 |
| **Database** | MongoDB 6.0+ (Local or Atlas) | MongoDB Atlas (M0 Free Tier or M10 Dedicated) |
| **Cloud Storage** | AWS S3 Standard Bucket | AWS S3 Bucket with Versioning & Lifecycle Rules |

---

## 2. Environment Variables Configuration Matrix

Create a `.env` file in the project root directory. Below is the comprehensive variable matrix:

```env
# ==============================================================================
# SERVER CONFIGURATION
# ==============================================================================
PORT=5000
NODE_ENV=production
CLIENT_URL=http://localhost:5000

# ==============================================================================
# SECURITY & AUTHENTICATION
# ==============================================================================
JWT_SECRET=super-secret-jwt-key-change-in-production-min-32-chars
JWT_EXPIRES_IN=24h
ADMIN_EMAIL=admin@cloudvault.internal
ADMIN_PASSWORD=AdminSecurePassword2026!

# ==============================================================================
# DATABASE (MONGODB ATLAS)
# ==============================================================================
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/cloudvault?retryWrites=true&w=majority&appName=CloudVaultCluster

# ==============================================================================
# PRIMARY STORAGE: AWS S3
# ==============================================================================
AWS_REGION=ap-south-1
S3_BUCKET_PRIMARY=cloudvault-primary-unique
AWS_ACCESS_KEY_ID=AKIAXXXXXXXXXXXXXXXX
AWS_SECRET_ACCESS_KEY=XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX

# ==============================================================================
# SECONDARY STORAGE: MINIO (S3-COMPATIBLE)
# ==============================================================================
MINIO_ENDPOINT=localhost
MINIO_PORT=9000
MINIO_USE_SSL=false
MINIO_ROOT_USER=minioadmin
MINIO_ROOT_PASSWORD=minioadmin
MINIO_BUCKET_BACKUP=cloudvault-backup

# ==============================================================================
# RECONCILIATION & SIMULATION
# ==============================================================================
RECONCILIATION_INTERVAL_MS=300000
ENABLE_CHAOS_SIMULATION=true
```

> [!IMPORTANT]
> - In AWS EC2 production, avoid hardcoding `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. Attach an IAM Instance Profile with the appropriate S3 policy instead (AWS SDK automatically resolves credentials from the EC2 Instance Metadata Service v2).
> - Set `ENABLE_CHAOS_SIMULATION=false` in strict production environments to disable the chaos simulation API.

---

## 3. Target 1: Local Development Deployment

### Step 1: Start MinIO Storage Container
```bash
docker run -d \
  --name cloudvault-minio \
  -p 9000:9000 \
  -p 9001:9001 \
  -e MINIO_ROOT_USER=minioadmin \
  -e MINIO_ROOT_PASSWORD=minioadmin \
  -v cloudvault-minio-data:/data \
  minio/minio server /data --console-address ":9001"
```

### Step 2: Install Dependencies & Build Frontend
```bash
# Install root backend dependencies
npm install

# Install and build frontend client
cd client
npm install
npm run build
cd ..
```

### Step 3: Seed Admin User & Start Backend
```bash
# Seed initial administrator
node src/scripts/promoteAdmin.js

# Launch backend (Express serves API and static client/dist bundle)
npm start
```
Access the dashboard at `http://localhost:5000` and MinIO Console at `http://localhost:9001`.

---

## 4. Target 2: Local Full-Stack Docker Compose Deployment

The provided `docker-compose.yml` launches the complete multi-cloud simulator with zero host dependencies.

### Step 1: Verify `docker-compose.yml`
```yaml
services:
  minio:
    image: minio/minio:latest
    container_name: cloudvault-minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: ${MINIO_ROOT_USER:-minioadmin}
      MINIO_ROOT_PASSWORD: ${MINIO_ROOT_PASSWORD:-minioadmin}
    ports:
      - "9000:9000"
      - "9001:9001"
    volumes:
      - minio_data:/data
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "mc", "ready", "local"]
      interval: 10s
      timeout: 5s
      retries: 3

  app:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: cloudvault-app
    ports:
      - "5000:5000"
    environment:
      - PORT=5000
      - NODE_ENV=production
      - MONGODB_URI=${MONGODB_URI}
      - AWS_REGION=${AWS_REGION:-ap-south-1}
      - S3_BUCKET_PRIMARY=${S3_BUCKET_PRIMARY}
      - AWS_ACCESS_KEY_ID=${AWS_ACCESS_KEY_ID}
      - AWS_SECRET_ACCESS_KEY=${AWS_SECRET_ACCESS_KEY}
      - MINIO_ENDPOINT=minio
      - MINIO_PORT=9000
      - MINIO_USE_SSL=false
      - MINIO_ROOT_USER=${MINIO_ROOT_USER:-minioadmin}
      - MINIO_ROOT_PASSWORD=${MINIO_ROOT_PASSWORD:-minioadmin}
      - MINIO_BUCKET_BACKUP=${MINIO_BUCKET_BACKUP:-cloudvault-backup}
      - JWT_SECRET=${JWT_SECRET}
      - JWT_EXPIRES_IN=${JWT_EXPIRES_IN:-24h}
    depends_on:
      minio:
        condition: service_healthy
    restart: unless-stopped

volumes:
  minio_data:
```

### Step 2: Build & Start Stack
```bash
docker compose up -d --build
```

### Step 3: View Container Logs
```bash
docker compose logs -f app
```

---

## 5. Target 3: AWS EC2 Production Deployment

This section provides a production-grade deployment on AWS EC2 with Nginx reverse proxy, TLS, Systemd service daemon, and IAM security.

### Architecture Topology
```
User Browser (HTTPS 443)
       │
       ▼
 [Nginx Reverse Proxy]
       │
       ├─► /api/*       ──► [Node.js Express Server :5000]
       │                         │
       │                         ├─► AWS S3 Bucket (via IAM Role / IMDSv2)
       │                         ├─► MongoDB Atlas (TLS 27017)
       │                         └─► MinIO Container (:9000)
       │
       └─► /* (Static)  ──► [client/dist/ SPA Files]
```

### 5.1 EC2 Instance Provisioning
1. **AMI:** Ubuntu Server 22.04 LTS (HVM), SSD Volume Type.
2. **Instance Type:** `t3.medium` (2 vCPU, 4 GiB Memory) or `t3.small` (minimum).
3. **Storage:** 30 GB EBS gp3 volume.
4. **Security Group Inbound Rules:**
   - SSH (Port 22): My IP only.
   - HTTP (Port 80): 0.0.0.0/0.
   - HTTPS (Port 443): 0.0.0.0/0.
   - (Optional) MinIO Console (Port 9001): Admin VPN/IP only.

### 5.2 IAM Role for EC2 (Least Privilege S3 Access)
Create an IAM Role `CloudVault-EC2-S3-Role` and attach it to your EC2 instance. Attach the following inline policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CloudVaultS3BucketOperations",
      "Effect": "Allow",
      "Action": [
        "s3:ListBucket",
        "s3:GetBucketLocation"
      ],
      "Resource": "arn:aws:s3:::cloudvault-primary-unique"
    },
    {
      "Sid": "CloudVaultS3ObjectOperations",
      "Effect": "Allow",
      "Action": [
        "s3:PutObject",
        "s3:GetObject",
        "s3:DeleteObject",
        "s3:HeadObject",
        "s3:PutObjectTagging"
      ],
      "Resource": "arn:aws:s3:::cloudvault-primary-unique/*"
    }
  ]
}
```

### 5.3 Automated Provisioning via User Data Script
When launching the EC2 instance, paste the contents of `scripts/deploy/ec2-userdata.sh` into the **User Data** field, or run the commands manually:

```bash
#!/bin/bash
set -e

# 1. Update OS and install dependencies
sudo apt-get update -y
sudo apt-get upgrade -y
sudo apt-get install -y curl git nginx ufw ca-certificates

# 2. Install Node.js 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs

# 3. Install Docker & Docker Compose
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update -y
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker ubuntu

# 4. Start MinIO Docker Container
sudo docker run -d \
  --name cloudvault-minio \
  --restart always \
  -p 127.0.0.1:9000:9000 \
  -p 127.0.0.1:9001:9001 \
  -e MINIO_ROOT_USER=minioprodadmin \
  -e MINIO_ROOT_PASSWORD=SuperStrongMinioPassword2026! \
  -v /opt/minio-data:/data \
  minio/minio server /data --console-address ":9001"
```

### 5.4 Application Deployment & Build
```bash
# Clone repository into /opt/cloudvault
sudo git clone https://github.com/your-username/Multi-Cloud-Storage-Failover-Simulator.git /opt/cloudvault
sudo chown -R ubuntu:ubuntu /opt/cloudvault
cd /opt/cloudvault

# Create production .env file
cp .env.example .env
nano .env  # Fill in production credentials

# Install dependencies and build client SPA
npm ci --omit=dev
cd client
npm ci
npm run build
cd ..
```

### 5.5 Systemd Service Configuration
Create `/etc/systemd/system/cloudvault.service`:

```ini
[Unit]
Description=CloudVault Multi-Cloud Failover Storage Backend
Documentation=https://github.com/your-username/Multi-Cloud-Storage-Failover-Simulator
After=network.target docker.service
Wants=docker.service

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/opt/cloudvault
EnvironmentFile=/opt/cloudvault/.env
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=5s
StandardOutput=journal
StandardError=journal
LimitNOFILE=65536

# Security sandbox
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
```

Enable and start the service:
```bash
sudo systemctl daemon-reload
sudo systemctl enable cloudvault
sudo systemctl start cloudvault
sudo systemctl status cloudvault
```

### 5.6 Nginx Reverse Proxy Configuration
Copy the configuration from `docs/deployment/nginx.conf` to `/etc/nginx/sites-available/cloudvault`:

```nginx
server {
    listen 80;
    server_name cloudvault.yourdomain.com;

    # Redirect all HTTP traffic to HTTPS (Certbot will configure SSL)
    client_max_body_size 15M;

    # Gzip Compression
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript;

    # Static Frontend SPA
    location / {
        root /opt/cloudvault/client/dist;
        index index.html index.htm;
        try_files $uri $uri/ /index.html;
    }

    # API Proxy to Express
    location /api/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        
        # Streaming and upload timeouts
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
        proxy_buffering off;
    }
}
```

Enable the site and test configuration:
```bash
sudo ln -s /etc/nginx/sites-available/cloudvault /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### 5.7 SSL Setup with Let's Encrypt Certbot
```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d cloudvault.yourdomain.com --non-interactive --agree-tos -m admin@yourdomain.com
```

---

## 6. Post-Deployment Verification & Smoke Tests

Run the following checks from the server or remote terminal:

### 1. Healthcheck Smoke Test
```bash
curl -s http://localhost:5000/api/health | jq .
```
Expected output:
```json
{
  "status": "HEALTHY",
  "storage": {
    "primary": { "provider": "AWS S3", "status": "HEALTHY" },
    "secondary": { "provider": "MinIO", "status": "HEALTHY" }
  },
  "database": { "status": "CONNECTED" }
}
```

### 2. Live Telemetry Verification
```bash
curl -s http://localhost:5000/api/metrics | jq .
```

### 3. Log Stream Verification
```bash
journalctl -u cloudvault -f -n 50
```

---

## 7. Disaster Recovery & Troubleshooting

| Symptom | Probable Cause | Corrective Action |
| :--- | :--- | :--- |
| **`AWS S3 UNHEALTHY (AccessDenied)`** | Invalid IAM role or expired access keys. | Verify EC2 IAM Role attachment using `curl http://169.254.169.254/latest/meta-data/iam/info`. |
| **`MinIO UNHEALTHY (ECONNREFUSED)`** | MinIO Docker container crashed or stopped. | Run `docker ps` and check container logs with `docker logs cloudvault-minio`. |
| **`Database DISCONNECTED`** | IP whitelist restriction in MongoDB Atlas. | Add the EC2 Elastic IP address to the MongoDB Atlas Network Access whitelist. |
| **Uploads fail with `413 Payload Too Large`** | Nginx `client_max_body_size` default (1M). | Increase `client_max_body_size 15M;` in Nginx configuration and reload. |
| **Downloads truncated or broken** | Nginx proxy buffering active on large streams. | Ensure `proxy_buffering off;` is set in the Nginx `/api/` location block. |
