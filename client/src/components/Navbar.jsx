import React from "react";
import { CloudIcon, LogOutIcon, ShieldIcon } from "./Icons";

export function Navbar({ user, onLogout, onOpenAuth }) {
  return (
    <header style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "1rem 1.5rem",
      backgroundColor: "var(--bg-secondary)",
      borderBottom: "1px solid var(--border-color)",
      position: "sticky",
      top: 0,
      zIndex: 50,
    }}>
      {/* Brand */}
      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
        <div style={{
          backgroundColor: "rgba(59, 130, 246, 0.15)",
          color: "var(--accent-blue)",
          padding: "0.5rem",
          borderRadius: "0.5rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}>
          <CloudIcon className="w-6 h-6" />
        </div>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span style={{ fontSize: "1.125rem", fontWeight: 700, letterSpacing: "-0.025em" }}>CloudVault</span>
            <span className="badge badge-blue" style={{ fontSize: "0.65rem" }}>Multi-Cloud</span>
          </div>
          <p style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
            AWS S3 &amp; MinIO Automatic Failover Simulator
          </p>
        </div>
      </div>

      {/* User Actions */}
      <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
        {user ? (
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              padding: "0.35rem 0.75rem",
              backgroundColor: "var(--bg-card)",
              borderRadius: "0.5rem",
              border: "1px solid var(--border-color)",
            }}>
              <span style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                backgroundColor: "var(--accent-green)",
              }} />
              <span style={{ fontSize: "0.875rem", fontWeight: 500 }}>{user.name}</span>
              <span className={`badge ${user.role === "admin" ? "badge-purple" : "badge-blue"}`} style={{ fontSize: "0.65rem" }}>
                {user.role}
              </span>
            </div>
            <button
              onClick={onLogout}
              className="btn btn-secondary"
              title="Logout from CloudVault"
              style={{ padding: "0.45rem 0.75rem" }}
            >
              <LogOutIcon className="w-4 h-4" />
              <span>Logout</span>
            </button>
          </div>
        ) : (
          <button onClick={onOpenAuth} className="btn btn-primary">
            Sign In / Register
          </button>
        )}
      </div>
    </header>
  );
}

