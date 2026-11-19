
import mongoose from "mongoose";
import { webcrypto } from "node:crypto";
import logger from "./logger.js";

// Compatibility fix for MongoDB driver
if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    logger.info("MongoDB Atlas connected successfully");
  } catch (error) {
    logger.error({ error: error.message }, "MongoDB connection failed");
    process.exit(1);
  }
};

export default connectDB;
