#!/usr/bin/env bash
# https-proxy 服务管理脚本

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SERVER="$SCRIPT_DIR/proxy-server.js"
PID_FILE="$SCRIPT_DIR/https-proxy.pid"

[ -f "$SCRIPT_DIR/.env" ] && export $(grep -v '^#' "$SCRIPT_DIR/.env" | xargs)

get_pid() {
  [ -f "$PID_FILE" ] && cat "$PID_FILE" || echo ""
}

is_running() {
  local pid=$(get_pid)
  [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null
}

cmd_start() {
  if is_running; then
    echo "https-proxy 已在运行 (PID $(get_pid))"
    return 1
  fi
  nohup node "$SERVER" >> /dev/null 2>&1 &
  echo $! > "$PID_FILE"
  echo "https-proxy 已启动 (PID $!)"
}

cmd_stop() {
  if ! is_running; then
    echo "https-proxy 未在运行"
    rm -f "$PID_FILE"
    return 1
  fi
  local pid=$(get_pid)
  kill "$pid"
  rm -f "$PID_FILE"
  echo "https-proxy 已停止 (PID $pid)"
}

cmd_restart() {
  cmd_stop 2>/dev/null
  sleep 1
  cmd_start
}

cmd_status() {
  if is_running; then
    echo "https-proxy 运行中 (PID $(get_pid))"
  else
    echo "https-proxy 未运行"
  fi
}

cmd_logs() {
  local log_dir="${PROXY_LOG_DIR:-.}"
  local log_file="$log_dir/https-proxy.log"
  if [ ! -f "$log_file" ]; then
    echo "日志文件不存在: $log_file"
    return 1
  fi
  tail -f "$log_file"
}

case "${1:-}" in
  start)   cmd_start ;;
  stop)    cmd_stop ;;
  restart) cmd_restart ;;
  status)  cmd_status ;;
  logs)    cmd_logs ;;
  *)
    echo "用法: $0 {start|stop|restart|status|logs}"
    exit 1
    ;;
esac
