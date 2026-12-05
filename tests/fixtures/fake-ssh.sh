#!/usr/bin/env bash
# 시험용 가짜 ssh. 앞의 -o BatchMode=yes <호스트> 세 인자는 무시한다. FAKE_DIR 아래에 state/<이름>, health, calls.log, stdin.log를 쓴다.
cmd="${*:4}"
echo "$cmd" >> "$FAKE_DIR/calls.log"
[ -t 0 ] || cat >> "$FAKE_DIR/stdin.log"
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
  printf '{"version":"%s"}' "$(cat "$FAKE_DIR/health")"
  exit 0
fi
exit 0
