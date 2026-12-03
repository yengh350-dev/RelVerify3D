import { Worker } from 'node:worker_threads';
let active = 0;
// Validation scans potentially large point clouds. Keep it off the API event loop.
export async function validateUploadedAsset(extension, bytes, { signal } = {}) {
  const error = (message, status, code) => Object.assign(new Error(message), { status, code });
  if (signal?.aborted) throw error('上传已取消', 499, 'UPLOAD_ABORTED');
  if (active >= 2) throw error('资产检查繁忙，请稍后重试', 429, 'ASSET_CHECK_BUSY');
  active++;
  let worker, timer, abort;
  try {
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    worker = new Worker(new URL('./asset-validation-worker.mjs', import.meta.url), {
      workerData: { extension, bytes: buffer }, transferList: [buffer],
    });
    await new Promise((resolve, reject) => {
      worker.once('message', result => result.valid ? resolve() : reject(error(result.error, result.status || 422, result.code || 'INVALID_FILE')));
      worker.once('error', reject);
      worker.once('exit', () => reject(error('资产检查进程异常退出，请重试', 503, 'ASSET_CHECK_FAILED')));
      timer = setTimeout(() => reject(error('资产检查超过 30 秒，请减小文件或检查格式', 504, 'ASSET_CHECK_TIMEOUT')), 30_000);
      abort = () => reject(error('上传已取消', 499, 'UPLOAD_ABORTED'));
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) abort();
    });
  } finally {
    clearTimeout(timer);
    if (abort) signal?.removeEventListener('abort', abort);
    await worker?.terminate().catch(() => {});
    active--;
  }
}
