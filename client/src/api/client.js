/**
 * CloudVault API Client
 * Centralized HTTP connector with JWT authentication and upload progress tracking
 */

const API_BASE = ""; // Uses Vite proxy in dev, same-origin in production

// Token storage helpers
export function getToken() {
  return localStorage.getItem("cloudvault_token");
}

export function setToken(token) {
  if (token) {
    localStorage.setItem("cloudvault_token", token);
  } else {
    localStorage.removeItem("cloudvault_token");
  }
}

export function getUser() {
  try {
    const raw = localStorage.getItem("cloudvault_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setUser(user) {
  if (user) {
    localStorage.setItem("cloudvault_user", JSON.stringify(user));
  } else {
    localStorage.removeItem("cloudvault_user");
  }
}

export function logout() {
  localStorage.removeItem("cloudvault_token");
  localStorage.removeItem("cloudvault_user");
}

// Base fetch wrapper
async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    ...(options.headers || {}),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const contentType = response.headers.get("content-type");
  const isJson = contentType && contentType.includes("application/json");
  const data = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const error = new Error(
      data?.message || (typeof data === "string" ? data : "Request failed")
    );
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export const api = {
  // Authentication
  auth: {
    async register({ name, email, password }) {
      return request("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
    },

    async login({ email, password }) {
      const data = await request("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (data.token) {
        setToken(data.token);
        setUser(data.user);
      }
      return data;
    },
  },

  // Files
  files: {
    async list({ page = 1, limit = 10 } = {}) {
      return request(`/api/files?page=${page}&limit=${limit}`);
    },

    upload(file, onProgress) {
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        const formData = new FormData();
        formData.append("file", file);

        xhr.open("POST", `${API_BASE}/api/files/upload`);

        const token = getToken();
        if (token) {
          xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        }

        if (xhr.upload && onProgress) {
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) {
              const percent = Math.round((event.loaded / event.total) * 100);
              onProgress(percent);
            }
          };
        }

        xhr.onload = () => {
          let responseData;
          try {
            responseData = JSON.parse(xhr.responseText);
          } catch {
            responseData = { message: xhr.responseText };
          }

          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(responseData);
          } else {
            const err = new Error(responseData?.message || "Upload failed");
            err.status = xhr.status;
            reject(err);
          }
        };

        xhr.onerror = () => {
          reject(new Error("Network error during file upload"));
        };

        xhr.send(formData);
      });
    },

    async download(id, filename) {
      const token = getToken();
      const response = await fetch(`${API_BASE}/api/files/download/${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (!response.ok) {
        let errMessage = "Download failed";
        try {
          const errJson = await response.json();
          errMessage = errJson.message || errMessage;
        } catch {}
        throw new Error(errMessage);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename || `file-${id}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    },

    async delete(id) {
      return request(`/api/files/${id}`, {
        method: "DELETE",
      });
    },

    async reconcile() {
      return request("/api/files/reconcile", {
        method: "POST",
      });
    },

    async getStats() {
      return request("/api/files/stats");
    },
  },

  // Health
  health: {
    async get() {
      return request("/api/health");
    },
  },

  // Telemetry & Metrics
  metrics: {
    async get() {
      return request("/api/metrics");
    },
    async getEvents() {
      return request("/api/metrics/events");
    },
  },

  // Simulation (Admin)
  simulation: {
    async getStatus() {
      return request("/api/simulate/status");
    },

    async set({ target, action }) {
      return request("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target, action }),
      });
    },

    async reset() {
      return request("/api/simulate/reset", {
        method: "POST",
      });
    },
  },
};

