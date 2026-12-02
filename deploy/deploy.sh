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
remote "cat > $REMOTE_DIR/compose.yaml" < "$ROOT/deploy/compose.yaml"

if remote_up "$stage" "$sha" && wait_health "$stage" "$sha"; then
  if [ -n "$prev" ] && [ "$prev" != "$sha" ]; then write_state "$stage" prev "$prev"; fi
  write_state "$stage" cur "$sha"
  # 최근 $KEEP_RELEASES개만 남기되 cur/prev가 가리키는 릴리스는 지우지 않는다.
  remote "cd $REMOTE_DIR/releases && keep=\$(cat ../state/*.cur ../state/*.prev 2>/dev/null || true); for d in \$(ls -1t | tail -n +$((KEEP_RELEASES + 1))); do echo \"\$keep\" | grep -qx \"\$d\" || rm -rf \"\$d\"; done; true"
  log_row "$stage" deploy "$sha" ok
  echo "배포 완료: $stage $sha"
else
  echo "deploy.sh: health 확인 실패. 이전 버전으로 되돌립니다." >&2
  if [ -n "$prev" ] && [ "$prev" != "$sha" ]; then
    remote_up "$stage" "$prev" || true
  else
    remote_down "$stage"
  fi
  log_row "$stage" deploy "$sha" "실패(복귀)"
  exit 1
fi
