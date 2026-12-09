#!/usr/bin/env bash
# 운영 반영: 스테이징에서 아빠가 확인한 릴리스(sha)를 운영으로 올린다. 승인(G-7)은 사람이 하고, 이 스크립트는 승인자 라벨을 기록한다.
# 사용: deploy/promote.sh --sha <sha> --approved-by <라벨> [--kind code|content] [--dry-run]
#   exit 2: 인자 오류(--sha·--approved-by 없음 등)   exit 3: sha가 스테이징의 현재 릴리스와 다름
#   exit 1: 반영 실패(이전 상태로 정상 복귀·되돌릴 것 없음)
#   exit 2: 복귀(재기동)까지 health 확인에 실패해 운영이 비정상일 수 있음(인자 오류와 같은 번호지만 메시지로 구분, 기록은 "복귀 실패"/"재기동 실패")
#   exit 4: 스테이징 /api/health 의 version이 그 sha가 아님(상태 파일만 맞고 실제로는 다른 릴리스가 돌고 있음)
#   --dry-run: 실행할 원격 명령만 출력한다(상태 읽기만 실제로 한다). health 실패 시 이전 운영 sha로 자동 복귀.
set -euo pipefail

sha=""; approver=""; kind=code; dry=0
usage() { echo "사용: deploy/promote.sh --sha <sha> --approved-by <라벨> [--kind code|content] [--dry-run]" >&2; exit 2; }
while [ $# -gt 0 ]; do
  case "$1" in
    --sha) [ $# -ge 2 ] || { echo "promote.sh: --sha 값이 필요합니다" >&2; usage; }; sha="$2"; shift 2 ;;
    --approved-by) [ $# -ge 2 ] || { echo "promote.sh: --approved-by 값이 필요합니다" >&2; usage; }; approver="$2"; shift 2 ;;
    --kind) [ $# -ge 2 ] || { echo "promote.sh: --kind 값이 필요합니다" >&2; usage; }; kind="$2"; shift 2 ;;
    --dry-run) dry=1; shift ;;
    *) echo "promote.sh: 모르는 옵션 $1" >&2; usage ;;
  esac
done
[ -n "$sha" ] || { echo "promote.sh: --sha 가 필요합니다" >&2; usage; }
[ -n "$approver" ] || { echo "promote.sh: --approved-by 가 필요합니다(승인한 사람의 라벨)" >&2; usage; }
case "$kind" in code|content) ;; *) echo "promote.sh: --kind 는 code 또는 content" >&2; usage ;; esac

[ "$dry" = 1 ] && export DRY_RUN=1
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_keys HOME_SERVER_HOST STAGING_PORT

staged="$(read_state staging cur)"
if [ "$sha" != "$staged" ]; then
  echo "promote.sh: $sha 는 스테이징의 현재 릴리스(${staged:-없음})가 아닙니다. 스테이징에서 확인한 sha만 운영으로 올립니다" >&2
  exit 3
fi
# 승인은 "스테이징에서 아빠가 본 것"에 대한 것이다. 상태 파일만이 아니라 지금 돌고 있는 버전도 그 sha여야 한다(읽기).
live="$(health_version staging)"
if [ "$live" != "$sha" ]; then
  echo "promote.sh: 스테이징이 지금 $sha 를 돌리고 있지 않습니다(/api/health version: ${live:-응답 없음}). 스테이징을 확인한 릴리스만 운영으로 올립니다" >&2
  exit 4
fi
if ! remote "test -d $REMOTE_DIR/releases/$sha"; then
  echo "promote.sh: 릴리스 폴더가 없습니다: $sha" >&2
  exit 1
fi
if ! remote "test -f $REMOTE_DIR/releases/$sha/deploy/compose.yaml"; then
  echo "promote.sh: 릴리스 $sha 에 deploy/compose.yaml이 없습니다(묶음에 compose를 넣기 전의 릴리스). deploy.sh로 스테이징에 다시 올려 확인한 뒤 반영하세요" >&2
  exit 1
fi
stage_vars prod # 운영 포트(APP_PORT)는 sha 검사를 통과한 뒤에야 필요하다

prev="$(read_state prod cur)"
prev_content="$(current_content prod)"
[ "$dry" = 1 ] && enable_dry_run

# 운영 사본 compose는 작업 폴더가 아니라 승인된 릴리스 폴더에 든 것을 쓴다(스테이징에서 확인한 것과 같은 compose). 운영은 항상 전체 내용.
remote "mkdir -p $REMOTE_DIR/state && cp $REMOTE_DIR/releases/$sha/deploy/compose.yaml $REMOTE_DIR/compose.prod.yaml"

if remote_up prod "$sha" full && wait_health prod "$sha"; then
  write_state prod content full
  if [ -n "$prev" ] && [ "$prev" != "$sha" ]; then write_state prod prev "$prev"; fi
  write_state prod cur "$sha"
  log_promote_row "$sha" prod "$kind" "$approver" ok
  if [ "$dry" = 1 ]; then echo "[dry-run] 끝: 아무것도 실행하지 않았습니다"; else echo "운영 반영 완료: prod $sha (승인 $approver)"; fi
else
  echo "promote.sh: health 확인 실패." >&2
  if [ -z "$prev" ]; then
    remote_down prod
    log_promote_row "$sha" prod "$kind" "$approver" "실패(이전 없음)"
    exit 1
  elif [ "$prev" = "$sha" ]; then
    # 같은 sha 재배포 실패: 이전 내용으로 같은 릴리스를 다시 띄우고 health까지 확인한다(서비스는 내리지 않는다).
    if remote_up prod "$prev" "$prev_content" && wait_health prod "$prev"; then
      echo "promote.sh: 같은 릴리스 $prev 를 다시 띄웠고 정상입니다(이번 반영은 실패)." >&2
      log_promote_row "$sha" prod "$kind" "$approver" "실패(같은 sha 재기동 정상)"
      exit 1
    else
      echo "promote.sh: 같은 릴리스 $prev 재기동도 health 확인에 실패했습니다." >&2
      log_promote_row "$sha" prod "$kind" "$approver" "실패(같은 sha 재기동 실패)"
      exit 2
    fi
  elif remote_up prod "$prev" "$prev_content" && wait_health prod "$prev"; then
    echo "promote.sh: 이전 운영 버전 $prev 으로 복귀했습니다." >&2
    log_promote_row "$sha" prod "$kind" "$approver" "실패→복귀"
    exit 1
  else
    echo "promote.sh: 이전 운영 버전 복귀도 실패했습니다." >&2
    log_promote_row "$sha" prod "$kind" "$approver" "실패→복귀 실패"
    exit 2
  fi
fi