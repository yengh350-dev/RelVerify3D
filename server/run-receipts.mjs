import { createHash } from "node:crypto";
import { db } from "./db.mjs";

function sortedJson(value, depth = 0) {
  if (depth > 64)
    throw Object.assign(new Error("实验配置的嵌套层数过多"), {
      status: 422, code: "VALIDATION_FAILED",
    });
  if (Array.isArray(value)) return value.map(item => sortedJson(item, depth + 1));
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value).sort().map(key => [key, sortedJson(value[key], depth + 1)]),
    );
  return value;
}

export function identifySubmission(projectId, userId, operation, key, body) {
  if (key === undefined) return null;
  if (!/^[A-Za-z0-9._:-]{1,128}$/.test(key))
    throw Object.assign(new Error("提交标识须为 1 至 128 个字母、数字或 ._:- 字符"), {
      status: 422, code: "INVALID_IDEMPOTENCY_KEY",
    });
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(sortedJson(body ?? null))).digest("hex");
  return { scope: [projectId, userId, operation, key], fingerprint };
}

export function findReceipt(identity) {
  if (!identity) return null;
  const previous = db.prepare(
    "SELECT fingerprint,response FROM run_receipts WHERE projectId=? AND userId=? AND operation=? AND requestKey=?",
  ).get(...identity.scope);
  if (!previous) return null;
  if (identity.fingerprint !== previous.fingerprint)
    throw Object.assign(new Error("该提交标识已用于另一份实验配置，请为新实验重新提交"), {
      status: 409, code: "IDEMPOTENCY_CONFLICT",
    });
  return JSON.parse(previous.response);
}

// Recheck both permission and receipt after asynchronous scene loading.
// Remain synchronous through commit, then let the caller dispatch the workers.
export function commitRuns(identity, authorize, create) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const authorized = authorize();
    const previous = findReceipt(identity);
    const data = previous ?? create(authorized);
    if (identity && !previous)
      db.prepare("INSERT INTO run_receipts VALUES(?,?,?,?,?,?)")
        .run(...identity.scope, identity.fingerprint, JSON.stringify(data));
    db.exec("COMMIT");
    return { data, replayed: Boolean(previous) };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
