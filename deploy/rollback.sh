#!/usr/bin/env bash
# 되돌리기: rollback.sh staging [--dry-run] | rollback.sh prod --approved-by <라벨> [--dry-run]
# → .prev 릴리스로 바꾸고 기록한다. 다시 실행하면 원래대로 돌아온다.
# prod는 승인한 사람의 라벨(--approved-by)이 없으면 아무것도 하지 않고 멈춘다(실명 말고 라벨). 기록은 promote.sh와 같은 승인자 표에 남는다.
# 종료 코드: 0 성공   1 인자 오류·되돌릴 수 없음(이전 버전 없음·폴더·내용 파일 없음)·되돌리기 실패 뒤 원래 버전으로 정상 복귀
#   5 되돌리기에 실패했고 원래 버전 복귀도 실패(또는 복귀할 버전이 없음) → 대상이 내려가 있을 수 있음
# --dry-run: 실행할 원격 명령만 출력한다(상태 읽기만 실제로 한다).
set -euo pipefail
stage="${1:-}"
dry=0
approver=""
usage() { echo "사용: rollback.sh staging [--dry-run] | rollback.sh prod --approved-by <라벨> [--dry-run]" >&2; exit 1; }
[ $# -ge 1 ] && shift
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1; shift ;;
    --approved-by) [ $# -ge 2 ] || { echo "rollback.sh: --approved-by 값이 필요합니다" >&2; usage; }; approver="$2"; shift 2 ;;
    *) usage ;;
  esac
done
if [ "$stage" = prod ] && [ -z "$approver" ]; then
  echo "rollback.sh: 운영 되돌리기에는 --approved-by <라벨>(승인한 사람의 라벨)이 필요합니다. 아무것도 바꾸지 않았습니다" >&2
  exit 1
fi
[ "$dry" = 1 ] && export DRY_RUN=1
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
stage_vars "$stage"
require_keys HOME_SERVER_HOST

# 운영은 승인자 표(promote.sh와 같은 형식, 종류=rollback), 스테이징은 기존 기록 형식
log_rollback() {
  if [ "$stage" = prod ]; then log_promote_row "$1" prod rollback "$approver" "$2"; else log_row "$stage" rollback "$1" "$2"; fi
}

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
  log_rollback "$prev" ok
  if [ "$dry" = 1 ]; then echo "[dry-run] 끝: 아무것도 실행하지 않았습니다"; else echo "되돌리기 완료: $stage $prev"; fi
else
  echo "rollback.sh: health 확인 실패" >&2
  if [ -z "$cur" ]; then
    echo "rollback.sh: 되돌리기에 실패했고 다시 띄울 원래 버전(.cur)도 없습니다. 지금 $stage 가 비정상일 수 있습니다" >&2
    log_rollback "$prev" "실패"
    exit 5
  elif remote_up "$stage" "$cur" "$content" && wait_health "$stage" "$cur"; then
    echo "rollback.sh: 원래 버전 $cur 으로 복귀했습니다." >&2
    log_rollback "$prev" "실패→복귀"
    exit 1
  else
    echo "rollback.sh: 원래 버전 $cur 복귀도 health 확인에 실패했습니다. 지금 $stage 가 비정상일 수 있습니다" >&2
    log_rollback "$prev" "실패→복귀 실패"
    exit 5
  fi
fi
