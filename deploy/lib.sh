#!/usr/bin/env bash
# 배포 스크립트 공용 함수. source 해서 쓴다. .env.site 값은 어디에도 출력하지 않는다.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_SITE="${ENV_SITE:-$ROOT/.env.site}"
[ -f "$ENV_SITE" ] || { echo "lib.sh: .env.site가 없습니다" >&2; exit 1; }
set -a
# shellcheck disable=SC1090
. "$ENV_SITE"
set +a

# 미니 PC의 홈 아래 작업 폴더. 작은따옴표라서 원격 셸에서 펼쳐진다.
REMOTE_DIR='$HOME/mathbook'
REMOTE_DIR_REL=mathbook # REMOTE_DIR을 홈 기준으로 쓴 것(rsync 대상 경로). 둘은 같은 폴더다.
DEPLOY_LOG="${DEPLOY_LOG:-$ROOT/docs/records/deploy-log.md}"
KEEP_RELEASES=5

require_keys() {
  local k
  for k in "$@"; do
    [ -n "${!k:-}" ] || { echo "lib.sh: .env.site의 $k 가 비어 있습니다" >&2; exit 1; }
  done
}

# 확인된 ssh 경로: 개발 PC에서 미니 PC로 비대화형 직접 연결.
remote() {
  ssh -o BatchMode=yes "$HOME_SERVER_HOST" "$@"
}

# stage_vars <staging|prod> → STAGE_PORT, DATA_SUB, PROJECT
stage_vars() {
  case "${1:-}" in
    staging) require_keys STAGING_PORT; STAGE_PORT="$STAGING_PORT"; DATA_SUB=data-staging ;;
    prod)
      # --dry-run은 포트가 아직 정해지지 않았어도 명령 모양을 보여 줄 수 있어야 한다.
      if [ "${DRY_RUN:-}" = 1 ] && [ -z "${APP_PORT:-}" ]; then APP_PORT='<APP_PORT>'; fi
      require_keys APP_PORT; STAGE_PORT="$APP_PORT"; DATA_SUB=data-prod ;;
    *) echo "대상은 staging 또는 prod여야 합니다" >&2; exit 1 ;;
  esac
  PROJECT="mathbook-$1"
}

# 상태 파일: $REMOTE_DIR/state/<stage>.cur|.prev (sha 한 줄).
# 파일이 없으면 빈 문자열(정상). ssh나 원격 명령이 실패하면 메시지를 내고 중단한다.
read_state() {
  local out
  out="$(remote "if [ -f $REMOTE_DIR/state/$1.$2 ]; then cat $REMOTE_DIR/state/$1.$2; fi")" || {
    echo "read_state: 원격 상태 읽기 실패($1.$2). ssh 연결을 확인하세요" >&2
    exit 1
  }
  printf '%s' "$out"
}

write_state() {
  remote "mkdir -p $REMOTE_DIR/state && printf '%s\n' '$3' > $REMOTE_DIR/state/$1.$2"
}

# content_file <slice|quick|full>: 컨테이너 안의 내용 파일 경로(릴리스의 content/ 폴더).
content_file() {
  case "${1:-}" in
    slice) echo /app/content/math.slice.json ;;
    quick) echo /app/content/math.quick.json ;;
    full) echo /app/content/math.json ;;
    *) echo "내용은 slice, quick, full 중 하나여야 합니다(받은 값: ${1:-없음})" >&2; return 1 ;;
  esac
}

# release_has_content <sha> <slice|quick|full>: 그 릴리스 폴더에 그 내용 파일(content/<이름>)이 있는지(원격 읽기).
release_has_content() {
  local cf
  cf="$(content_file "$2")" || return 1
  remote "test -f $REMOTE_DIR/releases/$1/content/$(basename "$cf")"
}

# remove_release <sha>: 이번에 올렸다가 실패한 릴리스 폴더를 지운다. 상태 파일(스테이징·운영의 cur/prev)이 가리키는 릴리스는 지우지 않는다.
remove_release() {
  [[ "${1:-}" =~ ^[0-9a-f]{7,40}$ ]] || return 0 # 모양이 이상하면 아무것도 지우지 않는다
  remote "cd $REMOTE_DIR/releases && keep=\$(cat ../state/*.cur ../state/*.prev 2>/dev/null || true); echo \"\$keep\" | grep -qx \"$1\" || rm -rf \"$1\"; true"
}

# 이 대상이 지금 쓰는 내용(상태 파일 <stage>.content). 없으면 full.
current_content() {
  local c
  c="$(read_state "$1" content)"
  echo "${c:-full}"
}

# remote_up <stage> <sha> [slice|quick|full=full]: 그 릴리스로 compose 프로젝트를 (다시) 띄운다.
remote_up() {
  stage_vars "$1"
  local cf
  cf="$(content_file "${3:-full}")" || return 1
  remote "bash -s" <<EOF
set -euo pipefail
R=$REMOTE_DIR
mkdir -p "\$R/$DATA_SUB" "\$R/voices-$1"
if [ "\$(stat -c %u "\$R/$DATA_SUB")" != 1000 ]; then
  docker run --rm --user 0 -v "\$R/$DATA_SUB:/d" node:24-bookworm-slim chown 1000:1000 /d >/dev/null
fi
test -d "\$R/releases/$2"
RELEASE=$2 RELEASE_DIR="\$R/releases/$2" DATA_DIR="\$R/$DATA_SUB" VOICES_DIR="\$R/voices-$1" PORT=$STAGE_PORT STAGE=$1 CONTENT_FILE=$cf \
  docker compose -f "\$R/compose.$1.yaml" -p $PROJECT up -d --force-recreate >"\$R/last-up.log" 2>&1
EOF
}

remote_down() {
  stage_vars "$1"
  remote "RELEASE=x RELEASE_DIR=/tmp DATA_DIR=/tmp VOICES_DIR=/tmp PORT=$STAGE_PORT STAGE=$1 docker compose -f $REMOTE_DIR/compose.$1.yaml -p $PROJECT down >/dev/null 2>&1 || true"
}

# health_version <stage>: 원격 localhost의 /api/health에서 version만 꺼낸다(없으면 빈 문자열).
health_version() {
  stage_vars "$1"
  remote "curl -s -m 3 localhost:$STAGE_PORT/api/health" 2>/dev/null | sed -n 's/.*"version":"\([^"]*\)".*/\1/p' || true
}

# wait_health <stage> <sha> [초=60]: version이 sha와 같아질 때까지 기다린다.
wait_health() {
  local stage="$1" sha="$2" limit="${3:-${HEALTH_TIMEOUT:-60}}" waited=0 v
  while [ "$waited" -lt "$limit" ]; do
    v="$(health_version "$stage")"
    [ "$v" = "$sha" ] && return 0
    sleep 2
    waited=$((waited + 2))
  done
  return 1
}

# deploy-log.md는 두 표로 나뉜다: "## 스테이징 기록"(5열)과 "## 운영 승인자 기록"(6열). 행은 각자 표의 끝에 붙는다.
LOG_STAGING_H='## 스테이징 기록'
LOG_STAGING_COLS='| 시각 | 대상 | 동작 | sha | 결과 |'
LOG_PROD_H='## 운영 승인자 기록'
LOG_PROD_COLS='| 날짜 | sha | stage | 종류 | 승인자 | 결과 |'

# log_append <제목> <열 머리글> <구분선> <행>: 제목 아래 표의 마지막 행 뒤에 행을 넣는다.
# 제목(과 표)이 없으면 파일 끝에 새로 만든다. 다른 줄은 그대로 둔다(값은 ENVIRON으로 넘겨 백슬래시를 해석하지 않는다).
log_append() {
  mkdir -p "$(dirname "$DEPLOY_LOG")"
  [ -f "$DEPLOY_LOG" ] || : > "$DEPLOY_LOG"
  local tmp="$DEPLOY_LOG.tmp.$$"
  LOG_H="$1" LOG_COLS="$2" LOG_SEP="$3" LOG_ROW="$4" awk '
    function flush() { if (!done) { print ENVIRON["LOG_ROW"]; done = 1 } }
    function table() { if (!seen) { print ENVIRON["LOG_COLS"]; print ENVIRON["LOG_SEP"]; seen = 1 } }
    BEGIN { found = 0; done = 0; in_sec = 0; seen = 0 }
    {
      line = $0; sub(/[ \t\r]+$/, "", line)
      if (in_sec && !done) {
        if (line ~ /^## /) { table(); flush(); print ""; in_sec = 0 }   # 표 없이 다음 제목이 나옴: 이 제목 바로 아래에 만든다
        else if (line ~ /^\|/) seen = 1
        else if (seen) { flush(); in_sec = 0 }
      }
      print
      if (line == ENVIRON["LOG_H"]) { found = 1; in_sec = 1; seen = 0 }
    }
    END {
      if (!found) {
        if (NR > 0) print ""
        print ENVIRON["LOG_H"]; print ""; table(); flush()
      } else if (!done) { table(); flush() }
    }' "$DEPLOY_LOG" > "$tmp" && mv "$tmp" "$DEPLOY_LOG"
}

# log_row <stage> <동작> <sha> <결과>: 스테이징 표에 한 줄 추가(값 없음).
log_row() {
  log_append "$LOG_STAGING_H" "$LOG_STAGING_COLS" '|---|---|---|---|---|' \
    "$(printf '| %s | %s | %s | %s | %s |' "$(date '+%Y-%m-%d %H:%M')" "$1" "$2" "$3" "$4")"
}

# log_promote_row <sha> <stage> <code|content|rollback|voice> <승인자 라벨> <결과>: 운영 승인자 표에 한 줄 추가(값 없음).
log_promote_row() {
  log_append "$LOG_PROD_H" "$LOG_PROD_COLS" '|---|---|---|---|---|---|' \
    "$(printf '| %s | %s | %s | %s | %s | %s |' "$(date '+%Y-%m-%d %H:%M')" "$1" "$2" "$3" "$4" "$5")"
}

# --dry-run: 이 뒤로 remote·health·기록은 실행하지 않고 명령만 출력한다. 읽기(상태 확인)는 이 호출 전에 끝낸다.
# .env.site 값(호스트·포트)은 출력에서 키 이름으로 가린다.
dry_mask() {
  local s k v
  s="$(cat)"
  for k in HOME_SERVER_HOST STAGING_PORT APP_PORT; do
    v="${!k:-}"
    if [ -n "$v" ]; then s="${s//"$v"/<$k>}"; fi
  done
  printf '%s\n' "$s"
}

enable_dry_run() {
  DRY_RUN=1
  remote() {
    {
      echo "[dry-run] ssh \"\$HOME_SERVER_HOST\" $*"
      if [ "${1:-}" = "bash -s" ]; then sed 's/^/[dry-run]   | /'; fi
    } | dry_mask
  }
  wait_health() { echo "[dry-run] health 확인(실행 안 함): $1 /api/health 의 version == $2" | dry_mask; }
  log_row() { echo "[dry-run] deploy-log 행(쓰지 않음): $*"; }
  log_promote_row() { echo "[dry-run] deploy-log 행(쓰지 않음): $*"; }
}
