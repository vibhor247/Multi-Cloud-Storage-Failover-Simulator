import React, { useState, useEffect } from "react";
import { api, getUser, logout as clearAuth } from "./api/client";
import { Navbar } from "./components/Navbar";
import { AuthModal } from "./components/AuthModal";
import { StorageHealthCard } from "./components/StorageHealthCard";
import { StorageStatsCard } from "./components/StorageStatsCard";
import { FileUploadCard } from "./components/FileUploadCard";
import { FileListCard } from "./components/FileListCard";
import { AdminChaosPanel } from "./components/AdminChaosPanel";
import { CloudIcon, ShieldIcon } from "./components/Icons";

export function App() {
  const [user, setUser] = useState(getUser());
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [healthData, setHealthData] = useState(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [filesData, setFilesData] = useState(null);
  const [filesLoading, setFilesLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [statsTrigger, setStatsTrigger] = useState(0);

  // Poll health diagnostics on mount and every 8 seconds
  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, 8000);
    return () => clearInterval(interval);
  }, []);

  // Fetch files whenever user logs in or page changes
  useEffect(() => {
    if (user) {
      fetchFiles(page);
    } else {
      setFilesData(null);
    }
  }, [user, page]);

  async function fetchHealth() {
    setHealthLoading(true);
    try {
      const data = await api.health.get();
      setHealthData(data);
    } catch (err) {
      if (err.data && typeof err.data === "object") {
        setHealthData(err.data);
      }
    } finally {
      setHealthLoading(false);
    }
  }

  async function fetchFiles(targetPage = 1) {
    setFilesLoading(true);
    try {
      const data = await api.files.list({ page: targetPage, limit: 10 });
      setFilesData(data);
    } catch {
      // Ignored if session expired
    } finally {
      setFilesLoading(false);
    }
  }

  function handleLogout() {
    clearAuth();
    setUser(null);
    setFilesData(null);
  }

  function handleAuthSuccess(loggedInUser) {
    setUser(loggedInUser);
    setPage(1);
    fetchFiles(1);
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      {/* Navigation Bar */}
      <Navbar
        user={user}
        onLogout={handleLogout}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      {/* Main Container */}
      <main style={{
        flex: 1,
        maxWidth: "1280px",
        width: "100%",
        margin: "0 auto",
        padding: "1.5rem 1rem",
        display: "flex",
        flexDirection: "column",
        gap: "1.5rem",
      }}>
        {/* Real-Time Storage Health Card */}
        <StorageHealthCard
          healthData={healthData}
          loading={healthLoading}
          onRefresh={fetchHealth}
        />

        {/* Real-Time Storage & Failover Summary Metrics */}
        {user && (
          <StorageStatsCard refreshTrigger={statsTrigger} />
        )}

        {/* Admin Chaos Simulator Panel (Visible to Admins) */}
        {user?.role === "admin" && (
          <AdminChaosPanel
            onSimulationChange={() => {
              fetchHealth();
              fetchFiles(page);
              setStatsTrigger((t) => t + 1);
            }}
            onReconciliationComplete={() => {
              fetchHealth();
              fetchFiles(page);
              setStatsTrigger((t) => t + 1);
            }}
          />
        )}

        {/* Authenticated Workspace */}
        {user ? (
          <>
            {/* File Upload with Real-time Progress */}
            <FileUploadCard
              onUploadComplete={() => {
                fetchFiles(1);
                fetchHealth();
                setStatsTrigger((t) => t + 1);
              }}
            />

            {/* My Files Table with Real-time Status */}
            <FileListCard
              filesData={filesData}
              loading={filesLoading}
              page={page}
              onPageChange={(newPage) => setPage(newPage)}
              onFileDeleted={() => {
                fetchFiles(page);
                setStatsTrigger((t) => t + 1);
              }}
              onRefresh={() => {
                fetchFiles(page);
                setStatsTrigger((t) => t + 1);
              }}
            />
          </>
        ) : (
          /* Unauthenticated Welcome Banner */
          <div className="card" style={{
            textAlign: "center",
            padding: "3rem 1.5rem",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "1rem",
          }}>
            <div style={{
              backgroundColor: "rgba(59, 130, 246, 0.15)",
              color: "var(--accent-blue)",
              padding: "1rem",
              borderRadius: "1rem",
            }}>
              <CloudIcon className="w-10 h-10" />
            </div>
            <div>
              <h2 style={{ fontSize: "1.5rem", fontWeight: 700, marginBottom: "0.5rem" }}>
                Multi-Cloud Storage Failover Simulator
              </h2>
              <p style={{ color: "var(--text-secondary)", maxWidth: "600px", margin: "0 auto", fontSize: "0.925rem" }}>
                CloudVault synchronizes objects between <strong>AWS S3 (ap-south-1)</strong> and <strong>MinIO (Docker)</strong>.
                Experience transparent failover, SHA-256 data integrity, and bidirectional self-healing reconciliation.
              </p>
            </div>
            <button
              onClick={() => setAuthModalOpen(true)}
              className="btn btn-primary"
              style={{ padding: "0.75rem 1.5rem", fontSize: "1rem" }}
            >
              Sign In or Register to Access CloudVault
            </button>
          </div>
        )}
      </main>

      {/* Auth Modal Popup */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      {/* Footer */}
      <footer style={{
        marginTop: "auto",
        borderTop: "1px solid var(--border-color)",
        backgroundColor: "var(--bg-secondary)",
        padding: "1.25rem 1.5rem",
        textAlign: "center",
        fontSize: "0.8rem",
        color: "var(--text-muted)",
      }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "1rem", flexWrap: "wrap" }}>
          <span>CloudVault Multi-Cloud Architecture</span>
          <span>•</span>
          <span>Primary: AWS S3 ap-south-1</span>
          <span>•</span>
          <span>Secondary: MinIO Docker</span>
          <span>•</span>
          <span>Database: MongoDB Atlas</span>
          <span>•</span>
          <span>Engine: Node.js &amp; Express</span>
        </div>
      </footer>
    </div>
  );
}

export default App;

