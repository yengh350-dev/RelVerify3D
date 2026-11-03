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
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, subject TEXT NOT NULL, projectId TEXT, createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS project_owner ON projects(owner);
CREATE INDEX IF NOT EXISTS run_project ON runs(projectId,createdAt);
CREATE INDEX IF NOT EXISTS scenario_project ON scenarios(projectId);
CREATE INDEX IF NOT EXISTS audit_actor ON audit(actor,createdAt);`);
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
