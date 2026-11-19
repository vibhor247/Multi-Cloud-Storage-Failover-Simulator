import {
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";

import {
  s3Client,
  minioClient,
  storageConfig,
} from "../../config/storage.js";

import ObjectMeta from "../../models/ObjectMeta.js";
import { calculateChecksum } from "./failoverService.js";
import logger from "../../config/logger.js";
import { recordMetric } from "../metricsService.js";

// In-memory concurrency lock
let isReconciling = false;

// Convert a readable stream into a Buffer
async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

/**
 * Reconcile out-of-sync multi-cloud replicas bidirectionally:
 * 1. Primary FAILED & Secondary OK -> Restores AWS S3 from MinIO
 * 2. Primary OK & Secondary FAILED -> Restores MinIO from AWS S3
 *
 * Verifies source SHA-256 checksum integrity, checks target object size via HeadObject,
 * enforces a concurrency mutex, and returns detailed recovery statistics.
 */
export async function reconcileFailedReplicas() {
  if (isReconciling) {
    const error = new Error("Reconciliation is already in progress");
    error.statusCode = 409; // HTTP 409 Conflict
    throw error;
  }

  isReconciling = true;
  const startTime = Date.now();

  try {
    // Find files needing bidirectional reconciliation (excluding pending deletions)
    const candidates = await ObjectMeta.find({
      status: { $ne: "PENDING_DELETE" },
      $or: [
        { "replication.primary": "FAILED", "replication.secondary": "OK" },
        { "replication.primary": "OK", "replication.secondary": "FAILED" },
      ],
    });

    logger.info(
      { totalCandidates: candidates.length },
      "Reconciliation process started"
    );

    const results = {
      totalCandidates: candidates.length,
      primaryRestored: 0,
      secondaryRestored: 0,
      alreadyInSync: 0,
      failed: 0,
      durationMs: 0,
      details: [],
    };

    for (const metadata of candidates) {
      const isPrimaryFailed =
        metadata.replication.primary === "FAILED" &&
        metadata.replication.secondary === "OK";

      // Configure source and target parameters based on failure direction
      const direction = isPrimaryFailed ? "MINIO_TO_S3" : "S3_TO_MINIO";
      const sourceClient = isPrimaryFailed ? minioClient : s3Client;
      const sourceBucket = isPrimaryFailed
        ? storageConfig.secondaryBucket
        : storageConfig.primaryBucket;
      const targetClient = isPrimaryFailed ? s3Client : minioClient;
      const targetBucket = isPrimaryFailed
        ? storageConfig.primaryBucket
        : storageConfig.secondaryBucket;
      const targetReplicaKey = isPrimaryFailed ? "primary" : "secondary";

      try {
        // Step 1: Download object from healthy source provider
        const sourceResponse = await sourceClient.send(
          new GetObjectCommand({
            Bucket: sourceBucket,
            Key: metadata.storageKey,
          })
        );

        const fileBuffer = await streamToBuffer(sourceResponse.Body);

        // Step 2: Verify SHA-256 checksum integrity of source object
        const checksum = calculateChecksum(fileBuffer);
        if (checksum !== metadata.checksum) {
          throw new Error(
            `Source checksum mismatch: expected ${metadata.checksum}, calculated ${checksum}`
          );
        }

        // Step 3: Check target object presence and verify cryptographic checksum integrity
        let targetAlreadyValid = false;
        try {
          const headOutput = await targetClient.send(
            new HeadObjectCommand({
              Bucket: targetBucket,
              Key: metadata.storageKey,
            })
          );

          // Fast-path: User-defined metadata SHA-256 stored during upload
          const targetMetaSha256 = headOutput.Metadata?.sha256;
          if (targetMetaSha256 && targetMetaSha256 === metadata.checksum) {
            targetAlreadyValid = true;
          } else if (headOutput.ContentLength === metadata.size) {
            // ContentLength matches: verify actual byte-level content hash to detect silent corruption
            try {
              const targetGetRes = await targetClient.send(
                new GetObjectCommand({
                  Bucket: targetBucket,
                  Key: metadata.storageKey,
                })
              );
              const targetBuffer = await streamToBuffer(targetGetRes.Body);
              const targetCalculatedSha = calculateChecksum(targetBuffer);
              if (targetCalculatedSha === metadata.checksum) {
                targetAlreadyValid = true;
              } else {
                logger.warn(
                  {
                    fileId: metadata._id,
                    expectedChecksum: metadata.checksum,
                    targetChecksum: targetCalculatedSha,
                  },
                  "Target object exists and matches size, but SHA-256 hash corrupted! Overwriting replica."
                );
              }
            } catch (readErr) {
              logger.warn({ error: readErr.message }, "Target read failed during hash verification");
            }
          } else {
            logger.warn(
              {
                fileId: metadata._id,
                expectedSize: metadata.size,
                actualSize: headOutput.ContentLength,
              },
              "Target object exists but size mismatch detected. Re-uploading replica."
            );
          }
        } catch (headError) {
          if (
            headError.name !== "NotFound" &&
            headError.$metadata?.httpStatusCode !== 404
          ) {
            logger.warn(
              { error: headError.message, targetReplicaKey },
              "Target HeadObject check failed with non-404 error"
            );
          }
        }

        // Step 4: Upload missing/corrupted replica to target provider with SHA-256 metadata
        if (!targetAlreadyValid) {
          await targetClient.send(
            new PutObjectCommand({
              Bucket: targetBucket,
              Key: metadata.storageKey,
              Body: fileBuffer,
              ContentType: metadata.contentType,
              Metadata: {
                sha256: metadata.checksum,
              },
            })
          );

          // Verify restored replica
          const verifyHead = await targetClient.send(
            new HeadObjectCommand({
              Bucket: targetBucket,
              Key: metadata.storageKey,
            })
          );
          if (verifyHead.ContentLength !== metadata.size) {
            throw new Error("Restored replica size verification failed on target provider");
          }
        }

        // Step 5: Update MongoDB metadata status to OK
        metadata.replication[targetReplicaKey] = "OK";
        await metadata.save();

        if (targetAlreadyValid) {
          results.alreadyInSync++;
        } else if (isPrimaryFailed) {
          results.primaryRestored++;
        } else {
          results.secondaryRestored++;
        }

        logger.info(
          {
            fileId: metadata._id,
            filename: metadata.filename,
            direction,
            action: targetAlreadyValid ? "VERIFIED_EXISTING" : "RESTORED",
          },
          `Replica successfully repaired (${direction})`
        );

        results.details.push({
          fileId: metadata._id,
          filename: metadata.filename,
          direction,
          status: "RECOVERED",
          action: targetAlreadyValid ? "VERIFIED_EXISTING" : "UPLOADED",
        });
      } catch (itemError) {
        results.failed++;

        logger.error(
          {
            fileId: metadata._id,
            filename: metadata.filename,
            direction,
            error: itemError.message,
          },
          "Reconciliation failed for file replica"
        );

        results.details.push({
          fileId: metadata._id,
          filename: metadata.filename,
          direction,
          status: "FAILED",
          error: itemError.message,
        });
      }
    }

    results.durationMs = Date.now() - startTime;

    logger.info(
      {
        totalCandidates: results.totalCandidates,
        primaryRestored: results.primaryRestored,
        secondaryRestored: results.secondaryRestored,
        alreadyInSync: results.alreadyInSync,
        failed: results.failed,
        durationMs: results.durationMs,
      },
      "Reconciliation process completed"
    );

    if (results.primaryRestored > 0 || results.secondaryRestored > 0) {
      recordMetric("RECOVERY", {
        count: results.primaryRestored + results.secondaryRestored,
        primaryRestored: results.primaryRestored,
        secondaryRestored: results.secondaryRestored,
        durationMs: results.durationMs,
      });
    }

    return results;
  } finally {
    isReconciling = false;
  }
}

/**
 * Optional periodic reconciliation scheduler
 */
let scheduledInterval = null;

export function startReconciliationSchedule(intervalMs = 60000) {
  if (scheduledInterval) {
    clearInterval(scheduledInterval);
  }

  logger.info({ intervalMs }, "Background reconciliation schedule initialized");

  scheduledInterval = setInterval(async () => {
    try {
      await reconcileFailedReplicas();
    } catch (err) {
      if (err.statusCode !== 409) {
        logger.error({ error: err.message }, "Scheduled reconciliation error");
      }
    }
  }, intervalMs);

  return scheduledInterval;
}

export function stopReconciliationSchedule() {
  if (scheduledInterval) {
    clearInterval(scheduledInterval);
    scheduledInterval = null;
    logger.info("Background reconciliation schedule stopped");
  }
}
