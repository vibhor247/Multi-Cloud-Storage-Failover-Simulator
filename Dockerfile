# ==============================================================================
# CloudVault Multi-Cloud Storage Failover Simulator
# Production Multi-Stage Dockerfile
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build the React Client Dashboard
# ------------------------------------------------------------------------------
FROM node:22-alpine AS client-builder

WORKDIR /app/client

# Copy package definitions for cached dependency layer
COPY client/package*.json ./
RUN npm install

# Copy source and build optimized production static bundle
COPY client/ ./
RUN npm run build

# ------------------------------------------------------------------------------
# Stage 2: Production Runtime Backend
# ------------------------------------------------------------------------------
FROM node:22-alpine AS production

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

# Install production dependencies only (exclude devDependencies)
COPY package*.json ./
RUN npm install --omit=dev

# Copy backend application source
COPY --chown=node:node src/ ./src/

# Copy compiled React frontend from builder stage
COPY --chown=node:node --from=client-builder /app/client/dist ./client/dist

# Run container as non-root user for security hardening
USER node

EXPOSE 5000

# Container health check using Alpine built-in busybox wget
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget --spider -q http://localhost:5000/api/health || exit 1

CMD ["node", "src/server.js"]

