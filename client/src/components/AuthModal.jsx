import React, { useState } from "react";
import { api } from "../api/client";
import { ShieldIcon, AlertTriangleIcon, CheckCircleIcon } from "./Icons";

export function AuthModal({ isOpen, onClose, onAuthSuccess }) {
  const [tab, setTab] = useState("login"); // "login" | "register"
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (tab === "register") {
        await api.auth.register({ name, email, password });
        // Automatically login after registration
        const loginData = await api.auth.login({ email, password });
        onAuthSuccess(loginData.user);
        onClose();
      } else {
        const loginData = await api.auth.login({ email, password });
        onAuthSuccess(loginData.user);
        onClose();
      }
    } catch (err) {
      setError(err.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{
      position: "fixed",
      inset: 0,
      backgroundColor: "rgba(0, 0, 0, 0.75)",
      backdropFilter: "blur(4px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 100,
      padding: "1rem",
    }}>
      <div style={{
        backgroundColor: "var(--bg-secondary)",
        border: "1px solid var(--border-color)",
        borderRadius: "0.75rem",
        width: "100%",
        maxWidth: "420px",
        overflow: "hidden",
        boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)",
      }}>
        {/* Header Tabs */}
        <div style={{
          display: "flex",
          borderBottom: "1px solid var(--border-color)",
          backgroundColor: "var(--bg-card)",
        }}>
          <button
            onClick={() => { setTab("login"); setError(""); }}
            style={{
              flex: 1,
              padding: "0.85rem",
              background: "none",
              border: "none",
              borderBottom: tab === "login" ? "2px solid var(--accent-blue)" : "none",
              color: tab === "login" ? "var(--text-primary)" : "var(--text-muted)",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Sign In
          </button>
          <button
            onClick={() => { setTab("register"); setError(""); }}
            style={{
              flex: 1,
              padding: "0.85rem",
              background: "none",
              border: "none",
              borderBottom: tab === "register" ? "2px solid var(--accent-blue)" : "none",
              color: tab === "register" ? "var(--text-primary)" : "var(--text-muted)",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Create Account
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
          {error && (
            <div style={{
              backgroundColor: "rgba(239, 68, 68, 0.15)",
              border: "1px solid rgba(239, 68, 68, 0.3)",
              color: "#fca5a5",
              padding: "0.75rem",
              borderRadius: "0.5rem",
              fontSize: "0.875rem",
            }}>
              {error}
            </div>
          )}

          {tab === "register" && (
            <div>
              <label style={{ display: "block", fontSize: "0.875rem", marginBottom: "0.35rem", color: "var(--text-secondary)" }}>
                Full Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jane Doe"
                style={{
                  width: "100%",
                  padding: "0.6rem 0.75rem",
                  backgroundColor: "var(--bg-primary)",
                  border: "1px solid var(--border-color)",
                  borderRadius: "0.5rem",
                  color: "var(--text-primary)",
                  outline: "none",
                }}
              />
            </div>
          )}

          <div>
            <label style={{ display: "block", fontSize: "0.875rem", marginBottom: "0.35rem", color: "var(--text-secondary)" }}>
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@cloudvault.com"
              style={{
                width: "100%",
                padding: "0.6rem 0.75rem",
                backgroundColor: "var(--bg-primary)",
                border: "1px solid var(--border-color)",
                borderRadius: "0.5rem",
                color: "var(--text-primary)",
                outline: "none",
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.875rem", marginBottom: "0.35rem", color: "var(--text-secondary)" }}>
              Password {tab === "register" && <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>(min 8 characters)</span>}
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              style={{
                width: "100%",
                padding: "0.6rem 0.75rem",
                backgroundColor: "var(--bg-primary)",
                border: "1px solid var(--border-color)",
                borderRadius: "0.5rem",
                color: "var(--text-primary)",
                outline: "none",
              }}
            />
          </div>

          <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
            <button
              type="button"
              onClick={onClose}
              className="btn btn-secondary"
              style={{ flex: 1 }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
              style={{ flex: 1 }}
            >
              {loading ? "Processing..." : tab === "login" ? "Sign In" : "Register"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
