import mongoose from "mongoose";

/**
 * ObjectMeta Schema
 * Stores metadata and multi-cloud replication status for files stored across
 * AWS S3 (primary) and MinIO (secondary).
 * Supports failover tracking, checksum integrity, and reconciliation workflows.
 */
const objectMetaSchema = new mongoose.Schema(
  {
    // --- File Information ---
    filename: {
      type: String,
      required: [true, "Filename is required"],
      trim: true
    },
    storageKey: {
      type: String,
      required: [true, "Storage key is required"],
      unique: true,
      trim: true
    },
    size: {
      type: Number,
      required: [true, "File size is required"],
      min: [1, "File size must be at least 1 byte"]
    },
    contentType: {
      type: String,
      default: "application/octet-stream",
      trim: true
    },
    checksum: {
      type: String,
      required: [true, "File checksum (SHA-256) is required"],
      trim: true
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Owner ID is required"]
    },

    status: {
      type: String,
      enum: {
        values: ["ACTIVE", "PENDING_DELETE"],
        message: "Status must be 'ACTIVE' or 'PENDING_DELETE'"
      },
      default: "ACTIVE"
    },

    // --- Replication Information ---
    replication: {
      primary: {
        type: String,
        enum: {
          values: ["OK", "FAILED", "PENDING", "DELETED"],
          message: "Primary replication status must be 'OK', 'FAILED', 'PENDING', or 'DELETED'"
        },
        default: "PENDING"
      },
      secondary: {
        type: String,
        enum: {
          values: ["OK", "FAILED", "PENDING", "DELETED"],
          message: "Secondary replication status must be 'OK', 'FAILED', 'PENDING', or 'DELETED'"
        },
        default: "PENDING"
      }
    },

    // --- Access Information ---
    lastAccessedFrom: {
      type: String,
      enum: {
        values: ["primary", "secondary", null],
        message: "lastAccessedFrom must be 'primary', 'secondary', or null"
      },
      default: null
    },
    lastAccessedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

// Index on ownerId for efficient user-specific file queries
objectMetaSchema.index({ ownerId: 1 });

// Indexes on replication statuses for efficient reconciliation and failover repair queries
objectMetaSchema.index({ "replication.primary": 1, "replication.secondary": 1 });
objectMetaSchema.index({ "replication.secondary": 1 });

const ObjectMeta = mongoose.model("ObjectMeta", objectMetaSchema);

export default ObjectMeta;
export { ObjectMeta };

