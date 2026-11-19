import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 5,
  duration: "30s",
  thresholds: {
    http_req_duration: ["p(95)<300"], // 95% of requests must complete within 300ms
    http_req_failed: ["rate<0.01"],   // Less than 1% errors
  },
};

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:5000";

export default function () {
  // 1. Multi-Cloud Diagnostic Health Polling
  const healthRes = http.get(`${BASE_URL}/api/health`);
  check(healthRes, {
    "health status is 200": (r) => r.status === 200,
    "database is UP": (r) => {
      try {
        return JSON.parse(r.body).services.database.status === "UP";
      } catch {
        return false;
      }
    },
    "primary storage is UP": (r) => {
      try {
        return JSON.parse(r.body).services.primaryStorage.status === "UP";
      } catch {
        return false;
      }
    },
  });

  // 2. React Dashboard SPA Root Serving
  const rootRes = http.get(`${BASE_URL}/`);
  check(rootRes, {
    "dashboard root is 200": (r) => r.status === 200,
    "contains root div": (r) => r.body.includes('id="root"'),
  });

  sleep(1);
}

