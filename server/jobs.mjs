import { Worker } from "node:worker_threads";
import { db, now } from "./db.mjs";
import { createJobQueue } from "./job-queue.mjs";

db.prepare(
  "UPDATE runs SET status='interrupted',error='服务重启中断任务，请重新提交',finishedAt=? WHERE status IN ('queued','running')",
).run(now());
export const { enqueue, cancel, cancelMany, jobStatus } = createJobQueue({
  db,
  Worker,
  workerURL: new URL("./worker.mjs", import.meta.url),
  now,
  maxRuntimeMs: Number(process.env.RV_JOB_TIMEOUT_MS || 300_000),
});
