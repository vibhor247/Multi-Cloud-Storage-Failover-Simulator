import express from "express";
import authMiddleware from "../middleware/authMiddleware.js";
import adminMiddleware from "../middleware/adminMiddleware.js";
import {
  setSimulation,
  resetSimulation,
  getSimulationStatus,
} from "../services/storage/simulationService.js";

const router = express.Router();

// Environment check: disallow simulation in production unless explicitly enabled
const environmentGuard = (req, res, next) => {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ENABLE_SIMULATION !== "true"
  ) {
    return res.status(403).json({
      success: false,
      message: "Simulation engine is disabled in production environments",
    });
  }
  next();
};

/**
 * GET /api/simulate/status
 * Get current simulation status
 */
router.get(
  "/status",
  authMiddleware,
  adminMiddleware,
  environmentGuard,
  (req, res) => {
    return res.status(200).json({
      success: true,
      simulation: getSimulationStatus(),
    });
  }
);

/**
 * POST /api/simulate
 * Control simulated outages for AWS S3 and/or MinIO
 * Body options:
 *   target: "s3" | "minio" | "both" | "none"
 *   action: "fail" | "recover"
 * Or direct flags:
 *   { s3: boolean, minio: boolean }
 */
router.post(
  "/",
  authMiddleware,
  adminMiddleware,
  environmentGuard,
  (req, res) => {
    const { target, action, s3, minio } = req.body;

    let newStatus;

    if (typeof s3 === "boolean" || typeof minio === "boolean") {
      newStatus = setSimulation({ s3, minio });
    } else if (target) {
      const isFail = action !== "recover";

      if (target === "s3") {
        newStatus = setSimulation({ s3: isFail });
      } else if (target === "minio") {
        newStatus = setSimulation({ minio: isFail });
      } else if (target === "both") {
        newStatus = setSimulation({ s3: isFail, minio: isFail });
      } else if (target === "none") {
        newStatus = resetSimulation();
      } else {
        return res.status(400).json({
          success: false,
          message: "Invalid simulation target. Must be 's3', 'minio', 'both', or 'none'.",
        });
      }
    } else {
      return res.status(400).json({
        success: false,
        message: "Please specify target ('s3'|'minio'|'both'|'none') and action ('fail'|'recover')",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Simulation state updated successfully",
      simulation: newStatus,
    });
  }
);

/**
 * POST /api/simulate/reset
 * Instantly restore all cloud storage providers to normal operational state
 */
router.post(
  "/reset",
  authMiddleware,
  adminMiddleware,
  environmentGuard,
  (req, res) => {
    const status = resetSimulation();
    return res.status(200).json({
      success: true,
      message: "All simulated failures have been reset. Cloud providers restored.",
      simulation: status,
    });
  }
);

export default router;

