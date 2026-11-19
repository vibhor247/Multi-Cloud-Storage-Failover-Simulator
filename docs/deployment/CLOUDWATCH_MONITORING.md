# CloudVault: AWS CloudWatch Observability & Alerting Guide

## 1. Observability Architecture

```
  ┌─────────────────────────────────────────────────────────────┐
  │ EC2 Host (Ubuntu 24.04 LTS)                                 │
  │                                                             │
  │  [ CloudVault App Container ]        [ Nginx Reverse Proxy ] │
  │   Structured Pino JSON Logs            Access & Error Logs  │
  │   (/var/log/cloudvault/app.log)        (/var/log/nginx/*.log)│
  │                │                                │           │
  │                ▼                                ▼           │
  │  ┌───────────────────────────────────────────────────────┐  │
  │  │ AWS CloudWatch Unified Agent (amazon-cloudwatch-agent)│  │
  │  │ ├─ Buffers & Flushes Logs Asynchronously              │  │
  │  │ ├─ Samples OS Metrics (RAM, Swap, Disk, CPU) every 60s│  │
  │  │ └─ Authenticates via EC2 IAM Instance Profile         │  │
  │  └──────────────────────────┬────────────────────────────┘  │
  └─────────────────────────────┼───────────────────────────────┘
                                │ HTTPS Outbound (TLS)
                                ▼
  ┌─────────────────────────────────────────────────────────────┐
  │ AWS CloudWatch Service (ap-south-1)                         │
  │                                                             │
  │  [ Log Groups ]                                             │
  │   ├─ /aws/ec2/cloudvault/application                        │
  │   ├─ /aws/ec2/cloudvault/nginx-access                       │
  │   └─ /aws/ec2/cloudvault/nginx-error                        │
  │                │                                            │
  │                ▼ (JSON Metric Extraction)                   │
  │  [ Metric Filters & Custom Metrics ]                        │
  │   ├─ StorageFailoverCount                                   │
  │   ├─ ReplicationRepairCount                                 │
  │   ├─ API5xxErrorCount                                       │
  │   └─ DurationMs (Latency)                                   │
  │                │                                            │
  │                ▼ (Threshold Evaluation)                     │
  │  [ CloudWatch Alarms ] ───► [ Amazon SNS ] ───► DevOps Email/SMS
  │                                                             │
  │  [ CloudWatch Dashboard ] (Multi-Cloud Live Status Console) │
  └─────────────────────────────────────────────────────────────┘
```

---

## 2. IAM Prerequisites
Attach the AWS-managed policy `CloudWatchAgentServerPolicy` to the EC2 Instance Profile (`CloudVault-EC2-S3-Role`):

```bash
aws iam attach-role-policy \
  --role-name CloudVault-EC2-S3-Role \
  --policy-arn arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy
```

---

## 3. Log Metric Filters

Because CloudVault utilizes Pino structured JSON logging, CloudWatch Logs can query and extract metrics directly from log payloads without regex parsing:

### Filter 1: Storage Failover Triggered (`StorageFailoverCount`)
- **Log Group:** `/aws/ec2/cloudvault/application`
- **Filter Pattern:**
  ```json
  { ($.msg = "*failover*") || ($.lastAccessedFrom = "secondary") || ($.replication = "MINIO_ONLY") }
  ```
- **Metric Name:** `StorageFailoverCount`
- **Metric Namespace:** `CloudVault/Application`
- **Metric Value:** `1`
- **Default Value:** `0`

### Filter 2: 5xx Server Errors (`API5xxErrorCount`)
- **Log Group:** `/aws/ec2/cloudvault/application`
- **Filter Pattern:**
  ```json
  { $.status >= 500 }
  ```
- **Metric Name:** `API5xxErrorCount`
- **Metric Namespace:** `CloudVault/Application`
- **Metric Value:** `1`
- **Default Value:** `0`

### Filter 3: Self-Healing Reconciliation Repairs (`ReplicationRepairCount`)
- **Log Group:** `/aws/ec2/cloudvault/application`
- **Filter Pattern:**
  ```json
  { $.reconciledCount >= 1 }
  ```
- **Metric Name:** `ReplicationRepairCount`
- **Metric Namespace:** `CloudVault/Application`
- **Metric Value:** `$.reconciledCount`
- **Default Value:** `0`

---

## 4. CloudWatch Alarm Definitions

### Alarm 1: Primary S3 Storage Outage (Failover Active)
Triggers when any request is routed to MinIO due to S3 failure.

```bash
aws cloudwatch put-metric-alarm \
  --alarm-name "CloudVault-PrimaryStorageFailover" \
  --alarm-description "Triggers when requests fail over from AWS S3 to MinIO secondary storage" \
  --metric-name "StorageFailoverCount" \
  --namespace "CloudVault/Application" \
  --statistic "Sum" \
  --period 300 \
  --threshold 1 \
  --comparison-operator "GreaterThanOrEqualToThreshold" \
  --evaluation-periods 1 \
  --alarm-actions "arn:aws:sns:ap-south-1:ACCOUNT_ID:CloudVault-Alerts"
```

### Alarm 2: High 5xx Server Error Spike
Triggers if $\ge 5$ server errors occur in a 5-minute window.

```bash
aws cloudwatch put-metric-alarm \
  --alarm-name "CloudVault-High5xxErrors" \
  --alarm-description "Triggers when 5xx HTTP response rate spikes" \
  --metric-name "API5xxErrorCount" \
  --namespace "CloudVault/Application" \
  --statistic "Sum" \
  --period 300 \
  --threshold 5 \
  --comparison-operator "GreaterThanOrEqualToThreshold" \
  --evaluation-periods 1 \
  --alarm-actions "arn:aws:sns:ap-south-1:ACCOUNT_ID:CloudVault-Alerts"
```

### Alarm 3: Free-Tier EC2 Memory Exhaustion
Triggers if RAM usage exceeds 85% for two consecutive 1-minute periods.

```bash
aws cloudwatch put-metric-alarm \
  --alarm-name "CloudVault-HighMemoryPressure" \
  --alarm-description "Triggers when EC2 physical memory usage exceeds 85%" \
  --metric-name "mem_used_percent" \
  --namespace "CloudVault/Infrastructure" \
  --statistic "Average" \
  --period 60 \
  --threshold 85 \
  --comparison-operator "GreaterThanThreshold" \
  --evaluation-periods 2 \
  --alarm-actions "arn:aws:sns:ap-south-1:ACCOUNT_ID:CloudVault-Alerts"
```

---

## 5. CloudWatch Logs Insights Analytical Queries

These queries can be executed directly inside the AWS Console to troubleshoot incidents in real time:

### Query 1: Failover Incident Timeline
```sql
fields @timestamp, method, url, status, lastAccessedFrom, replication
| filter ispresent(lastAccessedFrom) and lastAccessedFrom = "secondary"
| sort @timestamp desc
| limit 50
```

### Query 2: Top 10 Slowest API Endpoints (p95 Latency)
```sql
fields @timestamp, method, url, durationMs
| filter ispresent(durationMs)
| stats count() as reqCount, avg(durationMs) as avgDuration, pct(durationMs, 95) as p95Duration by method, url
| sort p95Duration desc
| limit 10
```

### Query 3: Unhandled 5xx Error Drilldown
```sql
fields @timestamp, method, url, err.message, err.name, err.stack
| filter status >= 500
| sort @timestamp desc
| limit 20
```

---

## 6. Viva Technical Defense Talking Points

### Q1: Why use the CloudWatch Unified Agent instead of making AWS SDK `putMetricData` API calls from inside Express?
> **Answer:**
> Making direct `putMetricData` HTTP calls inside request handlers introduces critical drawbacks:
> 1. **Latency Overhead:** Every `putMetricData` call adds 20–50ms of network latency to client response times.
> 2. **Failure Coupling:** If CloudWatch is degraded or rate-limited, application request processing could stall.
> 3. **Cost Inefficiency:** CloudWatch charges per `putMetricData` API request.
> The CloudWatch Unified Agent runs as a standalone daemon, reading logs asynchronously from files or sockets, batching records into compressed payloads, and flushing every 60 seconds without consuming Node.js event-loop CPU cycles.

### Q2: How does CloudWatch metric extraction work with structured JSON logs?
> **Answer:**
> Because Pino outputs structured JSON with consistent keys (`status`, `durationMs`, `lastAccessedFrom`), CloudWatch Logs native JSON pattern matching can extract fields directly (e.g., `{ $.status >= 500 }`). This eliminates fragile regular expressions and guarantees zero parsing drift as application schemas evolve.

