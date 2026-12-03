/** Worker lifecycle with a single terminal transition per recorded run. */
export function createJobQueue({ db, Worker, workerURL, now, maxWorkers = 2, maxRuntimeMs = 300_000 }) {
  if (!Number.isSafeInteger(maxRuntimeMs) || maxRuntimeMs < 1)
    throw new Error("maxRuntimeMs 必须为正整数毫秒数");
  const active = new Map(),
    queue = [];
  let suspended = 0;
  function pump() {
    if (suspended) return;
    while (active.size < maxWorkers && queue.length) {
      const pending = queue.shift();
      const started = db
        .prepare(
          "UPDATE runs SET status='running' WHERE id=? AND status='queued'",
        )
        .run(pending.id);
      if (!started.changes) continue;
      const job = { ...pending, settled: false, worker: null, timer: null, stopping: null };
      active.set(job.id, job);
      const current = () => !job.settled && active.get(job.id) === job;
      job.stop = () => {
        clearTimeout(job.timer);
        if (job.stopping) return job.stopping;
        // A terminating worker still consumes CPU/memory and must retain its slot.
        let termination;
        try { termination = job.worker?.terminate(); } catch {}
        job.stopping = Promise.resolve(termination).catch(() => {}).finally(() => {
          if (active.get(job.id) === job) active.delete(job.id);
          pump();
        });
        return job.stopping;
      };
      const finish = (status, result, error) => {
        if (!current()) return;
        job.settled = true;
        db.prepare(
          "UPDATE runs SET status=?,progress=?,result=?,error=?,finishedAt=? WHERE id=? AND status='running'",
        ).run(
          status,
          status === "completed" ? 1 : 0,
          result ? JSON.stringify(result) : null,
          error || null,
          now(),
          job.id,
        );
        job.stop();
      };
      try {
        job.worker = new Worker(workerURL, {
          workerData: { config: job.config },
        });
        job.timer = setTimeout(() => finish("failed", null,
          `仿真计算超过 ${maxRuntimeMs / 1000} 秒墙钟时限，已终止；请简化配置或由维护者调整 RV_JOB_TIMEOUT_MS`), maxRuntimeMs);
        job.timer.unref?.();
        job.worker.on("message", (message) => {
          if (!current()) return;
          if (message.type === "progress" && Number.isFinite(message.progress) && message.progress >= 0 && message.progress <= 1)
            db.prepare(
              "UPDATE runs SET progress=? WHERE id=? AND status='running'",
            ).run(message.progress, job.id);
          if (message.type === "result")
            finish("completed", message.result, null);
          if (message.type === "error") finish("failed", null, message.error);
        });
        job.worker.on("error", (error) =>
          finish("failed", null, error.message),
        );
        job.worker.on("exit", (code) =>
          finish("failed", null, "仿真进程异常退出 " + code),
        );
      } catch (error) {
        finish("failed", null, error.message);
      }
    }
  }
  function enqueue(id, config) {
    if (active.has(id) || queue.some((job) => job.id === id)) return;
    queue.push({ id, config });
    pump();
  }
  async function cancel(id) {
    // Commit the user's cancellation before waiting for asynchronous worker exit.
    const changed = db
      .prepare(
        "UPDATE runs SET status='cancelled',finishedAt=? WHERE id=? AND status IN ('queued','running')",
      )
      .run(now(), id).changes;
    const at = queue.findIndex((job) => job.id === id);
    if (at >= 0) queue.splice(at, 1);
    const job = active.get(id);
    if (job && !job.settled) {
      job.settled = true;
      await job.stop();
    }
    pump();
    return {
      cancelled: !!changed,
      status:
        db.prepare("SELECT status FROM runs WHERE id=?").get(id)?.status ||
        "missing",
    };
  }
  async function cancelMany(ids) {
    suspended++;
    try {
      return await Promise.all(ids.map(cancel));
    } finally {
      suspended--;
      pump();
    }
  }
  return {
    enqueue,
    cancel,
    cancelMany,
    jobStatus: () => ({
      active: active.size,
      queued: queue.length,
      maxWorkers,
    }),
  };
}
