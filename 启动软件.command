#!/bin/zsh
cd "$(dirname "$0")"
if [ -x "$PWD/runtime/node" ]; then
  export PATH="$PWD/runtime:$PATH"
fi
if ! command -v node >/dev/null 2>&1; then
  print "请先安装 Node.js 22.13 或更新版本，然后重新双击本文件。"
  read "reply?按回车关闭…"
  exit 1
fi
node -e "let [a,b]=process.versions.node.split('.').map(Number);if(a<22||(a===22&&b<13))process.exit(1)"
if [ $? -ne 0 ]; then
  print "当前 Node.js 版本过低；请安装 22.13 或更新版本。"
  read "reply?按回车关闭…"
  exit 1
fi
if [ ! -d node_modules/better-auth ]; then
  print "首次运行，正在安装锁定的运行依赖…"
  npm ci --omit=dev --legacy-peer-deps --cache "$PWD/storage/npm-cache"
  if [ $? -ne 0 ]; then
    print "安装未完成。检查网络后重新启动。"
    read "reply?按回车关闭…"
    exit 1
  fi
fi
if curl --max-time 1 -fsS "http://localhost:4390/api/v1/health" >/dev/null 2>&1; then
  open "http://localhost:4390"
  exit 0
fi
node server/index.mjs &
rv_server_pid=$!
trap 'kill $rv_server_pid 2>/dev/null' EXIT INT TERM
rv_ready=0
for rv_try in {1..30}; do
  if curl --max-time 1 -fsS "http://localhost:4390/api/v1/health" >/dev/null 2>&1; then
    rv_ready=1
    open "http://localhost:4390"
    break
  fi
  sleep 0.3
done
if [ "$rv_ready" -ne 1 ]; then
  print "服务未能启动。请检查上方错误；若端口 4390 被其他程序占用，请停止那个程序后重试。"
  kill $rv_server_pid 2>/dev/null
  read "reply?按回车关闭…"
  exit 1
fi
print "平台已启动：http://localhost:4390。保持此窗口打开；Ctrl+C 停止服务。"
wait $rv_server_pid
