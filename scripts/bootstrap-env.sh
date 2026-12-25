#!/usr/bin/env bash
# ==============================================================================
# Bootstrap môi trường phát triển cho Projects & Productivity (Idempotent)
# Tương thích Bash 3.2+ trên macOS, Ubuntu/Debian, và WSL2.
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

ENV_EXAMPLE="$REPO_ROOT/.env.example"
ENV_FILE="$REPO_ROOT/.env"
WEB_ENV_LOCAL="$REPO_ROOT/apps/web/.env.local"
SCHEMA_FILE="$REPO_ROOT/database/schema.sql"
MIGRATIONS_DIR="$REPO_ROOT/database/migrations"

info()  { printf '[INFO] %s\n' "$*"; }
warn()  { printf '[WARN] %s\n' "$*" >&2; }
error() { printf '[ERROR] %s\n' "$*" >&2; }

detect_os() {
  local uname_s
  uname_s="$(uname -s 2>/dev/null || echo unknown)"
  case "$uname_s" in
    Darwin)
      printf 'macos'
      ;;
    Linux)
      if grep -qiE 'microsoft|wsl' /proc/version 2>/dev/null; then
        printf 'wsl2'
      elif [ -f /etc/os-release ] && grep -qiE '^ID(_LIKE)?=.*(ubuntu|debian)' /etc/os-release; then
        printf 'debian'
      else
        printf 'linux'
      fi
      ;;
    *)
      printf 'unknown'
      ;;
  esac
}

# Đọc giá trị từ file .env an toàn (không execute mã shell)
get_env_value() {
  local file="$1"
  local key="$2"
  local line val
  if [ ! -f "$file" ]; then
    return 0
  fi
  line="$(grep -E "^${key}=" "$file" | tail -n 1 || true)"
  if [ -z "$line" ]; then
    return 0
  fi
  val="${line#*=}"
  # Bỏ ký tự CR nếu file CRLF
  val="${val%$'\r'}"
  printf '%s' "$val"
}

# Cập nhật hoặc thêm một key=value vào file .env (portable macOS/Linux)
set_env_value() {
  local file="$1"
  local key="$2"
  local value="$3"
  local tmp_file
  tmp_file="$(mktemp)"
  awk -v k="$key" -v v="$value" '
    BEGIN { found = 0 }
    index($0, k "=") == 1 {
      print k "=" v
      found = 1
      next
    }
    { print }
    END {
      if (!found) print k "=" v
    }
  ' "$file" > "$tmp_file"
  mv "$tmp_file" "$file"
}

generate_secret_hex64() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  elif command -v python3 >/dev/null 2>&1; then
    python3 -c "import secrets; print(secrets.token_hex(32))"
  elif [ -r /dev/urandom ]; then
    od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
    printf '\n'
  else
    error "Không tìm thấy công cụ sinh secret (openssl / python3 / /dev/urandom)."
    exit 1
  fi
}

ensure_docker() {
  local os_type
  os_type="$(detect_os)"
  info "Phát hiện hệ điều hành: $os_type"

  if ! command -v docker >/dev/null 2>&1; then
    if [ "$os_type" = "debian" ]; then
      info "Chưa có Docker. Đang tự động cài đặt Docker & Docker Compose trên Ubuntu/Debian..."
      if command -v sudo >/dev/null 2>&1; then
        sudo apt-get update -y
        sudo apt-get install -y ca-certificates curl gnupg
        curl -fsSL https://get.docker.com | sudo sh
        sudo apt-get install -y docker-compose-plugin || true
        if ! docker info >/dev/null 2>&1; then
          sudo systemctl enable --now docker || true
        fi
      else
        apt-get update -y
        apt-get install -y ca-certificates curl gnupg
        curl -fsSL https://get.docker.com | sh
        apt-get install -y docker-compose-plugin || true
      fi
    else
      error "Chưa cài đặt Docker."
      if [ "$os_type" = "macos" ]; then
        error "Hướng dẫn macOS: Cài đặt Docker Desktop từ https://www.docker.com/products/docker-desktop/"
      elif [ "$os_type" = "wsl2" ]; then
        error "Hướng dẫn WSL2: Cài đặt Docker Desktop trên Windows và bật 'Use the WSL 2 based engine' + WSL Integration."
      fi
      exit 1
    fi
  fi

  if ! docker compose version >/dev/null 2>&1; then
    if [ "$os_type" = "debian" ]; then
      info "Chưa có plugin 'docker compose'. Đang cài đặt docker-compose-plugin..."
      if command -v sudo >/dev/null 2>&1; then
        sudo apt-get update -y && sudo apt-get install -y docker-compose-plugin
      else
        apt-get update -y && apt-get install -y docker-compose-plugin
      fi
    else
      error "Docker Compose v2 ('docker compose') chưa khả dụng. Vui lòng cập nhật Docker Desktop."
      exit 1
    fi
  fi

  if ! docker info >/dev/null 2>&1; then
    error "Docker daemon chưa chạy!"
    if [ "$os_type" = "macos" ]; then
      error "Hãy mở ứng dụng Docker Desktop và đợi biểu tượng cá voi chuyển sang trạng thái 'running', sau đó chạy lại script."
    elif [ "$os_type" = "wsl2" ]; then
      error "Hãy khởi động Docker Desktop trên Windows, kiểm tra Settings -> Resources -> WSL Integration đã bật distro hiện tại, sau đó chạy lại script."
    elif [ "$os_type" = "debian" ]; then
      error "Thử chạy: sudo systemctl start docker (và sudo usermod -aG docker \$USER rồi đăng nhập lại)."
    fi
    exit 1
  fi

  info "Docker & Docker Compose đã sẵn sàng."
}

ensure_env_files() {
  if [ ! -f "$ENV_EXAMPLE" ]; then
    error "Không tìm thấy $ENV_EXAMPLE"
    exit 1
  fi

  if [ ! -f "$ENV_FILE" ]; then
    cp "$ENV_EXAMPLE" "$ENV_FILE"
    info "Đã tạo .env từ .env.example"
  else
    info "Giữ nguyên file .env hiện có (không ghi đè)."
  fi

  local secret
  secret="$(get_env_value "$ENV_FILE" "N8N_WEBHOOK_SECRET")"
  if [ -z "$secret" ]; then
    secret="$(generate_secret_hex64)"
    set_env_value "$ENV_FILE" "N8N_WEBHOOK_SECRET" "$secret"
    info "Đã tự sinh N8N_WEBHOOK_SECRET (64 hex) vào .env"
  else
    info "N8N_WEBHOOK_SECRET đã được cấu hình trong .env"
  fi

  if [ ! -f "$WEB_ENV_LOCAL" ]; then
    mkdir -p "$(dirname "$WEB_ENV_LOCAL")"
    local pg_user pg_pass pg_db pg_port db_url n8n_url n8n_base next_app_url
    local smtp_host smtp_port smtp_user smtp_pass smtp_from mail_req path9 path10 path12

    pg_user="$(get_env_value "$ENV_FILE" "POSTGRES_USER")"
    pg_pass="$(get_env_value "$ENV_FILE" "POSTGRES_PASSWORD")"
    pg_db="$(get_env_value "$ENV_FILE" "POSTGRES_DB")"
    pg_port="$(get_env_value "$ENV_FILE" "POSTGRES_PORT")"
    db_url="$(get_env_value "$ENV_FILE" "DATABASE_URL")"
    n8n_url="$(get_env_value "$ENV_FILE" "N8N_WEBHOOK_URL")"
    n8n_base="$(get_env_value "$ENV_FILE" "N8N_WEBHOOK_BASE")"
    next_app_url="$(get_env_value "$ENV_FILE" "NEXT_APP_URL")"
    smtp_host="$(get_env_value "$ENV_FILE" "SMTP_HOST")"
    smtp_port="$(get_env_value "$ENV_FILE" "SMTP_PORT")"
    smtp_user="$(get_env_value "$ENV_FILE" "SMTP_USER")"
    smtp_pass="$(get_env_value "$ENV_FILE" "SMTP_PASS")"
    smtp_from="$(get_env_value "$ENV_FILE" "SMTP_FROM")"
    mail_req="$(get_env_value "$ENV_FILE" "MAIL_REQUIRE_SECRET")"
    path9="$(get_env_value "$ENV_FILE" "N8N_PATH_FLOW9")"
    path10="$(get_env_value "$ENV_FILE" "N8N_PATH_FLOW10")"
    path12="$(get_env_value "$ENV_FILE" "N8N_PATH_FLOW12")"

    [ -z "$pg_user" ] && pg_user="postgres"
    [ -z "$pg_pass" ] && pg_pass="mysecretpassword"
    [ -z "$pg_db" ] && pg_db="productivity_db"
    [ -z "$pg_port" ] && pg_port="5432"
    [ -z "$db_url" ] && db_url="postgresql://${pg_user}:${pg_pass}@localhost:${pg_port}/${pg_db}"
    [ -z "$n8n_url" ] && n8n_url="http://localhost:5678"
    [ -z "$n8n_base" ] && n8n_base="http://localhost:5678/webhook"
    [ -z "$next_app_url" ] && next_app_url="http://host.docker.internal:3000"
    [ -z "$smtp_host" ] && smtp_host="127.0.0.1"
    [ -z "$smtp_port" ] && smtp_port="1025"
    [ -z "$mail_req" ] && mail_req="false"
    [ -z "$path9" ] && path9="forecast-risk"
    [ -z "$path10" ] && path10="weekly-report"
    [ -z "$path12" ] && path12="burn-rate"

    {
      printf '# Tự động đồng bộ từ .env bởi scripts/bootstrap-env.sh\n'
      printf 'DATABASE_URL=%s\n' "$db_url"
      printf 'N8N_WEBHOOK_URL=%s\n' "$n8n_url"
      printf 'N8N_WEBHOOK_BASE=%s\n' "$n8n_base"
      printf 'N8N_WEBHOOK_SECRET=%s\n' "$secret"
      printf 'NEXT_APP_URL=%s\n' "$next_app_url"
      printf 'N8N_PATH_FLOW9=%s\n' "$path9"
      printf 'N8N_PATH_FLOW10=%s\n' "$path10"
      printf 'N8N_PATH_FLOW12=%s\n' "$path12"
      printf 'SMTP_HOST=%s\n' "$smtp_host"
      printf 'SMTP_PORT=%s\n' "$smtp_port"
      printf 'SMTP_USER=%s\n' "$smtp_user"
      printf 'SMTP_PASS=%s\n' "$smtp_pass"
      printf 'SMTP_FROM=%s\n' "$smtp_from"
      printf 'MAIL_REQUIRE_SECRET=%s\n' "$mail_req"
    } > "$WEB_ENV_LOCAL"
    chmod 600 "$WEB_ENV_LOCAL"
    info "Đã tạo apps/web/.env.local (chmod 600)."
  else
    info "Giữ nguyên apps/web/.env.local hiện có."
  fi
}

is_service_running() {
  local svc="$1"
  local running
  running="$(docker compose --env-file "$ENV_FILE" ps --status running --services 2>/dev/null || true)"
  printf '%s\n' "$running" | grep -qx "$svc"
}

start_services() {
  local to_start=""
  if ! is_service_running "postgres"; then
    to_start="$to_start postgres"
  else
    info "Container postgres đang chạy — bỏ qua khởi động lại."
  fi

  if ! is_service_running "n8n"; then
    to_start="$to_start n8n"
  else
    info "Container n8n đang chạy — bỏ qua khởi động lại."
  fi

  if [ -n "$to_start" ]; then
    info "Đang khởi động các container:$to_start"
    # shellcheck disable=SC2086
    docker compose --env-file "$ENV_FILE" up -d $to_start
  fi
}

wait_for_postgres() {
  local pg_user pg_db attempt max_attempts
  pg_user="$(get_env_value "$ENV_FILE" "POSTGRES_USER")"
  pg_db="$(get_env_value "$ENV_FILE" "POSTGRES_DB")"
  [ -z "$pg_user" ] && pg_user="postgres"
  [ -z "$pg_db" ] && pg_db="productivity_db"

  max_attempts=30
  attempt=1
  info "Đang chờ PostgreSQL sẵn sàng..."
  while [ "$attempt" -le "$max_attempts" ]; do
    if docker compose --env-file "$ENV_FILE" exec -T postgres pg_isready -U "$pg_user" -d "$pg_db" >/dev/null 2>&1; then
      if docker compose --env-file "$ENV_FILE" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$pg_user" -d "$pg_db" -tAc "SELECT 1;" >/dev/null 2>&1; then
        info "PostgreSQL đã sẵn sàng kết nối."
        return 0
      fi
    fi
    attempt=$((attempt + 1))
    sleep 2
  done

  error "Hết thời gian chờ PostgreSQL sẵn sàng sau $((max_attempts * 2)) giây."
  exit 1
}

run_psql_cmd() {
  local pg_user pg_db sql
  pg_user="$(get_env_value "$ENV_FILE" "POSTGRES_USER")"
  pg_db="$(get_env_value "$ENV_FILE" "POSTGRES_DB")"
  [ -z "$pg_user" ] && pg_user="postgres"
  [ -z "$pg_db" ] && pg_db="productivity_db"
  sql="$1"
  docker compose --env-file "$ENV_FILE" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$pg_user" -d "$pg_db" -tAc "$sql"
}

run_psql_file() {
  local pg_user pg_db sql_file
  pg_user="$(get_env_value "$ENV_FILE" "POSTGRES_USER")"
  pg_db="$(get_env_value "$ENV_FILE" "POSTGRES_DB")"
  [ -z "$pg_user" ] && pg_user="postgres"
  [ -z "$pg_db" ] && pg_db="productivity_db"
  sql_file="$1"
  docker compose --env-file "$ENV_FILE" exec -T postgres psql -v ON_ERROR_STOP=1 -U "$pg_user" -d "$pg_db" < "$sql_file"
}

apply_migrations() {
  info "Kiểm tra bảng schema_migrations và áp dụng migration idempotent..."
  run_psql_cmd "CREATE TABLE IF NOT EXISTS public.schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW());" >/dev/null

  local schema_applied projects_exists
  schema_applied="$(run_psql_cmd "SELECT 1 FROM public.schema_migrations WHERE filename = 'schema.sql';" | tr -d '[:space:]')"
  if [ "$schema_applied" != "1" ]; then
    projects_exists="$(run_psql_cmd "SELECT CASE WHEN to_regclass('public.projects') IS NOT NULL THEN 1 ELSE 0 END;" | tr -d '[:space:]')"
    if [ "$projects_exists" = "1" ]; then
      info "Bảng public.projects đã tồn tại — chỉ đánh dấu schema.sql đã áp dụng (không chạy đè)."
      run_psql_cmd "INSERT INTO public.schema_migrations (filename) VALUES ('schema.sql') ON CONFLICT (filename) DO NOTHING;" >/dev/null
    elif [ -f "$SCHEMA_FILE" ]; then
      info "Đang áp dụng database/schema.sql..."
      run_psql_file "$SCHEMA_FILE" >/dev/null
      run_psql_cmd "INSERT INTO public.schema_migrations (filename) VALUES ('schema.sql') ON CONFLICT (filename) DO NOTHING;" >/dev/null
      info "Hoàn tất database/schema.sql."
    else
      warn "Không tìm thấy $SCHEMA_FILE để khởi tạo schema gốc."
    fi
  else
    info "Bỏ qua schema.sql (đã áp dụng trước đó)."
  fi

  if [ -d "$MIGRATIONS_DIR" ]; then
    local mig_file mig_name is_applied escaped_name
    for mig_file in "$MIGRATIONS_DIR"/*.sql; do
      [ -e "$mig_file" ] || continue
      mig_name="$(basename "$mig_file")"
      escaped_name="$(printf '%s' "$mig_name" | sed "s/'/''/g")"
      is_applied="$(run_psql_cmd "SELECT 1 FROM public.schema_migrations WHERE filename = '${escaped_name}';" | tr -d '[:space:]')"
      if [ "$is_applied" = "1" ]; then
        info "Bỏ qua migration $mig_name (đã áp dụng)."
      else
        info "Đang áp dụng migration: $mig_name..."
        run_psql_file "$mig_file" >/dev/null
        run_psql_cmd "INSERT INTO public.schema_migrations (filename) VALUES ('${escaped_name}') ON CONFLICT (filename) DO NOTHING;" >/dev/null
        info "Đã áp dụng thành công: $mig_name"
      fi
    done
  else
    warn "Chưa có thư mục $MIGRATIONS_DIR."
  fi
}

print_summary() {
  local pg_user pg_db pg_port n8n_url
  pg_user="$(get_env_value "$ENV_FILE" "POSTGRES_USER")"
  pg_db="$(get_env_value "$ENV_FILE" "POSTGRES_DB")"
  pg_port="$(get_env_value "$ENV_FILE" "POSTGRES_PORT")"
  n8n_url="$(get_env_value "$ENV_FILE" "N8N_WEBHOOK_URL")"
  [ -z "$pg_user" ] && pg_user="postgres"
  [ -z "$pg_db" ] && pg_db="productivity_db"
  [ -z "$pg_port" ] && pg_port="5432"
  [ -z "$n8n_url" ] && n8n_url="http://localhost:5678"

  printf '\n==============================================================================\n'
  printf '  BOOTSTRAP HOÀN TẤT\n'
  printf '==============================================================================\n'
  printf '\n[Trạng thái container]\n'
  docker compose --env-file "$ENV_FILE" ps
  printf '\n[URL dịch vụ]\n'
  printf '  - n8n UI       : %s\n' "$n8n_url"
  printf '  - PostgreSQL   : postgresql://%s:***@localhost:%s/%s\n' "$pg_user" "$pg_port" "$pg_db"
  printf '  - Web Monitoring: http://localhost:3000/monitoring (sau khi chạy npm run dev)\n'
  printf '\n[2 Credential cần tạo trong n8n (đúng tên chính xác)]\n'
  printf '  1. "Postgres account"              (Host: postgres, Port: 5432, DB: %s, User: %s)\n' "$pg_db" "$pg_user"
  printf '  2. "Google Gemini(PaLM) Api account" (Gemini API Key)\n'
  printf '\n[Import 3 workflow Luồng 9, 10, 12]\n'
  printf '  Mở n8n -> Workflows -> Add Workflow -> Import from File:\n'
  printf '  1. n8n-workflows/member-3/luong_9_Risk_Scoring.json\n'
  printf '  2. n8n-workflows/member-3/luong10_AI_Weekly_Executive_Report .json  (lưu ý dấu cách trước .json)\n'
  printf '  3. n8n-workflows/member-3/luong12.json\n'
  printf '  Sau khi import: gắn lại 2 credential trên nếu cần và bật nút Publish/Active.\n'
  printf '\n[Lưu ý bảo mật]\n'
  printf '  - N8N_WEBHOOK_SECRET đã được đồng bộ giữa .env và apps/web/.env.local.\n'
  printf '  - Nếu bạn thay đổi N8N_WEBHOOK_SECRET trong .env, hãy chạy:\n'
  printf '    docker compose --env-file .env up -d n8n\n'
  printf '==============================================================================\n'
}

main() {
  ensure_docker
  ensure_env_files
  start_services
  wait_for_postgres
  apply_migrations
  print_summary
}

main "$@"
