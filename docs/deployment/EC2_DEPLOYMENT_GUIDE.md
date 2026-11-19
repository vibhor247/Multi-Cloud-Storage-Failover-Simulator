# CloudVault: AWS EC2 Production Deployment Guide

## 1. System Architecture

```
                          Internet
                             │
                             ▼
                    [ AWS Route 53 / DNS ]
                             │
                             ▼
                    [ AWS Elastic IP (EIP) ]
                             │
                             ▼
            [ AWS EC2 Security Group (Firewall) ]
            ├─ Port 22 (SSH)       ── Restricted to Admin IP/32
            ├─ Port 80 (HTTP)      ── Open to World (0.0.0.0/0)
            └─ Port 443 (HTTPS)    ── Open to World (0.0.0.0/0)
                             │
                             ▼
                 [ AWS EC2 (Ubuntu 24.04) ]
                 ┌────────────────────────────────────────────────────────┐
                 │ Nginx Reverse Proxy (SSL / TLS Termination)            │
                 │ ├─ HTTP -> HTTPS 301 Redirect                          │
                 │ ├─ Rate Limiting (10 req/s on /api/auth)               │
                 │ └─ Gzip Compression & Static Asset Caching             │
                 └──────────────────────────┬─────────────────────────────┘
                                            │ Reverse Proxy to 127.0.0.1:5000
                                            ▼
                    ┌─────────────────────────────────────────────────┐
                    │ Docker Bridge Network (cloudvault-network)       │
                    │                                                 │
                    │  [ cloudvault-app:5000 ]                        │
                    │   ├─ Express REST API                           │
                    │   ├─ Static React SPA                           │
                    │   └─ AWS SDK v3 (IMDSv2 IAM Credentials)        │
                    │                 │                               │
                    │                 ▼ (Failover / Replicate)        │
                    │  [ cloudvault-minio:9000 ]                      │
                    │   └─ Local S3-Compatible Secondary Volume       │
                    └───────────┬─────────────────────────────────────┘
                                │
                 Outbound TLS   │   Outbound TLS
               ┌────────────────┴────────────────┐
               ▼                                 ▼
      [ AWS S3 Bucket ]               [ MongoDB Atlas Cluster ]
      (Primary Object Store)          (Metadata & Tenant DB)
      Auth: EC2 IAM Role              Auth: SCRAM-SHA-256 + IP Whitelist
```

---

## 2. Infrastructure Specifications (AWS Free-Tier)

| Resource | Specification | Free-Tier Budget / Rationale |
| :--- | :--- | :--- |
| **Instance Type** | `t2.micro` or `t3.micro` | 750 hours/month free (1 vCPU, 1 GB RAM) |
| **AMI** | Ubuntu Server 24.04 LTS (HVM) | Long-term support, standard kernel |
| **Storage** | 20 GB General Purpose SSD (gp3) | Free tier covers up to 30 GB EBS |
| **Memory Buffer** | 2 GB Swapfile (`/swapfile`) | Prevents OOM kills during Docker builds |
| **Public IP** | Elastic IP (EIP) | Static public IP address; avoids IP churn |
| **IAM Profile** | `CloudVault-EC2-S3-Role` | Eliminates hardcoded AWS secrets |

---

## 3. Security Group Rules (Least Privilege)

### Inbound Rules (Ingress)
| Type | Port Range | Protocol | Source | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **SSH** | 22 | TCP | `<Admin-IP>/32` | Remote administration (NEVER open to `0.0.0.0/0`) |
| **HTTP** | 80 | TCP | `0.0.0.0/0` | ACME challenge for Certbot & 301 redirect to HTTPS |
| **HTTPS** | 443 | TCP | `0.0.0.0/0` | Encrypted public client traffic |

*Internal ports `5000` (Node.js), `9000` (MinIO API), and `9001` (MinIO Console) are NOT opened in the Security Group. They remain bound strictly to the private Docker bridge network and `127.0.0.1`.*

### Outbound Rules (Egress)
| Type | Port Range | Protocol | Destination | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **All Traffic** | All | All | `0.0.0.0/0` | Outbound TLS connections to AWS S3, MongoDB Atlas, and package mirrors |

---

## 4. IAM Role vs. Hardcoded Access Keys

### The Problem with Access Keys in `.env`
1. Storing `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` in files introduces credential leakage risk via Git commits, backup snapshots, or container escape vulnerabilities.
2. Long-lived access keys do not automatically rotate and require administrative overhead to cycle.

### The Production Solution: EC2 IAM Instance Profile
1. Create an IAM Role named `CloudVault-EC2-S3-Role` with trust relationship to `ec2.amazonaws.com`.
2. Attach the least-privilege policy defined in `docs/deployment/iam-s3-policy.json`.
3. Attach the Role to the EC2 instance via the AWS Console or CLI:
   ```bash
   aws ec2 associate-iam-instance-profile \
     --instance-id i-0123456789abcdef0 \
     --iam-instance-profile Name=CloudVault-EC2-S3-Role
   ```
4. Enforce **IMDSv2** (Instance Metadata Service v2) on the instance to prevent SSRF credential theft:
   ```bash
   aws ec2 modify-instance-metadata-options \
     --instance-id i-0123456789abcdef0 \
     --http-tokens required \
     --http-endpoint enabled
   ```
5. **Zero-Secret SDK Integration:** In `src/config/storage.js`, the AWS SDK v3 client automatically queries IMDSv2 for short-lived, auto-rotating STS session tokens when `AWS_ACCESS_KEY_ID` is omitted.

---

## 5. MongoDB Atlas Network Lockdown

1. In the MongoDB Atlas Console, navigate to **Security** $\rightarrow$ **Network Access**.
2. Avoid using `0.0.0.0/0` (Allow Access from Anywhere) in production.
3. Click **Add IP Address** and enter the **Elastic IP** of the EC2 instance:
   ```
   <EC2_ELASTIC_IP>/32  (Comment: "CloudVault Production EC2")
   ```
4. This ensures that even if database credentials were intercepted, the cluster refuses all connections originating outside the authorized EC2 instance.

---

## 6. Deployment Walkthrough

### Step 1: Launch EC2 Instance with User Data
Paste the contents of `scripts/deploy/ec2-userdata.sh` into the **User data** field under **Advanced Details** when launching the instance. The script will automatically:
- Install Docker Engine, Docker Compose, Nginx, Certbot, and UFW firewall.
- Configure a 2GB swap partition for memory stability.
- Establish a systemd service (`cloudvault.service`) to ensure containers automatically start on boot.

### Step 2: Clone Repository & Configure Environment
SSH into the instance:
```bash
ssh -i /path/to/key.pem ubuntu@<EC2_ELASTIC_IP>
cd /opt/cloudvault
git clone <REPO_URL> .
```

Create production `.env` (note: AWS credentials omitted due to IAM Role):
```ini
PORT=5000
NODE_ENV=production
MONGO_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/cloudvault?retryWrites=true&w=majority
JWT_SECRET=<strong-random-32-byte-secret>
AWS_REGION=ap-south-1
S3_BUCKET_PRIMARY=cloudvault-primary-unique
MINIO_ACCESS_KEY=<strong-minio-key>
MINIO_SECRET_KEY=<strong-minio-secret>
MINIO_BUCKET_SECONDARY=cloudvault-backup
```

### Step 3: Configure Domain & Obtain Let's Encrypt SSL
Point your domain's DNS `A Record` to `<EC2_ELASTIC_IP>`.

Install Nginx site configuration:
```bash
sudo cp /opt/cloudvault/docs/deployment/nginx.conf /etc/nginx/sites-available/cloudvault
# Edit your-domain.com in the file
sudo nano /etc/nginx/sites-available/cloudvault
sudo ln -s /etc/nginx/sites-available/cloudvault /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

Obtain SSL certificate via Certbot:
```bash
sudo certbot --nginx -d your-domain.com
```

### Step 4: Start the CloudVault Service
```bash
sudo systemctl start cloudvault.service
sudo systemctl status cloudvault.service
```

---

## 7. Viva Defense Questions & Answers

### Q1: Why did you place Nginx in front of Node.js instead of exposing Express directly on port 80/443?
> **Answer:**
> Express is an application server, not an edge web server. Putting Nginx in front provides four critical production benefits:
> 1. **Security & Privilege Separation:** Listening on ports 80 and 443 requires root privileges. Using Nginx allows Node.js to run as an unprivileged user on port 5000.
> 2. **SSL/TLS Offloading:** Nginx terminates TLS in optimized C code, freeing the single-threaded Node.js event loop from heavy cryptographic handshakes.
> 3. **Rate Limiting & DDoS Mitigation:** Nginx throttles abusive requests before they consume application memory or trigger database queries.
> 4. **Static File Performance:** Nginx uses the Linux `sendfile()` kernel system call for serving assets with gzip compression.

### Q2: Why is IMDSv2 important on EC2?
> **Answer:**
> IMDSv1 allowed credential retrieval via a simple `HTTP GET` request without headers. If an application had a Server-Side Request Forgery (SSRF) vulnerability, an attacker could fetch temporary credentials from `http://169.254.169.254/latest/meta-data/`.
> IMDSv2 enforces session-oriented requests using a `PUT` request with a mandatory `X-aws-ec2-metadata-token-ttl-seconds` header, completely mitigating SSRF-based credential exfiltration.

### Q3: Why is swap space required on a `t2.micro` or `t3.micro` instance?
> **Answer:**
> Free-tier instances have only 1 GB of physical RAM. Running Docker builds (compiling React with Vite and Rollup) alongside MinIO and Node.js can cause transient memory spikes exceeding 1 GB. Without swap space, the Linux Out-Of-Memory (OOM) killer would terminate the Node process or Docker daemon. Configuring a 2GB swap partition buffers these spikes and guarantees 100% uptime.

