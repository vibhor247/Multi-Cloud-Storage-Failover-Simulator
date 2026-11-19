import path from "path";
import { fileURLToPath } from "url";
import authRoutes from "./routes/authRoutes.js";
import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import connectDB from "./config/db.js";
import fileRoutes from "./routes/fileRoutes.js";
import healthRoutes from "./routes/healthRoutes.js";
import simulationRoutes from "./routes/simulationRoutes.js";
import metricRoutes from "./routes/metricRoutes.js";
import logger from "./config/logger.js";
import {
  startReconciliationSchedule,
  stopReconciliationSchedule,
} from "./services/storage/reconciliationService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, "../.env") });
const clientDist = path.join(__dirname, "../client/dist");

const app = express();

app.use(cors());
app.use(express.json());

// Structured HTTP Request Logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    logger.info(
      {
        method: req.method,
        url: req.originalUrl,
        status: res.statusCode,
        durationMs: Date.now() - start,
      },
      "HTTP request completed"
    );
  });
  next();
});

app.use("/api/auth", authRoutes);
app.use("/api/files", fileRoutes);
app.use("/api/health", healthRoutes);
app.use("/api/simulate", simulationRoutes);
app.use("/api/metrics", metricRoutes);

// Serve built React dashboard static files
app.use(express.static(clientDist));

// API 404 Handler for undefined API routes
app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    message: `API route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Single Page Application (SPA) fallback for browser navigation
app.use((req, res, next) => {
  if (req.method !== "GET") return next();
  res.sendFile(path.join(clientDist, "index.html"), (err) => {
    if (err) next();
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  logger.error(
    {
      err: {
        message: err.message,
        name: err.name,
        stack: err.stack,
      },
      method: req.method,
      url: req.originalUrl,
    },
    "Unhandled API error"
  );

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "Malformed JSON payload in request body",
    });
  }

  return res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal server error",
  });
});


const PORT = process.env.PORT || 5000;

let server;

const startServer = async () => {
  try {
    await connectDB();

    server = app.listen(PORT, () => {
      logger.info(
        { port: PORT, url: `http://localhost:${PORT}` },
        "CloudVault backend server running"
      );

      // Initialize periodic self-healing reconciliation scheduler
      if (process.env.DISABLE_RECONCILIATION_SCHEDULE !== "true") {
        const intervalMs =
          parseInt(process.env.RECONCILIATION_INTERVAL_MS, 10) || 60000;
        startReconciliationSchedule(intervalMs);
      }
    });
  } catch (error) {
    logger.error({ error: error.message }, "Server startup failed");
    process.exit(1);
  }
};

// Graceful process termination handlers
const shutdown = () => {
  logger.info("Gracefully terminating CloudVault backend server...");
  stopReconciliationSchedule();
  if (server) {
    server.close(() => {
      logger.info("HTTP server closed.");
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

startServer();
