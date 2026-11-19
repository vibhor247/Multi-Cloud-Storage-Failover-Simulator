import mongoose from "mongoose";
import { pipeline } from "node:stream/promises";
import ObjectMeta from "../models/ObjectMeta.js";

import {
  uploadWithFailover,
  downloadFromStorage,
  deleteFromStorage,
} from "../services/storage/failoverService.js";

import { reconcileFailedReplicas } from "../services/storage/reconciliationService.js";
import express from "express";
import multer from "multer";

import authMiddleware from "../middleware/authMiddleware.js";
import adminMiddleware from "../middleware/adminMiddleware.js";
import logger from "../config/logger.js";

const router = express.Router();

// GET /api/files/stats — Real-time storage metrics and replication counts for authenticated user
router.get("/stats", authMiddleware, async (req, res) => {
  try {
    const filter = { ownerId: req.user._id };

    const [totalFiles, totalBytesAgg, replicatedCount, s3OnlyCount, minioOnlyCount, pendingDeleteCount] = await Promise.all([
      ObjectMeta.countDocuments({ ...filter, status: { $ne: "PENDING_DELETE" } }),
      ObjectMeta.aggregate([
        { $match: { ...filter, status: { $ne: "PENDING_DELETE" } } },
        { $group: { _id: null, totalBytes: { $sum: "$size" } } },
      ]),
      ObjectMeta.countDocuments({
        ...filter,
        status: { $ne: "PENDING_DELETE" },
        "replication.primary": "OK",
        "replication.secondary": "OK",
      }),
      ObjectMeta.countDocuments({
        ...filter,
        status: { $ne: "PENDING_DELETE" },
        "replication.primary": "OK",
        "replication.secondary": "FAILED",
      }),
      ObjectMeta.countDocuments({
        ...filter,
        status: { $ne: "PENDING_DELETE" },
        "replication.primary": "FAILED",
        "replication.secondary": "OK",
      }),
      ObjectMeta.countDocuments({ ...filter, status: "PENDING_DELETE" }),
    ]);

    const totalBytes = totalBytesAgg.length > 0 ? totalBytesAgg[0].totalBytes : 0;

    return res.status(200).json({
      success: true,
      stats: {
        totalFiles,
        totalBytes,
        totalKilobytes: Math.round((totalBytes / 1024) * 100) / 100,
        totalMegabytes: Math.round((totalBytes / 1024 / 1024) * 100) / 100,
        replicatedCount,
        s3OnlyCount,
        minioOnlyCount,
        pendingDeleteCount,
        outOfSyncCount: s3OnlyCount + minioOnlyCount,
      },
    });
  } catch (error) {
    logger.error({ error: error.message }, "Get file stats error");
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve storage statistics",
    });
  }
});

// List user files with pagination (owner-only)
router.get("/", authMiddleware, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const skip = (page - 1) * limit;

    const filter = { ownerId: req.user._id, status: { $ne: "PENDING_DELETE" } };

    const [files, total] = await Promise.all([
      ObjectMeta.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select("filename size contentType checksum createdAt replication lastAccessedFrom lastAccessedAt")
        .lean(),
      ObjectMeta.countDocuments(filter),
    ]);

    const formattedFiles = files.map((file) => ({
      id: file._id,
      filename: file.filename,
      size: file.size,
      contentType: file.contentType,
      checksum: file.checksum,
      createdAt: file.createdAt,
      replication: file.replication,
      lastAccessedFrom: file.lastAccessedFrom,
      lastAccessedAt: file.lastAccessedAt,
    }));

    return res.status(200).json({
      success: true,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
      files: formattedFiles,
    });
  } catch (error) {
    logger.error({ error: error.message }, "List files error");

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve files",
    });
  }
});

// Download file with automatic cloud failover
router.get("/download/:id", authMiddleware, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid file ID format",
      });
    }

    // Find file belonging to the logged-in user (excluding pending deletions)
    const metadata = await ObjectMeta.findOne({
      _id: req.params.id,
      ownerId: req.user._id,
      status: { $ne: "PENDING_DELETE" },
    });

    if (!metadata) {
      return res.status(404).json({
        success: false,
        message: "File not found",
      });
    }

    // Download from AWS S3 or MinIO
    const fileStream = await downloadFromStorage(metadata);

    // Set download headers
    res.setHeader(
      "Content-Type",
      metadata.contentType || "application/octet-stream"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(metadata.filename)}`
    );

    res.setHeader("Content-Length", metadata.size);

    // Send file to user using node stream pipeline
    await pipeline(fileStream, res);
  } catch (error) {
    logger.error({ fileId: req.params.id, error: error.message }, "Download error");

    if (!res.headersSent) {
      const statusCode = error.statusCode || 500;
      return res.status(statusCode).json({
        success: false,
        message: error.message || "File download failed",
      });
    } else {
      res.destroy(error);
    }
  }
});

// Store uploaded files temporarily in memory
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // Maximum 10 MB
    files: 1,
  },
});

// POST /api/files/upload
router.post(
  "/upload",
  authMiddleware,
  (req, res, next) => {
    upload.single("file")(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({
            success: false,
            message: "File size exceeds maximum allowed limit of 10 MB",
          });
        }
        return res.status(400).json({
          success: false,
          message: `Upload error: ${err.message}`,
        });
      } else if (err) {
        return res.status(400).json({
          success: false,
          message: err.message || "File upload failed",
        });
      }
      next();
    });
  },
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "Please select a file to upload",
        });
      }

      const result = await uploadWithFailover({
        file: req.file,
        ownerId: req.user._id,
      });

      return res.status(201).json({
        success: true,
        message: result.message,
        storageLocation: result.storageLocation,
        checksum: result.checksum,
        file: result.metadata,
      });
    } catch (error) {
      logger.error({ error: error.message }, "File upload route error");

      return res.status(500).json({
        success: false,
        message: error.message || "File upload failed",
      });
    }
  }
);

// DELETE /api/files/:id — Delete object from all storage providers with consistency & retry tracking
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid file ID format",
      });
    }

    // Ensure file exists and belongs to the authenticated user
    const metadata = await ObjectMeta.findOne({
      _id: req.params.id,
      ownerId: req.user._id,
    });

    if (!metadata) {
      return res.status(404).json({
        success: false,
        message: "File not found",
      });
    }

    // Attempt deletion from S3 and MinIO
    const { allSucceeded, results } = await deleteFromStorage(metadata);

    if (allSucceeded) {
      // Both providers successfully deleted the object -> remove document from MongoDB
      await ObjectMeta.findByIdAndDelete(metadata._id);

      return res.status(200).json({
        success: true,
        message: "File deleted successfully from all storage providers",
      });
    }

    // Partial failure: persist updated state in MongoDB to support retry/reconciliation
    metadata.status = "PENDING_DELETE";
    if (results.primary === "DELETED") {
      metadata.replication.primary = "DELETED";
    }
    if (results.secondary === "DELETED") {
      metadata.replication.secondary = "DELETED";
    }
    await metadata.save();

    return res.status(207).json({
      success: false,
      message: "Partial deletion failure. File marked as PENDING_DELETE for retry.",
      details: results,
    });
  } catch (error) {
    logger.error({ fileId: req.params.id, error: error.message }, "Delete file error");

    return res.status(500).json({
      success: false,
      message: "Failed to delete file",
    });
  }
});

// Reconcile failed AWS replicas — admin only
router.post("/reconcile", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const results = await reconcileFailedReplicas();

    return res.status(200).json({
      success: true,
      message: "Reconciliation process completed",
      results,
    });
  } catch (error) {
    if (error.statusCode === 409) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }

    logger.error({ error: error.message }, "Reconciliation route error");

    return res.status(500).json({
      success: false,
      message: "Reconciliation failed",
    });
  }
});

export default router;
