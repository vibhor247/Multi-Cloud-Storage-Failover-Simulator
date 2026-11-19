/**
 * promoteAdmin.js — One-time admin promotion script
 *
 * Usage (WSL terminal, from project root):
 *   ADMIN_EMAIL=your@email.com node src/scripts/promoteAdmin.js
 *
 * The email is read from the environment — never hardcode it here.
 * Run this ONCE after registering the user through the normal API.
 * The user's role in MongoDB is updated from "user" to "admin".
 */

import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

const ADMIN_EMAIL = process.env.ADMIN_EMAIL;

if (!ADMIN_EMAIL) {
  console.error(
    "Error: ADMIN_EMAIL environment variable is required.\n" +
    "Usage: ADMIN_EMAIL=your@email.com node src/scripts/promoteAdmin.js"
  );
  process.exit(1);
}

// Connect to MongoDB using the same URI as the main server
await mongoose.connect(process.env.MONGODB_URI);
console.log("MongoDB connected.");

// Dynamically import the User model (ES module)
const { default: User } = await import("../models/User.js");

const normalizedEmail = ADMIN_EMAIL.trim().toLowerCase();

const user = await User.findOne({ email: normalizedEmail });

if (!user) {
  console.error(`No user found with email: ${normalizedEmail}`);
  await mongoose.disconnect();
  process.exit(1);
}

if (user.role === "admin") {
  console.log(`User ${normalizedEmail} is already an admin. No change made.`);
  await mongoose.disconnect();
  process.exit(0);
}

user.role = "admin";
await user.save();

console.log(`✅ Success: ${normalizedEmail} has been promoted to admin.`);
console.log(`   User ID : ${user._id}`);
console.log(`   Name    : ${user.name}`);
console.log(`   Role    : ${user.role}`);

await mongoose.disconnect();
process.exit(0);

