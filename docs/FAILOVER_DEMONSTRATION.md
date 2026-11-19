# CloudVault: Professor Live Demonstration Runbook (5-Minute Script)

This runbook provides the exact, step-by-step demonstration sequence to showcase CloudVault in front of your college professor or external viva examiner.

---

## 1. Pre-Demonstration Checklist

Before starting the presentation, verify that:
1. Docker Desktop is running and the MinIO container is active:
   ```bash
   docker ps
   # Should display: cloudvault-minio (ports 9000, 9001)
   ```
2. The CloudVault backend server is running in your terminal:
   ```bash
   npm start
   # Server running at http://localhost:5000
   ```
3. Open your browser to `http://localhost:5000`.

---

## 2. Step-by-Step Live Demonstration Script

### Step 1: System Overview & Architecture Introduction (1 minute)
- **What to say:**
  > *"Good morning, Professor. This is CloudVault, an active-passive multi-cloud storage failover simulator. In production, reliance on a single cloud vendor like AWS creates a Single Point of Failure (SPOF). CloudVault eliminates this risk by pairing AWS S3 in Mumbai (`ap-south-1`) as primary storage with an on-premise/Docker MinIO cluster as secondary storage, synchronized by MongoDB Atlas."*
- **Action on Screen:**
  - Show the clean React Dashboard at `http://localhost:5000`.
  - Point to the **Multi-Cloud Infrastructure Health** card displaying:
    - MongoDB Atlas: `UP` (metadata persistence)
    - AWS S3 (Primary): `UP` (ap-south-1)
    - MinIO (Secondary): `UP` (Docker container :9000)
    - Overall Status: `HEALTHY (200 OK)`

---

### Step 2: User Authentication & Role-Based Access Control (30 seconds)
- **What to say:**
  > *"CloudVault enforces strict tenant isolation and Role-Based Access Control (RBAC). Regular users can upload and view only their own files. Administrative operations like chaos fault injection and replica reconciliation are protected by cryptographic JWT tokens and RBAC middleware."*
- **Action on Screen:**
  - Click **Sign In**.
  - Log in with your admin credentials.
  - Notice the **Admin Chaos Simulator Panel** dynamically appears on the screen (hidden from ordinary users).

---

### Step 3: Nominal Dual-Cloud Upload & Integrity Check (45 seconds)
- **What to say:**
  > *"Under nominal conditions, an uploaded file is immediately sent to primary AWS S3 and synchronously replicated to secondary MinIO. Every file is cryptographically hashed with SHA-256 before upload and stored with user metadata headers."*
- **Action on Screen:**
  - Drag and drop a sample file (e.g. `report.pdf`) into the **Upload Files** card.
  - Watch the live 0–100% upload progress bar.
  - Show the newly uploaded file in the **My Files** table:
    - Status badge shows: `REPLICATED (Dual Cloud)`
    - Checksum shows: SHA-256 hex digest
    - Storage location shows: `primary (AWS S3)`

---

### Step 4: Inject Live Cloud Outage via Chaos Simulator (45 seconds)
- **What to say:**
  > *"Now, we will simulate a total network outage of our primary AWS S3 region using our in-memory chaos fault injection engine. Notice that this happens in real time without restarting the server or breaking container networking."*
- **Action on Screen:**
  - In the **Admin Chaos Panel**, click **Simulate AWS S3 Outage**.
  - Immediately observe the **Storage Health Card**:
    - System status transitions to `DEGRADED (FAILOVER ACTIVE)`
    - AWS S3 primary badge changes to `SIMULATED OUTAGE` (highlighting the distinction between simulated chaos and hardware failure).
    - An amber alert banner appears: *"Chaos Simulation Active"*.

---

### Step 5: Demonstrate Automatic Upload Failover (45 seconds)
- **What to say:**
  > *"With AWS S3 completely unavailable, a traditional cloud system would throw an HTTP 500 error and drop user transactions. Watch how CloudVault handles this."*
- **Action on Screen:**
  - Upload a second file (e.g. `urgent_notes.txt`).
  - The upload **succeeds immediately**!
  - Look at the **My Files** table:
    - Status badge shows: `MINIO_ONLY (Out of Sync)`
    - Storage location shows: `secondary (MinIO)`
    - File was saved to MinIO transparently while AWS was down.

---

### Step 6: Demonstrate Zero-Downtime Download Fallback (30 seconds)
- **What to say:**
  > *"Even though AWS S3 is down, the user can still download both their previously uploaded files and their newly uploaded failover files."*
- **Action on Screen:**
  - Click **Download** on both files in the table.
  - Both files download to your computer instantly.
  - Point out in your terminal logs:
    `"Storage provider download failed; attempting fallback... File retrieved successfully from secondary (MinIO)"`.

---

### Step 7: Restore Cloud & Trigger Self-Healing Reconciliation (1 minute)
- **What to say:**
  > *"Now AWS S3 comes back online. The system must detect out-of-sync replicas, cryptographically verify data integrity, and heal the primary bucket."*
- **Action on Screen:**
  - In the **Admin Chaos Panel**, click **Restore All Providers**.
  - Health status immediately returns to `HEALTHY`.
  - Click **Run Multi-Cloud Reconciliation**.
  - The self-healing engine executes:
    - A modal appears showing: `1 replica repaired (MINIO_TO_S3)`.
    - Point out that the engine verified SHA-256 integrity before promoting the file.
  - Look at the **My Files** table:
    - `urgent_notes.txt` status badge is now updated to **`REPLICATED (Dual Cloud)`**!

---

## 3. Professor Defense Summary Matrix

| Question the Professor Might Ask | Your Exact Answer |
| :--- | :--- |
| **"Did the file actually go to MinIO or is this simulated in memory?"** | *"It is physically stored in MinIO. We can open the MinIO Web Console at `http://localhost:9001` or check the Docker volume `cloudvault-minio-data` to inspect the exact stored object."* |
| **"How do you prevent duplicate reconciliation jobs from running?"** | *"We enforce an in-memory concurrency mutex lock (`isReconciling = true`). If a second administrator or background cron triggers reconciliation while one is running, it returns HTTP 409 Conflict immediately."* |
| **"Why return HTTP 200 when S3 is down instead of HTTP 503?"** | *"If `GET /api/health` returned 503 during a single cloud provider failure, AWS Application Load Balancers would mark the entire EC2 instance as dead and kill traffic. Returning 200 with `status: 'DEGRADED'` tells the load balancer that the application can still serve traffic via the secondary failover provider."* |
| **"How do you verify data integrity during reconciliation?"** | *"We do not rely on simple file size matching because corrupted files can share the exact same byte length. We store `x-amz-meta-sha256` user metadata during upload, and during reconciliation, we verify this cryptographic hash against the source object."* |
