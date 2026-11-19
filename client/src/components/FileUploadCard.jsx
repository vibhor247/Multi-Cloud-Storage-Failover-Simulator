import React, { useState, useRef } from "react";
import { api } from "../api/client";
import { UploadCloudIcon, CheckCircleIcon, AlertTriangleIcon } from "./Icons";

export function FileUploadCard({ onUploadComplete }) {
  const [dragActive, setDragActive] = useState(false);
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

  function handleFileSelect(selectedFile) {
    setError("");
    setResult(null);

    if (!selectedFile) return;

    if (selectedFile.size > MAX_BYTES) {
      setError(`File size (${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB) exceeds the maximum allowed limit of 10 MB.`);
      setFile(null);
      return;
    }

    setFile(selectedFile);
  }

  function handleDrag(e) {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  }

  async function handleUpload() {
    if (!file) return;

    setUploading(true);
    setProgress(0);
    setError("");
    setResult(null);

    try {
      const data = await api.files.upload(file, (percent) => {
        setProgress(percent);
      });

      setResult(data);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      if (onUploadComplete) onUploadComplete();
    } catch (err) {
      setError(err.message || "Failed to upload file");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="card">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.75rem" }}>
        <h2 style={{ fontSize: "1.125rem", fontWeight: 600 }}>Multi-Cloud File Upload</h2>
        <span className="badge badge-blue">Max 10 MB</span>
      </div>

      {/* Drag & Drop Zone */}
      <div
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => inputRef.current && inputRef.current.click()}
        style={{
          border: `2px dashed ${dragActive ? "var(--accent-blue)" : "var(--border-color)"}`,
          backgroundColor: dragActive ? "rgba(59, 130, 246, 0.05)" : "var(--bg-primary)",
          borderRadius: "0.5rem",
          padding: "1.75rem 1rem",
          textAlign: "center",
          cursor: "pointer",
          transition: "all 0.15s ease",
        }}
      >
        <input
          ref={inputRef}
          type="file"
          style={{ display: "none" }}
          onChange={(e) => handleFileSelect(e.target.files[0])}
        />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.5rem" }}>
          <div style={{
            backgroundColor: "rgba(59, 130, 246, 0.1)",
            color: "var(--accent-blue)",
            padding: "0.75rem",
            borderRadius: "50%",
          }}>
            <UploadCloudIcon className="w-6 h-6" />
          </div>
          <div>
            <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
              {file ? file.name : "Click to browse or drag and drop a file"}
            </span>
            <p style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.25rem" }}>
              {file
                ? `${(file.size / 1024).toFixed(1)} KB — Ready to upload with automatic cloud replication`
                : "Supports any document, binary, image or media up to 10 MB"}
            </p>
          </div>
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div style={{
          backgroundColor: "rgba(239, 68, 68, 0.15)",
          border: "1px solid rgba(239, 68, 68, 0.3)",
          color: "#fca5a5",
          padding: "0.75rem",
          borderRadius: "0.5rem",
          fontSize: "0.875rem",
          marginTop: "0.75rem",
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
        }}>
          <AlertTriangleIcon className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Progress Bar */}
      {uploading && (
        <div style={{ marginTop: "1rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: "0.35rem" }}>
            <span style={{ color: "var(--text-secondary)" }}>Streaming to cloud storage...</span>
            <span style={{ fontWeight: 600 }}>{progress}%</span>
          </div>
          <div style={{ width: "100%", height: "8px", backgroundColor: "var(--bg-card)", borderRadius: "4px", overflow: "hidden" }}>
            <div style={{
              width: `${progress}%`,
              height: "100%",
              backgroundColor: "var(--accent-blue)",
              transition: "width 0.2s ease",
            }} />
          </div>
        </div>
      )}

      {/* Upload Action Button */}
      {file && !uploading && (
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "1rem" }}>
          <button onClick={handleUpload} className="btn btn-primary">
            Upload to Multi-Cloud
          </button>
        </div>
      )}

      {/* Success Result Banner */}
      {result && (
        <div style={{
          backgroundColor: "rgba(16, 185, 129, 0.1)",
          border: "1px solid rgba(16, 185, 129, 0.3)",
          borderRadius: "0.5rem",
          padding: "0.85rem",
          marginTop: "1rem",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}>
            <CheckCircleIcon className="w-5 h-5 text-emerald-400" />
            <span style={{ fontWeight: 600, color: "#6ee7b7", fontSize: "0.875rem" }}>
              {result.message}
            </span>
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)", display: "grid", gap: "0.25rem" }}>
            <div>
              <strong>Storage Target: </strong>
              <span className={`badge ${result.storageLocation === "primary" ? "badge-green" : "badge-yellow"}`}>
                {result.storageLocation === "primary" ? "AWS S3 (Primary) + MinIO Replica" : "MinIO (Failover Mode)"}
              </span>
            </div>
            <div style={{ wordBreak: "break-all" }}>
              <strong>SHA-256 Checksum: </strong>
              <span className="font-mono">{result.checksum}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

