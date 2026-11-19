# CloudVault — Multi-Cloud Storage Failover Simulator

[![Node.js](https://img.shields.io/badge/Node.js-v22.x_LTS-green.svg)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-v5.3.0-lightgrey.svg)](https://expressjs.com/)
[![React](https://img.shields.io/badge/React-v18.3.1-blue.svg)](https://react.dev/)
[![AWS S3](https://img.shields.io/badge/AWS-S3_Primary-orange.svg)](https://aws.amazon.com/s3/)
[![MinIO](https://img.shields.io/badge/MinIO-S3_Compatible_Secondary-red.svg)](https://min.io/)
[![MongoDB Atlas](https://img.shields.io/badge/MongoDB-Atlas_v9-green.svg)](https://www.mongodb.com/atlas)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED.svg)](https://www.docker.com/)
[![k6 Tests](https://img.shields.io/badge/k6_Stress_Tests-100%25_Pass-brightgreen.svg)](https://k6.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**CloudVault** is an enterprise-grade, high-availability multi-cloud object storage system designed to eliminate cloud vendor lock-in and single-point-of-failure vulnerabilities. By pairing **Amazon Web Services (AWS) S3** as primary storage with a local or on-premises **MinIO (S3-compatible)** secondary cluster and **MongoDB Atlas** for distributed metadata, CloudVault guarantees continuous read/write availability, zero data loss, automatic failover, and self-healing cryptographic reconciliation.

---

## 🚀 Key Features

- **Active-Passive Dual Replication:** Every upload to AWS S3 automatically replicates asynchronously to MinIO with SHA-256 integrity validation.
- **Sub-Second Upload Failover:** When AWS S3 experiences downtime or network partitions, upload traffic dynamically routes to MinIO with zero client disruption.
- **Transparent Download Fallback:** File retrieval automatically fails over to the secondary provider if the primary provider is unreachable.
- **Self-Healing Bidirectional Reconciliation:** Background schedulers detect desynchronized replicas in both directions (`S3_TO_MINIO` and `MINIO_TO_S3`) and restore missing copies using two-tier cryptographic SHA-256 verification.
- **Chaos Engineering Engine:** In-memory, non-destructive fault injection simulator allows evaluating system behavior during S3 outages, MinIO outages, or complete storage blackouts without altering credentials or tearing down containers.
- **Real-Time Telemetry & Observability:** In-memory metrics engine tracking latency, throughput, failovers, recoveries, storage distribution, and a circular event buffer.
- **Full-Stack Dashboard:** Modern, reactive React 18 + TailwindCSS single-page application featuring real-time health badges, chaos controls, upload/download cards, and storage analytics.
- **Production-Ready Security:** JWT authentication, Role-Based Access Control (RBAC), bcrypt password hashing, IMDSv2 cloud support, and non-root Docker containerization.

---

## 🏛️ System Architecture

```mermaid
graph TD
    User["Client / Browser (React 18 SPA)"]
    Nginx["Reverse Proxy / API Gateway (Nginx)"]
    API["Express 5.3.0 Application Server"]
    MetaDB[("MongoDB Atlas (Metadata & Replica State)")]
    Primary[("Primary: AWS S3 (ap-south-1)")]
    Secondary[("Secondary: MinIO Storage Engine")]

    User -->|HTTPS :443| Nginx
    Nginx -->|Proxy :5000| API
    
    API <-->|Mongoose ODM / TLS| MetaDB
    
    subgraph Storage Layer
        API -->|1. Primary PutObject / GetObject| Primary
        API -.->|2. Async Replication / Failover| Secondary
    end

    subgraph Autonomous Background Engine
        Recon["Self-Healing Reconciliation Engine"]
        Chaos["Chaos Simulation Controller"]
        Telemetry["Telemetry & Metrics Engine"]
        
        Recon <-->|Find Out-of-Sync Replicas| MetaDB
        Recon <-->|Cryptographic Re-sync| Primary
        Recon <-->|Cryptographic Re-sync| Secondary
        Chaos -.->|Inject Faults| API
        Telemetry <-->|Live Aggregates| MetaDB
    end
```

---

## 📊 Performance & Stress Test Benchmark

CloudVault has been validated with Grafana **k6** across 3 testing tiers against live AWS S3 and Docker MinIO:

| Test Tier | Concurrency | Requests Executed | Throughput | Avg Latency | Error Rate |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Tier 1: Baseline** | 5 VUs | 140 | 9.65 req/s | 43.41 ms | **0.00%** |
| **Tier 2: Moderate Load** | 20 VUs | 1,503 | 76.94 req/s | 102.92 ms | **0.00%** |
| **Tier 3: Stress + Outage** | 25 VUs | 1,383 | 64.99 req/s | 281.63 ms | **0.00%** |
| **Combined Benchmark** | — | **3,026** | — | — | **0.00% Failures** |

---

## ⚡ Quick Start

### Prerequisites
- Node.js v20.x or v22.x LTS
- Docker Desktop or Docker Engine
- MongoDB Atlas cluster connection string
- AWS S3 bucket and IAM credentials

### Method 1: Local Development (Bare-Metal + Docker MinIO)

1. **Clone the repository:**
   ```bash
   git clone https://github.com/your-username/Multi-Cloud-Storage-Failover-Simulator.git
   cd Multi-Cloud-Storage-Failover-Simulator
   ```

2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   # Edit .env and supply your MongoDB URI and AWS credentials
   ```

3. **Start MinIO storage engine:**
   ```bash
   docker run -d \
     --name cloudvault-minio \
     -p 9000:9000 -p 9001:9001 \
     -e MINIO_ROOT_USER=minioadmin \
     -e MINIO_ROOT_PASSWORD=minioadmin \
     -v cloudvault-minio-data:/data \
     minio/minio server /data --console-address ":9001"
   ```

4. **Install dependencies and build frontend:**
   ```bash
   npm install
   cd client && npm install && npm run build && cd ..
   ```

5. **Seed the initial admin account:**
   ```bash
   node src/scripts/promoteAdmin.js
   ```

6. **Start the server:**
   ```bash
   npm start
   ```
   Open `http://localhost:5000` in your browser.

---

### Method 2: Full-Stack Docker Compose

Run the entire system (MinIO + Node Backend + Compiled React Frontend) with a single command:

```bash
docker compose up -d --build
```
Access the application at `http://localhost:5000` and the MinIO Web Console at `http://localhost:9001`.

---

## 🔌 API Reference Summary

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register new user account |
| `POST` | `/api/auth/login` | Public | Authenticate user & issue JWT |
| `GET` | `/api/auth/me` | User | Get authenticated profile |
| `POST` | `/api/files/upload` | User | Upload file with auto-replication/failover |
| `GET` | `/api/files` | User | List user's files with pagination & replica status |
| `GET` | `/api/files/:id` | User | Get metadata of a single file |
| `GET` | `/api/files/:id/download` | User | Stream file download with fallback |
| `DELETE` | `/api/files/:id` | User | Delete file from both storage providers |
| `GET` | `/api/files/stats` | User | Get aggregated file storage statistics |
| `GET` | `/api/health` | Public | Comprehensive health check of all providers |
| `GET` | `/api/metrics` | Public | Real-time system telemetry and latency stats |
| `GET` | `/api/metrics/events` | Public | Circular event log buffer (recent 50 events) |
| `POST` | `/api/reconcile` | Admin | Trigger bidirectional replica reconciliation |
| `GET` | `/api/simulation/state` | Admin | Get current chaos simulation status |
| `POST` | `/api/simulation/s3-outage` | Admin | Inject simulated AWS S3 outage |
| `POST` | `/api/simulation/minio-outage` | Admin | Inject simulated MinIO outage |
| `POST` | `/api/simulation/both-outage` | Admin | Inject total storage blackout |
| `POST` | `/api/simulation/reset` | Admin | Clear all simulated failures |

For complete payload schemas, response structures, and curl examples, see [docs/API_DOCUMENTATION.md](file:///c:/Users/vibho/OneDrive/Desktop/Multi-Cloud-Storage-Failover-Simulator/docs/API_DOCUMENTATION.md).

---

## 🎓 Viva Voce & Demonstration Guide

CloudVault was engineered with academic rigor for final-year engineering defense and viva voce examination:
- **5-Minute Live Demonstration Script:** See [docs/FAILOVER_DEMONSTRATION.md](file:///c:/Users/vibho/OneDrive/Desktop/Multi-Cloud-Storage-Failover-Simulator/docs/FAILOVER_DEMONSTRATION.md) for step-by-step presentation actions.
- **Viva Defense Handbook (35+ Q&A):** See [docs/VIVA_QUESTIONS.md](file:///c:/Users/vibho/OneDrive/Desktop/Multi-Cloud-Storage-Failover-Simulator/docs/VIVA_QUESTIONS.md) covering CAP theorem, split-brain avoidance, ETag vs SHA-256 trade-offs, and live code modification scenarios.
- **Academic Project Report:** See [docs/PROJECT_REPORT.md](file:///c:/Users/vibho/OneDrive/Desktop/Multi-Cloud-Storage-Failover-Simulator/docs/PROJECT_REPORT.md) for the 17-chapter university engineering submission.

---

## 📁 Project Directory Structure

```text
Multi-Cloud-Storage-Failover-Simulator/
├── client/                     # React 18 + Vite Frontend Application
│   ├── src/
│   │   ├── api/client.js       # Axios API client wrapper
│   │   ├── components/         # Modular UI components (Health, Upload, Chaos, Stats)
│   │   ├── App.jsx             # Root layout and reactive event orchestrator
│   │   └── main.jsx            # Application entrypoint
│   ├── dist/                   # Production-compiled bundle
│   └── vite.config.js          # Vite build configuration
├── docs/                       # Technical & Academic Documentation
│   ├── ARCHITECTURE.md         # System design, data flow & database schema
│   ├── API_DOCUMENTATION.md    # REST API endpoints & payload specifications
│   ├── DEPLOYMENT_GUIDE.md     # Production deployment manual (Local, Docker, EC2)
│   ├── FAILOVER_DEMONSTRATION.md # 5-minute evaluator live demonstration script
│   ├── PROJECT_REPORT.md       # Complete 17-chapter academic project report
│   ├── TESTING_REPORT.md       # Test matrix & k6 benchmark results
│   ├── VIVA_QUESTIONS.md       # 35+ Viva voce questions and defense answers
│   └── deployment/             # Nginx, Systemd, IAM, & CloudWatch configs
├── load-tests/                 # Grafana k6 Load & Stress Testing Suite
│   ├── tier1-baseline.js       # 5 VU baseline benchmark
│   ├── tier2-moderate.js       # 20 VU moderate load test
│   ├── tier3-stress-failover.js# 25 VU stress test with chaos injection
│   └── run-all-tests.sh        # Automated test execution harness
├── src/                        # Node.js Express Backend
│   ├── config/                 # Storage, Database, & Logger configurations
│   ├── middleware/             # JWT auth & Admin role verification
│   ├── models/                 # Mongoose schemas (User, ObjectMeta)
│   ├── routes/                 # Express API routes
│   ├── scripts/                # Database seeding & administrative scripts
│   ├── services/               # Core business logic
│   │   ├── metricsService.js   # In-memory telemetry engine
│   │   └── storage/            # Failover, Reconciliation & Chaos services
│   └── server.js               # Application bootstrap & lifecycle management
├── docker-compose.yml          # Container orchestration specification
├── Dockerfile                  # Multi-stage production container build
├── package.json                # Backend dependencies and scripts
└── README.md                   # Project overview & documentation
```

---

## 📄 License
This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
