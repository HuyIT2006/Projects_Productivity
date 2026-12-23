#!/usr/bin/env bash
# ==============================================================================
# scripts/bootstrap-env.sh
# Tự động thiết lập môi trường Docker, .env, PostgreSQL, n8n và database schema
# Hỗ trợ: Ubuntu / Debian (tự cài Docker Engine + Compose plugin)
#         WSL2 / macOS (kiểm tra Docker daemon và hướng dẫn nếu chưa chạy)
# ==============================================================================
set -euo pipefail

# --- Cấu hình đường dẫn ---
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_EXAMPLE="${PROJECT_ROOT}/.env.example"
ENV_FILE="${PROJECT_ROOT}/.env"
WEB_ENV_LOCAL="${PROJECT_ROOT}/apps/web/.env.local"
COMPOSE_FILE="${PROJECT_ROOT}/docker-compose.yml"
SCHEMA_FILE="${PROJECT_ROOT}/database/schema.sql"
MIGRATIONS_DIR="${PROJECT_ROOT}/database/migrations"

TARGET_SERVICES=(postgres n8n)
SCHEMA_MIGRATION_KEY="__schema.sql__"
DB_WAIT_MAX_ATTEMPTS=60
DB_WAIT_INTERVAL=2

# --- Màu sắc hiển thị (chỉ bật khi output ra terminal) ---
if [[ -t 1 ]]; then
  C_RESET=$'\033[0m'
  C_BLUE=$'\033[0;34m'
  C_GREEN=$'\033[0;32m'
  C_YELLOW=$'\033[0;33m'
  C_RED=$'\033[0;31m'
  C_BOLD=$'\033[1m'
else
  C_RESET=""
  C_BLUE=""
  C_GREEN=""
  C_YELLOW=""
  C_RED=""
  C_BOLD=""
fi

log_info()    { printf '%s[INFO]%s %s\n'    "${C_BLUE}"   "${C_RESET}" "$*"; }
log_success() { printf '%s[OK]%s   %s\n'    "${C_GREEN}"  "${C_RESET}" "$*"; }
log_warn()    { printf '%s[WARN]%s %s\n'    "${C_YELLOW}" "${C_RESET}" "$*"; }
log_error()   { printf '%s[ERROR]%s %s\n'   "${C_RED}"    "${C_RESET}" "$*" >&2; }
log_step()    { printf '\n%s==> %s%s\n'     "${C_BOLD}"   "$*" "${C_RESET}"; }

# --- Phát hiện hệ điều hành / nền tảng ---
PLATFORM="unknown"
DISTRO_ID=""
DISTRO_LIKE=""
DISTRO_CODENAME=""

detect_platform() {
  local uname_s
  uname_s="$(uname -s)"

  if [[ "${uname_s}" == "Darwin" ]]; then
    PLATFORM="macos"
    return
  fi

  if [[ "${uname_s}" == "Linux" ]]; then
    if [[ -n "${WSL_DISTRO_NAME:-}" ]] || \
       grep -qiE "microsoft|wsl" /proc/sys/kernel/osrelease 2>/dev/null || \
       grep -qiE "microsoft|wsl" /proc/version 2>/dev/null; then
      PLATFORM="wsl2"
    else
      PLATFORM="linux"
    fi

    if [[ -f /etc/os-release ]]; then
      # Đọc thông tin distro an toàn (không dùng ${var,,} để tương thích bash cũ)
      DISTRO_ID="$(grep -E '^ID=' /etc/os-release | head -n1 | cut -d= -f2- | tr -d '"' | tr '[:upper:]' '[:lower:]' || true)"
      DISTRO_LIKE="$(grep -E '^ID_LIKE=' /etc/os-release | head -n1 | cut -d= -f2- | tr -d '"' | tr '[:upper:]' '[:lower:]' || true)"
      DISTRO_CODENAME="$(grep -E '^UBUNTU_CODENAME=' /etc/os-release | head -n1 | cut -d= -f2- | tr -d '"' || true)"
      if [[ -z "${DISTRO_CODENAME}" ]]; then
        DISTRO_CODENAME="$(grep -E '^VERSION_CODENAME=' /etc/os-release | head -n1 | cut -d= -f2- | tr -d '"' || true)"
      fi
    fi
    return
  fi

  PLATFORM="unsupported"
}

run_priv() {
  if [[ "$(id -u)" -eq 0 ]]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo "$@"
  else
    log_error "Cần quyền root hoặc lệnh 'sudo' để thực hiện: $*"
    exit 1
  fi
}

# --- Cài Docker Engine + Compose plugin trên Ubuntu/Debian ---
install_docker_ubuntu_debian() {
  local repo_distro=""
  case " ${DISTRO_ID} ${DISTRO_LIKE} " in
    *" ubuntu "*) repo_distro="ubuntu" ;;
    *" debian "*) repo_distro="debian" ;;
    *)
      log_error "Bản phân phối Linux '${DISTRO_ID:-unknown}' chưa được hỗ trợ cài tự động."
      log_error "Vui lòng cài Docker Engine & Compose plugin thủ công theo hướng dẫn:"
      log_error "  https://docs.docker.com/engine/install/"
      exit 1
      ;;
  esac

  if [[ -z "${DISTRO_CODENAME}" ]]; then
    log_error "Không xác định được codename của ${repo_distro} từ /etc/os-release."
    log_error "Vui lòng cài Docker thủ công: https://docs.docker.com/engine/install/${repo_distro}/"
    exit 1
  fi

  log_info "Đang cài đặt Docker Engine và Docker Compose plugin cho ${repo_distro} (${DISTRO_CODENAME})..."
  run_priv apt-get update -y
  run_priv apt-get install -y ca-certificates curl gnupg

  run_priv install -m 0755 -d /etc/apt/keyrings
  run_priv curl -fsSL "https://download.docker.com/linux/${repo_distro}/gpg" -o /etc/apt/keyrings/docker.asc
  run_priv chmod a+r /etc/apt/keyrings/docker.asc

  local arch
  arch="$(dpkg --print-architecture)"
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/%s %s stable\n' \
    "${arch}" "${repo_distro}" "${DISTRO_CODENAME}" | \
    run_priv tee /etc/apt/sources.list.d/docker.list >/dev/null

  run_priv apt-get update -y
  run_priv apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

  if command -v systemctl >/dev/null 2>&1; then
    run_priv systemctl enable --now docker || true
  elif command -v service >/dev/null 2>&1; then
    run_priv service docker start || true
  fi

  # Thêm user hiện tại vào group docker để lần sau không cần sudo
  if [[ "$(id -u)" -ne 0 ]] && [[ -n "${USER:-}" ]]; then
    if ! id -nG "${USER}" | tr ' ' '\n' | grep -qx "docker"; then
      run_priv usermod -aG docker "${USER}" || true
      log_warn "Đã thêm user '${USER}' vào group 'docker'. Bạn cần đăng xuất/đăng nhập lại (hoặc chạy 'newgrp docker') để dùng docker không cần sudo."
    fi
  fi

  log_success "Cài đặt Docker Engine và Compose plugin hoàn tất."
}

# --- Biến lưu lệnh docker (có thể kèm sudo nếu user chưa có quyền socket) ---
DOCKER_CMD=(docker)

check_docker_and_compose() {
  log_step "1/5 Kiểm tra Docker và Docker Compose"
  detect_platform
  log_info "Môi trường phát hiện: ${PLATFORM}${DISTRO_ID:+ (${DISTRO_ID})}"

  if [[ "${PLATFORM}" == "unsupported" ]]; then
    log_error "Hệ điều hành không được hỗ trợ bởi script này. Vui lòng dùng Ubuntu/Debian, WSL2 hoặc macOS."
    exit 1
  fi

  # --- macOS ---
  if [[ "${PLATFORM}" == "macos" ]]; then
    if ! command -v docker >/dev/null 2>&1; then
      log_error "Chưa tìm thấy 'docker' trên macOS."
      log_error "Hướng dẫn khắc phục:"
      log_error "  1. Cài Docker Desktop for Mac: https://docs.docker.com/desktop/setup/install/mac-install/"
      log_error "     (hoặc chạy: brew install --cask docker)"
      log_error "  2. Mở ứng dụng Docker Desktop và chờ biểu tượng Docker báo sẵn sàng."
      log_error "  3. Chạy lại: ./scripts/bootstrap-env.sh"
      exit 1
    fi

    if ! docker info >/dev/null 2>&1; then
      log_error "Docker daemon chưa chạy trên macOS."
      log_error "Hướng dẫn khắc phục:"
      log_error "  1. Mở Docker Desktop (Spotlight -> Docker, hoặc: open -a Docker)."
      log_error "  2. Chờ đến khi trạng thái báo 'Engine running'."
      log_error "  3. Kiểm tra lại bằng lệnh: docker info"
      log_error "  4. Chạy lại: ./scripts/bootstrap-env.sh"
      exit 1
    fi

    if ! docker compose version >/dev/null 2>&1; then
      log_error "Chưa tìm thấy plugin 'docker compose' (Compose v2) trên macOS."
      log_error "Vui lòng cập nhật Docker Desktop lên phiên bản mới nhất rồi chạy lại script."
      exit 1
    fi

    DOCKER_CMD=(docker)
    log_success "Docker và Docker Compose đã sẵn sàng trên macOS."
    return
  fi

  # --- WSL2 ---
  if [[ "${PLATFORM}" == "wsl2" ]]; then
    if ! command -v docker >/dev/null 2>&1; then
      log_error "Chưa tìm thấy 'docker' trong WSL2 (${WSL_DISTRO_NAME:-unknown})."
      log_error "Hướng dẫn khắc phục:"
      log_error "  1. Cài & mở Docker Desktop trên Windows: https://docs.docker.com/desktop/features/wsl/"
      log_error "  2. Vào Settings -> Resources -> WSL Integration."
      log_error "  3. Bật tích hợp cho distro '${WSL_DISTRO_NAME:-Ubuntu}' và nhấn 'Apply & Restart'."
      log_error "  4. Chạy lại: ./scripts/bootstrap-env.sh"
      exit 1
    fi

    if ! docker info >/dev/null 2>&1; then
      log_error "Docker daemon chưa chạy hoặc chưa bật WSL Integration trên WSL2."
      log_error "Hướng dẫn khắc phục:"
      log_error "  1. Mở Docker Desktop trên Windows và chờ trạng thái 'Engine running'."
      log_error "  2. Kiểm tra Settings -> Resources -> WSL Integration đã bật cho '${WSL_DISTRO_NAME:-Ubuntu}'."
      log_error "  3. Thử chạy 'docker info' trong WSL2 để xác nhận kết nối."
      log_error "  4. Nếu bạn dùng Docker Engine thuần trong WSL2, hãy chạy: sudo service docker start"
      log_error "  5. Chạy lại: ./scripts/bootstrap-env.sh"
      exit 1
    fi

    if ! docker compose version >/dev/null 2>&1; then
      log_error "Chưa tìm thấy plugin 'docker compose' (Compose v2) trong WSL2."
      log_error "Vui lòng cập nhật Docker Desktop hoặc cài gói 'docker-compose-plugin' rồi chạy lại."
      exit 1
    fi

    DOCKER_CMD=(docker)
    log_success "Docker và Docker Compose đã sẵn sàng trên WSL2."
    return
  fi

  # --- Linux (Ubuntu/Debian) ---
  if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
    if command -v sudo >/dev/null 2>&1 && sudo docker compose version >/dev/null 2>&1; then
      DOCKER_CMD=(sudo docker)
    else
      log_warn "Thiếu Docker Engine hoặc Docker Compose plugin. Tiến hành cài đặt..."
      install_docker_ubuntu_debian
    fi
  fi

  # Chọn docker hoặc sudo docker tùy quyền truy cập daemon socket
  if docker info >/dev/null 2>&1; then
    DOCKER_CMD=(docker)
  elif command -v sudo >/dev/null 2>&1 && sudo docker info >/dev/null 2>&1; then
    DOCKER_CMD=(sudo docker)
    log_warn "Đang sử dụng 'sudo docker' do user hiện tại chưa có quyền truy cập /var/run/docker.sock."
  else
    log_warn "Docker daemon chưa chạy, đang thử khởi động dịch vụ docker..."
    if command -v systemctl >/dev/null 2>&1; then
      run_priv systemctl start docker || true
    elif command -v service >/dev/null 2>&1; then
      run_priv service docker start || true
    fi

    if docker info >/dev/null 2>&1; then
      DOCKER_CMD=(docker)
    elif command -v sudo >/dev/null 2>&1 && sudo docker info >/dev/null 2>&1; then
      DOCKER_CMD=(sudo docker)
    else
      log_error "Không thể khởi động hoặc kết nối Docker daemon."
      log_error "Kiểm tra bằng lệnh: sudo systemctl status docker"
      exit 1
    fi
  fi

  if ! "${DOCKER_CMD[@]}" compose version >/dev/null 2>&1; then
    log_error "Plugin 'docker compose' vẫn chưa sẵn sàng sau khi cài đặt."
    exit 1
  fi

  log_success "$("${DOCKER_CMD[@]}" --version)"
  log_success "$("${DOCKER_CMD[@]}" compose version)"
}

# --- Helper cho docker compose ---
dc() {
  "${DOCKER_CMD[@]}" compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" "$@"
}

# --- Helper đọc/ghi file .env an toàn (không execute nội dung .env) ---
get_env_value() {
  local key="$1"
  local default_val="${2:-}"
  local raw=""

  if [[ -f "${ENV_FILE}" ]]; then
    raw="$(grep -E "^[[:space:]]*${key}=" "${ENV_FILE}" | tail -n1 | cut -d= -f2- || true)"
    # Loại bỏ ký tự CR nếu file dùng CRLF
    raw="${raw%$'\r'}"
    # Loại bỏ khoảng trắng đầu/cuối
    raw="$(printf '%s' "${raw}" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
    # Loại bỏ dấu nháy bao ngoài nếu có
    if [[ "${raw}" == \"*\" && "${#raw}" -ge 2 ]]; then
      raw="${raw#\"}"
      raw="${raw%\"}"
    elif [[ "${raw}" == \'*\' && "${#raw}" -ge 2 ]]; then
      raw="${raw#\'}"
      raw="${raw%\'}"
    fi
    # Loại bỏ khoảng trắng bên trong dấu nháy (vd: N8N_WEBHOOK_SECRET="   ")
    raw="$(printf '%s' "${raw}" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
  fi

  if [[ -z "${raw}" ]]; then
    printf '%s' "${default_val}"
  else
    printf '%s' "${raw}"
  fi
}

generate_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c 'import secrets; print(secrets.token_hex(32))'
  else
    od -An -tx1 -N32 /dev/urandom | tr -d ' \n'
  fi
}

set_env_value() {
  local key="$1"
  local value="$2"
  local tmp_file
  tmp_file="$(mktemp "${ENV_FILE}.tmp.XXXXXX")"

  if grep -qE "^[[:space:]]*${key}=" "${ENV_FILE}"; then
    awk -v k="${key}" -v v="${value}" '
      BEGIN { pattern = "^[[:space:]]*" k "=" }
      $0 ~ pattern { print k "=" v; next }
      { print }
    ' "${ENV_FILE}" > "${tmp_file}"
  else
    cat "${ENV_FILE}" > "${tmp_file}"
    # Đảm bảo xuống dòng trước khi nối thêm biến mới
    if [[ -s "${tmp_file}" ]] && [[ "$(tail -c1 "${tmp_file}" | wc -l)" -eq 0 ]]; then
      printf '\n' >> "${tmp_file}"
    fi
    printf '%s=%s\n' "${key}" "${value}" >> "${tmp_file}"
  fi

  mv "${tmp_file}" "${ENV_FILE}"
}

setup_env_file() {
  log_step "2/5 Thiết lập file .env"

  if [[ ! -f "${ENV_FILE}" ]]; then
    if [[ -f "${ENV_EXAMPLE}" ]]; then
      cp "${ENV_EXAMPLE}" "${ENV_FILE}"
      chmod 600 "${ENV_FILE}" 2>/dev/null || true
      log_success "Đã tạo .env từ .env.example"
    else
      log_warn "Không tìm thấy .env.example, đang tạo .env với cấu hình mặc định..."
      cat > "${ENV_FILE}" <<'EOF'
POSTGRES_USER=postgres
POSTGRES_PASSWORD=mysecretpassword
POSTGRES_DB=productivity_db
POSTGRES_PORT=5432
DATABASE_URL=postgresql://postgres:mysecretpassword@localhost:5432/productivity_db

TZ=Asia/Ho_Chi_Minh
GENERIC_TIMEZONE=Asia/Ho_Chi_Minh

N8N_HOST=localhost
N8N_PORT=5678
N8N_PROTOCOL=http
WEBHOOK_URL=http://localhost:5678/
N8N_WEBHOOK_URL=http://localhost:5678
N8N_WEBHOOK_BASE=http://localhost:5678/webhook
N8N_WEBHOOK_SECRET=

N8N_EMAIL_MODE=smtp
SMTP_HOST=127.0.0.1
SMTP_PORT=1025
SMTP_USER=
SMTP_PASS=
SMTP_FROM=alert@productivity.local
N8N_SMTP_SSL=false

PGADMIN_DEFAULT_EMAIL=admin@admin.com
PGADMIN_DEFAULT_PASSWORD=admin
PGADMIN_PORT=5050
EOF
      chmod 600 "${ENV_FILE}" 2>/dev/null || true
      log_success "Đã tạo .env mặc định."
    fi
  else
    log_info "File .env đã tồn tại — giữ nguyên toàn bộ giá trị hiện có."
  fi

  # Sinh ngẫu nhiên N8N_WEBHOOK_SECRET nếu trống hoặc chưa khai báo
  local current_secret
  current_secret="$(get_env_value "N8N_WEBHOOK_SECRET" "")"
  if [[ -z "${current_secret}" ]]; then
    local new_secret
    new_secret="$(generate_secret)"
    set_env_value "N8N_WEBHOOK_SECRET" "${new_secret}"
    log_success "Đã sinh ngẫu nhiên N8N_WEBHOOK_SECRET trong .env."
  else
    log_info "N8N_WEBHOOK_SECRET đã có giá trị — giữ nguyên."
  fi

  # Nạp cấu hình cần dùng cho bước chờ DB, apps/web/.env.local & in thông tin
  POSTGRES_USER="$(get_env_value "POSTGRES_USER" "postgres")"
  POSTGRES_PASSWORD="$(get_env_value "POSTGRES_PASSWORD" "mysecretpassword")"
  POSTGRES_DB="$(get_env_value "POSTGRES_DB" "productivity_db")"
  POSTGRES_PORT="$(get_env_value "POSTGRES_PORT" "5432")"
  DATABASE_URL="$(get_env_value "DATABASE_URL" "postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@localhost:${POSTGRES_PORT}/${POSTGRES_DB}")"
  N8N_HOST="$(get_env_value "N8N_HOST" "localhost")"
  N8N_PORT="$(get_env_value "N8N_PORT" "5678")"
  N8N_PROTOCOL="$(get_env_value "N8N_PROTOCOL" "http")"
  N8N_WEBHOOK_URL="$(get_env_value "N8N_WEBHOOK_URL" "${N8N_PROTOCOL}://${N8N_HOST}:${N8N_PORT}")"
  N8N_WEBHOOK_BASE="$(get_env_value "N8N_WEBHOOK_BASE" "${N8N_WEBHOOK_URL%/}/webhook")"
  N8N_WEBHOOK_SECRET="$(get_env_value "N8N_WEBHOOK_SECRET" "")"
  GENERIC_TIMEZONE="$(get_env_value "GENERIC_TIMEZONE" "Asia/Ho_Chi_Minh")"
  SMTP_HOST="$(get_env_value "SMTP_HOST" "127.0.0.1")"
  SMTP_PORT="$(get_env_value "SMTP_PORT" "1025")"
  SMTP_USER="$(get_env_value "SMTP_USER" "")"
  SMTP_PASS="$(get_env_value "SMTP_PASS" "")"
  SMTP_FROM="$(get_env_value "SMTP_FROM" "alert@productivity.local")"
  PGADMIN_PORT="$(get_env_value "PGADMIN_PORT" "5050")"

  # Đồng bộ apps/web/.env.local (chỉ tạo nếu chưa tồn tại, không ghi đè)
  if [[ -d "${PROJECT_ROOT}/apps/web" ]]; then
    if [[ ! -f "${WEB_ENV_LOCAL}" ]]; then
      cat > "${WEB_ENV_LOCAL}" <<EOF
# Tự động tạo từ .env bởi scripts/bootstrap-env.sh (không ghi đè nếu đã tồn tại)
DATABASE_URL=${DATABASE_URL}
N8N_WEBHOOK_URL=${N8N_WEBHOOK_URL}
N8N_WEBHOOK_BASE=${N8N_WEBHOOK_BASE}
N8N_WEBHOOK_SECRET=${N8N_WEBHOOK_SECRET}
SMTP_HOST=${SMTP_HOST}
SMTP_PORT=${SMTP_PORT}
SMTP_USER=${SMTP_USER}
SMTP_PASS=${SMTP_PASS}
SMTP_FROM=${SMTP_FROM}
EOF
      chmod 600 "${WEB_ENV_LOCAL}" 2>/dev/null || true
      log_success "Đã tạo apps/web/.env.local từ .env (DATABASE_URL, N8N_WEBHOOK_*, SMTP_*)."
    else
      log_info "File apps/web/.env.local đã tồn tại — giữ nguyên toàn bộ giá trị hiện có."
    fi
  fi
}

# --- Kiểm tra docker-compose.yml và khởi động container chưa chạy ---
start_services() {
  log_step "3/5 Kiểm tra docker-compose.yml & khởi động dịch vụ"

  if [[ ! -f "${COMPOSE_FILE}" ]]; then
    log_error "Không tìm thấy ${COMPOSE_FILE}."
    exit 1
  fi

  if ! dc config -q; then
    log_error "docker-compose.yml không hợp lệ. Kiểm tra lại bằng: docker compose config"
    exit 1
  fi

  local running_services
  running_services="$(dc ps --status running --services 2>/dev/null || true)"

  local services_to_start=()
  local svc
  for svc in "${TARGET_SERVICES[@]}"; do
    if printf '%s\n' "${running_services}" | grep -qx "${svc}"; then
      log_info "Container '${svc}' đang chạy — bỏ qua khởi động lại."
    else
      services_to_start+=("${svc}")
    fi
  done

  if [[ "${#services_to_start[@]}" -gt 0 ]]; then
    log_info "Đang khởi động các dịch vụ chưa chạy: ${services_to_start[*]}"
    dc up -d --no-recreate "${services_to_start[@]}"
    log_success "Đã khởi động: ${services_to_start[*]}"
  else
    log_success "Tất cả dịch vụ mục tiêu (${TARGET_SERVICES[*]}) đã đang chạy."
  fi
}

# --- Chờ PostgreSQL sẵn sàng & chạy schema + migrations (idempotent) ---
sql_escape() {
  printf '%s' "$1" | sed "s/'/''/g"
}

psql_exec() {
  dc exec -T postgres psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" "$@"
}

wait_for_postgres() {
  log_info "Đang chờ PostgreSQL (${POSTGRES_DB}) sẵn sàng..."
  local attempt=1
  while [[ "${attempt}" -le "${DB_WAIT_MAX_ATTEMPTS}" ]]; do
    if dc exec -T postgres pg_isready -h 127.0.0.1 -p 5432 -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" >/dev/null 2>&1 && \
       dc exec -T postgres psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Atqc "SELECT 1;" >/dev/null 2>&1; then
      log_success "PostgreSQL đã sẵn sàng kết nối."
      return
    fi
    sleep "${DB_WAIT_INTERVAL}"
    attempt=$((attempt + 1))
  done

  log_error "Quá thời gian chờ PostgreSQL sẵn sàng ($((DB_WAIT_MAX_ATTEMPTS * DB_WAIT_INTERVAL))s)."
  log_error "Log gần nhất của container postgres:"
  dc logs --tail 30 postgres >&2 || true
  exit 1
}

apply_database_schema_and_migrations() {
  log_step "4/5 Chờ PostgreSQL và áp dụng schema / migrations (idempotent)"
  wait_for_postgres

  # Bảng theo dõi migrations để đảm bảo chỉ chạy mỗi file đúng 1 lần
  psql_exec -q <<'SQL'
CREATE TABLE IF NOT EXISTS schema_migrations (
    filename TEXT PRIMARY KEY,
    applied_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
SQL

  # 1. Áp dụng database/schema.sql (chỉ khi chưa ghi nhận và chưa có bảng core)
  if [[ -f "${SCHEMA_FILE}" ]]; then
    local schema_escaped
    schema_escaped="$(sql_escape "${SCHEMA_MIGRATION_KEY}")"
    local schema_applied
    schema_applied="$(psql_exec -Atqc "SELECT 1 FROM schema_migrations WHERE filename = '${schema_escaped}' LIMIT 1;")"

    if [[ "${schema_applied}" == "1" ]]; then
      log_info "database/schema.sql đã được áp dụng trước đó — bỏ qua."
    else
      local core_exists
      core_exists="$(psql_exec -Atqc "SELECT CASE WHEN to_regclass('public.projects') IS NOT NULL THEN 1 ELSE 0 END;")"
      if [[ "${core_exists}" == "1" ]]; then
        log_info "Phát hiện bảng core 'projects' đã tồn tại (đã được Docker initdb/schema khởi tạo) — chỉ ghi nhận schema.sql vào schema_migrations."
        psql_exec -q -c "INSERT INTO schema_migrations (filename) VALUES ('${schema_escaped}') ON CONFLICT (filename) DO NOTHING;"
        log_success "Đã ghi nhận database/schema.sql vào schema_migrations (không chạy đè dữ liệu cũ)."
      else
        log_info "Đang áp dụng database/schema.sql (idempotent, không ghi đè dữ liệu cũ)..."
        psql_exec -q < "${SCHEMA_FILE}"
        psql_exec -q -c "INSERT INTO schema_migrations (filename) VALUES ('${schema_escaped}') ON CONFLICT (filename) DO NOTHING;"
        log_success "Áp dụng database/schema.sql thành công."
      fi
    fi
  else
    log_warn "Không tìm thấy ${SCHEMA_FILE} — bỏ qua bước nạp schema."
  fi

  # 2. Áp dụng database/migrations/*.sql theo thứ tự tên file
  if [[ ! -d "${MIGRATIONS_DIR}" ]]; then
    log_info "Chưa có thư mục database/migrations/ — bỏ qua migrations."
    return
  fi

  local migration_files=()
  local tmp_list
  tmp_list="$(mktemp)"
  find "${MIGRATIONS_DIR}" -maxdepth 1 -type f -name '*.sql' | LC_ALL=C sort > "${tmp_list}"
  while IFS= read -r f; do
    if [[ -n "${f}" ]]; then
      migration_files+=("${f}")
    fi
  done < "${tmp_list}"
  rm -f "${tmp_list}"

  if [[ "${#migration_files[@]}" -eq 0 ]]; then
    log_info "Không có file migration (*.sql) nào trong database/migrations/."
    return
  fi

  local applied_count=0
  local skipped_count=0
  local mig_path mig_name mig_escaped already

  for mig_path in "${migration_files[@]}"; do
    mig_name="$(basename "${mig_path}")"
    mig_escaped="$(sql_escape "${mig_name}")"
    already="$(psql_exec -Atqc "SELECT 1 FROM schema_migrations WHERE filename = '${mig_escaped}' LIMIT 1;")"

    if [[ "${already}" == "1" ]]; then
      log_info "Migration '${mig_name}' đã được áp dụng — bỏ qua."
      skipped_count=$((skipped_count + 1))
      continue
    fi

    log_info "Đang áp dụng migration: ${mig_name} ..."
    psql_exec -q < "${mig_path}"
    psql_exec -q -c "INSERT INTO schema_migrations (filename) VALUES ('${mig_escaped}') ON CONFLICT (filename) DO NOTHING;"
    log_success "Migration '${mig_name}' hoàn tất."
    applied_count=$((applied_count + 1))
  done

  log_success "Hoàn tất migrations: đã chạy mới ${applied_count}, bỏ qua ${skipped_count}."
}

# --- In trạng thái & hướng dẫn cuối ---
print_summary() {
  log_step "5/5 Tóm tắt môi trường & hướng dẫn tiếp theo"

  printf '\n%s--- Trạng thái dịch vụ ---%s\n' "${C_BOLD}" "${C_RESET}"
  dc ps

  local n8n_url="${N8N_PROTOCOL}://${N8N_HOST}:${N8N_PORT}"
  printf '\n%s--- Thông tin truy cập n8n ---%s\n' "${C_BOLD}" "${C_RESET}"
  printf '  URL giao diện : %s\n' "${n8n_url}"
  printf '  Webhook base  : %s/webhook\n' "${n8n_url}"
  printf '  Timezone      : %s\n' "${GENERIC_TIMEZONE}"
  printf '  SMTP          : %s:%s (from: %s)\n' "${SMTP_HOST}" "${SMTP_PORT}" "${SMTP_FROM}"

  printf '\n%s--- Thông tin kết nối PostgreSQL ---%s\n' "${C_BOLD}" "${C_RESET}"
  printf '  Host (máy host)      : localhost\n'
  printf '  Host (trong Docker)  : postgres\n'
  printf '  Port                 : %s (trong Docker: 5432)\n' "${POSTGRES_PORT}"
  printf '  Database             : %s\n' "${POSTGRES_DB}"
  printf '  User                 : %s\n' "${POSTGRES_USER}"
  printf '  Password             : <xem biến POSTGRES_PASSWORD trong .env>\n'
  printf '  Connection URI       : postgresql://%s:<POSTGRES_PASSWORD>@localhost:%s/%s\n' \
    "${POSTGRES_USER}" "${POSTGRES_PORT}" "${POSTGRES_DB}"

  local running_services
  running_services="$(dc ps --status running --services 2>/dev/null || true)"
  if printf '%s\n' "${running_services}" | grep -qx "pgadmin"; then
    printf '  pgAdmin URL          : http://localhost:%s\n' "${PGADMIN_PORT}"
  else
    printf '  pgAdmin (tùy chọn)   : Chạy "docker compose up -d pgadmin" -> http://localhost:%s\n' "${PGADMIN_PORT}"
  fi

  printf '\n%s--- Biến môi trường Next.js (apps/web) ---%s\n' "${C_BOLD}" "${C_RESET}"
  if [[ -f "${WEB_ENV_LOCAL}" ]]; then
    printf '  apps/web/.env.local  : Đã sẵn sàng (DATABASE_URL, N8N_WEBHOOK_*, SMTP_*)\n'
  else
    printf '  apps/web/.env.local  : Chưa có — hãy copy từ .env để apps/web đọc được biến môi trường\n'
  fi

  printf '\n%s--- Hướng dẫn import 3 workflow JSON (Luồng 9, 10, 12) vào n8n ---%s\n' "${C_BOLD}" "${C_RESET}"
  printf '  1. Mở %s và hoàn tất tạo tài khoản admin (nếu là lần đầu).\n' "${n8n_url}"
  printf '  2. Tạo Credentials trong n8n (Credentials -> Add Credential):\n'
  printf '     a) Postgres (Name: "Postgres account"):\n'
  printf '        - Host     : postgres\n'
  printf '        - Port     : 5432\n'
  printf '        - Database : %s\n' "${POSTGRES_DB}"
  printf '        - User     : %s\n' "${POSTGRES_USER}"
  printf '        - Password : <POSTGRES_PASSWORD trong .env>\n'
  printf '        - SSL      : disable\n'
  printf '     b) Google Gemini(PaLM) API (Name: "Google Gemini(PaLM) Api account"):\n'
  printf '        - Điền API Key của Gemini để chạy các node phân tích AI.\n'
  printf '  3. Vào Workflows -> Add workflow -> biểu tượng menu (...) -> Import from File,\n'
  printf '     lần lượt import 3 file JSON trong n8n-workflows/member-3/:\n'
  printf '     [1] n8n-workflows/member-3/luong_9_Risk_Scoring.json                    (Luồng 9: Deadline Forecasting & Risk Scoring)\n'
  printf '     [2] n8n-workflows/member-3/luong10_AI_Weekly_Executive_Report .json     (Luồng 10: AI Weekly Executive Report - lưu ý dấu cách trước .json)\n'
  printf '     [3] n8n-workflows/member-3/luong12.json                                 (Luồng 12: Burn Rate & Overtime Warning)\n'
  printf '  4. Chọn lại credential "Postgres account" và "Google Gemini(PaLM) Api account" trên các node nếu n8n yêu cầu,\n'
  printf '     nhấn Save và bật công tắc Active cho từng workflow.\n'
  printf '  (Tùy chọn: các workflow của thành viên khác có sẵn trong n8n-workflows/member-1/ [Luồng 1-4] và n8n-workflows/member-2/ [Luồng 5-7].)\n'

  printf '\n%s[DONE]%s Môi trường đã sẵn sàng!\n' "${C_GREEN}" "${C_RESET}"
}

main() {
  check_docker_and_compose
  setup_env_file
  start_services
  apply_database_schema_and_migrations
  print_summary
}

main "$@"
