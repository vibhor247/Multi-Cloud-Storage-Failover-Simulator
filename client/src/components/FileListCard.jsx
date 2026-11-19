import React, { useState } from "react";
import { api } from "../api/client";
import { FileIcon, DownloadIcon, Trash2Icon, RefreshCwIcon, AlertTriangleIcon } from "./Icons";

export function FileListCard({
  filesData,
  loading,
  page,
  onPageChange,
  onFileDeleted,
  onRefresh,
}) {
  const [downloadingId, setDownloadingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [actionError, setActionError] = useState("");

  const files = filesData?.files || [];
  const pagination = filesData?.pagination || { total: 0, page: 1, limit: 10, totalPages: 1 };

  function formatBytes(bytes) {
    if (!bytes) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  }

  function truncate(str, len = 12) {
    if (!str) return "";
    return str.length > len ? `${str.slice(0, len)}...` : str;
  }

  async function handleDownload(file) {
    setDownloadingId(file.id);
    setActionError("");
    try {
      await api.files.download(file.id, file.filename);
      if (onRefresh) onRefresh();
    } catch (err) {
      setActionError(`Download error: ${err.message}`);
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleDelete(file) {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${file.filename}" from both AWS S3 and MinIO?`
    );
    if (!confirmed) return;

    setDeletingId(file.id);
    setActionError("");

    try {
      await api.files.delete(file.id);
      if (onFileDeleted) onFileDeleted();
    } catch (err) {
      if (err.status === 207) {
        setActionError("Partial deletion: One cloud provider failed. Object marked PENDING_DELETE.");
      } else {
        setActionError(`Delete error: ${err.message}`);
      }
      if (onRefresh) onRefresh();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="card">
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <h2 style={{ fontSize: "1.125rem", fontWeight: 600 }}>My Stored Files</h2>
          <span className="badge badge-blue">{pagination.total} Total</span>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="btn btn-secondary"
          style={{ padding: "0.35rem 0.65rem", fontSize: "0.75rem" }}
          title="Refresh files list"
        >
          <RefreshCwIcon className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {actionError && (
        <div style={{
          backgroundColor: "rgba(239, 68, 68, 0.15)",
          border: "1px solid rgba(239, 68, 68, 0.3)",
          color: "#fca5a5",
          padding: "0.75rem",
          borderRadius: "0.5rem",
          fontSize: "0.875rem",
          marginBottom: "1rem",
        }}>
          {actionError}
        </div>
      )}

      {/* Files Table */}
      {files.length === 0 ? (
        <div style={{ textAlign: "center", padding: "2.5rem 1rem", color: "var(--text-muted)" }}>
          <FileIcon className="w-8 h-8" style={{ margin: "0 auto 0.5rem", opacity: 0.5 }} />
          <p style={{ fontWeight: 500 }}>No files uploaded yet</p>
          <p style={{ fontSize: "0.75rem" }}>Upload a file above to test automatic cloud replication and failover.</p>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.875rem", textAlign: "left" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border-color)", color: "var(--text-muted)", fontSize: "0.75rem" }}>
                <th style={{ padding: "0.75rem 0.5rem" }}>FILE</th>
                <th style={{ padding: "0.75rem 0.5rem" }}>SIZE</th>
                <th style={{ padding: "0.75rem 0.5rem" }}>SHA-256</th>
                <th style={{ padding: "0.75rem 0.5rem" }}>PRIMARY (S3)</th>
                <th style={{ padding: "0.75rem 0.5rem" }}>SECONDARY (MinIO)</th>
                <th style={{ padding: "0.75rem 0.5rem" }}>LAST ACCESSED</th>
                <th style={{ padding: "0.75rem 0.5rem", textAlign: "right" }}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {files.map((file) => (
                <tr key={file.id} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                  {/* File Name */}
                  <td style={{ padding: "0.75rem 0.5rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <FileIcon className="w-4 h-4 text-blue-400 flex-shrink-0" />
                      <span style={{ fontWeight: 500, color: "var(--text-primary)" }} title={file.filename}>
                        {truncate(file.filename, 22)}
                      </span>
                    </div>
                  </td>

                  {/* Size */}
                  <td style={{ padding: "0.75rem 0.5rem", color: "var(--text-secondary)" }}>
                    {formatBytes(file.size)}
                  </td>

                  {/* SHA-256 */}
                  <td style={{ padding: "0.75rem 0.5rem" }}>
                    <span className="font-mono" style={{ fontSize: "0.75rem", color: "var(--text-muted)" }} title={file.checksum}>
                      {truncate(file.checksum, 10)}
                    </span>
                  </td>

                  {/* Primary Status */}
                  <td style={{ padding: "0.75rem 0.5rem" }}>
                    <span className={`badge ${file.replication?.primary === "OK" ? "badge-green" : "badge-red"}`}>
                      {file.replication?.primary || "PENDING"}
                    </span>
                  </td>

                  {/* Secondary Status */}
                  <td style={{ padding: "0.75rem 0.5rem" }}>
                    <span className={`badge ${file.replication?.secondary === "OK" ? "badge-green" : "badge-red"}`}>
                      {file.replication?.secondary || "PENDING"}
                    </span>
                  </td>

                  {/* Last Accessed */}
                  <td style={{ padding: "0.75rem 0.5rem" }}>
                    <span className={`badge ${file.lastAccessedFrom === "primary" ? "badge-blue" : "badge-purple"}`}>
                      {file.lastAccessedFrom || "N/A"}
                    </span>
                  </td>

                  {/* Actions */}
                  <td style={{ padding: "0.75rem 0.5rem", textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: "0.35rem" }}>
                      <button
                        onClick={() => handleDownload(file)}
                        disabled={downloadingId === file.id}
                        className="btn btn-secondary"
                        style={{ padding: "0.35rem 0.6rem", fontSize: "0.75rem" }}
                        title="Download file"
                      >
                        <DownloadIcon className="w-3.5 h-3.5" />
                        <span>{downloadingId === file.id ? "Fetching..." : "Download"}</span>
                      </button>
                      <button
                        onClick={() => handleDelete(file)}
                        disabled={deletingId === file.id}
                        className="btn btn-danger"
                        style={{ padding: "0.35rem 0.6rem", fontSize: "0.75rem" }}
                        title="Delete from all storage providers"
                      >
                        <Trash2Icon className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Controls */}
      {pagination.totalPages > 1 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "1rem", fontSize: "0.875rem" }}>
          <span style={{ color: "var(--text-muted)", fontSize: "0.75rem" }}>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
              className="btn btn-secondary"
              style={{ padding: "0.35rem 0.75rem", fontSize: "0.75rem" }}
            >
              Previous
            </button>
            <button
              onClick={() => onPageChange(page + 1)}
              disabled={page >= pagination.totalPages}
              className="btn btn-secondary"
              style={{ padding: "0.35rem 0.75rem", fontSize: "0.75rem" }}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

