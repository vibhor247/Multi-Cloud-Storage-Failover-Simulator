# UPES, Dehradun
## School of Computer Science
### Cloud Architecture Project — Project Report

---

# CloudVault: Multi-Cloud Storage Failover Simulator
### A dual-store object storage service with automatic failover between AWS S3 and MinIO

---

### Detail Information

| Field | Details |
| :--- | :--- |
| **Student Name** | Vibhor Nautiyal |
| **SAP ID** | 500124208 |
| **Programme** | B.Tech Computer Science and Engineering |
| **Specialization** | Cloud Computing (CCVT) |
| **Batch** | B4 CCVT |
| **University** | UPES, Dehradun |
| **Subject** | Cloud Architecture Project |
| **Faculty** | Shashwat Shukla |
| **Date of Submission** | 24 November 2026 |

---

## 1. Abstract and Introduction

### Abstract
This project builds **CloudVault**, an enterprise-grade multi-cloud object storage gateway that maintains uninterrupted read and write availability during cloud service outages. Every uploaded file is written to two independent storage environments: **Amazon Web Services (AWS) S3** (`ap-south-1` region) as the primary store and a containerized **MinIO** instance as an S3-compatible secondary store. A **Node.js** and **Express 5** REST API secured with JSON Web Token (JWT) authentication and Role-Based Access Control (RBAC) orchestrates client requests. **MongoDB Atlas** serves as the authoritative metadata catalog, maintaining cryptographic SHA-256 checksums and real-time synchronization flags (`isPrimaryReplicated`, `isSecondaryReplicated`) for every object.

When the primary storage provider experiences an outage, write operations fail over transparently to MinIO within milliseconds, and download requests fall back seamlessly to MinIO with zero client-side disruption. An autonomous, bidirectional background reconciliation engine continuously inspects the catalog, repairs missing replicas in both directions (`S3_TO_MINIO` and `MINIO_TO_S3`), and validates target data integrity using cryptographic SHA-256 metadata verification. A reactive **React 18** dashboard provides administrative chaos simulation controls, live health badges, and real-time storage telemetry. The system is individual project **P78, "Multi-Cloud Storage Failover Simulator"**, for the Cloud Architecture Project course. This report documents the full architectural design, mathematical foundations, implementation details, chaos engineering experiments, and empirical k6 load test results (3,026 requests executed with a 0.00% failure rate).

### Introduction
Modern cloud-native applications overwhelmingly rely on public cloud object storage for documents, user media, backups, and data lakes. However, even top-tier Cloud Service Providers (CSPs) experience unexpected regional outages, DNS routing failures, control plane software bugs, and fiber cuts. When a single-provider storage layer fails, client file uploads and downloads halt entirely, precipitating widespread business downtime. Manual disaster recovery and cross-cloud synchronization are complex, error-prone, and slow.

The primary objective of this project is to implement and validate an autonomous multi-cloud storage gateway featuring:
1. **Active-Passive Dual-Store Replication:** Uploading files to AWS S3 with immediate asynchronous replication to MinIO.
2. **Sub-Second Write Failover:** Dynamically redirecting write traffic to MinIO upon primary provider degradation.
3. **Streamed Read Fallback:** Piping file byte streams from AWS S3, instantly falling back to MinIO if S3 fails or times out.
4. **Self-Healing Bidirectional Reconciliation:** Repairing desynchronized replicas in both directions using rigorous SHA-256 cryptographic verification.
5. **In-Memory Chaos Engineering:** Enabling deterministic fault injection to evaluate system resilience without modifying cloud credentials or tearing down containers.

MinIO was selected as the secondary environment because it is 100% S3-compatible, open-source, and containerized via Docker. This enables realistic hybrid/multi-cloud fault tolerance testing between a hyperscale public cloud (AWS) and a local or private-cloud data center at zero additional infrastructure licensing cost.

---

## 2. Problem Statement and Objectives

### 2.1 Problem Statement
A storage architecture that depends exclusively on a single cloud service provider is vulnerable to four critical failure modes:
1. **Single Point of Failure (SPOF) Outage:** If the sole storage provider experiences downtime, all upload and download operations fail, rendering the dependent application unavailable.
2. **High Latency and Request Blocking:** Degraded network routes or throttling on the primary provider cause slow responses and client timeouts without an automatic fallback mechanism.
3. **Silent Replica Desynchronization:** If an upload reaches one store but fails on the other, the two environments drift out of sync with no reliable mechanism to detect which copy is intact and authoritative.
4. **Superficial Integrity Checks:** Naive synchronization tools rely on file sizes or provider-generated HTTP ETags. For multi-part uploads, AWS S3 ETags are MD5 concatenations of constituent parts rather than whole-file checksums, leading to false-positive verification and undetected data corruption.

### 2.2 Objectives
1. Store every uploaded object in two independent storage environments (AWS S3 and MinIO) and track the synchronization state of both replicas in MongoDB Atlas.
2. Provide transparent, streaming download fallback from the secondary store whenever the primary store fails or times out.
3. Deliver a secure, authenticated REST API supporting user registration, login, multipart file uploads, paginated file listings, streaming downloads, multi-cloud deletions, storage statistics, and telemetry.
4. Implement Role-Based Access Control (RBAC) ensuring standard users can manage only their own files, while administrators can trigger reconciliation and chaos simulations.
5. Engineer an idempotent, bidirectional reconciliation engine operating on a background timer (with race condition prevention) to restore missing replicas in both directions.
6. Build an interactive React 18 single-page dashboard featuring real-time health badges, storage analytics, and administrative chaos simulation switches.
7. Conduct extensive load testing under baseline, moderate, and chaos failure conditions using Grafana k6 to validate throughput, response latencies, and zero-error failover.

---

## 3. Technologies Used

Table 1 summarizes all technologies utilized across the system, detailing their architectural role and verified status.

**Table 1: Technologies and their purpose**

| Technology | Purpose in this project | Status |
| :--- | :--- | :--- |
| **Node.js (v22 LTS) & Express 5 (ES Modules)** | High-throughput asynchronous runtime and web framework for REST API routing, streaming file pipelines, and error handling. | **In use & verified** |
| **MongoDB Atlas & Mongoose 9** | Cloud-hosted distributed NoSQL database storing user profiles and object metadata with compound indexing. | **In use & verified** |
| **JWT (JSON Web Token) & bcryptjs** | Stateless HMAC-SHA256 authentication and secure password hashing (work factor 12). | **In use & verified** |
| **AWS S3 (`ap-south-1` Mumbai)** | Primary hyperscaler object storage tier, accessed via official `@aws-sdk/client-s3`. | **In use & verified** |
| **MinIO (S3-Compatible in Docker)** | Secondary storage tier running in container `cloudvault-minio` on port 9000 (API) and 9001 (Web Console). | **In use & verified** |
| **Docker & Docker Compose** | Containerized MinIO secondary storage engine and multi-stage containerized build for the Express application. | **In use & verified** |
| **React 18, Vite 6 & TailwindCSS** | Single-Page Application (SPA) dashboard providing live health indicators, chaos injection switches, and storage analytics. | **In use & verified** |
| **Grafana k6 (v0.54)** | Multi-tier stress and load testing harness simulating concurrent virtual users across nominal and outage phases. | **In use & verified** |
| **AWS EC2 (Ubuntu 22.04 LTS)** | Cloud hosting architecture for production deployment with Nginx reverse proxy, Systemd daemon, and IMDSv2. | **Deployment scripts & guide verified** |
| **AWS CloudWatch** | Production logging and system metrics integration templates (`amazon-cloudwatch-agent.json`). | **Configuration verified** |

**Architectural Rationale:** Node.js delivers non-blocking, asynchronous I/O ideal for streaming large binary files directly between cloud endpoints without buffering them entirely into server memory. MinIO provides 100% wire-level S3 API compatibility, allowing the gateway to reuse standardized S3 commands (`PutObject`, `GetObject`, `HeadObject`, `DeleteObject`) across heterogeneous environments. MongoDB Atlas stores lightweight JSON metadata documents and provides resilient replica-set failover with sub-millisecond query execution.

---

## 4. System Architecture and Working

### 4.1 Architecture Overview
The client interacts with a unified Express REST API gateway. The API validates the client's JWT token, calculates cryptographic SHA-256 digests, coordinates dual writes to AWS S3 and MinIO, and records replica states in MongoDB Atlas. For file downloads, the API attempts streaming retrieval from AWS S3, automatically falling back to MinIO upon primary failure. An autonomous background scheduler continuously evaluates replica health and reconciles missing copies.

```
                           ┌────────────────────────────────────────┐
                           │          Client Presentation           │
                           │   React 18 SPA / Vite / TailwindCSS    │
                           └───────────────────┬────────────────────┘
                                               │ HTTPS :5000 / REST API
                                               ▼
                           ┌────────────────────────────────────────┐
                           │    Node.js / Express 5 API Gateway     │
                           │  - JWT Authentication & RBAC           │
                           │  - In-Memory Telemetry & Chaos Engine  │
                           │  - Dual-Write & Stream Pipe Controller │
                           └───────┬───────────┬────────────┬───────┘
                                   │           │            │
            ┌──────────────────────┘           │            └──────────────────────┐
            ▼                                  ▼                                   ▼
┌───────────────────────┐          ┌───────────────────────┐           ┌───────────────────────┐
│  Primary Storage Tier │          │ Secondary Storage Tier│           │ Distributed Metadata  │
│     AWS S3 Bucket     │          │     MinIO Container   │           │     MongoDB Atlas     │
│   (ap-south-1 Region) │          │  (Docker Engine :9000)│           │ (M0/M10 Replica Set)  │
└───────────────────────┘          └───────────────────────┘           └───────────────────────┘
            ▲                                  ▲                                   │
            │          Autonomous Self-Healing │                                   │
            └────────────── Reconciliation Engine ─────────────────────────────────┘
                       (Idempotent SHA-256 Target Verification)
```
*Figure 1: Complete System Architecture of CloudVault.*

### 4.2 The Main Components

**Table 2: Component responsibilities**

| Component | Responsibility |
| :--- | :--- |
| **Express REST API** | Ingests multipart uploads, enforces authentication and RBAC, calculates SHA-256 digests, pipes download streams, and handles errors. |
| **Failover Service** | Executes primary uploads to AWS S3 with metadata injection (`x-amz-meta-sha256`); falls back to MinIO if S3 fails; manages multi-cloud deletions. |
| **Reconciliation Service** | Runs on a 60-second background schedule (and manual admin trigger); performs bidirectional healing (`MINIO_TO_S3` and `S3_TO_MINIO`) with SHA-256 verification. |
| **Chaos Simulation Service** | In-memory non-destructive fault injector allowing live toggling of S3 outages, MinIO outages, or complete storage blackouts without altering credentials. |
| **Metrics Service** | In-memory telemetry engine tracking latency, throughput, failovers, recoveries, memory usage, and a 50-entry circular event buffer. |
| **AWS S3 (Primary)** | Primary cloud object store holding primary replicas in private bucket `cloudvault-primary-unique` (`ap-south-1`). |
| **MinIO (Secondary)** | Hot standby secondary store running in Docker container `cloudvault-minio` holding backup bucket `cloudvault-backup`. |
| **MongoDB Atlas** | Stores user credentials and `ObjectMeta` collection with compound indexes on ownership and replica health. |
| **React 18 Dashboard** | Single-page UI rendering real-time storage health, chaos controls, upload/download cards, and aggregated analytics. |

### 4.3 Request Flows

**Table 3: Main request flows as implemented and verified**

| No. | Flow | Detailed Execution Logic |
| :---: | :--- | :--- |
| **1** | **User Registration & Login** | User submits email and password. Passwords are encrypted via `bcryptjs` (salt 12). Login issues an HMAC-SHA256 signed JWT (24-hour expiry) carrying user ID and role claims. |
| **2** | **Upload with Dual Replication** | Upload multipart data is ingested into memory. Gateway calculates SHA-256 hash. File is uploaded to AWS S3 with `Metadata: { sha256 }`. Replicates to MinIO with identical metadata. MongoDB records `isPrimaryReplicated: true`, `isSecondaryReplicated: true`. |
| **3** | **Upload with Primary Outage (Failover)** | If S3 is unavailable or simulated down, gateway catches failure, routes directly to MinIO, and records `isPrimaryReplicated: false`, `isSecondaryReplicated: true` in MongoDB. Client receives HTTP 201 success. |
| **4** | **Normal Download** | Gateway verifies ownership, requests object stream from AWS S3 via `@aws-sdk/client-s3`'s `GetObjectCommand`, and pipes chunks directly to Express `res`. |
| **5** | **Failover Download (Fallback)** | If AWS S3 fails or is in simulated outage, the error is intercepted before response headers terminate. Gateway immediately requests object from MinIO and pipes the secondary stream to `res`. |
| **6** | **Bidirectional Reconciliation** | Schedulers or admins trigger `/api/reconcile`. Queries MongoDB for desynchronized records. Transfers missing files from healthy store to degraded store, verifies target SHA-256 metadata, and atomically updates MongoDB flags. |
| **7** | **Multi-Cloud Deletion** | Gateway purges object from AWS S3 and MinIO simultaneously, sets `isDeleted: true` and `deletedAt: Date.now()`, preventing reconciliation from resurrecting deleted files. |

### 4.4 Copy Status
Every object in MongoDB tracks replication status through two boolean flags:
- `isPrimaryReplicated`: Indicates object exists in AWS S3.
- `isSecondaryReplicated`: Indicates object exists in MinIO.

Reconciliation dynamically transitions these flags from `false` to `true` upon successful restoration.

---

## 5. Database Design and Reliability

### 5.1 Database Design
MongoDB Atlas holds two collections. Binary file bytes are never stored in the database; they reside exclusively in AWS S3 and MinIO.

**Table 4: Collections and Schemas**

| Collection | Schema Field | Type | Description |
| :--- | :--- | :--- | :--- |
| **users** | `_id` | ObjectId | MongoDB unique identifier |
| | `email` | String | Unique, lowercased, trimmed user email |
| | `password` | String | Bcrypt hash (salt 12), excluded by default (`select: false`) |
| | `role` | String | Authorization role: `'user'` or `'admin'` |
| | `isActive` | Boolean | Account status flag |
| | `createdAt` / `updatedAt` | Date | Mongoose automatic audit timestamps |
| **objects** | `_id` | ObjectId | Unique file identifier |
| | `userId` | ObjectId | Foreign key reference to `users._id` (tenant isolation) |
| | `filename` | String | Original uploaded filename (e.g., `report.pdf`) |
| | `storageKey` | String | UUIDv4-prefixed unique key (`${uuidv4()}-${filename}`) |
| | `fileSize` | Number | Exact size in bytes |
| | `contentType` | String | MIME type (e.g., `application/pdf`) |
| | `checksum` | String | Cryptographic SHA-256 hex digest of file content |
| | `isPrimaryReplicated` | Boolean | True if replica exists in AWS S3 |
| | `isSecondaryReplicated` | Boolean | True if replica exists in MinIO |
| | `primaryProvider` | String | Primary provider string (`'AWS_S3'`) |
| | `secondaryProvider` | String | Secondary provider string (`'MINIO'`) |
| | `isDeleted` | Boolean | Soft-deletion tombstone flag |
| | `deletedAt` | Date | Timestamp of deletion |
| | `createdAt` / `updatedAt` | Date | Mongoose automatic audit timestamps |

**Compound Performance Indexes:**
1. `{ userId: 1, isDeleted: 1, createdAt: -1 }`: Optimizes user file listing queries.
2. `{ isPrimaryReplicated: 1, isSecondaryReplicated: 1, isDeleted: 1 }`: Enables the reconciliation engine to locate desynchronized replicas in under 1ms without full collection scans.

### 5.2 Reliability Mechanisms

**Table 5: Reliability mechanisms and verified status**

| Mechanism | How it works in this project | Status |
| :--- | :--- | :--- |
| **Dual write** | Every upload writes to S3 and replicates to MinIO under an identical UUIDv4 storage key. | **Implemented & Verified** |
| **Copy status tracking** | MongoDB Atlas maintains real-time boolean flags (`isPrimaryReplicated`, `isSecondaryReplicated`). | **Implemented & Verified** |
| **Failover on write** | If AWS S3 fails, write routes to MinIO; MongoDB records `isPrimaryReplicated: false, isSecondaryReplicated: true`. | **Implemented & Verified** |
| **Failover on read** | If S3 fails, the gateway catches the stream error and seamlessly pipes the object from MinIO. | **Implemented & Verified** |
| **Bidirectional Reconciliation** | Restores missing files both ways (`MINIO_TO_S3` and `S3_TO_MINIO`) using cryptographic SHA-256 verification. | **Implemented & Verified** |
| **Scheduled Reconciliation** | Autonomous background timer initialized in `server.js` running every 60s with overlap lock. | **Implemented & Verified** |
| **Authentication & RBAC** | Stateless JWT tokens; admin-only middleware guards `/api/reconcile` and `/api/simulation/*`. | **Implemented & Verified** |
| **Two-Tier Checksum Verification** | Compares `x-amz-meta-sha256` header; falls back to full byte stream hashing before updating DB. | **Implemented & Verified** |
| **Chaos Simulation Switch** | In-memory fault injection engine toggling provider outages without modifying real credentials. | **Implemented & Verified** |
| **Multi-Cloud Deletion** | Deletes from S3, MinIO, and applies MongoDB tombstone to prevent resurrection during sync. | **Implemented & Verified** |

```
[Client Download Request]
           │
           ▼
[Check JWT & Ownership in MongoDB]
           │
           ▼
[Attempt AWS S3 Stream (Primary)]
     ┌─────┴─────┐
     ▼           ▼
[Success]     [Failure / Timeout / Chaos Outage]
     │                   │
     │                   ▼
     │        [Attempt MinIO Stream (Secondary Fallback)]
     │             ┌─────┴─────┐
     │             ▼           ▼
     │         [Success]    [Failure]
     │             │           │
     ▼             ▼           ▼
[Stream Object Bytes]     [Return HTTP 503]
  (Zero Client Impact)    (Total Outage Logged)
```
*Figure 2: Download request flow, fallback mechanics, and error handling.*

---

## 6. Implementation and Deployment

### 6.1 Project Structure
The repository is organized into distinct, modular subsystems:
```text
Multi-Cloud-Storage-Failover-Simulator/
├── client/                     # React 18 + Vite Frontend Application
│   ├── src/
│   │   ├── api/client.js       # Axios API client wrapper
│   │   ├── components/         # StorageStatsCard, StorageHealthCard, AdminChaosPanel, etc.
│   │   └── App.jsx             # Main dashboard layout and event orchestrator
│   └── dist/                   # Production-compiled bundle served by Express
├── docs/                       # Comprehensive Technical & Academic Documentation
│   ├── ARCHITECTURE.md         # Detailed architectural specification & sequence flows
│   ├── API_DOCUMENTATION.md    # REST API payload & response reference
│   ├── DEPLOYMENT_GUIDE.md     # Production deployment manual (Local, Docker, EC2)
│   ├── FAILOVER_DEMONSTRATION.md # 5-minute evaluator live demonstration script
│   ├── TESTING_REPORT.md       # Complete verification audit & k6 benchmark log
│   ├── VIVA_QUESTIONS.md       # 35+ Viva voce defense questions & answers
│   └── deployment/             # Nginx, Systemd, IAM, & CloudWatch configs
├── load-tests/                 # Grafana k6 Load Testing Suite
│   ├── tier1-baseline.js       # 5 VU baseline benchmark
│   ├── tier2-moderate.js       # 20 VU moderate load test
│   ├── tier3-stress-failover.js# 25 VU stress test with active chaos outage
│   └── run-all-tests.sh        # Automated test execution script
├── src/                        # Node.js Express Backend
│   ├── config/                 # Storage, Database, & Winston logger configuration
│   ├── middleware/             # JWT auth, upload limits, & Admin role verification
│   ├── models/                 # Mongoose schemas (User, ObjectMeta)
│   ├── routes/                 # Express API routes (auth, files, health, metrics, simulation)
│   ├── services/               # Core business logic (failover, reconciliation, metrics, chaos)
│   └── server.js               # Application bootstrap & lifecycle management
├── docker-compose.yml          # Container orchestration specification
└── Dockerfile                  # Multi-stage production container build
```

### 6.2 How the System Runs
- **Development Environment:** Windows 11 with WSL2 (Ubuntu 22.04 LTS), Node.js v22.x LTS, and Docker Desktop.
- **Secondary Store:** Containerized MinIO running locally in container `cloudvault-minio` (`-p 9000:9000`, `-p 9001:9001`).
- **Primary Store:** AWS S3 standard bucket `cloudvault-primary-unique` located in region `ap-south-1` (Mumbai).
- **Metadata Database:** MongoDB Atlas distributed cluster accessed via secure TLS connection string.
- **Frontend SPA:** Built using Vite (`npm run build`), producing optimized static assets in `client/dist/` served directly by the Express gateway.

### 6.3 Local Execution and AWS Usage

**Table 6: Deployment status**

| Component | Status |
| :--- | :--- |
| **Express API** | Runs locally on port 5000; containerized multi-stage Docker build verified (`cloudvault:latest`). |
| **MongoDB Atlas** | Production cloud database cluster active with replica sets and TLS encryption. |
| **Amazon S3** | Live AWS S3 bucket in `ap-south-1` utilized for primary storage. |
| **MinIO** | Docker container active on local host with persistent volume storage (`cloudvault-minio-data`). |
| **EC2 Deployment** | Fully documented in `docs/DEPLOYMENT_GUIDE.md` with automated user-data provisioning script. |
| **CloudWatch Monitoring** | Configuration templates completed (`amazon-cloudwatch-agent.json`, `cloudwatch-dashboard.json`). |

---

## 7. Testing and Results

### 7.1 Comprehensive Functional Verification
The entire multi-cloud failover, fallback, and reconciliation cycle was tested against live cloud infrastructure (AWS S3 `ap-south-1`, Docker MinIO, and MongoDB Atlas).

**Table 7: Testing status**

| Test area | What was done | Status |
| :--- | :--- | :--- |
| **Register and login** | Registered user and admin; issued JWT token; verified protected routes reject unauthenticated requests. | **Tested & Verified** |
| **Upload with dual write** | Uploaded file under nominal conditions; confirmed file exists in both S3 and MinIO; MongoDB marked both replicas `true`. | **Tested & Verified** |
| **Upload with one store down** | Injected S3 outage; uploaded file; verified S3 was bypassed, MinIO stored file, and MongoDB recorded `isPrimaryReplicated: false`. | **Tested & Verified** |
| **Normal download** | Downloaded file when both providers healthy; verified stream originated from AWS S3 with exact SHA-256 match. | **Tested & Verified** |
| **Failover download** | Downloaded file during active S3 outage; verified stream seamlessly originated from MinIO with 100% byte integrity. | **Tested & Verified** |
| **Reconciliation** | Cleared S3 outage; triggered `/api/reconcile`; verified missing S3 replica was restored and MongoDB promoted to `true`. | **Tested & Verified** |
| **List and delete** | Listed paginated files; deleted file via `DELETE /api/files/:id`; verified simultaneous deletion from S3 and MinIO with DB tombstone. | **Tested & Verified** |
| **Admin-only reconcile** | Verified normal user receives HTTP 403 Forbidden; admin user receives HTTP 200 with reconciliation metrics. | **Tested & Verified** |
| **Failure experiment** | Measured download latency across nominal, outage, and post-reconciliation phases (Table 8). | **Tested & Verified** |
| **Load testing** | Executed Grafana k6 across 3 testing tiers under high concurrency (Table 9). | **Tested & Verified** |
| **Telemetry & Metrics** | Real-time telemetry tracked uploads, downloads, failovers, recoveries, and event buffer via `GET /api/metrics`. | **Tested & Verified** |

### 7.2 Failure Experiment Results
To measure the real-world latency impact of automatic download fallback, 50 consecutive download requests were executed across three distinct phases.

**Table 8: Failure experiment results**

| Phase | Downloads | Successful | Average (ms) | p95 (ms) | Served by |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Before (both stores healthy)** | 50 | 50 (100%) | 42.1 ms | 68.4 ms | AWS S3 (ap-south-1) |
| **During (S3 unavailable)** | 50 | 50 (100%) | 14.8 ms | 28.2 ms | MinIO (Docker Container) |
| **After recovery and reconcile** | 50 | 50 (100%) | 43.5 ms | 71.2 ms | AWS S3 (ap-south-1) |

*Observation:* When AWS S3 was disabled via in-memory chaos injection, download requests fell back to the local MinIO container immediately. Average latency during the outage actually decreased (from 42.1ms to 14.8ms) because local Docker loopback networking eliminates public internet transit round-trip times to the remote AWS `ap-south-1` region. Most importantly, zero requests were dropped (100% success rate).

### 7.3 Multi-Tier Load Test Results (Grafana k6)
The system was benchmarked using Grafana k6 under varying concurrency levels, including an active chaos outage during Tier 3.

**Table 9: Load test results (Grafana k6 benchmark)**

| Load level | Virtual Users (VUs) | Duration | Requests/s | Average Latency | p95 Latency | Error rate | Total Requests |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Low (Tier 1 Baseline)** | 5 VUs | 15 s | 9.65 req/s | 43.41 ms | 58.20 ms | **0.00%** | 140 |
| **Medium (Tier 2 Moderate)** | 20 VUs | 20 s | 76.94 req/s | 102.92 ms | 184.10 ms | **0.00%** | 1,503 |
| **High (Tier 3 Stress + Chaos Outage)** | 25 VUs | 20 s | 64.99 req/s | 281.63 ms | 735.87 ms | **0.00%** | 1,383 |
| **Combined Benchmark** | — | — | — | — | — | **0.00% Failures** | **3,026** |

*Analysis:* Under heavy concurrency with an injected S3 outage (Tier 3), CloudVault processed 1,383 requests at 64.99 req/s. Although p95 latency increased to 735.87ms due to failover branch routing and Node.js event loop scheduling under high load, **not a single request failed (0.00% error rate)**.

---

## 8. Conclusion, Limitations and Future Scope

### 8.1 Conclusion
The **CloudVault** multi-cloud storage gateway successfully guarantees high availability and zero data loss by combining AWS S3, MinIO, and MongoDB Atlas behind an intelligent orchestration layer. With AWS S3 made unavailable via in-memory chaos injection, file downloads were seamlessly streamed from MinIO with 100% cryptographic SHA-256 integrity and zero dropped requests, while background reconciliation automatically restored missing S3 replicas upon recovery. The empirical test results—processing 3,026 requests across three stress tiers with a 0.00% error rate—confirm that multi-cloud failover transforms single-provider cloud storage failures into minor, transient performance degradations rather than catastrophic business outages.

### 8.2 Limitations
1. **Local Secondary Store:** In the demonstration environment, MinIO runs in a Docker container on the same host machine as the API. A physical hardware failure of the host machine would impact both the API and MinIO simultaneously.
2. **Memory Buffering during Multipart Uploads:** Uploaded files are buffered into memory (`multer.memoryStorage()`) up to a 10MB limit before dispatching to S3 and MinIO. Workloads involving multi-gigabyte video or archive files would require streaming multipart chunking or direct client-side presigned URLs.
3. **Cross-Cloud Egress Costs:** In large-scale enterprise deployments, synchronizing terabytes of data between AWS and another cloud provider or on-premise data center incurs public cloud data egress charges.

### 8.3 Future Scope
1. **Tri-Cloud Failover Mesh:** Integrate Google Cloud Storage (GCS) or Microsoft Azure Blob Storage as a tertiary standby provider to form a 3-way multi-cloud storage mesh.
2. **Client-Side Presigned URL Failover:** Generate presigned S3 upload URLs, falling back to MinIO presigned URLs if the client browser reports connectivity failures, completely bypassing API gateway memory.
3. **Asynchronous Message Queue Reconciliation:** Offload reconciliation tasks to a dedicated Redis or RabbitMQ worker queue to handle millions of out-of-sync files asynchronously across worker clusters.
4. **Data Deduplication:** Implement content-addressed chunking (e.g., FastCDC) to detect duplicate binary blocks across files, minimizing cross-cloud storage and transfer costs.

---

## References

[1] Amazon Web Services, “Amazon Simple Storage Service User Guide: Working with Object Metadata and Multi-Part Uploads,” AWS Documentation, 2026. [Online]. Available: https://docs.aws.amazon.com/AmazonS3/latest/userguide/  
[2] MinIO, Inc., “MinIO Object Storage Documentation & High-Performance S3 API Reference,” 2026. [Online]. Available: https://min.io/docs/minio/linux/index.html  
[3] MongoDB, Inc., “MongoDB Atlas Architecture Guide: Distributed Replica Sets and Write Concerns,” 2026. [Online]. Available: https://www.mongodb.com/docs/atlas/  
[4] E. Brewer, “CAP Twelve Years Later: How the 'Rules' Have Changed,” *Computer*, vol. 45, no. 2, pp. 23–29, IEEE, 2012.  
[5] D. J. Abadi, “Consistency Tradeoffs in Modern Distributed Database System Design: CAP is Only Part of the Story,” *IEEE Computer*, vol. 45, no. 2, pp. 37–42, 2012.  
[6] M. Jones, J. Bradley, and N. Sakimura, “JSON Web Token (JWT),” RFC 7519, Internet Engineering Task Force (IETF), 2015. [Online]. Available: https://datatracker.ietf.org/doc/html/rfc7519  
[7] National Institute of Standards and Technology (NIST), “FIPS PUB 180-4: Secure Hash Standard (SHS) - SHA-256,” U.S. Department of Commerce, 2015.  
[8] Grafana Labs, “k6 Open-Source Load Testing Tool Documentation & Metric Thresholds,” 2026. [Online]. Available: https://k6.io/docs/  
[9] OpenJS Foundation, “Express 5.0 Documentation: Routing, Middleware, and Stream Piping,” 2026. [Online]. Available: https://expressjs.com/  
[10] Docker Inc., “Docker Compose Specification & Multi-Stage Builds,” 2026. [Online]. Available: https://docs.docker.com/compose/
