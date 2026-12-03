import { Worker } from 'node:worker_threads';
/** Bound CPU work, including terminating threads, until they actually exit. */
export function createPreflightRunner({ WorkerClass = Worker, timeoutMs = 15000 } = {}) {
  let active = 0;
  return function runPreflight(config, response, extraRadius_mm = 0, mode = "stations") {
    if (response.destroyed) throw Object.assign(Error('校核请求已断开'), { status: 499 });
    if (active >= 2) throw Object.assign(Error('校核任务繁忙，请稍后重试。'), { status: 429, code: 'PREFLIGHT_BUSY' });
    active++;
    return new Promise((resolve, reject) => {
      let worker, done = false, timer;
      const finish = async (error, result) => {
        if (done) return;
        done = true; clearTimeout(timer); response.off('close', closed);
        try { await worker?.terminate(); } catch {}
        finally { active--; }
        error ? reject(error) : resolve(result);
      };
      const closed = () => finish(Object.assign(Error('校核请求已断开'), { status: 499 }));
      response.once('close', closed);
      try {
        worker = new WorkerClass(new URL(mode === 'pace' ? './worker.mjs' : './preflight-worker.mjs', import.meta.url), { workerData: {config, extraRadius_mm, mode} });
        timer = setTimeout(() => finish(Object.assign(Error('场景校核超时，请缩减任务点后重试。'), { status: 504 })), timeoutMs);
        worker.once('message', message => finish(message.error ? Error(message.error) : null, message.result));
        worker.once('error', finish);
        worker.once('exit', code => { if (!done) finish(Error(`校核进程提前退出（${code}）`)); });
      } catch (error) { finish(error); }
    });
  };
}
export const runPreflight = createPreflightRunner();
