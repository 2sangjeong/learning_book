#!/usr/bin/env bash
# 스테이징 배포: 깨끗한 트리 확인 → pack → 전송 → 스테이징 기동 → health 확인(실패 시 이전 sha로 복귀).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
require_keys HOME_SERVER_HOST STAGING_PORT
cd "$ROOT"

dirty="$(git status --porcelain -- . ':!docs/records')"
if [ -n "$dirty" ]; then
  echo "deploy.sh: 작업 트리가 깨끗하지 않습니다(커밋 후 다시 실행):" >&2
  echo "$dirty" | cut -c4- >&2
  exit 1
fi

stage=staging
sha="$(git rev-parse --short=7 HEAD)"
prev="$(read_state "$stage" cur)"

tarball="$("$ROOT/deploy/pack.sh" | tail -n 1)"

# 릴리스는 sha마다 불변이다. 이미 있으면 다시 올리지 않는다(실행 중인 폴더를 건드리지 않기 위해).
remote "mkdir -p $REMOTE_DIR/releases $REMOTE_DIR/state"
if ! remote "test -d $REMOTE_DIR/releases/$sha"; then
  remote "rm -rf $REMOTE_DIR/releases/.tmp-$sha && mkdir -p $REMOTE_DIR/releases/.tmp-$sha && tar -xzf - -C $REMOTE_DIR/releases/.tmp-$sha && mv $REMOTE_DIR/releases/.tmp-$sha $REMOTE_DIR/releases/$sha" < "$tarball"
fi
# compose 파일은 대상별 사본을 쓴다. 운영 사본은 이 스크립트가 건드리지 않는다.
remote "cat > $REMOTE_DIR/compose.$stage.yaml" < "$ROOT/deploy/compose.yaml"

if remote_up "$stage" "$sha" && wait_health "$stage" "$sha"; then
  if [ -n "$prev" ] && [ "$prev" != "$sha" ]; then write_state "$stage" prev "$prev"; fi
  write_state "$stage" cur "$sha"
  # 최근 $KEEP_RELEASES개만 남기되 cur/prev가 가리키는 릴리스는 지우지 않는다.
  remote "cd $REMOTE_DIR/releases && keep=\$(cat ../state/*.cur ../state/*.prev 2>/dev/null || true); for d in \$(ls -1t | tail -n +$((KEEP_RELEASES + 1))); do echo \"\$keep\" | grep -qx \"\$d\" || rm -rf \"\$d\"; done; true"
  log_row "$stage" deploy "$sha" ok
  echo "배포 완료: $stage $sha"
else
  echo "deploy.sh: health 확인 실패." >&2
  if [ -z "$prev" ]; then
    # 되돌릴 이전 버전이 없다: 깨진 컨테이너만 내린다.
    remote_down "$stage"
    log_row "$stage" deploy "$sha" "실패(이전 없음)"
    exit 1
  elif [ "$prev" = "$sha" ]; then
    # 같은 sha 재배포 실패: 같은 릴리스를 다시 띄우고 실패로 보고한다(서비스는 내리지 않는다).
    remote_up "$stage" "$prev" || true
    log_row "$stage" deploy "$sha" "실패(같은 sha 재기동)"
    exit 1
  elif remote_up "$stage" "$prev" && wait_health "$stage" "$prev"; then
    echo "deploy.sh: 이전 버전 $prev 으로 복귀했습니다." >&2
    log_row "$stage" deploy "$sha" "실패→복귀"
    exit 1
  else
    echo "deploy.sh: 이전 버전 복귀도 실패했습니다." >&2
    log_row "$stage" deploy "$sha" "실패→복귀 실패"
    exit 2
  fi
fi
