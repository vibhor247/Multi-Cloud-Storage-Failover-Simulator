import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "10s", target: 10 },  // Ramp-up to 10 VUs
    { duration: "20s", target: 20 },  // Ramp-up to 20 VUs
    { duration: "10s", target: 0 },   // Ramp-down
  ],
  thresholds: {
    http_req_duration: ["p(95)<1500"], // 95% of requests under 1500ms
    http_req_failed: ["rate<0.02"],    // Under 2% error rate
  },
};

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:5000";
const AUTH_TOKEN = __ENV.AUTH_TOKEN || "";

export default function () {
  const headers = {
    "Content-Type": "application/json",
  };
  if (AUTH_TOKEN) {
    headers["Authorization"] = `Bearer ${AUTH_TOKEN}`;
  }

  // 1. Diagnostic Health Check
  const healthRes = http.get(`${BASE_URL}/api/health`);
  check(healthRes, {
    "health status is 200": (r) => r.status === 200,
  });

  // 2. Paginated File Listing (Authenticated)
  if (AUTH_TOKEN) {
    const listRes = http.get(`${BASE_URL}/api/files?page=1&limit=10`, { headers });
    check(listRes, {
      "file list is 200": (r) => r.status === 200,
      "contains pagination meta": (r) => {
        try {
          const body = JSON.parse(r.body);
          return body.success === true && typeof body.pagination.total === "number";
        } catch {
          return false;
        }
      },
    });
  }

  // 3. React SPA Assets
  const assetRes = http.get(`${BASE_URL}/`);
  check(assetRes, {
    "spa served": (r) => r.status === 200,
  });

  sleep(0.5);
}

