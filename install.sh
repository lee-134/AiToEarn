#!/usr/bin/env bash
#
# AiToEarn 一键部署脚本（适用于已安装 1Panel / Docker 的 Linux 服务器）
#
# 用法：
#   bash install.sh                 # 完整部署并等待 http://<公网IP>:8080 就绪
#   bash install.sh --config-only   # 只拉代码 + 写配置，不启动容器
#   bash install.sh --help
#
# 可通过环境变量覆盖：
#   PUBLIC_HOST=1.2.3.4   APP_DIR=/opt/aitoearn   HTTP_PORT=8080   READY_TIMEOUT=900
#
# 特性：幂等、可重试；已填写过的密钥不会被覆盖；全程不打印密钥值。

set -Eeuo pipefail
IFS=$'\n\t'

PUBLIC_HOST="${PUBLIC_HOST:-116.198.228.67}"
APP_DIR="${APP_DIR:-/opt/aitoearn}"
REPO_URL="${REPO_URL:-https://github.com/yikart/AiToEarn.git}"
HTTP_PORT="${HTTP_PORT:-8080}"
READY_TIMEOUT="${READY_TIMEOUT:-900}"
MIN_MEM_GB=8
CONFIG_ONLY=0
DC=()

PUBLIC_URL="http://${PUBLIC_HOST}"
[ "$HTTP_PORT" = "80" ] || PUBLIC_URL="${PUBLIC_URL}:${HTTP_PORT}"

# ---------- 输出 ----------
log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
ok() { printf '[ OK ] %s\n' "$*"; }
warn() { printf '[警告] %s\n' "$*" >&2; }
die() {
  printf '\n[失败] %s\n' "$*" >&2
  printf '下一步建议：\n' >&2
  printf '  1) 按上面的提示修复问题后，重新执行同一命令即可（脚本幂等，可反复重试）。\n' >&2
  printf '  2) 查看容器状态：cd %s && docker compose ps\n' "$APP_DIR" >&2
  printf '  3) 查看容器日志：cd %s && docker compose logs --tail=100\n' "$APP_DIR" >&2
  printf '  4) 如需只写配置不启动容器：bash %s --config-only\n' "$0" >&2
  exit 1
}
trap 'printf "\n[失败] 脚本在第 %s 行意外中断，请把上方报错发回排查。\n" "$LINENO" >&2' ERR

usage() {
  cat <<EOF
AiToEarn 一键部署脚本

  bash $0                 部署并等待 ${PUBLIC_URL} 就绪
  bash $0 --config-only   只拉取代码并写入配置，不启动容器
  bash $0 --help          显示本帮助

可覆盖的环境变量：
  PUBLIC_HOST     对外访问的域名或 IP，默认 116.198.228.67
  APP_DIR         代码安装目录，默认 /opt/aitoearn
  HTTP_PORT       nginx 映射端口，默认 8080
  READY_TIMEOUT   等待就绪的超时秒数，默认 900
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --config-only) CONFIG_ONLY=1 ;;
    -h | --help) usage; exit 0 ;;
    *) usage; die "无法识别的参数：$1" ;;
  esac
  shift
done

# ---------- 工具函数 ----------
gen_secret() {
  openssl rand -hex 32
}

# 读取 config.yaml 顶层两空格缩进的键值（兼容 'x' / "x" / 空值）
yaml_get() {
  sed -n "s/^  $2:[[:space:]]*['\"]\{0,1\}\([^'\"]*\)['\"]\{0,1\}[[:space:]]*\$/\1/p" "$1" | head -n 1
}

# 读取 config.yaml 中 aiClient 段下的 token
yaml_get_ai_token() {
  sed -n "/^aiClient:/,/^[a-zA-Z]/ s|^  token:[[:space:]]*['\"]\{0,1\}\([^'\"]*\)['\"]\{0,1\}[[:space:]]*\$|\1|p" "$1" | head -n 1
}

# 读取 .env 中的值
env_get() {
  [ -f "$1" ] || return 0
  sed -n "s/^$2=//p" "$1" | head -n 1
}

backup_file() {
  local f=$1
  [ -f "$f" ] || return 0
  local bak="${f}.bak.$(date +%Y%m%d%H%M%S)"
  if [ -e "$bak" ]; then
    return 0
  fi
  cp -a "$f" "$bak"
  ok "已备份 $(basename "$f") -> $(basename "$bak")"
}

# 写入顶层键（值为空才写，需 call 前自行保证为空）
yaml_write_top() {
  local f=$1 k=$2 v=$3
  sed -i "0,/^  ${k}: *['\"]* *\$/s//  ${k}: '${v}'/" "$f"
}

# 写入 aiClient.token（限制在 aiClient 段内替换）
yaml_write_ai_token() {
  local f=$1 v=$2
  sed -i "/^aiClient:/,/^[a-zA-Z]/ s|^  token: *['\"]* *\$|  token: '${v}'|" "$f"
}

check_secret_len() {
  local name=$1 value=$2 file=$3
  if [ -n "$value" ] && [ "${#value}" -lt 32 ]; then
    die "${file} 中的 ${name} 已有值但长度不足 32 字符，服务启动会校验失败。请手动把 ${name} 清空（改成 ''）或替换为 ≥32 字符的随机串后重试；脚本不会覆盖你已填写的值。"
  fi
}

# ---------- 1. 环境检查 ----------
log "目标访问地址：${PUBLIC_URL}"
log "代码目录：${APP_DIR}"

if [ "$CONFIG_ONLY" -eq 0 ]; then
  command -v docker > /dev/null 2>&1 || die "未检测到 docker。请先在 1Panel「应用商店 / 主机 -> 终端」安装 Docker（含 Compose 插件），或在服务器执行：curl -fsSL https://get.docker.com | bash -s docker，然后重新运行本脚本。"

  if docker compose version > /dev/null 2>&1; then
    DC=(docker compose)
  elif command -v docker-compose > /dev/null 2>&1; then
    DC=(docker-compose)
    warn "检测到旧版 docker-compose，建议升级到 docker compose v2 插件版本。"
  else
    die "docker 已安装，但 docker compose 不可用。请安装 Docker Compose 插件（1Panel 主机 -> 应用商店安装 docker compose，或 apt install docker-compose-plugin），然后重新运行。"
  fi

  docker info > /dev/null 2>&1 || die "docker 命令存在但无法连接守护进程（daemon）。请确认 Docker 服务已启动：systemctl start docker，并检查当前用户是否在 docker 组内（或使用 root / sudo 运行）。"
  ok "docker 与 docker compose 可用（${DC[*]}）"
else
  log "已启用 --config-only，跳过 docker 检查与容器启动。"
fi

if [ -r /proc/meminfo ]; then
  mem_kb=$(awk '/^MemTotal:/{print $2}' /proc/meminfo)
  mem_gb=$((mem_kb / 1024 / 1024))
  if [ "$mem_gb" -lt "$MIN_MEM_GB" ]; then
    warn "当前内存约 ${mem_gb}G，低于建议的 ${MIN_MEM_GB}G。MongoDB 副本集 + Redis + 多个 Node 服务可能启动缓慢或 OOM，建议先扩容再部署。脚本继续执行。"
  else
    ok "内存约 ${mem_gb}G，满足建议值 ${MIN_MEM_GB}G"
  fi
fi

# ---------- 2. 获取代码 ----------
command -v git > /dev/null 2>&1 || die "未检测到 git，无法克隆仓库。替代方案：①在 1Panel「文件」中把 AiToEarn 源码上传/解压到 ${APP_DIR}；②或执行：mkdir -p ${APP_DIR} && curl -fL https://github.com/yikart/AiToEarn/archive/refs/heads/main.tar.gz | tar -xz -C ${APP_DIR} --strip-components=1。完成后重新运行本脚本。"

if [ ! -d "$APP_DIR/.git" ]; then
  if [ -d "$APP_DIR" ] && [ -n "$(ls -A "$APP_DIR" 2> /dev/null)" ]; then
    die "${APP_DIR} 已存在且不是 git 仓库。请清空该目录（mv ${APP_DIR} ${APP_DIR}.old）后重试，避免覆盖你已有的文件。"
  fi
  mkdir -p "$APP_DIR" || die "无法创建 ${APP_DIR}，请使用 root 运行（sudo bash $0）或指定可写目录：APP_DIR=\$HOME/aitoearn bash $0"
  log "正在克隆 ${REPO_URL} ..."
  git clone --quiet "$REPO_URL" "$APP_DIR" || die "git clone 失败：请检查服务器网络/代理能否访问 github.com；必要时改用 1Panel 文件管理上传源码到 ${APP_DIR}。"
  ok "代码已克隆到 ${APP_DIR}"
else
  git config --global --add safe.directory "$APP_DIR" 2> /dev/null || true
  log "目录已存在，执行 git pull 更新 ..."
  if git -C "$APP_DIR" pull --ff-only --quiet; then
    ok "代码已更新到最新"
  else
    warn "git pull 未能快进（config.yaml / nginx.conf 已被本脚本改写，属预期情况），继续使用现有代码。若确需对齐上游：cd ${APP_DIR} && git stash && git pull --ff-only && git stash pop（会提示冲突，需手工合并）。"
  fi
fi

SERVER_CONF="$APP_DIR/project/aitoearn-backend/apps/aitoearn-server/config/config.yaml"
AI_CONF="$APP_DIR/project/aitoearn-backend/apps/aitoearn-ai/config/config.yaml"
NGINX_CONF="$APP_DIR/nginx/nginx.conf"
WEB_ENV="$APP_DIR/project/aitoearn-web/.env.production"
ENV_FILE="$APP_DIR/.env"

for f in "$APP_DIR/docker-compose.yml" "$SERVER_CONF" "$AI_CONF" "$NGINX_CONF"; do
  [ -f "$f" ] || die "找不到 ${f}，仓库结构可能与脚本预期不一致（上游可能已调整目录）。请核对后修改脚本中的路径。"
done

# ---------- 3. 生成并写入密钥 ----------
command -v openssl > /dev/null 2>&1 || die "未检测到 openssl，无法生成随机密钥。请先安装：apt install -y openssl（或 yum install -y openssl），然后重新运行。"

# JWT_SECRET 必须与 server 侧 auth.secret 一致；exec 时 aitoearn-init 用它签发自动登录 token
SECRET=$(yaml_get "$SERVER_CONF" secret)
[ -n "$SECRET" ] || SECRET=$(env_get "$ENV_FILE" JWT_SECRET)
[ -n "$SECRET" ] || SECRET=$(gen_secret)

# server -> ai 的内部调用令牌：server.aiClient.token 必须等于 ai.auth.internalToken
AI_TOKEN=$(yaml_get_ai_token "$SERVER_CONF")
[ -n "$AI_TOKEN" ] || AI_TOKEN=$(yaml_get "$AI_CONF" internalToken)
[ -n "$AI_TOKEN" ] || AI_TOKEN=$(gen_secret)

# server 自身校验内部调用用的 internalToken
INTERNAL_TOKEN=$(yaml_get "$SERVER_CONF" internalToken)
[ -n "$INTERNAL_TOKEN" ] || INTERNAL_TOKEN=$(gen_secret)

check_secret_len "auth.secret" "$(yaml_get "$SERVER_CONF" secret)" "$SERVER_CONF"
check_secret_len "auth.internalToken" "$(yaml_get "$SERVER_CONF" internalToken)" "$SERVER_CONF"
check_secret_len "aiClient.token" "$(yaml_get_ai_token "$SERVER_CONF")" "$SERVER_CONF"
check_secret_len "auth.secret" "$(yaml_get "$AI_CONF" secret)" "$AI_CONF"
check_secret_len "auth.internalToken" "$(yaml_get "$AI_CONF" internalToken)" "$AI_CONF"

# 3.1 server 侧 auth.secret
if [ -n "$(yaml_get "$SERVER_CONF" secret)" ]; then
  ok "server auth.secret 已有值，跳过（不覆盖）"
else
  backup_file "$SERVER_CONF"
  yaml_write_top "$SERVER_CONF" secret "$SECRET"
  [ "$(yaml_get "$SERVER_CONF" secret)" = "$SECRET" ] || die "写入 server auth.secret 失败，请检查 ${SERVER_CONF} 的格式（期望两空格缩进的 auth.secret: ''）。"
  ok "已写入 server auth.secret（值不打印）"
fi

# 3.2 server 侧 auth.internalToken
if [ -n "$(yaml_get "$SERVER_CONF" internalToken)" ]; then
  ok "server auth.internalToken 已有值，跳过（不覆盖）"
else
  backup_file "$SERVER_CONF"
  yaml_write_top "$SERVER_CONF" internalToken "$INTERNAL_TOKEN"
  [ "$(yaml_get "$SERVER_CONF" internalToken)" = "$INTERNAL_TOKEN" ] || die "写入 server auth.internalToken 失败，请检查 ${SERVER_CONF} 的格式。"
  ok "已写入 server auth.internalToken（值不打印）"
fi

# 3.3 server 侧 aiClient.token
if [ -n "$(yaml_get_ai_token "$SERVER_CONF")" ]; then
  ok "server aiClient.token 已有值，跳过（不覆盖）"
else
  backup_file "$SERVER_CONF"
  yaml_write_ai_token "$SERVER_CONF" "$AI_TOKEN"
  [ "$(yaml_get_ai_token "$SERVER_CONF")" = "$AI_TOKEN" ] || die "写入 server aiClient.token 失败，请检查 ${SERVER_CONF} 中 aiClient 段是否存在 token: ''。"
  ok "已写入 server aiClient.token（值不打印）"
fi

# 3.4 ai 侧 auth.secret（必须与 server 一致，用于校验同一批用户 JWT）
if [ -n "$(yaml_get "$AI_CONF" secret)" ]; then
  if [ "$(yaml_get "$AI_CONF" secret)" != "$(yaml_get "$SERVER_CONF" secret)" ]; then
    warn "ai 侧 auth.secret 与 server 侧不一致且已有值，未覆盖。两侧不一致会导致 ai 校验用户 token 失败，请手动统一。"
  else
    ok "ai auth.secret 与 server 一致，跳过"
  fi
else
  backup_file "$AI_CONF"
  yaml_write_top "$AI_CONF" secret "$(yaml_get "$SERVER_CONF" secret)"
  [ "$(yaml_get "$AI_CONF" secret)" = "$(yaml_get "$SERVER_CONF" secret)" ] || die "写入 ai auth.secret 失败，请检查 ${AI_CONF} 的格式。"
  ok "已写入 ai auth.secret（与 server 一致，值不打印）"
fi

# 3.5 ai 侧 auth.internalToken（必须等于 server 的 aiClient.token，否则 server -> ai 调用 401）
if [ -n "$(yaml_get "$AI_CONF" internalToken)" ]; then
  if [ "$(yaml_get "$AI_CONF" internalToken)" != "$(yaml_get_ai_token "$SERVER_CONF")" ]; then
    warn "ai 侧 internalToken 与 server 侧 aiClient.token 不一致且已有值，未覆盖。server 调用 ai 会返回 401，请手动统一这两处取值。"
  else
    ok "ai auth.internalToken 与 server aiClient.token 一致，跳过"
  fi
else
  backup_file "$AI_CONF"
  yaml_write_top "$AI_CONF" internalToken "$(yaml_get_ai_token "$SERVER_CONF")"
  [ "$(yaml_get "$AI_CONF" internalToken)" = "$(yaml_get_ai_token "$SERVER_CONF")" ] || die "写入 ai auth.internalToken 失败，请检查 ${AI_CONF} 的格式。"
  ok "已写入 ai auth.internalToken（与 server aiClient.token 一致，值不打印）"
fi

# 3.6 写入 .env 的 JWT_SECRET（docker-compose 的 aitoearn-init 依赖它，缺了会直接启动失败）
if [ "$(env_get "$ENV_FILE" JWT_SECRET)" = "$(yaml_get "$SERVER_CONF" secret)" ]; then
  ok ".env 中 JWT_SECRET 已与 server auth.secret 一致，跳过"
else
  if [ -f "$ENV_FILE" ] && grep -q '^JWT_SECRET=' "$ENV_FILE"; then
    sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(yaml_get "$SERVER_CONF" secret)|" "$ENV_FILE"
  else
    [ -f "$ENV_FILE" ] || : > "$ENV_FILE"
    printf 'JWT_SECRET=%s\n' "$(yaml_get "$SERVER_CONF" secret)" >> "$ENV_FILE"
  fi
  chmod 600 "$ENV_FILE"
  ok "已写入 ${ENV_FILE} 的 JWT_SECRET（与 server auth.secret 一致，值不打印）"
fi
chmod 600 "$ENV_FILE"

# ---------- 4. 改 nginx CORS 白名单与前端访问地址 ----------
IP_RE="${PUBLIC_HOST//./\\.}"        # nginx 正则中的字面点：116\.198\.228\.67
IP_SED="${IP_RE//\\/\\\\}"           # sed 追加文本中需再转义一层

if grep -qF "https?://${IP_RE}" "$NGINX_CONF"; then
  ok "nginx CORS 白名单已包含 ${PUBLIC_HOST}，跳过"
else
  backup_file "$NGINX_CONF"
  sed -i "\|^        \"~^https?://127|a\\
        \"~^https?://${IP_SED}(:[0-9]+)?\$\\\" \$http_origin;" "$NGINX_CONF"
  grep -qF "https?://${IP_RE}" "$NGINX_CONF" || die "写入 nginx CORS 白名单失败。请手动在 ${NGINX_CONF} 的 map \$http_origin \$cors_origin 中加一行：\"~^https?://${IP_RE}(:[0-9]+)?\$\" \$http_origin;"
  ok "nginx CORS 白名单已加入 ${PUBLIC_HOST}（其余来源保留）"
fi

if [ -f "$WEB_ENV" ]; then
  if [ "$(env_get "$WEB_ENV" NEXT_PUBLIC_HOST_URL)" = "$PUBLIC_URL" ]; then
    ok "前端 NEXT_PUBLIC_HOST_URL 已是 ${PUBLIC_URL}，跳过"
  else
    backup_file "$WEB_ENV"
    if grep -q '^NEXT_PUBLIC_HOST_URL=' "$WEB_ENV"; then
      sed -i "s|^NEXT_PUBLIC_HOST_URL=.*|NEXT_PUBLIC_HOST_URL=${PUBLIC_URL}|" "$WEB_ENV"
    else
      printf 'NEXT_PUBLIC_HOST_URL=%s\n' "$PUBLIC_URL" >> "$WEB_ENV"
    fi
    [ "$(env_get "$WEB_ENV" NEXT_PUBLIC_HOST_URL)" = "$PUBLIC_URL" ] || die "写入前端 NEXT_PUBLIC_HOST_URL 失败，请手动在 ${WEB_ENV} 中加入 NEXT_PUBLIC_HOST_URL=${PUBLIC_URL}。"
    ok "前端 NEXT_PUBLIC_HOST_URL 已设为 ${PUBLIC_URL}"
  fi
  # 说明：官方镜像 aitoearn/aitoearn-web 是构建期注入 NEXT_PUBLIC_*，
  # 该文件对已构建好的镜像只在服务端运行时读取；如需彻底生效请自行重建 web 镜像。
else
  warn "未找到 ${WEB_ENV}，跳过前端 NEXT_PUBLIC_HOST_URL 配置（不影响页面通过 ${PUBLIC_URL} 访问）。"
fi

if [ "$CONFIG_ONLY" -eq 1 ]; then
  printf '\n'
  ok "配置阶段完成（--config-only，未启动容器）。"
  printf '下一步：cd %s && docker compose up -d，然后访问 %s\n' "$APP_DIR" "$PUBLIC_URL"
  exit 0
fi

# ---------- 5. 启动容器并等待就绪 ----------
log "启动容器（首次会拉取镜像，耗时较久）..."
(cd "$APP_DIR" && "${DC[@]}" up -d) || die "docker compose up -d 失败，常见原因：端口 ${HTTP_PORT} 被占用、镜像拉取失败（网络/加速器）、磁盘空间不足。请按上方 compose 报错处理后重试。"

http_code() {
  if command -v curl > /dev/null 2>&1; then
    curl -s -o /dev/null -m 5 -w '%{http_code}' "$1" 2> /dev/null || echo 000
  else
    wget -q -O /dev/null -T 5 "$1" > /dev/null 2>&1 && echo 200 || echo 000
  fi
}

log "等待 ${PUBLIC_URL} 就绪（最长 ${READY_TIMEOUT}s，期间会打印进度点）..."
deadline=$((SECONDS + READY_TIMEOUT))
ready=0
while [ "$SECONDS" -lt "$deadline" ]; do
  code=$(http_code "http://127.0.0.1:${HTTP_PORT}/")
  case "$code" in
    2* | 3*) ready=1; break ;;
  esac
  printf '.'
  sleep 10
done
printf '\n'

if [ "$ready" -ne 1 ]; then
  warn "等待超时，未收到正常 HTTP 响应。以下是最近 50 行容器日志："
  (cd "$APP_DIR" && "${DC[@]}" logs --tail=50) || true
  warn "常见原因：①镜像仍在拉取，可加大超时后重试：READY_TIMEOUT=1800 bash $0；②MongoDB 副本集首次初始化较慢，稍等几分钟访问；③内存不足导致服务被 OOM Kill（docker compose ps 查看退出码 137）；④云厂商安全组未放行 ${HTTP_PORT} 端口（只影响外网访问，不影响本机 127.0.0.1 探测）。"
  die "部署未完成，请按上方日志定位问题后重新执行本脚本（幂等，可反复重试）。"
fi

ok "服务已就绪"
printf '\n============================ 部署完成 ============================\n'
printf '  访问地址：      %s\n' "$PUBLIC_URL"
printf '  默认账号：      admin@aitoearn.local（由 aitoearn-init 自动创建并自动登录）\n'
printf '  代码目录：      %s\n' "$APP_DIR"
printf '  密钥存放：      %s（auth.secret / auth.internalToken / aiClient.token）\n' "$SERVER_CONF"
printf '                  %s（auth.secret / auth.internalToken）\n' "$AI_CONF"
printf '                  %s（JWT_SECRET，与 server auth.secret 相同，权限 600）\n' "$ENV_FILE"
printf '  查看状态：      cd %s && docker compose ps\n' "$APP_DIR"
printf '  查看日志：      cd %s && docker compose logs -f --tail=100\n' "$APP_DIR"
printf '  重启/停止：     cd %s && docker compose restart | docker compose down\n' "$APP_DIR"
printf '=================================================================\n'
printf '\n提示：脚本不会重复覆盖已填写的密钥，可放心重复执行。\n'
printf '外网访问不通时，请检查云厂商安全组/防火墙是否放行 %s 端口（1Panel 面板 -> 主机 -> 防火墙）。\n\n' "$HTTP_PORT"
