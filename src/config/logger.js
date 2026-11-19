import pino from "pino";

/**
 * CloudVault Centralized Structured Logger (Pino)
 *
 * Emits JSON logs formatted with ISO timestamps and log levels.
 * Automatically redacts sensitive fields such as passwords, JWT tokens,
 * AWS/MinIO credentials, and MongoDB connection strings.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
  redact: {
    paths: [
      "password",
      "passwordHash",
      "token",
      "jwt",
      "authorization",
      "req.headers.authorization",
      "headers.authorization",
      "*.password",
      "*.token",
      "*.authorization",
      "AWS_ACCESS_KEY_ID",
      "AWS_SECRET_ACCESS_KEY",
      "MINIO_ACCESS_KEY",
      "MINIO_SECRET_KEY",
      "JWT_SECRET",
      "MONGODB_URI",
    ],
    censor: "[REDACTED]",
  },
});

export default logger;

