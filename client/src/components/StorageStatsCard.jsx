import React, { useState, useEffect } from "react";
import { api } from "../api/client";
import { DatabaseIcon, CloudIcon, ServerIcon, RefreshCwIcon, CheckCircleIcon, AlertTriangleIcon, ActivityIcon } from "./Icons";

export function StorageStatsCard({ refreshTrigger }) {
  const [stats, setStats] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchStats();
  }, [refreshTrigger]);

  async function fetchStats() {
    setLoading(true);
    try {
      const [statsData, metricsData] = await Promise.all([
        api.files.getStats().catch(() => null),
        api.metrics.get().catch(() => null),
      ]);
      if (statsData?.stats) setStats(statsData.stats);
      if (metricsData) setMetrics(metricsData);
    } catch {
      // Ignored if unauthenticated
    } finally {
      setLoading(false);
    }
  }

  if (!stats && !metrics) {
    return null;
  }

  const s = stats || {
    totalFiles: 0,
    totalKilobytes: 0,
    totalMegabytes: 0,
    replicatedCount: 0,
    s3OnlyCount: 0,
    minioOnlyCount: 0,
    outOfSyncCount: 0,
  };

  const counters = metrics?.counters || {
    totalUploads: 0,
    totalDownloads: 0,
    totalFailovers: 0,
    totalRecoveries: 0,
  };

  const recentEvents = metrics?.recentEvents || [];

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <ActivityIcon className="w-5 h-5 text-blue-400" />
          <h2 style={{ fontSize: "1.125rem", fontWeight: 600 }}>Multi-Cloud Storage &amp; Failover Metrics</h2>
        </div>
        <button
          onClick={fetchStats}
          disabled={loading}
          className="btn btn-secondary"
          style={{ padding: "0.35rem 0.65rem", fontSize: "0.75rem" }}
          title="Refresh storage statistics"
        >
          <RefreshCwIcon className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh Stats</span>
        </button>
      </div>

      {/* 4 Storage Summary Tiles */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
        gap: "1rem",
      }}>
        {/* Total Files */}
        <div style={{
          backgroundColor: "var(--bg-card)",
          padding: "1rem",
          borderRadius: "0.5rem",
          border: "1px solid var(--border-color)",
        }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.25rem" }}>
            Total User Files
          </div>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--text-primary)" }}>
            {s.totalFiles}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
            {s.totalMegabytes > 1 ? `${s.totalMegabytes} MB` : `${s.totalKilobytes} KB`} stored
          </div>
        </div>

        {/* Replicated Copies */}
        <div style={{
          backgroundColor: "var(--bg-card)",
          padding: "1rem",
          borderRadius: "0.5rem",
          border: "1px solid var(--border-color)",
        }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.25rem" }}>
            Fully Replicated (Dual Cloud)
          </div>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "#10b981" }}>
            {s.replicatedCount}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
            Active on AWS S3 &amp; MinIO
          </div>
        </div>

        {/* Out of Sync / Single Replica */}
        <div style={{
          backgroundColor: "var(--bg-card)",
          padding: "1rem",
          borderRadius: "0.5rem",
          border: `1px solid ${s.outOfSyncCount > 0 ? "rgba(245, 158, 11, 0.4)" : "var(--border-color)"}`,
        }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.25rem" }}>
            Out of Sync (Pending Sync)
          </div>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: s.outOfSyncCount > 0 ? "#f59e0b" : "var(--text-secondary)" }}>
            {s.outOfSyncCount}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
            S3-only: {s.s3OnlyCount} | MinIO-only: {s.minioOnlyCount}
          </div>
        </div>

        {/* Failover & Recovery Events */}
        <div style={{
          backgroundColor: "var(--bg-card)",
          padding: "1rem",
          borderRadius: "0.5rem",
          border: "1px solid var(--border-color)",
        }}>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.25rem" }}>
            Failovers / Recoveries
          </div>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "#8b5cf6" }}>
            {counters.totalFailovers} <span style={{ fontSize: "1rem", color: "var(--text-muted)" }}>/</span> {counters.totalRecoveries}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
            Uploads: {counters.totalUploads} | Downloads: {counters.totalDownloads}
          </div>
        </div>
      </div>

      {/* Recent Failover & Storage Event Feed */}
      {recentEvents.length > 0 && (
        <div style={{
          backgroundColor: "var(--bg-card)",
          borderRadius: "0.5rem",
          border: "1px solid var(--border-color)",
          padding: "0.75rem 1rem",
        }}>
          <div style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: "0.5rem", color: "var(--text-secondary)" }}>
            Recent Multi-Cloud Operations &amp; Failover Activity
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem", maxHeight: "160px", overflowY: "auto" }}>
            {recentEvents.slice(0, 6).map((evt, idx) => {
              const badgeStyle = {
                UPLOAD: "badge-blue",
                DOWNLOAD: "badge-green",
                FAILOVER: "badge-red",
                RECOVERY: "badge-green",
                REPLICATION_FAILURE: "badge-yellow",
                DELETE: "badge-red",
              }[evt.type] || "badge-blue";

              const timeStr = new Date(evt.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

              return (
                <div key={idx} style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: "0.75rem",
                  padding: "0.3rem 0.5rem",
                  backgroundColor: "rgba(255, 255, 255, 0.02)",
                  borderRadius: "0.25rem",
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <span className={`badge ${badgeStyle}`} style={{ fontSize: "0.65rem", padding: "0.15rem 0.4rem" }}>
                      {evt.type}
                    </span>
                    <span style={{ color: "var(--text-primary)" }}>
                      {evt.filename ? evt.filename : (evt.message || `${evt.type} completed`)}
                    </span>
                    {evt.from && evt.to && (
                      <span style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>
                        ({evt.from} &rarr; {evt.to})
                      </span>
                    )}
                  </div>
                  <span style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>
                    {timeStr}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default StorageStatsCard;
