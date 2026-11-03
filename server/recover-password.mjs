import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { hashPassword } from "better-auth/crypto";
import { db, now, audit } from "./db.mjs";
const email = process.argv[2];
if (!email) {
  console.error("用法：node server/recover-password.mjs email@example.com");
  process.exit(1);
}
const user = db.prepare("SELECT id,email FROM user WHERE email=?").get(email);
if (!user) {
  console.error("账号不存在");
  process.exit(1);
}
let muted = false;
const output = new Writable({
  write(chunk, encoding, callback) {
    if (!muted) process.stdout.write(chunk, encoding);
    callback();
  },
});
const rl = createInterface({
  input: process.stdin,
  output,
  terminal: process.stdin.isTTY,
});
try {
  process.stdout.write("新密码（至少 12 个字符，输入不回显）：");
  muted = true;
  const password = await rl.question("");
  muted = false;
  process.stdout.write("\n");
  if (password.length < 12 || password.length > 128)
    throw Error("密码长度需为 12–128 个字符");
  const hash = await hashPassword(password);
  db.exec("BEGIN");
  try {
    const r = db
      .prepare(
        "UPDATE account SET password=?,updatedAt=? WHERE userId=? AND providerId='credential'",
      )
      .run(hash, Date.now(), user.id);
    if (!r.changes) throw Error("此账号没有本地密码");
    db.prepare("DELETE FROM session WHERE userId=?").run(user.id);
    audit(user.id, "account.local-recovery", user.email);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  console.log("密码已重置，全部会话已撤销。");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  rl.close();
  db.close();
}
