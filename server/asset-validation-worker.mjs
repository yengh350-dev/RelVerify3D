import { parentPort, workerData } from 'node:worker_threads';
import { validateAssetBytes } from './asset-validation.mjs';
try {
  validateAssetBytes(workerData.extension, Buffer.from(workerData.bytes));
  parentPort.postMessage({ valid: true });
} catch (error) {
  parentPort.postMessage({ error: error.message, status: error.status, code: error.code });
}
