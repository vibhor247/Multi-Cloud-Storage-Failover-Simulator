import mongoose from "mongoose";

/**
 * User Schema
 * Represents an authenticated user in the Multi-Cloud Storage Failover Simulator.
 * Supports role-based access control (RBAC) and ownership tracking for uploaded objects.
 */
const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters long"],
      maxlength: [100, "Name cannot exceed 100 characters"]
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
        "Please provide a valid email address"
      ]
    },
    passwordHash: {
      type: String,
      required: [true, "Password hash is required"]
    },
    role: {
      type: String,
      enum: {
        values: ["user", "admin"],
        message: "Role '{VALUE}' is not valid. Must be 'user' or 'admin'"
      },
      default: "user"
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      }
    }
  }
);



const User = mongoose.model("User", userSchema);

export default User;
export { User };

