#!/bin/zsh
cd -- "$(dirname -- "$0")" || exit 1

rv_pid=""
rv_stop() {
  if [[ -n "$rv_pid" ]]; then
    kill -TERM "$rv_pid" 2>/dev/null
    wait "$rv_pid" 2>/dev/null
    rv_pid=""
  fi
}
trap rv_stop EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
rv_fail() {
  rv_stop
  print -u2 -r -- "$1"
  if [[ -t 0 ]]; then read -r "reply?按回车关闭…"; fi
  exit 1
}

print "正在检查 RelVerify3D 运行环境…"
if [[ -x "$PWD/runtime/node" ]]; then export PATH="$PWD/runtime:$PATH"; fi
command -v node >/dev/null || rv_fail "请安装 Node.js 22.13 或更新版本后重新启动。"
node -e "let [a,b]=process.versions.node.split('.').map(Number);if(a<22||(a===22&&b<13))process.exit(1)" ||
  rv_fail "请安装 Node.js 22.13 或更新版本后重新启动。"
rv_version=$(node -p "require('./package.json').version") || rv_fail "无法读取安装包版本，请检查 package.json。"
rv_port=${PORT:-4390}
[[ "$rv_port" == <1-65535> ]] || rv_fail "PORT 必须是 1 至 65535 之间的端口号。"
rv_url="http://localhost:$rv_port"

# Historical health responses have no product field. Verify the actual branded
# app shell and read bytes from its same-origin module before opening a browser.
rv_probe() {
  node --input-type=module - "http://127.0.0.1:$rv_port" "$rv_version" <<'JS'
const [base, version] = process.argv.slice(2);
const get = (path, options) => fetch(new URL(path, base), {
  redirect: "manual", signal: AbortSignal.timeout(2500), ...options,
});
const transient = status => [408, 425, 429].includes(status) || status >= 500;
async function probe() {
  let health;
  try { health = await get("/api/v1/health"); }
  catch (e) { return e.cause?.code === "ECONNREFUSED" ? "absent" : "waiting"; }
  if (transient(health.status)) return "waiting";
  if (!health.ok) return "other";
  let payload;
  try { payload = await health.json(); }
  catch (e) { return e instanceof SyntaxError ? "other" : "waiting"; }
  const info = payload?.data;
  if (typeof info?.version !== "string" || !/^\d+\.\d+\.\d+([+-][A-Za-z0-9.-]+)?$/.test(info.version))
    return "other";
  const page = await get("/");
  if (!page.ok) return transient(page.status) ? "waiting" : "incomplete";
  const html = await page.text();
  if (!/<title>\s*RelVerify3D\b/i.test(html)) return "other";
  if (info.version !== version) return "version:" + info.version;
  if (info.status !== "online") return "waiting";
  const tag = html.match(/<script\b[^>]*>/gi)?.find(tag => /\stype=["']module["']/i.test(tag) && /\ssrc=/i.test(tag));
  const src = tag?.match(/\ssrc=["']([^"']+)["']/i)?.[1];
  if (!src || !URL.canParse(src, base) || new URL(src, base).origin !== base) return "incomplete";
  const asset = await get(src, { headers: { Range: "bytes=0-255" } });
  if (!asset.ok) return transient(asset.status) ? "waiting" : "incomplete";
  if (!/javascript|ecmascript/i.test(asset.headers.get("content-type") ?? "")) return "incomplete";
  const stream = asset.body?.getReader();
  if (!stream) return "incomplete";
  const chunk = await stream.read();
  await stream.cancel();
  const prefix = new TextDecoder().decode(chunk.value);
  return prefix.length && !/^\s*</.test(prefix) ? "ready" : "incomplete";
}
console.log(await probe().catch(() => "waiting"));
JS
}

rv_attempt=0
while true; do
  if [[ -n "$rv_pid" ]] && ! kill -0 "$rv_pid" 2>/dev/null; then
    wait "$rv_pid"
    rv_code=$?
    rv_pid=""
    rv_fail "服务已提前退出（退出码 $rv_code）。请查看上方的启动错误。"
  fi
  rv_state=$(rv_probe) || rv_fail "无法检查本地服务状态，请查看上方错误。"
  case "$rv_state" in
    ready)
      print "平台 v$rv_version 已就绪：$rv_url"
      open "$rv_url" || print "请在浏览器中输入 $rv_url"
      [[ -n "$rv_pid" ]] || exit 0
      print "保持此窗口打开。按 Ctrl+C 可停止本次启动的服务。"
      wait "$rv_pid"
      rv_code=$?
      rv_pid=""
      exit "$rv_code";;
    version:*)
      rv_fail "端口 $rv_port 上运行的是 RelVerify3D v${rv_state#version:}，当前安装包为 v$rv_version。请在原服务窗口按 Ctrl+C 停止该版本后，重新双击启动。";;
    other)
      rv_fail "端口 $rv_port 返回了其他应用的内容。请检查正在使用该端口的程序。";;
    incomplete)
      rv_fail "前端资源不完整。请从同版本安装包恢复 platform-dist 网页文件后重新启动。";;
    absent)
      if [[ -z "$rv_pid" ]]; then
        if [[ ! -d node_modules/better-auth ]]; then
          print "首次运行，正在安装锁定的运行依赖…"
          npm ci --omit=dev --legacy-peer-deps --cache "$PWD/storage/npm-cache" ||
            rv_fail "安装未完成，请检查网络后重新启动。"
        fi
        node server/index.mjs &
        rv_pid=$!
      fi;;
    waiting) ;;
    *) rv_fail "无法识别本地服务状态。";;
  esac
  if (( rv_attempt % 8 == 0 )); then
    print "正在等待服务与网页资源就绪（已等待 ${SECONDS} 秒）。iCloud 首次下载可能较慢，按 Ctrl+C 可退出。"
  fi
  (( rv_attempt++ ))
  sleep 1
done
