import { installShiftReviewIndexes } from "./shift-review-indexes.mjs";
import { installReviewVersions } from "./shift-review-anchor.mjs";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
export const root = resolve(import.meta.dirname, "..");
export const store = resolve(
  process.env.RV_STORAGE || resolve(root, "storage"),
);
if (
  process.env.RV_TEST_MODE === "1" &&
  (!process.env.RV_STORAGE || store === resolve(root, "storage"))
)
  throw new Error("测试模式必须使用独立存储目录");
mkdirSync(store, { recursive: true });
mkdirSync(resolve(store, "uploads"), { recursive: true });
export const db = new DatabaseSync(resolve(store, "platform.sqlite"));
db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', domain TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS scenarios(id TEXT PRIMARY KEY, projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, name TEXT NOT NULL, config TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS project_members(projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, userId TEXT NOT NULL, permission TEXT NOT NULL, PRIMARY KEY(projectId,userId));
CREATE TABLE IF NOT EXISTS relation_checks(id TEXT PRIMARY KEY,projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,name TEXT NOT NULL,config TEXT NOT NULL,result TEXT NOT NULL,createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY, projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, hash TEXT NOT NULL, file TEXT NOT NULL, createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, scenarioId TEXT, name TEXT NOT NULL, status TEXT NOT NULL, progress REAL NOT NULL DEFAULT 0, config TEXT NOT NULL, result TEXT, error TEXT, createdAt TEXT NOT NULL, finishedAt TEXT);
CREATE TABLE IF NOT EXISTS run_receipts(
  projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  userId TEXT NOT NULL, operation TEXT NOT NULL, requestKey TEXT NOT NULL,
  fingerprint TEXT NOT NULL, response TEXT NOT NULL,
  PRIMARY KEY(projectId, userId, operation, requestKey)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, subject TEXT NOT NULL, projectId TEXT, createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS field_pilots(id TEXT PRIMARY KEY, projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  runId TEXT NOT NULL, name TEXT NOT NULL, actor TEXT NOT NULL, requestKey TEXT NOT NULL, fingerprint TEXT NOT NULL, createdAt TEXT NOT NULL, report TEXT NOT NULL,
  UNIQUE(projectId,actor,requestKey));
CREATE INDEX IF NOT EXISTS pilot_recent ON field_pilots(projectId,createdAt,id);
CREATE TABLE IF NOT EXISTS shift_trials(
  id TEXT PRIMARY KEY, projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  pilotId TEXT NOT NULL REFERENCES field_pilots(id) ON DELETE CASCADE,
  shiftRef TEXT NOT NULL COLLATE NOCASE, createdAt TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('frozen','closed')), record TEXT NOT NULL CHECK(json_valid(record)),
  UNIQUE(projectId,shiftRef));
CREATE INDEX IF NOT EXISTS shift_trial_recent ON shift_trials(projectId,createdAt,id);
CREATE INDEX IF NOT EXISTS shift_trial_pilot ON shift_trials(projectId,pilotId,createdAt,id);
CREATE TABLE IF NOT EXISTS shift_trial_corrections(
  id TEXT PRIMARY KEY, projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  trialId TEXT NOT NULL REFERENCES shift_trials(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version >= 2), createdAt TEXT NOT NULL,
  record TEXT NOT NULL CHECK(json_valid(record)), UNIQUE(trialId,version));
CREATE INDEX IF NOT EXISTS shift_correction_recent ON shift_trial_corrections(projectId,createdAt,id);
CREATE INDEX IF NOT EXISTS shift_correction_first ON shift_trial_corrections(projectId,trialId) WHERE version=2;
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS project_owner ON projects(owner);
CREATE INDEX IF NOT EXISTS run_project ON runs(projectId,createdAt);
CREATE INDEX IF NOT EXISTS scenario_project ON scenarios(projectId);
CREATE INDEX IF NOT EXISTS audit_actor ON audit(actor,createdAt);`);
// SQLite serializes first startup when multiple processes share an existing database.
db.exec("BEGIN IMMEDIATE");
try {
  installReviewVersions(db);
  installShiftReviewIndexes(db);
  if (!db.prepare("PRAGMA table_info(runs)").all().some(column => column.name === "sourceRunId"))
    db.exec("ALTER TABLE runs ADD COLUMN sourceRunId TEXT REFERENCES runs(id) ON DELETE SET NULL");
  db.exec("CREATE INDEX IF NOT EXISTS relation_recent ON relation_checks(projectId,createdAt,id); CREATE INDEX IF NOT EXISTS runs_recent ON runs(projectId,createdAt,id); CREATE INDEX IF NOT EXISTS asset_project ON assets(projectId); COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
}
// A local secret is unique to each installation and is never included in delivery packages.
const secretPath = resolve(store, ".auth-secret");
if (!existsSync(secretPath))
  writeFileSync(secretPath, randomBytes(48).toString("hex"), {
    mode: 0o600,
    flag: "wx",
  });
export const authSecret =
  process.env.BETTER_AUTH_SECRET || readFileSync(secretPath, "utf8");
export const now = () => new Date().toISOString();
export const id = () => randomUUID();
export function audit(actor, action, subject, projectId = null) {
  db.prepare("INSERT INTO audit VALUES(?,?,?,?,?,?)").run(
    id(),
    actor,
    action,
    subject,
    projectId,
    now(),
  );
}
export function parse(row) {
  if (!row) return row;
  return {
    ...row,
    ...("config" in row ? { config: JSON.parse(row.config) } : {}),
    ...("result" in row
      ? { result: row.result ? JSON.parse(row.result) : null }
      : {}),
  };
}
