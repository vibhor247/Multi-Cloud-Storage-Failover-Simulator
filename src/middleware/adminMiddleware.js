/**
 * adminMiddleware
 *
 * Must run AFTER authMiddleware, which attaches req.user.
 * Allows the request through only if req.user.role === "admin".
 * Returns 403 Forbidden for authenticated non-admin users.
 *
 * Usage in a route:
 *   router.post("/route", authMiddleware, adminMiddleware, handler)
 */
const adminMiddleware = (req, res, next) => {
  if (!req.user) {
    // authMiddleware should have caught this first, but guard anyway
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  if (req.user.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Admin access required",
    });
  }

  next();
};

export default adminMiddleware;

