import express from "express";
import mongoose from "mongoose";
import { HeadBucketCommand } from "@aws-sdk/client-s3";
import { s3Client, minioClient, storageConfig } from "../config/storage.js";
import { simulationState } from "../services/storage/simulationService.js";

const router = express.Router();

/**
 * GET /api/health
 *
 * Real-time diagnostic health check across:
 * 1. MongoDB Atlas (Database)
 * 2. AWS S3 (Primary Storage)
 * 3. MinIO (Secondary Storage)
 *
 * Status evaluation:
 * - HEALTHY (200): All services operational.
 * - DEGRADED (200): Database operational, but one cloud storage provider is DOWN (failover active).
 * - UNHEALTHY (503): Database is DOWN, or both storage providers are DOWN.
 *
 * Security: Strictly sanitizes responses — zero credentials, bucket names, or connection strings exposed.
 */
router.get("/", async (req, res) => {
  const startTime = Date.now();

  const [dbResult, s3Result, minioResult] = await Promise.all([
    // Check 1: MongoDB Atlas
    (async () => {
      const start = Date.now();
      try {
        if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
          await mongoose.connection.db.admin().ping();
          return { status: "UP", latencyMs: Date.now() - start };
        }
        return { status: "DOWN", error: "Database not connected" };
      } catch (err) {
        return { status: "DOWN", error: "Ping failed" };
      }
    })(),

    // Check 2: AWS S3 (Primary Storage)
    (async () => {
      const start = Date.now();
      try {
        await s3Client.send(
          new HeadBucketCommand({ Bucket: storageConfig.primaryBucket })
        );
        return { status: "UP", latencyMs: Date.now() - start };
      } catch (err) {
        return { status: "DOWN", error: err.name || "Provider unreachable" };
      }
    })(),

    // Check 3: MinIO (Secondary Storage)
    (async () => {
      const start = Date.now();
      try {
        await minioClient.send(
          new HeadBucketCommand({ Bucket: storageConfig.secondaryBucket })
        );
        return { status: "UP", latencyMs: Date.now() - start };
      } catch (err) {
        return { status: "DOWN", error: err.name || "Provider unreachable" };
      }
    })(),
  ]);

  // Flag whether provider outages are simulated vs real infrastructure failures
  if (s3Result.status === "DOWN" && simulationState.s3Down) {
    s3Result.simulated = true;
    s3Result.note = "Outage induced by Chaos Simulation Engine";
  } else {
    s3Result.simulated = false;
  }

  if (minioResult.status === "DOWN" && simulationState.minioDown) {
    minioResult.simulated = true;
    minioResult.note = "Outage induced by Chaos Simulation Engine";
  } else {
    minioResult.simulated = false;
  }

  const isDbUp = dbResult.status === "UP";
  const isS3Up = s3Result.status === "UP";
  const isMinioUp = minioResult.status === "UP";

  let overallStatus = "UNHEALTHY";
  let httpCode = 503;

  if (isDbUp && isS3Up && isMinioUp) {
    overallStatus = "HEALTHY";
    httpCode = 200;
  } else if (isDbUp && (isS3Up || isMinioUp)) {
    // Tolerates single storage failure via multi-cloud failover
    overallStatus = "DEGRADED";
    httpCode = 200;
  } else {
    overallStatus = "UNHEALTHY";
    httpCode = 503;
  }

  return res.status(httpCode).json({
    status: overallStatus,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    totalDurationMs: Date.now() - startTime,
    simulation: {
      active: simulationState.s3Down || simulationState.minioDown,
      s3Down: simulationState.s3Down,
      minioDown: simulationState.minioDown,
    },
    services: {
      database: dbResult,
      primaryStorage: s3Result,
      secondaryStorage: minioResult,
    },
  });
});

export default router;

