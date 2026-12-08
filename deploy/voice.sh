#!/usr/bin/env bash
# 목소리 팩 올리기. 팩은 저장소 밖(생성은 중계 PC의 ~/voice-lab)에서 만들고, 이 스크립트로 미니 PC에만 둔다.
# 사용:
#   deploy/voice.sh push <팩 폴더> [--dry-run]                          스테이징에 올림
#   deploy/voice.sh promote <id> --approved-by <라벨> [--dry-run]       스테이징 팩을 운영으로 복사(승인은 사람이 한다)
#   exit 2: 인자 오류   exit 1: 검사·health·확인 실패
#   --dry-run: 실행할 명령만 출력한다(상태 읽기와 형식 검사만 실제로 한다. promote는 검사를 위해 스테이징 팩을 임시 폴더로 내려받는다).
#   push는 홈 서버에 700/600으로 둔다(컨테이너 사용자 = 파일 소유자 uid 1000).
# 팩을 바꾸면 컨테이너를 다시 띄운다(서버는 시작할 때 한 번 읽는다). id는 역할 이름(예: dad)을 쓰고 실명은 쓰지 않는다.
set -euo pipefail

usage() {
  cat >&2 <<'USAGE'
사용: deploy/voice.sh push <팩 폴더> [--dry-run]
      deploy/voice.sh promote <id> --approved-by <라벨> [--dry-run]
USAGE
  exit 2
}

cmd="${1:-}"
[ -n "$cmd" ] || usage
shift
dry=0; approver=""; arg=""
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1; shift ;;
    --approved-by) [ $# -ge 2 ] || { echo "voice.sh: --approved-by 값이 필요합니다" >&2; usage; }; approver="$2"; shift 2 ;;
    --*) echo "voice.sh: 모르는 옵션 $1" >&2; usage ;;
    *) [ -z "$arg" ] || { echo "voice.sh: 인자가 너무 많습니다" >&2; usage; }; arg="$1"; shift ;;
  esac
done
case "$cmd" in
  push) [ -n "$arg" ] || { echo "voice.sh push: 팩 폴더가 필요합니다" >&2; usage; } ;;
  promote)
    [ -n "$arg" ] || { echo "voice.sh promote: 팩 id가 필요합니다" >&2; usage; }
    [ -n "$approver" ] || { echo "voice.sh promote: --approved-by 가 필요합니다(승인한 사람의 라벨)" >&2; usage; }
    [[ "$arg" =~ ^[a-z0-9-]{1,32}$ ]] || { echo "voice.sh promote: id 형식이 틀립니다(a-z, 0-9, -, 32자 이하)" >&2; usage; }
    ;;
  *) echo "voice.sh: 모르는 명령 $cmd" >&2; usage ;;
esac

[ "$dry" = 1 ] && export DRY_RUN=1
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_keys HOME_SERVER_HOST STAGING_PORT

# voices_has <stage> <id>: 그 대상의 /api/voices에 id가 보일 때까지 잠깐 기다린다.
voices_has() {
  stage_vars "$1"
  local n=0 out tries="${VOICES_TRIES:-5}"
  while [ "$n" -lt "$tries" ]; do
    out="$(remote "curl -s -m 3 localhost:$STAGE_PORT/api/voices" 2>/dev/null || true)"
    case "$out" in *"\"id\":\"$2\""*) return 0 ;; esac
    n=$((n + 1))
    [ "$n" -lt "$tries" ] && sleep 1
  done
  return 1
}

# 재시작에 쓸 현재 릴리스. 아직 한 번도 올린 적 없으면 멈춘다.
current_release() {
  local sha
  sha="$(read_state "$1" cur)"
  [ -n "$sha" ] || { echo "voice.sh: $1 에 올라간 릴리스가 없습니다(먼저 deploy/deploy.sh)" >&2; exit 1; }
  printf '%s' "$sha"
}

run_rsync() {
  if [ "${DRY_RUN:-}" = 1 ]; then
    echo "[dry-run] rsync $*" | dry_mask
  else
    rsync "$@"
  fi
}

case "$cmd" in
  push)
    dir="${arg%/}"
    [ -d "$dir" ] || { echo "voice.sh push: 폴더가 없습니다: $dir" >&2; exit 1; }
    dir="$(cd "$dir" && pwd)" # 검사는 저장소 루트에서 돌므로 절대 경로로
    id="$(basename "$dir")"
    # 로컬 형식 검사(읽기만 한다). 통과해야 올린다.
    (cd "$ROOT" && npm run --silent voice:check -- --pack "$dir") || { echo "voice.sh push: 팩 형식 검사 실패, 올리지 않습니다" >&2; exit 1; }
    sha="$(current_release staging)"
    content="$(current_content staging)"
    [ "$dry" = 1 ] && enable_dry_run
    remote "mkdir -p $REMOTE_DIR/voices-staging"
    # 소유자만 읽고 쓴다(700/600). 컨테이너 사용자(uid 1000)가 파일 소유자라서 그대로 읽는다.
    run_rsync -a --delete --chmod=D700,F600 -e 'ssh -o BatchMode=yes' "$dir/" "$HOME_SERVER_HOST:$REMOTE_DIR_REL/voices-staging/$id/"
    if remote_up staging "$sha" "$content" && wait_health staging "$sha" && { [ "$dry" = 1 ] || voices_has staging "$id"; }; then
      log_row staging voice-push "$sha" "ok($id)"
      if [ "$dry" = 1 ]; then echo "[dry-run] 끝: 아무것도 실행하지 않았습니다"; else echo "목소리 팩 $id 를 스테이징에 올렸습니다"; fi
    else
      log_row staging voice-push "$sha" "실패($id)"
      echo "voice.sh push: 재시작 뒤 health 또는 /api/voices 확인에 실패했습니다" >&2
      exit 1
    fi
    ;;
  promote)
    id="$arg"
    remote "test -f $REMOTE_DIR/voices-staging/$id/manifest.json" || { echo "voice.sh promote: 스테이징에 팩 $id 가 없습니다" >&2; exit 1; }
    # 값싼 확인을 먼저: 운영에 올라간 릴리스가 없으면 팩을 내려받거나 해시를 계산하지 않는다.
    stage_vars prod
    sha="$(current_release prod)"
    content="$(current_content prod)"
    # 운영에 복사하기 전에 스테이징 팩을 내려받아(읽기) voice:check와 같은 형식 검사 + 파일 이름 = 바이트 sha256 앞 16자리 검사를 한다.
    chk="$(mktemp -d)"
    trap 'rm -rf "$chk"' EXIT
    rsync -a -e 'ssh -o BatchMode=yes' "$HOME_SERVER_HOST:$REMOTE_DIR_REL/voices-staging/$id/" "$chk/$id/" || { echo "voice.sh promote: 스테이징 팩을 내려받지 못했습니다" >&2; exit 1; }
    (cd "$ROOT" && npm run --silent voice:check -- --pack "$chk/$id" --verify-hash) || { echo "voice.sh promote: 스테이징 팩 형식·이름 검사 실패, 운영에 복사하지 않습니다" >&2; exit 1; }
    [ "$dry" = 1 ] && enable_dry_run
    # 복사는 임시 폴더에 끝낸 뒤 바꿔 끼운다. 이전 팩은 .prev-<id>로 한 벌 남긴다(서버는 점으로 시작하는 폴더를 읽지 않는다).
    remote "set -e; V=$REMOTE_DIR/voices-prod; mkdir -p \$V && rm -rf \$V/.tmp-$id && cp -a $REMOTE_DIR/voices-staging/$id \$V/.tmp-$id && rm -rf \$V/.prev-$id && { [ ! -d \$V/$id ] || mv \$V/$id \$V/.prev-$id; } && mv \$V/.tmp-$id \$V/$id"
    if remote_up prod "$sha" "$content" && wait_health prod "$sha" && { [ "$dry" = 1 ] || voices_has prod "$id"; }; then
      log_promote_row "$sha" prod voice "$approver" "ok($id)"
      if [ "$dry" = 1 ]; then echo "[dry-run] 끝: 아무것도 실행하지 않았습니다"; else echo "목소리 팩 $id 를 운영에 반영했습니다(승인 $approver)"; fi
    else
      log_promote_row "$sha" prod voice "$approver" "실패($id)"
      echo "voice.sh promote: 재시작 뒤 확인에 실패했습니다. 되돌리려면 voices-prod/$id 를 지우고(.prev-$id 가 있으면 $id 로 되돌리고) 운영을 다시 띄우세요" >&2
      exit 1
    fi
    ;;
esac
