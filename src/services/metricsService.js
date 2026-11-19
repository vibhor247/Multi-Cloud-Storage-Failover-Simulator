/**
 * CloudVault Operational Telemetry & Metrics Engine
 *
 * Tracks in-memory system counters and maintains a circular event log
 * for uploads, downloads, failover incidents, and reconciliation repairs.
 */

export const systemMetrics = {
  uploadCount: 0,
  downloadCount: 0,
  failoverCount: 0,
  recoveryCount: 0,
  replicationFailureCount: 0,
  apiErrorCount: 0,
  events: [], // Circular buffer of recent operations (up to 50 items)
};

/**
 * Record a metric and append to the event log
 * @param {string} type - "UPLOAD" | "DOWNLOAD" | "FAILOVER" | "RECOVERY" | "REPLICATION_FAILURE" | "DELETE" | "ERROR"
 * @param {Object} details - Additional event metadata
 */
export function recordMetric(type, details = {}) {
  const timestamp = new Date().toISOString();

  switch (type) {
    case "UPLOAD":
      systemMetrics.uploadCount++;
      break;
    case "DOWNLOAD":
      systemMetrics.downloadCount++;
      break;
    case "FAILOVER":
      systemMetrics.failoverCount++;
      break;
    case "RECOVERY":
      systemMetrics.recoveryCount += typeof details.count === "number" ? details.count : 1;
      break;
    case "REPLICATION_FAILURE":
      systemMetrics.replicationFailureCount++;
      break;
    case "ERROR":
      systemMetrics.apiErrorCount++;
      break;
    default:
      break;
  }

  systemMetrics.events.unshift({
    type,
    timestamp,
    ...details,
  });

  if (systemMetrics.events.length > 50) {
    systemMetrics.events.pop();
  }
}

/**
 * Get a snapshot of all system metrics
 */
export function getMetricsSnapshot() {
  const mem = process.memoryUsage();
  return {
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    counters: {
      totalUploads: systemMetrics.uploadCount,
      totalDownloads: systemMetrics.downloadCount,
      totalFailovers: systemMetrics.failoverCount,
      totalRecoveries: systemMetrics.recoveryCount,
      replicationFailures: systemMetrics.replicationFailureCount,
      apiErrors: systemMetrics.apiErrorCount,
    },
    memory: {
      rssMb: Math.round((mem.rss / 1024 / 1024) * 100) / 100,
      heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 100) / 100,
      heapTotalMb: Math.round((mem.heapTotal / 1024 / 1024) * 100) / 100,
    },
    recentEvents: systemMetrics.events.slice(0, 20),
  };
}

export default {
  recordMetric,
  getMetricsSnapshot,
  systemMetrics,
};
