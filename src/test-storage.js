
import {
  HeadBucketCommand,
} from "@aws-sdk/client-s3";

import {
  s3Client,
  minioClient,
  storageConfig,
} from "./config/storage.js";

async function testStorage() {
  console.log("\n===== CLOUDVAULT STORAGE TEST =====\n");

  // Test AWS S3
  try {
    await s3Client.send(
      new HeadBucketCommand({
        Bucket: storageConfig.primaryBucket,
      })
    );

    console.log("SUCCESS: AWS S3 is connected!");
  } catch (error) {
    console.error("FAILED: AWS S3 connection:", error.name, error.message);
  }

  // Test MinIO
  try {
    await minioClient.send(
      new HeadBucketCommand({
        Bucket: storageConfig.secondaryBucket,
      })
    );

    console.log("SUCCESS: MinIO is connected!");
  } catch (error) {
    console.error("FAILED: MinIO connection:", error.name, error.message);
  }

  console.log("\n===== TEST COMPLETED =====\n");
}

testStorage();
