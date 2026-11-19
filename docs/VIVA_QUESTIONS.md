# CLOUDVAULT — VIVA VOCE DEFENSE HANDBOOK & EXAMINER GUIDE

This handbook prepares engineering students for technical defense, viva voce examination, and professor project evaluations on **CloudVault (Multi-Cloud Storage Failover Simulator)**.

It contains **35 in-depth technical questions and answers** across 7 architectural categories, concluding with **5 live code-modification challenges** that examiners frequently present to test whether a candidate truly understands their codebase.

---

## TABLE OF CONTENTS
1. [Category 1: Distributed Systems & Multi-Cloud Architecture](#category-1-distributed-systems--multi-cloud-architecture)
2. [Category 2: Storage Engines & Cryptographic Integrity](#category-2-storage-engines--cryptographic-integrity)
3. [Category 3: Failover & Fallback Mechanics](#category-3-failover--fallback-mechanics)
4. [Category 4: Reconciliation & Self-Healing Algorithms](#category-4-reconciliation--self-healing-algorithms)
5. [Category 5: Security Engineering & Access Control](#category-5-security-engineering--access-control)
6. [Category 6: Performance, Scaling & Load Testing](#category-6-performance-scaling--load-testing)
7. [Category 7: Examiner Live Code Modification Challenges](#category-7-examiner-live-code-modification-challenges)

---

## CATEGORY 1: DISTRIBUTED SYSTEMS & MULTI-CLOUD ARCHITECTURE

### Q1: What fundamental problem does CloudVault solve that a standard single-cloud deployment cannot?
**Answer:**
Single-cloud architectures suffer from two existential vulnerabilities:
1. **Single Point of Failure (SPOF):** Even premier cloud providers experience regional and control-plane outages (e.g., AWS US-East-1 outages). When a provider's storage API goes down, all customer uploads, downloads, and dependent services halt completely.
2. **Vendor Lock-in & Egress Monopolies:** Relying exclusively on proprietary storage architectures makes it prohibitive to transition data or run hybrid-cloud workloads.

CloudVault decouples object storage from any single cloud provider by combining **AWS S3** (public hyperscaler) with **MinIO** (private cloud/on-premise S3-compatible engine) behind an autonomous failover and reconciliation gateway. This guarantees continuous read/write availability, eliminates vendor lock-in, and achieves zero data loss (RPO = 0).

---

### Q2: How does the CAP Theorem apply to CloudVault? Which two properties did you choose and why?
**Answer:**
The CAP theorem states that in the presence of a network partition (**P**), a distributed system must choose between Consistency (**C**) and Availability (**A**).

CloudVault chooses **Availability and Partition Tolerance (AP)** with **Eventual Consistency**:
- When the primary network partition to AWS S3 occurs, CloudVault refuses to reject the client's upload. Instead, it maintains write **Availability (A)** by storing the object in the secondary MinIO tier.
- The system is temporarily in an *eventually consistent* state because the S3 replica does not yet exist.
- Strong metadata consistency is preserved in MongoDB Atlas, which tracks the exact discrepancy (`isPrimaryReplicated: false`, `isSecondaryReplicated: true`). Once connectivity is restored, the autonomous reconciliation engine heals the split, achieving global consistency.

Under the PACELC theorem extension: If partitioned (**P**), CloudVault chooses availability (**A**) over consistency (**C**); else (**E**), it prioritizes latency (**L**) over strict cross-cloud synchronous consensus (**C**).

---

### Q3: Why did you implement an Active-Passive architecture instead of Active-Active?
**Answer:**
1. **Elimination of Split-Brain Anomalies:** In an Active-Active multi-cloud architecture where both providers accept concurrent writes, two clients could upload different files under the same key simultaneously in different regions, creating write-write conflicts that require complex vector clocks or distributed consensus algorithms (such as Raft or Paxos).
2. **Deterministic Primary Authority:** By establishing AWS S3 as the primary target and MinIO as the hot standby, CloudVault maintains a clear replication hierarchy without distributed locking overhead.
3. **Simplicity and Reliability:** Active-Passive reduces cross-cloud network chatter, avoids distributed deadlocks, and allows the secondary provider to run cost-effectively on-premises.

---

### Q4: What is the difference between RPO and RTO in CloudVault? What are your actual measured values?
**Answer:**
- **RPO (Recovery Point Objective):** The maximum tolerable period in which data might be lost due to an incident. In CloudVault, **RPO = 0**. Every byte uploaded during an S3 outage is captured in MinIO and recorded in MongoDB. No committed data is ever lost.
- **RTO (Recovery Time Objective):** The duration required to restore nominal service after a disruption. In CloudVault, upload and download failovers occur via in-memory circuit switching within **< 5 milliseconds**. For background reconciliation, restoring a desynchronized replica takes between **150ms to 500ms** per object, depending on object size and network bandwidth.

---

### Q5: How does CloudVault avoid a split-brain scenario if MongoDB Atlas experiences a temporary partition?
**Answer:**
MongoDB Atlas operates as a distributed replica set (typically a 3-node primary-secondary-secondary cluster with automated election).
1. CloudVault configures Mongoose write concerns with acknowledgment (`w: "majority"`).
2. If MongoDB Atlas becomes unreachable, Express operations fail fast with HTTP 500/503 before any orphaned storage writes occur.
3. Uploads require both storage write and metadata persistence; if metadata persistence fails, the storage object is purged via rollback cleanup to prevent untracked "ghost" objects.

---

## CATEGORY 2: STORAGE ENGINES & CRYPTOGRAPHIC INTEGRITY

### Q6: Why did you choose MinIO as the secondary storage engine instead of Azure Blob or Google Cloud Storage?
**Answer:**
1. **Native S3 API Parity:** MinIO is 100% compliant with the Amazon S3 v4 REST API. This allows CloudVault to utilize standard S3 concepts (buckets, object keys, byte streams, metadata headers) across both providers without needing two completely disparate SDK abstractions.
2. **Zero-Cost Hybrid Cloud Deployment:** MinIO is open-source and containerized via Docker. It can run on local developer machines, private data centers, or edge servers at zero license cost, enabling realistic hybrid-cloud topologies.
3. **High Performance:** MinIO is written in Go and optimized for NVMe/SSD storage, delivering read/write latencies as low as 5ms.

---

### Q7: Why can't we simply compare AWS S3's `ETag` with the file's MD5 checksum to verify replica integrity?
**Answer:**
This is one of the most common pitfalls in cloud storage engineering.
- For single-part uploads (objects uploaded in a single HTTP PUT), AWS S3 calculates the MD5 hash and returns it as the `ETag`.
- However, for multipart uploads (standard for larger files), the S3 ETag is **NOT** the MD5 of the file. Instead, it is the MD5 hash of the concatenated binary MD5 hashes of each constituent part, followed by a hyphen and the total part count (e.g., `3f2504e04f891f869944470d512e135e-4`).
- MinIO and AWS S3 may use different default part sizes (e.g., 5MB vs 16MB) for multipart transfers, resulting in completely different ETags for identical binary files.
- Furthermore, MD5 has known cryptographic collision vulnerabilities.

---

### Q8: How does CloudVault solve the checksum verification problem across heterogeneous providers?
**Answer:**
CloudVault implements a two-tier cryptographic verification strategy:
1. **Pre-Upload SHA-256 Calculation:** When an upload arrives, CloudVault computes a deterministic SHA-256 digest (`crypto.createHash('sha256').update(buffer).digest('hex')`) across the byte stream and stores it in MongoDB.
2. **Metadata Injection:** When sending `PutObject` to both S3 and MinIO, CloudVault injects this hash into user metadata:
   ```javascript
   Metadata: { "sha256": checksum }
   ```
   Both S3 and MinIO persist this as the `x-amz-meta-sha256` HTTP header.
3. **Cryptographic Reconciliation Verification:**
   - **Tier 1:** The reconciliation engine calls `HeadObject` and compares the target's `x-amz-meta-sha256` with MongoDB's recorded checksum.
   - **Tier 2 (Fallback):** If metadata is absent, CloudVault streams the target object and computes the SHA-256 hash on the fly, comparing the final digest before marking the replica healthy in MongoDB.

---

### Q9: What happens if a file is corrupted at rest on the primary storage provider?
**Answer:**
When a download request is initiated, if the primary provider returns corrupted bytes or a broken stream:
- The stream piping catches the error before terminating the response.
- In CloudVault's reconciliation engine, before copying an object from the "healthy" provider to the target, the source stream is piped through a SHA-256 transform.
- If the computed source SHA-256 does not match MongoDB's authoritative `checksum`, reconciliation immediately aborts the sync, flags an integrity alarm in the telemetry logs, and prevents spreading corruption to the secondary provider.

---

### Q10: How are unique storage keys generated to prevent file overwrites?
**Answer:**
In `src/services/storage/failoverService.js`:
```javascript
const storageKey = `${uuidv4()}-${file.originalname}`;
```
Each object key is prefixed with a 128-bit RFC 4122 UUIDv4. This prevents namespace collisions if two different users upload files with identical names (e.g., `resume.pdf`), while preserving the human-readable filename for user downloads.

---

## CATEGORY 3: FAILOVER & FALLBACK MECHANICS

### Q11: Explain step-by-step what happens when a user uploads a file while AWS S3 is down.
**Answer:**
1. The client sends `POST /api/files/upload` with multipart form data.
2. `authMiddleware` validates the JWT token and extracts `req.user._id`.
3. `failoverService.uploadFile()` computes the SHA-256 checksum and generates a unique `storageKey`.
4. The service attempts to upload to AWS S3:
   - S3 call fails (due to network timeout, DNS failure, or chaos simulation).
   - An exception is caught, logged to Winston logger, and emitted to `metricsService.recordEvent()`.
5. The fallback branch executes: `failoverService` immediately routes the buffer to MinIO via `minioClient.putObject()`.
6. MinIO successfully stores the object and persists the SHA-256 metadata header.
7. An `ObjectMeta` document is created in MongoDB Atlas:
   - `isPrimaryReplicated: false`
   - `isSecondaryReplicated: true`
   - `checksum: <computed-sha256>`
8. Telemetry increments `totalFailovers` and `totalUploads`.
9. The client receives an HTTP 201 response with file metadata. The user experiences zero interruption or failure notification.

---

### Q12: How does download fallback work, and why is streaming essential?
**Answer:**
Download fallback is handled in `fileRoutes.js`:
1. The user requests `GET /api/files/:id/download`.
2. The server verifies tenant ownership in MongoDB.
3. CloudVault attempts to retrieve the file from AWS S3 via `@aws-sdk/client-s3`'s `GetObjectCommand`.
4. If S3 is healthy, `response.Body` (a readable stream) is piped directly into Express's `res` object (`res.setHeader('Content-Type', file.contentType)`).
5. If S3 fails or is in simulated outage:
   - The catch block intercepts the error before headers are flushed.
   - CloudVault immediately switches provider to MinIO: `minioClient.getObject(bucket, file.storageKey)`.
   - The MinIO stream is piped to `res`.
6. **Why streaming is essential:** Streaming streams data chunk-by-chunk from cloud storage to client sockets. If the server buffered the entire file in RAM before sending, multiple concurrent downloads would exhaust Node.js process memory (V8 heap limit ~1.4GB - 2GB) and cause out-of-memory (OOM) crashes.

---

### Q13: What happens if BOTH AWS S3 and MinIO are down during an upload?
**Answer:**
1. The upload to S3 fails and throws an error.
2. The fallback upload to MinIO fails and throws an error.
3. CloudVault catches both failures and catches the total blackout state.
4. No metadata record is created in MongoDB Atlas (preventing orphaned/dangling database references).
5. An HTTP 503 Service Unavailable is returned to the client:
   ```json
   {
     "success": false,
     "message": "Storage failover exhausted: both primary and secondary providers are unreachable."
   }
   ```
6. The failure is recorded in the telemetry event buffer for administrative diagnostics.

---

### Q14: How does CloudVault prevent retry storms when a storage provider begins failing?
**Answer:**
CloudVault utilizes fast-failure timeouts and circuit breaker state tracking in `simulationService.js`:
- If a provider is marked down or fails health probes, requests fail over immediately to the healthy secondary provider without waiting for default 30-second TCP connection timeouts.
- Background health probes monitor provider reachability at decoupled intervals rather than checking reachability synchronously inside client request threads.

---

## CATEGORY 4: RECONCILIATION & SELF-HEALING ALGORITHMS

### Q15: Why is bidirectional reconciliation necessary instead of just one-way S3-to-MinIO?
**Answer:**
In a real-world multi-cloud deployment, outages occur symmetrically:
1. **AWS S3 Outage:** Writes land in MinIO. When S3 recovers, missing files must be synchronized from **MinIO $\rightarrow$ S3**.
2. **MinIO Outage:** Writes land in AWS S3 (primary works, secondary fails). When MinIO recovers, missing files must be synchronized from **S3 $\rightarrow$ MinIO**.

Without bidirectional reconciliation (`MINIO_TO_S3` and `S3_TO_MINIO`), one of the storage providers would permanently lag behind, defeating the purpose of redundant disaster recovery.

---

### Q16: How does the reconciliation service ensure it is idempotent?
**Answer:**
An operation is *idempotent* if running it multiple times produces the exact same system state without unintended side effects.
In CloudVault:
1. MongoDB queries filter strictly on discrepancy flags:
   `{ isPrimaryReplicated: false, isSecondaryReplicated: true, isDeleted: false }`
2. If an object has already been reconciled, `isPrimaryReplicated` is `true`. A second reconciliation pass will simply ignore this object.
3. If an object is already present on the target with a matching SHA-256 metadata header, CloudVault skips the byte transfer and merely updates the database flag.
4. Running `/api/reconcile` 10 times consecutively produces identical, safe results (`reconciled: 0` after the first run).

---

### Q17: How does CloudVault prevent race conditions between scheduled reconciliation and manual admin triggers?
**Answer:**
In `reconciliationService.js`:
```javascript
let isReconciling = false;

export async function reconcileReplicas() {
  if (isReconciling) {
    logger.warn('Reconciliation already in progress. Skipping overlapping job.');
    return { skipped: true, reason: 'JOB_ALREADY_RUNNING' };
  }
  isReconciling = true;
  try {
    // ... reconciliation logic ...
  } finally {
    isReconciling = false;
  }
}
```
An in-memory lock variable (`isReconciling`) guarantees that only one reconciliation job executes at any given millisecond. Overlapping scheduled intervals or concurrent admin clicks are safely rejected.

---

### Q18: What prevents reconciliation from resurrecting a file that the user deleted during an outage?
**Answer:**
CloudVault employs **tombstone flags** (`isDeleted: true` and `deletedAt: <timestamp>`) in MongoDB.
When a user deletes a file:
1. It is purged from both S3 and MinIO.
2. The MongoDB record marks `isDeleted: true`.
3. The reconciliation query explicitly requires `{ isDeleted: false }`.
Even if one storage provider failed to delete the object immediately during an outage, reconciliation will never interpret the leftover object as an out-of-sync replica to be restored.

---

## CATEGORY 5: SECURITY ENGINEERING & ACCESS CONTROL

### Q19: How does CloudVault enforce tenant isolation so User A cannot access User B's files?
**Answer:**
Tenant isolation is enforced cryptographically and at the database query level:
1. When a user authenticates, a JWT is issued containing the user's `userId` in its signed payload.
2. `authMiddleware` verifies the cryptographic signature with `JWT_SECRET` and attaches `req.user` to the Express request object.
3. In all file endpoints (`GET /api/files`, `GET /api/files/:id`, `DELETE /api/files/:id`, `GET /api/files/:id/download`), database queries strictly scope by ownership:
   ```javascript
   const file = await ObjectMeta.findOne({
     _id: req.params.id,
     userId: req.user._id,
     isDeleted: false
   });
   if (!file) return res.status(404).json({ message: "File not found" });
   ```
Even if an attacker guesses another user's valid `_id`, the query returns `null` because the `userId` does not match the token's authenticated claim.

---

### Q20: Why should production AWS EC2 instances use IAM Instance Profiles and IMDSv2 instead of static API keys?
**Answer:**
1. **Elimination of Credential Leakage:** Storing `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` in `.env` files or environment variables creates risks of accidental git commits, log leakage, or unauthorized shell reads.
2. **Automated Credential Rotation:** IAM Instance Profiles provide temporary, auto-rotating credentials via the EC2 Instance Metadata Service.
3. **IMDSv2 Defense Against SSRF:** Instance Metadata Service Version 2 (IMDSv2) requires a session-oriented `PUT` request with a security token (`X-aws-ec2-metadata-token`) before retrieving metadata. This neutralizes Server-Side Request Forgery (SSRF) vulnerabilities that plague IMDSv1.

---

### Q21: How are passwords protected in CloudVault?
**Answer:**
1. Passwords are never stored in plaintext. They are hashed using `bcryptjs` with a cost factor (salt rounds) of 12.
2. `bcrypt` incorporates a random cryptographic salt to defeat rainbow table attacks and uses a computationally intensive key derivation function to slow down brute-force attacks.
3. In the Mongoose `User` schema, the password field has `select: false`. When queries are performed (e.g., `User.find()`), the password hash is excluded by default, preventing accidental serialization into API responses or logs.

---

### Q22: What role-based access control (RBAC) is implemented?
**Answer:**
CloudVault defines two distinct roles:
1. **User (`role: 'user'`):** Can upload files, list their own files, download their own files, and delete their own files.
2. **Admin (`role: 'admin'`):** Can access administrative telemetry, trigger manual reconciliation (`POST /api/reconcile`), and inject chaos faults (`POST /api/simulation/*`).
Protected administrative routes pass through `adminMiddleware`, which checks `req.user.role === 'admin'`. Non-admin users attempting privileged calls receive HTTP 403 Forbidden.

---

## CATEGORY 6: PERFORMANCE, SCALING & LOAD TESTING

### Q23: What were the results of your k6 load tests, and how did the system behave under chaos stress?
**Answer:**
CloudVault was benchmarked using Grafana k6 across 3 testing tiers against real live AWS S3 and Docker MinIO:
- **Tier 1 (Baseline, 5 VUs):** Average latency 43.41ms, throughput 9.65 req/s, 0.00% errors.
- **Tier 2 (Moderate Load, 20 VUs):** Average latency 102.92ms, throughput 76.94 req/s, 0.00% errors across 1,503 requests.
- **Tier 3 (Chaos Outage Stress, 25 VUs with active S3 outage):** Average latency 281.63ms, throughput 64.99 req/s across 1,383 requests.
- **Overall:** 3,026 total requests executed with a **0.00% failure rate**. The system seamlessly handled the S3 failure with zero dropped requests.

---

### Q24: What is the primary performance bottleneck of the current implementation, and how would you resolve it?
**Answer:**
- **Current Bottleneck:** Upload buffering via `multer.memoryStorage()`. Storing the uploaded file buffer in Node.js RAM before dispatching to S3/MinIO limits single-file size to ~10MB to protect memory under high concurrency.
- **Production Solution:**
  1. Use streaming multipart parsers (such as `busboy`) that pipe incoming request streams directly into AWS S3 and MinIO upload streams simultaneously without holding the complete buffer in memory.
  2. Alternatively, generate client-side **Presigned S3/MinIO URLs**, allowing client browsers to upload directly to object storage while the backend merely processes metadata.

---

### Q25: How would you scale CloudVault to handle 10,000 requests per second across multiple servers?
**Answer:**
1. **Stateless Backend Nodes:** Because Express uses stateless JWTs and in-memory state is limited to simulation flags, backend nodes can scale horizontally behind an Application Load Balancer (ALB) or Nginx cluster.
2. **Distributed Redis Cache & Telemetry:** Move the in-memory telemetry buffer and simulation state flags into a shared Redis cluster.
3. **Message Queue for Reconciliation:** Replace the in-process reconciliation scheduler with an asynchronous message queue (e.g., RabbitMQ, AWS SQS, or Kafka). Out-of-sync events publish messages to a `reconciliation-queue`, consumed by dedicated worker pools.
4. **Database Sharding:** Configure MongoDB Atlas sharded clusters partitioned by `userId`.

---

## CATEGORY 7: EXAMINER LIVE CODE MODIFICATION CHALLENGES

During an examination, professors often ask you to modify the code on the spot to verify that you wrote it yourself. Below are 5 common live challenges and how to solve them:

---

### Challenge 1: "Add an endpoint to view only out-of-sync files."
**Examiner:** *"Show me which files currently have missing replicas without triggering reconciliation."*

**Where to modify:** `src/routes/fileRoutes.js`  
**Code to insert:**
```javascript
// GET /api/files/out-of-sync
router.get('/out-of-sync', authMiddleware, async (req, res) => {
  try {
    const files = await ObjectMeta.find({
      userId: req.user._id,
      isDeleted: false,
      $or: [
        { isPrimaryReplicated: false, isSecondaryReplicated: true },
        { isPrimaryReplicated: true, isSecondaryReplicated: false }
      ]
    }).sort({ createdAt: -1 });

    res.json({
      success: true,
      count: files.length,
      files
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});
```

---

### Challenge 2: "Change the maximum file size limit from 10MB to 25MB."
**Examiner:** *"A user wants to upload a 20MB file. Where do you change the limit and what components are affected?"*

**Where to modify:**
1. In `src/middleware/uploadMiddleware.js` (or file router where multer is configured):
   ```javascript
   const upload = multer({
     storage: multer.memoryStorage(),
     limits: { fileSize: 25 * 1024 * 1024 } // Change from 10 * 1024 * 1024 to 25MB
   });
   ```
2. In `docs/deployment/nginx.conf`:
   ```nginx
   client_max_body_size 30M; # Increase Nginx client buffer to allow 25MB payload + multipart overhead
   ```

---

### Challenge 3: "Add a simulated latency delay to S3 uploads."
**Examiner:** *"Instead of failing S3 completely, simulate a slow cellular or degraded satellite connection by adding 1.5 seconds of artificial latency to S3 operations."*

**Where to modify:** `src/services/storage/simulationService.js`  
**Code to insert:**
```javascript
let artificialLatencyMs = 0;

export function setArtificialLatency(ms) {
  artificialLatencyMs = ms;
}

export async function applySimulatedLatency() {
  if (artificialLatencyMs > 0) {
    await new Promise(resolve => setTimeout(resolve, artificialLatencyMs));
  }
}
```
In `src/services/storage/failoverService.js`:
```javascript
import { applySimulatedLatency } from './simulationService.js';

// Inside uploadFile():
await applySimulatedLatency();
await s3Client.send(new PutObjectCommand(...));
```

---

### Challenge 4: "Add an API to purge soft-deleted files permanently (Hard Delete)."
**Examiner:** *"Show me how an administrator can permanently wipe all files marked as deleted."*

**Where to modify:** `src/routes/fileRoutes.js`  
**Code to insert:**
```javascript
// DELETE /api/files/purge-tombstones (Admin Only)
router.delete('/purge-tombstones', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const result = await ObjectMeta.deleteMany({ isDeleted: true });
    res.json({
      success: true,
      purgedCount: result.deletedCount,
      message: 'All soft-deleted tombstones permanently eradicated.'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});
```

---

### Challenge 5: "Enforce a maximum storage quota per user (e.g., 50MB)."
**Examiner:** *"How would you prevent a single user from filling up the entire S3 bucket?"*

**Where to modify:** `src/routes/fileRoutes.js` inside the upload handler before calling `failoverService`:
```javascript
const USER_QUOTA_BYTES = 50 * 1024 * 1024; // 50 MB

const totalUsage = await ObjectMeta.aggregate([
  { $match: { userId: req.user._id, isDeleted: false } },
  { $group: { _id: null, totalBytes: { $sum: "$fileSize" } } }
]);

const currentUsage = totalUsage[0]?.totalBytes || 0;
if (currentUsage + req.file.size > USER_QUOTA_BYTES) {
  return res.status(400).json({
    success: false,
    message: `Storage quota exceeded. Allowed: 50MB, Current: ${(currentUsage / (1024 * 1024)).toFixed(2)}MB`
  });
}
```

---

## SUMMARY OF DEFENSE KEYWORDS TO MEMORIZE
- **Active-Passive Replication:** Primary write to S3, asynchronous standby to MinIO.
- **PACELC Theorem:** Partitioned $\rightarrow$ Availability over Consistency; Else $\rightarrow$ Latency over Consistency.
- **RPO = 0:** Zero data loss during failover.
- **Two-Tier SHA-256 Verification:** `x-amz-meta-sha256` header check + stream hashing fallback.
- **ETag Pitfall:** Multipart uploads produce MD5 concatenations, not whole-file hashes.
- **Idempotency:** Re-running reconciliation never duplicates objects or mutates clean state.
- **Tombstone Records:** `isDeleted: true` prevents deleted objects from being resurrected.
- **IMDSv2:** Session token protection for EC2 metadata against SSRF.
- **Stream Piping:** Direct `GetObject` pipe to HTTP response avoids high Node.js memory footprint.
