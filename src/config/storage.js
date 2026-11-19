
import { S3Client } from "@aws-sdk/client-s3";
import { NodeHttpHandler } from "@smithy/node-http-handler";
import dotenv from "dotenv";
import { simulationState } from "../services/storage/simulationService.js";

dotenv.config();

// HTTP request handler with connection and request socket timeouts
const requestHandler = new NodeHttpHandler({
  connectionTimeout: 5000, // 5 seconds to establish TCP connection
  requestTimeout: 15000,    // 15 seconds maximum socket idle timeout
});

// AWS S3 - Primary Storage client configuration
// Falls back to EC2 IAM Role (IMDSv2) via the AWS SDK default credential chain if keys are omitted
const s3ClientConfig = {
  region: process.env.AWS_REGION || "ap-south-1",
  requestHandler,
  maxAttempts: 2, // Limit retry loops to avoid stalling clients
};

if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
  s3ClientConfig.credentials = {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  };
}

const rawS3Client = new S3Client(s3ClientConfig);

// MinIO - Secondary Storage client
const rawMinioClient = new S3Client({
  region: process.env.MINIO_REGION || "us-east-1",
  endpoint: process.env.MINIO_ENDPOINT,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.MINIO_ACCESS_KEY,
    secretAccessKey: process.env.MINIO_SECRET_KEY,
  },
  requestHandler,
  maxAttempts: 2,
});

const originalS3Send = rawS3Client.send.bind(rawS3Client);
const originalMinioSend = rawMinioClient.send.bind(rawMinioClient);

// Intercepted client instances that observe in-memory failure simulation
export const s3Client = {
  send: async (command, options) => {
    if (simulationState.s3Down) {
      const error = new Error(
        "SimulatedProviderOutage: AWS S3 simulated network failure (503 Service Unavailable)"
      );
      error.name = "TimeoutError";
      error.$metadata = { httpStatusCode: 503 };
      throw error;
    }
    return originalS3Send(command, options);
  },
};

export const minioClient = {
  send: async (command, options) => {
    if (simulationState.minioDown) {
      const error = new Error(
        "SimulatedProviderOutage: MinIO simulated network failure (503 Service Unavailable)"
      );
      error.name = "TimeoutError";
      error.$metadata = { httpStatusCode: 503 };
      throw error;
    }
    return originalMinioSend(command, options);
  },
};

export const storageConfig = {
  primaryBucket: process.env.S3_BUCKET,
  secondaryBucket: process.env.MINIO_BUCKET,
};
