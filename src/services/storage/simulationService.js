import logger from "../../config/logger.js";

/**
 * CloudVault Safe Failure Simulation Engine
 *
 * Enables in-memory simulation of cloud provider outages (AWS S3, MinIO, or both)
 * without touching .env, modifying credentials, or dropping docker containers.
 * Allows live failover, health degradation, and reconciliation demonstrations.
 */

export const simulationState = {
  s3Down: false,
  minioDown: false,
};

/**
 * Configure simulation state
 * @param {Object} options
 * @param {boolean} [options.s3] - Set S3 failure status
 * @param {boolean} [options.minio] - Set MinIO failure status
 */
export function setSimulation({ s3, minio }) {
  if (typeof s3 === "boolean") {
    simulationState.s3Down = s3;
  }
  if (typeof minio === "boolean") {
    simulationState.minioDown = minio;
  }

  logger.warn(
    { simulationState },
    "Storage failure simulation state changed"
  );

  return { ...simulationState };
}

/**
 * Reset all simulated failures to normal operational state
 */
export function resetSimulation() {
  simulationState.s3Down = false;
  simulationState.minioDown = false;

  logger.info(
    { simulationState },
    "Storage failure simulation reset: all providers operational"
  );

  return { ...simulationState };
}

/**
 * Retrieve current simulation status
 */
export function getSimulationStatus() {
  return {
    simulationActive: simulationState.s3Down || simulationState.minioDown,
    ...simulationState,
  };
}

