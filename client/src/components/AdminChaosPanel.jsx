import React, { useState, useEffect } from "react";
import { api } from "../api/client";
import { ZapIcon, RefreshCwIcon, ShieldIcon, CheckCircleIcon, AlertTriangleIcon } from "./Icons";

export function AdminChaosPanel({ onSimulationChange, onReconciliationComplete }) {
  const [simState, setSimState] = useState({ s3Down: false, minioDown: false, simulationActive: false });
  const [simLoading, setSimLoading] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    fetchSimStatus();
  }, []);

  async function fetchSimStatus() {
    try {
      const data = await api.simulation.getStatus();
      setSimState(data.simulation);
    } catch {
      // Ignored if non-admin
    }
  }

  async function handleToggle(target, action) {
    setSimLoading(true);
    setMsg("");
    setErr("");
    try {
      const res = await api.simulation.set({ target, action });
      setSimState(res.simulation);
      setMsg(`Simulation state updated: ${target} -> ${action}`);
      if (onSimulationChange) onSimulationChange();
    } catch (e) {
      setErr(e.message || "Failed to update simulation");
    } finally {
      setSimLoading(false);
    }
  }

  async function handleReset() {
    setSimLoading(true);
    setMsg("");
    setErr("");
    try {
      const res = await api.simulation.reset();
      setSimState(res.simulation);
      setMsg("All cloud storage providers restored to normal operations.");
      if (onSimulationChange) onSimulationChange();
    } catch (e) {
      setErr(e.message || "Failed to reset simulation");
    } finally {
      setSimLoading(false);
    }
  }

  async function handleReconcile() {
    setReconciling(true);
    setReconcileResult(null);
    setMsg("");
    setErr("");
    try {
      const data = await api.files.reconcile();
      setReconcileResult(data.results);
      setMsg(data.message || "Reconciliation completed");
      if (onReconciliationComplete) onReconciliationComplete();
    } catch (e) {
      if (e.status === 409) {
        setErr("Reconciliation is already running concurrently!");
      } else {
        setErr(e.message || "Reconciliation failed");
      }
    } finally {
      setReconciling(false);
    }
  }

  return (
    <div className="card" style={{ border: "1px solid rgba(139, 92, 246, 0.4)" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem", flexWrap: "wrap", gap: "0.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <div style={{
            backgroundColor: "rgba(139, 92, 246, 0.2)",
            color: "var(--accent-purple)",
            padding: "0.4rem",
            borderRadius: "0.4rem",
          }}>
            <ShieldIcon className="w-5 h-5" />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <h2 style={{ fontSize: "1.125rem", fontWeight: 600 }}>Admin Chaos &amp; Failover Control Panel</h2>
              <span className="badge badge-purple" style={{ fontSize: "0.65rem" }}>Admin Only</span>
            </div>
            <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
              Inject controlled in-memory outages to demonstrate live failover &amp; self-healing in front of examiners
            </p>
          </div>
        </div>

        {simState.simulationActive && (
          <span className="badge badge-yellow animate-pulse">
            Active Chaos Mode
          </span>
        )}
      </div>

      {msg && (
        <div style={{
          backgroundColor: "rgba(16, 185, 129, 0.15)",
          border: "1px solid rgba(16, 185, 129, 0.3)",
          color: "#6ee7b7",
          padding: "0.65rem 0.85rem",
          borderRadius: "0.5rem",
          fontSize: "0.85rem",
          marginBottom: "1rem",
        }}>
          {msg}
        </div>
      )}

      {err && (
        <div style={{
          backgroundColor: "rgba(239, 68, 68, 0.15)",
          border: "1px solid rgba(239, 68, 68, 0.3)",
          color: "#fca5a5",
          padding: "0.65rem 0.85rem",
          borderRadius: "0.5rem",
          fontSize: "0.85rem",
          marginBottom: "1rem",
        }}>
          {err}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1.25rem" }}>
        {/* Chaos Outage Simulator */}
        <div style={{
          backgroundColor: "var(--bg-card)",
          borderRadius: "0.5rem",
          padding: "1rem",
          border: "1px solid var(--border-color)",
        }}>
          <h3 style={{ fontSize: "0.875rem", fontWeight: 600, marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
            <ZapIcon className="w-4 h-4 text-amber-400" />
            <span>Simulate Cloud Storage Outage</span>
          </h3>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem", marginBottom: "0.75rem" }}>
            <button
              onClick={() => handleToggle("s3", simState.s3Down ? "recover" : "fail")}
              disabled={simLoading}
              className={`btn ${simState.s3Down ? "btn-danger" : "btn-secondary"}`}
              style={{ fontSize: "0.75rem", padding: "0.5rem" }}
            >
              {simState.s3Down ? "S3: Offline (Click to heal)" : "Simulate S3 Failure"}
            </button>

            <button
              onClick={() => handleToggle("minio", simState.minioDown ? "recover" : "fail")}
              disabled={simLoading}
              className={`btn ${simState.minioDown ? "btn-danger" : "btn-secondary"}`}
              style={{ fontSize: "0.75rem", padding: "0.5rem" }}
            >
              {simState.minioDown ? "MinIO: Offline (Click to heal)" : "Simulate MinIO Failure"}
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
            <button
              onClick={() => handleToggle("both", "fail")}
              disabled={simLoading}
              className="btn btn-warning"
              style={{ fontSize: "0.75rem", padding: "0.5rem" }}
            >
              Simulate Total Outage
            </button>

            <button
              onClick={handleReset}
              disabled={simLoading || !simState.simulationActive}
              className="btn btn-success"
              style={{ fontSize: "0.75rem", padding: "0.5rem" }}
            >
              Restore All Providers
            </button>
          </div>
        </div>

        {/* Bidirectional Self-Healing Reconciliation */}
        <div style={{
          backgroundColor: "var(--bg-card)",
          borderRadius: "0.5rem",
          padding: "1rem",
          border: "1px solid var(--border-color)",
        }}>
          <h3 style={{ fontSize: "0.875rem", fontWeight: 600, marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
            <RefreshCwIcon className="w-4 h-4 text-blue-400" />
            <span>Bidirectional Self-Healing Engine</span>
          </h3>

          <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginBottom: "0.75rem" }}>
            Scans all out-of-sync replicas, verifies SHA-256 integrity, checks byte size via HeadObject, and heals primary or secondary storage.
          </p>

          <button
            onClick={handleReconcile}
            disabled={reconciling}
            className="btn btn-primary"
            style={{ width: "100%", fontSize: "0.85rem", padding: "0.5rem" }}
          >
            <RefreshCwIcon className={`w-4 h-4 ${reconciling ? "animate-spin" : ""}`} />
            <span>{reconciling ? "Reconciling Replicas..." : "Run Bidirectional Reconciliation"}</span>
          </button>

          {reconcileResult && (
            <div style={{
              marginTop: "0.75rem",
              padding: "0.6rem",
              backgroundColor: "var(--bg-primary)",
              borderRadius: "0.4rem",
              fontSize: "0.75rem",
              color: "var(--text-secondary)",
            }}>
              <div>Candidates Scanned: <strong>{reconcileResult.totalCandidates}</strong></div>
              <div>Primary Restored (S3): <strong style={{ color: "var(--accent-green)" }}>{reconcileResult.primaryRestored}</strong></div>
              <div>Secondary Restored (MinIO): <strong style={{ color: "var(--accent-purple)" }}>{reconcileResult.secondaryRestored}</strong></div>
              <div>Already in Sync: <strong>{reconcileResult.alreadyInSync}</strong> | Failed: <strong>{reconcileResult.failed}</strong></div>
              <div>Duration: <strong>{reconcileResult.durationMs} ms</strong></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

