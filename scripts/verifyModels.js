/**
 * Model Verification Script
 * Validates the schema definitions, default values, validations,
 * and relationships for User and ObjectMeta models without connecting to MongoDB.
 *
 * Requirements: Node.js >= 18.0.0 (Node 20+ LTS recommended)
 * Usage: node scripts/verifyModels.js
 */

import mongoose from "mongoose";
import User from "../src/models/User.js";
import ObjectMeta from "../src/models/ObjectMeta.js";

async function verifyModels() {
  console.log("=== Multi-Cloud Storage Failover Simulator: Model Verification ===\n");

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition, message) {
    totalTests++;
    if (condition) {
      console.log(`[PASS] ${message}`);
      passedTests++;
    } else {
      console.error(`[FAIL] ${message}`);
    }
  }

  // 1. Verify User Model
  console.log("--- 1. Testing User Model ---");
  const testUser = new User({
    name: "  Alice Engineer  ",
    email: "ALICE@EXAMPLE.COM  ",
    passwordHash: "$2a$10$abcdefghijklmnopqrstuvwxyz123456",
    role: "admin"
  });

  assert(testUser.name === "Alice Engineer", "User name is trimmed correctly");
  assert(testUser.email === "alice@example.com", "User email is lowercased and trimmed");
  assert(testUser.role === "admin", "User role is assigned correctly");
  assert(testUser.isActive === true, "User isActive defaults to true");

  const userJson = testUser.toJSON();
  assert(userJson.passwordHash === undefined, "User toJSON excludes passwordHash");

  const invalidUser = new User({
    name: "A", // too short
    email: "not-an-email",
    role: "superadmin" // invalid role
  });
  const userValidationError = invalidUser.validateSync();
  assert(userValidationError.errors["name"] !== undefined, "User validation rejects names < 2 characters");
  assert(userValidationError.errors["email"] !== undefined, "User validation rejects invalid email format");
  assert(userValidationError.errors["role"] !== undefined, "User validation rejects invalid role enum");
  assert(userValidationError.errors["passwordHash"] !== undefined, "User validation requires passwordHash");

  // 2. Verify ObjectMeta Model
  console.log("\n--- 2. Testing ObjectMeta Model ---");
  const testObjectId = new mongoose.Types.ObjectId();
  const testFileMeta = new ObjectMeta({
    filename: "  database_backup.tar.gz  ",
    storageKey: "backups/2026/database_backup.tar.gz",
    size: 1048576,
    checksum: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    ownerId: testObjectId
  });

  assert(testFileMeta.filename === "database_backup.tar.gz", "Filename is trimmed");
  assert(testFileMeta.contentType === "application/octet-stream", "contentType defaults to 'application/octet-stream'");
  assert(testFileMeta.replication.primary === "PENDING", "replication.primary defaults to 'PENDING'");
  assert(testFileMeta.replication.secondary === "PENDING", "replication.secondary defaults to 'PENDING'");
  assert(testFileMeta.lastAccessedFrom === null, "lastAccessedFrom defaults to null");
  assert(testFileMeta.lastAccessedAt === null, "lastAccessedAt defaults to null");
  assert(testFileMeta.ownerId.equals(testObjectId), "ownerId correctly stores reference to User");

  const fileValidationError = testFileMeta.validateSync();
  assert(!fileValidationError, "Valid ObjectMeta instance passes validation");

  // 3. Verify ObjectMeta Validation Constraints
  console.log("\n--- 3. Testing ObjectMeta Validation Constraints ---");
  const invalidFileMeta = new ObjectMeta({
    filename: "",
    storageKey: "",
    size: 0, // minimum is 1
    checksum: "",
    replication: {
      primary: "INVALID_STATUS",
      secondary: "UNKNOWN"
    },
    lastAccessedFrom: "third_party"
  });

  const objErr = invalidFileMeta.validateSync();
  assert(objErr.errors["filename"] !== undefined, "ObjectMeta requires filename");
  assert(objErr.errors["storageKey"] !== undefined, "ObjectMeta requires storageKey");
  assert(objErr.errors["size"] !== undefined, "ObjectMeta requires size >= 1");
  assert(objErr.errors["checksum"] !== undefined, "ObjectMeta requires checksum");
  assert(objErr.errors["ownerId"] !== undefined, "ObjectMeta requires ownerId");
  assert(objErr.errors["replication.primary"] !== undefined, "ObjectMeta rejects invalid primary replication status");
  assert(objErr.errors["replication.secondary"] !== undefined, "ObjectMeta rejects invalid secondary replication status");
  assert(objErr.errors["lastAccessedFrom"] !== undefined, "ObjectMeta rejects invalid lastAccessedFrom enum");

  // 4. Verify Indexes on Schemas
  console.log("\n--- 4. Testing Schema Indexes ---");
  const objectMetaIndexes = ObjectMeta.schema.indexes();
  const hasOwnerIndex = objectMetaIndexes.some(([idx]) => idx.ownerId === 1);
  const hasReplicationCompoundIndex = objectMetaIndexes.some(([idx]) => idx["replication.primary"] === 1 && idx["replication.secondary"] === 1);
  const hasSecondaryIndex = objectMetaIndexes.some(([idx]) => idx["replication.secondary"] === 1);

  assert(hasOwnerIndex, "Index on ownerId is registered");
  assert(hasReplicationCompoundIndex, "Compound index on replication.primary & replication.secondary is registered");
  assert(hasSecondaryIndex, "Index on replication.secondary is registered");

  console.log(`\nVerification complete: ${passedTests}/${totalTests} tests passed.`);
}

verifyModels().catch(console.error);

