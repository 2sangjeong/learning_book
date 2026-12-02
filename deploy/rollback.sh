#!/usr/bin/env bash
# 되돌리기: rollback.sh staging|prod → .prev 릴리스로 바꾸고 기록한다. 다시 실행하면 원래대로 돌아온다.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
stage="${1:-}"
stage_vars "$stage"
require_keys HOME_SERVER_HOST

cur="$(read_state "$stage" cur)"
content="$(current_content "$stage")" # 되돌려도 지금 쓰는 내용은 그대로
prev="$(read_state "$stage" prev)"
if [ -z "$prev" ]; then
  echo "rollback.sh: 되돌릴 이전 버전(.prev)이 없습니다" >&2
  exit 1
fi
if ! remote "test -d $REMOTE_DIR/releases/$prev"; then
  echo "rollback.sh: 이전 릴리스 폴더가 없습니다: $prev" >&2
  exit 1
fi

if remote_up "$stage" "$prev" "$content" && wait_health "$stage" "$prev"; then
  write_state "$stage" cur "$prev"
  [ -n "$cur" ] && write_state "$stage" prev "$cur"
  log_row "$stage" rollback "$prev" ok
  echo "되돌리기 완료: $stage $prev"
else
  echo "rollback.sh: health 확인 실패" >&2
  [ -n "$cur" ] && { remote_up "$stage" "$cur" "$content" || true; }
  log_row "$stage" rollback "$prev" "실패"
  exit 1
fi
