import {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";

import crypto from "crypto";
import { randomUUID } from "crypto";

import {
  s3Client,
  minioClient,
  storageConfig,
} from "../../config/storage.js";

import ObjectMeta from "../../models/ObjectMeta.js";
import logger from "../../config/logger.js";
import { recordMetric } from "../metricsService.js";

// Calculate SHA-256 checksum
export function calculateChecksum(buffer) {
  return crypto
    .createHash("sha256")
    .update(buffer)
    .digest("hex");
}

// Upload file with automatic failover
export async function uploadWithFailover({
  file,
  ownerId,
}) {
  if (!file || !file.buffer) {
    throw new Error("Valid file buffer is required");
  }

  if (!ownerId) {
    throw new Error("Owner ID is required");
  }

  const checksum = calculateChecksum(file.buffer);
  const storageKey = `${randomUUID()}-${file.originalname}`;

  const commonParams = {
    Key: storageKey,
    Body: file.buffer,
    ContentType: file.mimetype || "application/octet-stream",
    Metadata: {
      sha256: checksum,
    },
  };

  let primaryStatus = "FAILED";
  let secondaryStatus = "FAILED";
  let storageLocation = null;

  // 1. Try AWS S3 first
  try {
    await s3Client.send(
      new PutObjectCommand({
        Bucket: storageConfig.primaryBucket,
        ...commonParams,
      })
    );

    primaryStatus = "OK";
    storageLocation = "primary";

    logger.info(
      { storageKey, provider: "primary", bucket: storageConfig.primaryBucket },
      "Primary storage upload succeeded"
    );
    recordMetric("UPLOAD", { filename: file.originalname, storageKey, provider: "primary" });

    // 2. Replicate to MinIO
    try {
      await minioClient.send(
        new PutObjectCommand({
          Bucket: storageConfig.secondaryBucket,
          ...commonParams,
        })
      );

      secondaryStatus = "OK";
      logger.info(
        { storageKey, provider: "secondary", bucket: storageConfig.secondaryBucket },
        "Secondary replica upload succeeded"
      );
    } catch (replicationError) {
      secondaryStatus = "FAILED";
      logger.warn(
        {
          storageKey,
          provider: "secondary",
          error: replicationError.message,
        },
        "Secondary replica upload failed (marked for reconciliation)"
      );
      recordMetric("REPLICATION_FAILURE", {
        filename: file.originalname,
        storageKey,
        provider: "secondary",
        error: replicationError.message,
      });
    }
  } catch (primaryError) {
    logger.warn(
      {
        storageKey,
        provider: "primary",
        error: primaryError.message,
      },
      "Primary storage upload failed; initiating failover to secondary"
    );
    recordMetric("FAILOVER", {
      filename: file.originalname,
      storageKey,
      from: "primary",
      to: "secondary",
      error: primaryError.message,
    });

    // 3. Fall back to MinIO
    try {
      await minioClient.send(
        new PutObjectCommand({
          Bucket: storageConfig.secondaryBucket,
          ...commonParams,
        })
      );

      secondaryStatus = "OK";
      storageLocation = "secondary";

      logger.info(
        { storageKey, provider: "secondary", bucket: storageConfig.secondaryBucket },
        "Failover to secondary storage succeeded"
      );
      recordMetric("UPLOAD", {
        filename: file.originalname,
        storageKey,
        provider: "secondary",
        failover: true,
      });
    } catch (secondaryError) {
      logger.error(
        {
          storageKey,
          error: secondaryError.message,
        },
        "Multi-cloud upload failure: both primary and secondary storage failed"
      );
      recordMetric("ERROR", {
        operation: "upload",
        filename: file.originalname,
        error: secondaryError.message,
      });

      throw new Error(
        "Upload failed on both AWS S3 and MinIO"
      );
    }
  }

  // 4. Save file metadata in MongoDB
  try {
    const metadata = await ObjectMeta.create({
      filename: file.originalname,
      storageKey,
      size: file.size || file.buffer.length,
      contentType: file.mimetype || "application/octet-stream",
      checksum,
      ownerId,
      replication: {
        primary: primaryStatus,
        secondary: secondaryStatus,
      },
      lastAccessedFrom: storageLocation,
      lastAccessedAt: new Date(),
    });

    logger.info(
      {
        fileId: metadata._id,
        storageKey,
        replication: metadata.replication,
        storageLocation,
      },
      "File metadata persisted successfully in MongoDB"
    );

    return {
      message:
        secondaryStatus === "OK"
          ? "File uploaded successfully"
          : "File uploaded to primary storage; replica failed (pending reconciliation)",
      metadata,
      storageLocation,
      checksum,
    };
  } catch (databaseError) {
    // Prevent orphaned cloud objects if metadata cannot be saved
    const cleanupTasks = [];

    if (primaryStatus === "OK") {
      cleanupTasks.push(
        s3Client.send(
          new DeleteObjectCommand({
            Bucket: storageConfig.primaryBucket,
            Key: storageKey,
          })
        )
      );
    }

    if (secondaryStatus === "OK") {
      cleanupTasks.push(
        minioClient.send(
          new DeleteObjectCommand({
            Bucket: storageConfig.secondaryBucket,
            Key: storageKey,
          })
        )
      );
    }

    await Promise.allSettled(cleanupTasks);

    throw databaseError;
  }
}

// Download file from its recorded storage location
export async function downloadFromStorage(metadata) {
  // Prioritize known healthy replica to eliminate unnecessary roundtrips
  let locations;
  if (
    metadata.replication?.primary === "FAILED" &&
    metadata.replication?.secondary === "OK"
  ) {
    locations = ["secondary", "primary"];
  } else if (
    metadata.replication?.secondary === "FAILED" &&
    metadata.replication?.primary === "OK"
  ) {
    locations = ["primary", "secondary"];
  } else {
    locations =
      metadata.lastAccessedFrom === "secondary"
        ? ["secondary", "primary"]
        : ["primary", "secondary"];
  }

  for (const location of locations) {
    try {
      const client =
        location === "primary" ? s3Client : minioClient;

      const bucket =
        location === "primary"
          ? storageConfig.primaryBucket
          : storageConfig.secondaryBucket;

      const response = await client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: metadata.storageKey,
        })
      );

      await ObjectMeta.findByIdAndUpdate(metadata._id, {
        lastAccessedFrom: location,
        lastAccessedAt: new Date(),
      });

      logger.info(
        {
          fileId: metadata._id,
          storageKey: metadata.storageKey,
          provider: location,
        },
        "File retrieved successfully from storage provider"
      );
      recordMetric("DOWNLOAD", {
        fileId: metadata._id,
        filename: metadata.filename,
        provider: location,
      });

      return response.Body;
    } catch (error) {
      logger.warn(
        {
          fileId: metadata._id,
          storageKey: metadata.storageKey,
          provider: location,
          error: error.message,
        },
        "Storage provider download failed; attempting fallback"
      );
    }
  }

  logger.error(
    {
      fileId: metadata._id,
      storageKey: metadata.storageKey,
    },
    "File download failed: object unreachable in all configured storage providers"
  );
  recordMetric("ERROR", {
    operation: "download",
    fileId: metadata._id,
    filename: metadata.filename,
    error: "Object unreachable across providers",
  });

  const error = new Error("File unavailable in both storage providers");
  error.statusCode = 503;
  throw error;
}

// Delete file from both AWS S3 and MinIO
export async function deleteFromStorage(metadata) {
  const results = {
    primary: "NOT_APPLICABLE",
    secondary: "NOT_APPLICABLE",
  };

  const tasks = [];

  // Delete from AWS S3 if not already marked DELETED
  if (metadata.replication?.primary !== "DELETED") {
    tasks.push(
      (async () => {
        try {
          await s3Client.send(
            new DeleteObjectCommand({
              Bucket: storageConfig.primaryBucket,
              Key: metadata.storageKey,
            })
          );
          results.primary = "DELETED";
          logger.info(
            { storageKey: metadata.storageKey, provider: "primary" },
            "Primary object deleted from S3"
          );
        } catch (error) {
          logger.error(
            { storageKey: metadata.storageKey, provider: "primary", error: error.message },
            "AWS S3 delete failed"
          );
          results.primary = "FAILED";
        }
      })()
    );
  } else {
    results.primary = "DELETED";
  }

  // Delete from MinIO if not already marked DELETED
  if (metadata.replication?.secondary !== "DELETED") {
    tasks.push(
      (async () => {
        try {
          await minioClient.send(
            new DeleteObjectCommand({
              Bucket: storageConfig.secondaryBucket,
              Key: metadata.storageKey,
            })
          );
          results.secondary = "DELETED";
          logger.info(
            { storageKey: metadata.storageKey, provider: "secondary" },
            "Secondary object deleted from MinIO"
          );
        } catch (error) {
          logger.error(
            { storageKey: metadata.storageKey, provider: "secondary", error: error.message },
            "MinIO delete failed"
          );
          results.secondary = "FAILED";
        }
      })()
    );
  } else {
    results.secondary = "DELETED";
  }

  await Promise.allSettled(tasks);

  const allSucceeded =
    results.primary === "DELETED" && results.secondary === "DELETED";

  if (allSucceeded) {
    recordMetric("DELETE", {
      fileId: metadata._id,
      filename: metadata.filename,
      storageKey: metadata.storageKey,
    });
  }

  return {
    allSucceeded,
    results,
  };
}
