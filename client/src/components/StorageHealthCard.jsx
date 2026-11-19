import React from "react";
import { ServerIcon, DatabaseIcon, CloudIcon, RefreshCwIcon, AlertTriangleIcon, CheckCircleIcon } from "./Icons";

export function StorageHealthCard({ healthData, loading, onRefresh }) {
  if (!healthData) {
    return (
      <div className="card" style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "2rem" }}>
        <RefreshCwIcon className="w-5 h-5 animate-spin" />
        <span style={{ marginLeft: "0.5rem", color: "var(--text-muted)" }}>Loading multi-cloud health metrics...</span>
      </div>
    );
  }

  const { status, uptimeSeconds, timestamp, totalDurationMs, services } = healthData;

  const statusBadge = {
    HEALTHY: { label: "HEALTHY", class: "badge-green" },
    DEGRADED: { label: "DEGRADED (FAILOVER ACTIVE)", class: "badge-yellow" },
    UNHEALTHY: { label: "UNHEALTHY (CRITICAL)", class: "badge-red" },
  }[status] || { label: status, class: "badge-blue" };

  return (
    <div className="card">
      {/* Top Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem", flexWrap: "wrap", gap: "0.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <h2 style={{ fontSize: "1.125rem", fontWeight: 600 }}>Multi-Cloud Infrastructure Health</h2>
          <span className={`badge ${statusBadge.class}`}>
            <span style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: "currentColor" }} className="animate-pulse" />
            {statusBadge.label}
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
            Uptime: {Math.floor(uptimeSeconds / 60)}m {uptimeSeconds % 60}s | Ping: {totalDurationMs}ms
          </span>
          <button
            onClick={onRefresh}
            disabled={loading}
            className="btn btn-secondary"
            style={{ padding: "0.35rem 0.65rem", fontSize: "0.75rem" }}
            title="Poll real-time diagnostic health"
          >
            <RefreshCwIcon className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Simulation Alert Banner */}
      {healthData.simulation?.active && (
        <div style={{
          padding: "0.5rem 0.75rem",
          backgroundColor: "rgba(245, 158, 11, 0.12)",
          border: "1px solid rgba(245, 158, 11, 0.35)",
          borderRadius: "0.375rem",
          fontSize: "0.75rem",
          color: "#f59e0b",
          marginBottom: "0.75rem",
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
        }}>
          <AlertTriangleIcon className="w-4 h-4" />
          <span>
            <strong>Chaos Simulation Active:</strong> Storage failure simulation is currently active. Failover mechanisms are transparently routing traffic to operational storage.
          </span>
        </div>
      )}

      {/* 3 Component Cards */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
        gap: "1rem",
      }}>
        {/* MongoDB Atlas */}
        <div style={{
          backgroundColor: "var(--bg-card)",
          borderRadius: "0.5rem",
          padding: "1rem",
          border: "1px solid var(--border-color)",
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <DatabaseIcon className="w-5 h-5 text-blue-400" />
              <span style={{ fontWeight: 600, fontSize: "0.875rem" }}>MongoDB Atlas</span>
            </div>
            <span className={`badge ${services?.database?.status === "UP" ? "badge-green" : "badge-red"}`}>
              {services?.database?.status || "UNKNOWN"}
            </span>
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
            <div>Role: Metadata &amp; Replication State</div>
            <div>Latency: {services?.database?.latencyMs != null ? `${services.database.latencyMs} ms` : "N/A"}</div>
          </div>
        </div>

        {/* AWS S3 Primary */}
        <div style={{
          backgroundColor: "var(--bg-card)",
          borderRadius: "0.5rem",
          padding: "1rem",
          border: `1px solid ${services?.primaryStorage?.status === "UP" ? "var(--border-color)" : "rgba(239, 68, 68, 0.4)"}`,
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <CloudIcon className="w-5 h-5 text-blue-400" />
              <span style={{ fontWeight: 600, fontSize: "0.875rem" }}>AWS S3 (Primary)</span>
            </div>
            {services?.primaryStorage?.simulated ? (
              <span className="badge badge-yellow">
                SIMULATED OUTAGE
              </span>
            ) : (
              <span className={`badge ${services?.primaryStorage?.status === "UP" ? "badge-green" : "badge-red"}`}>
                {services?.primaryStorage?.status || "DOWN"}
              </span>
            )}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
            <div>Region: ap-south-1 (Mumbai)</div>
            <div>Latency: {services?.primaryStorage?.latencyMs != null ? `${services.primaryStorage.latencyMs} ms` : (services?.primaryStorage?.note || services?.primaryStorage?.error || "Offline")}</div>
          </div>
        </div>

        {/* MinIO Secondary */}
        <div style={{
          backgroundColor: "var(--bg-card)",
          borderRadius: "0.5rem",
          padding: "1rem",
          border: `1px solid ${services?.secondaryStorage?.status === "UP" ? "var(--border-color)" : "rgba(239, 68, 68, 0.4)"}`,
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <ServerIcon className="w-5 h-5 text-purple-400" />
              <span style={{ fontWeight: 600, fontSize: "0.875rem" }}>MinIO (Secondary)</span>
            </div>
            {services?.secondaryStorage?.simulated ? (
              <span className="badge badge-yellow">
                SIMULATED OUTAGE
              </span>
            ) : (
              <span className={`badge ${services?.secondaryStorage?.status === "UP" ? "badge-green" : "badge-red"}`}>
                {services?.secondaryStorage?.status || "DOWN"}
              </span>
            )}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
            <div>Deployment: Docker Container (:9000)</div>
            <div>Latency: {services?.secondaryStorage?.latencyMs != null ? `${services.secondaryStorage.latencyMs} ms` : (services?.secondaryStorage?.note || services?.secondaryStorage?.error || "Offline")}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

