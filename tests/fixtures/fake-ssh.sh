#!/usr/bin/env bash
# 시험용 가짜 ssh. 앞의 -o BatchMode=yes <호스트> 세 인자는 무시한다. FAKE_DIR 아래에 state/<이름>, health, calls.log, stdin.log를 쓴다.
cmd="${*:4}"
echo "$cmd" >> "$FAKE_DIR/calls.log"
[ -t 0 ] || cat >> "$FAKE_DIR/stdin.log"
# 'absent' 파일의 줄 중 하나가 들어 있는 test 명령은 실패한다(릴리스 폴더·내용 파일이 없는 경우를 흉내). 줄은 비어 있으면 안 된다.
if [[ "$cmd" == "test "* ]] && [ -s "$FAKE_DIR/absent" ] && grep -qFf "$FAKE_DIR/absent" <<<"$cmd"; then exit 1; fi
if [[ "$cmd" == "if [ -f"* ]]; then # read_state
  name="$(sed -n 's#.*state/\([a-z.]*\) \].*#\1#p' <<<"$cmd")"
  [ -f "$FAKE_DIR/state/$name" ] && cat "$FAKE_DIR/state/$name"
  exit 0
fi
if [[ "$cmd" == *"printf '%s"* && "$cmd" == *"/state/"* ]]; then # write_state
  sha="$(sed -n "s#.*printf '%s[^']*' '\([^']*\)' > .*#\1#p" <<<"$cmd")"
  name="$(sed -n 's#.*/state/\([a-z.]*\)$#\1#p' <<<"$cmd")"
  echo "$sha" > "$FAKE_DIR/state/$name"
  exit 0
fi
if [[ "$cmd" == *"curl -s"*"/api/voices"* ]]; then # voices_has: FAKE_DIR/voices 내용을 그대로
  [ -f "$FAKE_DIR/voices" ] && cat "$FAKE_DIR/voices"
  exit 0
fi
if [[ "$cmd" == *"curl -s"* ]]; then # health_version
  # 응답 순서: health.seq의 첫 줄(읽을 때마다 하나씩 소비) → health.<포트> → health
  port="$(sed -n 's#.*localhost:\([0-9]*\)/api/health.*#\1#p' <<<"$cmd")"
  if [ -s "$FAKE_DIR/health.seq" ]; then
    v="$(head -n 1 "$FAKE_DIR/health.seq")"
    sed -i '1d' "$FAKE_DIR/health.seq"
  elif [ -f "$FAKE_DIR/health.$port" ]; then
    v="$(cat "$FAKE_DIR/health.$port")"
  else
    v="$(cat "$FAKE_DIR/health")"
  fi
  printf '{"version":"%s"}' "$v"
  exit 0
fi
exit 0
