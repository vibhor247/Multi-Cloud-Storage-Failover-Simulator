import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "10s", target: 15 }, // Warm-up
    { duration: "25s", target: 25 }, // Stress phase
    { duration: "10s", target: 0 },  // Cool-down
  ],
  thresholds: {
    http_req_duration: ["p(95)<1500"], // Under 1500ms during failover
    http_req_failed: ["rate<0.05"],    // Less than 5% failure under chaos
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

  // 1. Health check - Should remain 200 OK whether HEALTHY or DEGRADED
  const healthRes = http.get(`${BASE_URL}/api/health`);
  check(healthRes, {
    "health status is 200 during stress": (r) => r.status === 200,
    "status is HEALTHY or DEGRADED": (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.status === "HEALTHY" || body.status === "DEGRADED";
      } catch {
        return false;
      }
    },
  });

  // 2. Paginated File Query under stress
  if (AUTH_TOKEN) {
    const listRes = http.get(`${BASE_URL}/api/files?page=1&limit=20`, { headers });
    check(listRes, {
      "files listed under stress": (r) => r.status === 200,
    });
  }

  // 3. Fallback check for simulated outage endpoint
  const statusRes = http.get(`${BASE_URL}/api/simulate/status`, { headers });
  check(statusRes, {
    "simulation status is 200": (r) => r.status === 200,
    "simulation state returned": (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.success === true && typeof body.simulation === "object";
      } catch {
        return false;
      }
    },
  });

  sleep(0.3);
}

