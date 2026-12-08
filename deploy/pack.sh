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
# 실기 점검용 quick 내용은 content/math.json에서 만든다. 없으면 말없이 건너뛰지 않고 멈춘다(무거운 설치 전에 확인).
if [ ! -f "$work/src/content/math.json" ]; then
  echo "pack.sh: content/math.json이 없습니다(HEAD에 커밋되지 않았습니다). quick 내용을 만들 수 없어 묶음을 만들지 않습니다" >&2
  exit 1
fi
(
  cd "$work/src"
  npm ci --no-audit --no-fund >&2
  npm run build >&2
  # 실기 점검용 빠른 내용(tsx는 개발 의존성이라 prune 전에 만든다)
  npx tsx scripts/make-quick-content.ts content/math.json content/math.quick.json >&2
  npm prune --omit=dev --no-audit --no-fund >&2
  printf '{"version":"%s"}\n' "$sha" > release.json
  # compose.yaml도 묶음에 넣는다: 운영 반영(promote.sh)은 승인된 릴리스가 가져온 compose를 쓴다.
  parts=(dist node_modules package.json release.json deploy/compose.yaml)
  [ -d content ] && parts+=(content)
  tar -czf "$out_dir/mathbook-$sha.tar.gz" "${parts[@]}"
)
# 목소리 파일은 묶음에 넣지 않는다(K14). 의존 패키지(node_modules)의 시험 파일은 제외하고 본다.
audio="$(tar -tzf "$out_dir/mathbook-$sha.tar.gz" | grep -v '^node_modules/' | grep -Ei '\.(m4a|wav|webm|mp3|ogg|opus)$' || true)"
if [ -n "$audio" ]; then
  rm -f "$out_dir/mathbook-$sha.tar.gz"
  echo "pack.sh: 묶음에 음성 파일이 있어 중단합니다(목소리 팩은 미니 PC에만 둡니다):" >&2
  echo "$audio" >&2
  exit 1
fi
echo "$out_dir/mathbook-$sha.tar.gz"
