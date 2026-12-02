#!/usr/bin/env bash
# 릴리스 묶음 만들기: HEAD를 임시 디렉터리에 풀고 npm ci → build → prune → mathbook-<sha>.tar.gz
# 마지막 줄(stdout)에 묶음 경로를 출력한다. 나머지 로그는 stderr.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

major="$(node -v | sed 's/^v\([0-9]*\)\..*/\1/')"
if [ "$major" != "24" ]; then
  echo "pack.sh: Node 24가 필요합니다(현재 $(node -v))" >&2
  exit 1
fi

sha="$(git rev-parse --short=7 HEAD)"
out_dir="${PACK_OUT_DIR:-$ROOT/.release}"
mkdir -p "$out_dir"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

mkdir "$work/src"
git archive HEAD | tar -x -C "$work/src"
(
  cd "$work/src"
  npm ci --no-audit --no-fund >&2
  npm run build >&2
  # 실기 점검용 빠른 내용(tsx는 개발 의존성이라 prune 전에 만든다)
  [ -f content/math.json ] && npx tsx scripts/make-quick-content.ts content/math.json content/math.quick.json >&2
  npm prune --omit=dev --no-audit --no-fund >&2
  printf '{"version":"%s"}\n' "$sha" > release.json
  # compose.yaml도 묶음에 넣는다: 운영 반영(promote.sh)은 승인된 릴리스가 가져온 compose를 쓴다.
  parts=(dist node_modules package.json release.json deploy/compose.yaml)
  [ -d content ] && parts+=(content)
  tar -czf "$out_dir/mathbook-$sha.tar.gz" "${parts[@]}"
)
echo "$out_dir/mathbook-$sha.tar.gz"
