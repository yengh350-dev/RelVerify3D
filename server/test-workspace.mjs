import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { db, root, store } from "./db.mjs";

export const testMode = process.env.RV_TEST_MODE === "1";
const loopback = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "::ffff:127.0.0.1"]);
export function localTestAllowed(req) {
  return process.env.RV_TEST_ENTRY !== "0" &&
    loopback.has(req.socket.remoteAddress) && loopback.has(req.hostname) &&
    !req.headers["forwarded"] && !req.headers["x-forwarded-for"] &&
    !req.headers["x-forwarded-host"];
}
export const testUser = {
  id: "rv-local-test", name: "本地测试", email: "test@relverify3d.invalid",
  role: "admin", emailVerified: false,
};
export function initializeTestUser() {
  if (!testMode) return;
  const stamp = Date.now();
  db.prepare(`INSERT OR IGNORE INTO user
    (id,name,email,emailVerified,createdAt,updatedAt,role) VALUES(?,?,?,?,?,?,?)`)
    .run(testUser.id, testUser.name, testUser.email, 0, stamp, stamp, "admin");
}
export const returnUrl = process.env.RV_TEST_RETURN || "http://localhost:4390";
let child, opening;
export async function openTestWorkspace(port, origin) {
  const testPort = Number(process.env.RV_TEST_PORT || port + 1);
  const url = `http://localhost:${testPort}`;
  if (child && child.exitCode === null && !child.killed && !opening) return url;
  if (opening) return opening;
  opening = new Promise((resolveReady, reject) => {
    child = spawn(process.execPath, [resolve(root, "server/index.mjs")], {
      cwd: root,
      env: { ...process.env, PORT: String(testPort), RV_ORIGIN: url,
        RV_HOST: "127.0.0.1", RV_STORAGE: resolve(store, "local-test"),
        RV_TEST_MODE: "1", RV_TEST_ENTRY: "1", RV_TEST_RETURN: origin },
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    });
    let settled = false;
    const timer = setTimeout(() => finish(new Error("测试空间启动超时，请重试")), 15000);
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) { child?.kill(); reject(error); }
      else resolveReady(url);
    };
    child.stderr.on("data", (data) => console.error("[local-test]", data.toString().trim()));
    child.once("error", () => finish(new Error("测试空间启动失败，请检查本机运行时")));
    child.once("exit", () => {
      finish(new Error(`测试空间启动失败，请检查端口 ${testPort} 是否占用`));
      child = undefined;
    });
    child.on("message", (message) => {
      if (message?.type === "test-ready") finish();
    });
  }).finally(() => { opening = undefined; });
  return opening;
}
export function stopTestWorkspace() { child?.kill("SIGTERM"); }
