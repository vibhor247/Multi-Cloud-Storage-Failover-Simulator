# CloudVault: System Architecture & Technical Specification

## 1. Executive Architecture Overview

CloudVault is an enterprise-grade multi-cloud object storage failover simulator designed to provide high-availability storage resilience across disparate cloud infrastructure providers. It pairs **AWS S3** as primary object storage with **MinIO** (S3-compatible API running in Docker or private cloud) as secondary storage, orchestrated by a **Node.js/Express 5** backend, **MongoDB Atlas** for metadata persistence, and a **React 18** Single-Page Application (SPA) dashboard.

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
                    │   ├─ Static React SPA (Vite 6)                  │
                    │   ├─ AWS SDK v3 (IMDSv2 IAM Credentials)        │
                    │   └─ In-Memory Chaos Simulation Interceptor     │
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

## 2. Component Breakdown

### 2.1 Web Application Tier (Frontend)
- **Framework:** React 18 with Vite 6.
- **Styling:** Custom dark-slate responsive theme with utility badges and status pulses.
- **Components:**
  - `Navbar.jsx`: Brand, multi-cloud status indicator, user profile chip with role badge (`ADMIN`/`USER`), and logout handling.
  - `StorageHealthCard.jsx`: Real-time diagnostic poller displaying operational status and latency for MongoDB Atlas, AWS S3, and MinIO Docker, featuring a **[SIMULATED OUTAGE]** badge when chaos testing is active.
  - `StorageStatsCard.jsx`: Live aggregation tile rendering Total User Files, Total Storage Size (KB/MB), Replicated vs Out-of-sync counts, and a 50-entry operational event feed.
  - `FileUploadCard.jsx`: Drag-and-drop zone with client-side 10MB limit enforcement, XHR upload progress tracking (0–100%), and sha256 checksum verification feedback.
  - `FileListCard.jsx`: Paginated table displaying replication status (`S3_ONLY`, `MINIO_ONLY`, `REPLICATED`), stream download button, and multi-cloud deletion.
  - `AdminChaosPanel.jsx`: Chaos engineering panel allowing instant injection of S3, MinIO, or Total outages, plus one-click bidirectional reconciliation.

### 2.2 Application Server Tier (Backend)
- **Runtime:** Node.js v22 (ES modules), Express 5.3.0.
- **Security Middleware:**
  - `authMiddleware.js`: Verifies JWT tokens from `Authorization: Bearer <token>`, validates user existence and active status in MongoDB, attaches `req.user`.
  - `adminMiddleware.js`: Enforces Role-Based Access Control (`req.user.role === 'admin'`), returning HTTP 403 Forbidden for unauthorized access.
  - Rate limiting & input validation guards.
- **Stream Pipeline:** Uses `node:stream/promises` `pipeline(fileStream, res)` to prevent file descriptor and socket leaks.

### 2.3 Storage & Resilience Services
- **`failoverService.js`:**
  - Synchronous dual-upload to AWS S3 and MinIO with automatic failover if primary fails.
  - Injects `Metadata: { "sha256": checksum }` as S3 user-defined metadata (`x-amz-meta-sha256`).
  - Prioritizes healthy replica locations for downloads and handles multi-cloud object deletions with partial failure tracking (`207 Multi-Status`).
- **`reconciliationService.js`:**
  - Self-healing bidirectional engine (MinIO $\rightarrow$ S3 and S3 $\rightarrow$ MinIO).
  - Mutex concurrency lock (`isReconciling`) returning HTTP 409 Conflict if a reconciliation job is already running.
  - Cryptographic verification: Reads `headOutput.Metadata?.sha256` or downloads target to calculate SHA-256 before marking replicas in sync.
- **`simulationService.js`:**
  - In-memory outage simulator intercepting `s3Client.send` and `minioClient.send` without modifying credentials, `.env`, or Docker containers.
- **`metricsService.js`:**
  - In-memory telemetry engine recording upload, download, failover, recovery, and replication failure counts, alongside a 50-item circular event log.

---

## 3. Detailed Data Flow Diagrams

### 3.1 File Upload & Failover Flow
```
User                Express API               AWS S3               MinIO               MongoDB
 │                      │                       │                    │                    │
 │── POST /upload ─────►│                       │                    │                    │
 │   (multipart file)   │                       │                    │                    │
 │                      ├── 1. Compute SHA-256  │                    │                    │
 │                      │                                            │                    │
 │                      ├── 2. PutObject(Primary S3) ───────────────►│                    │
 │                      │   [Metadata: sha256]                       │                    │
 │                      │◄── Success (or Timeout/Error) ─────────────┘                    │
 │                      │                                                                 │
 │                      │── If S3 Failed:                                                 │
 │                      │   3. PutObject(MinIO Secondary) ──────────►│                    │
 │                      │      [Metadata: sha256]                    │                    │
 │                      │◄───── Success ─────────────────────────────┘                    │
 │                      │                                                                 │
 │                      │── If S3 Succeeded:                                              │
 │                      │   3. PutObject(MinIO Replica) ────────────►│                    │
 │                      │◄───── Replica OK (or Marked FAILED) ───────┘                    │
 │                      │                                                                 │
 │                      ├── 4. ObjectMeta.create() ──────────────────────────────────────►│
 │                      │◄───── Document Created ─────────────────────────────────────────┤
 │                      │                                                                 │
 │◄── 201 Created ──────┤                                                                 │
      (checksum, replica status)
```

### 3.2 File Download & Fallback Flow
```
User                Express API               AWS S3               MinIO               MongoDB
 │                      │                       │                    │                    │
 │── GET /download/:id ─►│                      │                    │                    │
 │                      ├── 1. Find metadata ────────────────────────────────────────────►│
 │                      │◄───── Metadata returned (owner verified) ───────────────────────┤
 │                      │                                                                 │
 │                      ├── 2. Try Primary (AWS S3)                                       │
 │                      │── GetObjectCommand ──►│                                         │
 │                      │◄── Stream Body (or Network Outage/Error)                        │
 │                      │                                                                 │
 │                      │── 3. Fallback (if S3 down):                                     │
 │                      │── GetObjectCommand ───────────────────────►│                    │
 │                      │◄── Stream Body ────────────────────────────┘                    │
 │                      │                                                                 │
 │                      ├── 4. pipeline(stream, res)                                      │
 │◄── 200 Stream Bytes ─┤                                                                 │
      (Content-Disposition, Content-Length)
```

### 3.3 Bidirectional Self-Healing Reconciliation Flow
```
Admin / Timer       Reconciliation Svc         Healthy Source        Corrupted/Missing Target      MongoDB
 │                          │                        │                         │                      │
 │── POST /reconcile ──────►│                        │                         │                      │
 │                          ├── 1. Acquire Mutex Lock (isReconciling = true)   │                      │
 │                          ├── 2. Query out-of-sync candidates ─────────────────────────────────────►│
 │                          │◄───── [Candidates: S3_ONLY or MINIO_ONLY] ──────────────────────────────┤
 │                          │                                                  │                      │
 │                          ├── For each candidate:                            │                      │
 │                          │   3. Download from Healthy Source ──────────────►│                      │
 │                          │   4. Verify Source SHA-256 checksum              │                      │
 │                          │                                                  │                      │
 │                          │   5. HeadObject / Inspect Target Checksum ──────►│                      │
 │                          │      (Verify x-amz-meta-sha256 or hash target)   │                      │
 │                          │                                                  │                      │
 │                          │   6. PutObject with SHA-256 metadata ───────────►│                      │
 │                          │   7. Verify target byte size & hash              │                      │
 │                          │                                                  │                      │
 │                          │   8. Update MongoDB replication to OK ─────────────────────────────────►│
 │                          │                                                                         │
 │                          ├── 9. Release Mutex Lock (isReconciling = false)                         │
 │◄── 200 OK ───────────────┤                                                                         │
      (repaired stats: primaryRestored, secondaryRestored, alreadyInSync)
```

---

## 4. Database Schema Design (MongoDB Atlas)

### 4.1 Collection: `users`
| Field | Type | Attributes | Description |
| :--- | :--- | :--- | :--- |
| `_id` | ObjectId | Primary Key | Auto-generated MongoDB identifier |
| `name` | String | Required, Trimmed | Full display name of the user |
| `email` | String | Required, Unique, Lowercase | User email address used for login |
| `passwordHash` | String | Required, Select: false | 12-round bcrypt hashed password |
| `role` | String | Enum: `["user", "admin"]`, Default: `"user"` | Authorization role for RBAC |
| `isActive` | Boolean | Default: `true` | Account active flag |
| `createdAt` | Date | Auto-managed | Timestamp of account registration |
| `updatedAt` | Date | Auto-managed | Timestamp of last modification |

**Indexes:**
- `{ email: 1 }` (Unique compound index)

### 4.2 Collection: `objectmetas`
| Field | Type | Attributes | Description |
| :--- | :--- | :--- | :--- |
| `_id` | ObjectId | Primary Key | Unique object metadata identifier |
| `filename` | String | Required | Original filename provided by user |
| `storageKey` | String | Required, Unique | UUIDv4-prefixed unique storage key in S3/MinIO |
| `size` | Number | Required, Min: 0 | Object byte size |
| `contentType` | String | Default: `application/octet-stream` | MIME type of the uploaded file |
| `checksum` | String | Required, 64-char Hex | Cryptographic SHA-256 digest of object bytes |
| `ownerId` | ObjectId | Ref: `"User"`, Required | Reference to the user who uploaded the object |
| `status` | String | Enum: `["ACTIVE", "PENDING_DELETE"]` | Object lifecycle status |
| `replication.primary` | String | Enum: `["OK", "FAILED", "DELETED"]` | AWS S3 replica state |
| `replication.secondary` | String | Enum: `["OK", "FAILED", "DELETED"]` | MinIO replica state |
| `lastAccessedFrom` | String | Enum: `["primary", "secondary"]` | Provider location of last successful retrieval |
| `lastAccessedAt` | Date | Timestamp | Last access timestamp |
| `createdAt` | Date | Auto-managed | Upload timestamp |
| `updatedAt` | Date | Auto-managed | Metadata update timestamp |

**Compound Indexes:**
- `{ ownerId: 1, status: 1, createdAt: -1 }` (Optimizes paginated file listing with tenant isolation)
- `{ status: 1, "replication.primary": 1, "replication.secondary": 1 }` (Optimizes candidate lookup for reconciliation)
- `{ storageKey: 1 }` (Unique index preventing duplicate storage collisions)
