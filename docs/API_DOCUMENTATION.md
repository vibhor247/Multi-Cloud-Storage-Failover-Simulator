# CloudVault: RESTful API Reference Specification

## 1. Global API Conventions

- **Base URL:** `http://localhost:5000/api` (or `https://<domain>/api`)
- **Content Type:** `application/json` (unless using `multipart/form-data` for uploads or binary octet streams for downloads).
- **Authentication:** Standard HTTP Bearer Authentication. Protected endpoints require the `Authorization` header:
  ```http
  Authorization: Bearer <JWT_TOKEN>
  ```
- **Error Response Schema:**
  ```json
  {
    "success": false,
    "message": "Human-readable explanation of error condition",
    "details": null
  }
  ```

---

## 2. Authentication Endpoints

### 2.1 User Registration
- **Route:** `POST /api/auth/register`
- **Auth:** Public
- **Request Body:**
  ```json
  {
    "name": "Jane Doe",
    "email": "jane@example.com",
    "password": "StrongPassword123!"
  }
  ```
- **Validation Rules:**
  - `name`: Required, non-empty string.
  - `email`: Required, valid email format, converted to lowercase, must be unique.
  - `password`: Required, minimum 8 characters.
- **Success Response (`201 Created`):**
  ```json
  {
    "success": true,
    "message": "Registration successful",
    "user": {
      "id": "6afefa0239bda40bc4c7fd4a",
      "name": "Jane Doe",
      "email": "jane@example.com",
      "role": "user"
    }
  }
  ```
- **Error Codes:** `400 Bad Request` (missing/invalid fields), `409 Conflict` (email already exists).

### 2.2 User Login
- **Route:** `POST /api/auth/login`
- **Auth:** Public
- **Request Body:**
  ```json
  {
    "email": "jane@example.com",
    "password": "StrongPassword123!"
  }
  ```
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Login successful",
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "6afefa0239bda40bc4c7fd4a",
      "name": "Jane Doe",
      "email": "jane@example.com",
      "role": "user"
    }
  }
  ```
- **Error Codes:** `400 Bad Request` (missing credentials), `401 Unauthorized` (incorrect credentials or inactive account).

---

## 3. File Operations Endpoints

### 3.1 Upload File (Multi-Cloud Synchronous & Failover)
- **Route:** `POST /api/files/upload`
- **Auth:** Bearer Token
- **Content-Type:** `multipart/form-data`
- **Form Field:** `file` (Binary File Blob, maximum size 10 MB)
- **Success Response — Both Clouds Available (`201 Created`):**
  ```json
  {
    "success": true,
    "message": "File uploaded successfully",
    "storageLocation": "primary",
    "checksum": "e488e8ca9bb73a12ff81ae2a103a204bfeec5b79c7bd93a61f3a5b0ac4c487ab",
    "file": {
      "id": "6afefa2639bda40bc4c7fd4c",
      "filename": "document.pdf",
      "size": 245120,
      "contentType": "application/pdf",
      "checksum": "e488e8ca9bb73a12ff81ae2a103a204bfeec5b79c7bd93a61f3a5b0ac4c487ab",
      "replication": {
        "primary": "OK",
        "secondary": "OK"
      },
      "lastAccessedFrom": "primary"
    }
  }
  ```
- **Success Response — AWS S3 Down / Failover to MinIO (`201 Created`):**
  ```json
  {
    "success": true,
    "message": "File uploaded to primary storage; replica failed (pending reconciliation)",
    "storageLocation": "secondary",
    "checksum": "6c1b65db15c4484f344f05e7c10c699ac680728034ae3e275e3a28f536441cd6",
    "file": {
      "id": "6afefa2639bda40bc4c7fd4d",
      "filename": "failover_doc.txt",
      "size": 74,
      "contentType": "text/plain",
      "checksum": "6c1b65db15c4484f344f05e7c10c699ac680728034ae3e275e3a28f536441cd6",
      "replication": {
        "primary": "FAILED",
        "secondary": "OK"
      },
      "lastAccessedFrom": "secondary"
    }
  }
  ```
- **Error Codes:** `400 Bad Request` (no file attached), `413 Payload Too Large` (file > 10MB), `500 Internal Server Error` (both clouds failed).

### 3.2 List Files (Paginated, Tenant-Isolated)
- **Route:** `GET /api/files`
- **Auth:** Bearer Token
- **Query Parameters:**
  - `page` (optional, integer, default: 1)
  - `limit` (optional, integer, default: 10, max: 50)
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "pagination": {
      "total": 1,
      "page": 1,
      "limit": 10,
      "totalPages": 1
    },
    "files": [
      {
        "id": "6afefa2639bda40bc4c7fd4c",
        "filename": "document.pdf",
        "size": 245120,
        "contentType": "application/pdf",
        "checksum": "e488e8ca9bb73a12ff81ae2a103a204bfeec5b79c7bd93a61f3a5b0ac4c487ab",
        "createdAt": "2026-11-19T13:31:18.372Z",
        "replication": {
          "primary": "OK",
          "secondary": "OK"
        },
        "lastAccessedFrom": "primary",
        "lastAccessedAt": "2026-11-19T13:31:18.897Z"
      }
    ]
  }
  ```

### 3.3 Download File (Stream Pipeline with Automatic Failover)
- **Route:** `GET /api/files/download/:id`
- **Auth:** Bearer Token
- **Path Parameters:** `id` (24-character hexadecimal MongoDB ObjectId)
- **Response Headers:**
  - `Content-Type`: MIME type matching object (e.g. `application/pdf`)
  - `Content-Disposition`: `attachment; filename*=UTF-8''filename.ext`
  - `Content-Length`: Exact file byte size
- **Success Response (`200 OK`):** Raw Binary Stream Pipeline.
- **Failover Behavior:** Automatically attempts AWS S3 first; if S3 fails, falls back to MinIO transparently.
- **Error Codes:** `400 Bad Request` (invalid ObjectId), `404 Not Found` (file does not exist or owned by different user), `503 Service Unavailable` (file unreachable on both providers).

### 3.4 Multi-Cloud Delete File
- **Route:** `DELETE /api/files/:id`
- **Auth:** Bearer Token
- **Success Response — Complete Deletion (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "File deleted successfully from all storage providers"
  }
  ```
- **Partial Failure Response (`207 Multi-Status`):**
  ```json
  {
    "success": false,
    "message": "Partial deletion failure. File marked as PENDING_DELETE for retry.",
    "details": {
      "primary": "DELETED",
      "secondary": "FAILED"
    }
  }
  ```

### 3.5 Storage Statistics
- **Route:** `GET /api/files/stats`
- **Auth:** Bearer Token
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "stats": {
      "totalFiles": 1,
      "totalBytes": 245120,
      "totalKilobytes": 239.38,
      "totalMegabytes": 0.23,
      "replicatedCount": 1,
      "s3OnlyCount": 0,
      "minioOnlyCount": 0,
      "pendingDeleteCount": 0,
      "outOfSyncCount": 0
    }
  }
  ```

---

## 4. Self-Healing Reconciliation & Admin Endpoints

### 4.1 Trigger Bidirectional Reconciliation
- **Route:** `POST /api/files/reconcile`
- **Auth:** Bearer Token (`admin` role required)
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Reconciliation process completed",
    "results": {
      "totalCandidates": 1,
      "primaryRestored": 1,
      "secondaryRestored": 0,
      "alreadyInSync": 0,
      "failed": 0,
      "durationMs": 245,
      "details": [
        {
          "fileId": "6afefa2639bda40bc4c7fd4d",
          "filename": "failover_doc.txt",
          "direction": "MINIO_TO_S3",
          "status": "RECOVERED",
          "action": "UPLOADED"
        }
      ]
    }
  }
  ```
- **Error Codes:** `403 Forbidden` (user is not an admin), `409 Conflict` (reconciliation job already in progress).

---

## 5. Health, Chaos Simulation & Telemetry

### 5.1 Diagnostic Health Check
- **Route:** `GET /api/health`
- **Auth:** Public
- **Success Response (`200 OK`):**
  ```json
  {
    "status": "HEALTHY",
    "uptimeSeconds": 105,
    "timestamp": "2026-11-19T13:31:00.000Z",
    "totalDurationMs": 176,
    "simulation": {
      "active": false,
      "s3Down": false,
      "minioDown": false
    },
    "services": {
      "database": { "status": "UP", "latencyMs": 42 },
      "primaryStorage": { "status": "UP", "latencyMs": 175, "simulated": false },
      "secondaryStorage": { "status": "UP", "latencyMs": 7, "simulated": false }
    }
  }
  ```
- **Degraded Status Response (`200 OK` during S3 Outage):**
  ```json
  {
    "status": "DEGRADED",
    "uptimeSeconds": 120,
    "timestamp": "2026-11-19T13:31:18.000Z",
    "totalDurationMs": 40,
    "simulation": {
      "active": true,
      "s3Down": true,
      "minioDown": false
    },
    "services": {
      "database": { "status": "UP", "latencyMs": 40 },
      "primaryStorage": {
        "status": "DOWN",
        "error": "TimeoutError",
        "simulated": true,
        "note": "Outage induced by Chaos Simulation Engine"
      },
      "secondaryStorage": { "status": "UP", "latencyMs": 3, "simulated": false }
    }
  }
  ```

### 5.2 Configure Simulated Outages
- **Route:** `POST /api/simulate`
- **Auth:** Bearer Token (`admin` role required)
- **Request Body:**
  ```json
  {
    "target": "s3",
    "action": "fail"
  }
  ```
  *(Options: `target: "s3" | "minio" | "both" | "none"`, `action: "fail" | "recover"`)*
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Simulation state updated successfully",
    "simulation": {
      "s3Down": true,
      "minioDown": false
    }
  }
  ```

### 5.3 Reset Simulated Outages
- **Route:** `POST /api/simulate/reset`
- **Auth:** Bearer Token (`admin` role required)
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "All simulated failures have been reset. Cloud providers restored.",
    "simulation": {
      "s3Down": false,
      "minioDown": false
    }
  }
  ```

### 5.4 Operational Telemetry & Metrics
- **Route:** `GET /api/metrics`
- **Auth:** Public
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "uptimeSeconds": 122,
    "timestamp": "2026-11-19T13:31:19.598Z",
    "counters": {
      "totalUploads": 3,
      "totalDownloads": 2,
      "totalFailovers": 1,
      "totalRecoveries": 1,
      "replicationFailures": 0,
      "apiErrors": 0
    },
    "memory": {
      "rssMb": 101.12,
      "heapUsedMb": 31.6,
      "heapTotalMb": 34.02
    },
    "recentEvents": [
      { "type": "RECOVERY", "count": 1, "primaryRestored": 1, "durationMs": 245 }
    ]
  }
  ```
