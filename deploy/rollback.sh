#!/usr/bin/env bash
# 되돌리기: rollback.sh staging|prod [--dry-run] → .prev 릴리스로 바꾸고 기록한다. 다시 실행하면 원래대로 돌아온다.
# --dry-run: 실행할 원격 명령만 출력한다(상태 읽기만 실제로 한다).
set -euo pipefail
stage="${1:-}"
dry=0
if [ $# -ge 2 ]; then
  if [ "$2" = "--dry-run" ] && [ $# -eq 2 ]; then dry=1; else echo "사용: rollback.sh staging|prod [--dry-run]" >&2; exit 1; fi
fi
[ "$dry" = 1 ] && export DRY_RUN=1
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
stage_vars "$stage"
require_keys HOME_SERVER_HOST

cur="$(read_state "$stage" cur)"
content="$(current_content "$stage")" # 되돌려도 지금 쓰는 내용은 그대로
prev="$(read_state "$stage" prev)"
if [ -z "$prev" ]; then
  if [ "$dry" = 1 ]; then
    echo "rollback.sh: $stage 에 .prev 가 아직 없어 자리표시자로 보여 줍니다" >&2
    prev='<PREV_SHA>'
  else
    echo "rollback.sh: 되돌릴 이전 버전(.prev)이 없습니다" >&2
    exit 1
  fi
elif ! remote "test -d $REMOTE_DIR/releases/$prev"; then
  echo "rollback.sh: 이전 릴리스 폴더가 없습니다: $prev" >&2
  exit 1
elif ! release_has_content "$prev" "$content"; then
  # 되돌리면 서버가 그 내용 파일을 못 찾아 시작에 실패한다. 아무것도 바꾸기 전에 멈춘다.
  echo "rollback.sh: 이전 릴리스 $prev 에 내용 파일(content/$(basename "$(content_file "$content")"))이 없어 내용 $content 으로는 되돌릴 수 없습니다. 아무것도 바꾸지 않았습니다" >&2
  exit 1
fi
[ "$dry" = 1 ] && enable_dry_run

if remote_up "$stage" "$prev" "$content" && wait_health "$stage" "$prev"; then
  write_state "$stage" cur "$prev"
  [ -n "$cur" ] && write_state "$stage" prev "$cur"
  log_row "$stage" rollback "$prev" ok
  if [ "$dry" = 1 ]; then echo "[dry-run] 끝: 아무것도 실행하지 않았습니다"; else echo "되돌리기 완료: $stage $prev"; fi
else
  echo "rollback.sh: health 확인 실패" >&2
  [ -n "$cur" ] && { remote_up "$stage" "$cur" "$content" || true; }
  log_row "$stage" rollback "$prev" "실패"
  exit 1
fi
