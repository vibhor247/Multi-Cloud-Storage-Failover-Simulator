import express from "express";
import { getMetricsSnapshot, systemMetrics } from "../services/metricsService.js";

const router = express.Router();

/**
 * GET /api/metrics
 * Returns real-time system performance counters, memory utilization, and recent events
 */
router.get("/", (req, res) => {
  return res.status(200).json({
    success: true,
    ...getMetricsSnapshot(),
  });
});

/**
 * GET /api/metrics/events
 * Returns the circular event buffer
 */
router.get("/events", (req, res) => {
  return res.status(200).json({
    success: true,
    totalEvents: systemMetrics.events.length,
    events: systemMetrics.events,
  });
});

export default router;
