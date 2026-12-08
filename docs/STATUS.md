# 현재 상태와 다음 작업 (인계 문서)

갱신: 2026-12-08. 새 세션은 이 문서 → 설계 문서 → 계획 → SDD 원장 순서로 읽는다. 사이트 값(IP·호스트·도메인)은 쓰지 않고 키 이름만 쓴다(값은 `.env.site`, git 제외).

## 1. 한 줄 요약

v1(M0–M4, 태스크 T1–T26)은 구현·독립 검증·아빠 실기를 마치고 main에 병합·push됐다(6f6a1a2). 스테이징에서 아빠 목소리 팩까지 동작한다. **운영(prod)은 아직 없다** — 다음 큰 일은 T21(M3 실기 + 운영 반영).

## 2. 문서 위치

| 무엇 | 위치 |
|---|---|
| 설계(아빠 승인) | `docs/design/2026-12-02-math-book-v1-design.md` (부모 목소리 §6.10) |
| 계획(LLD·평가·태스크·게이트 G-1~G-8) | `docs/superpowers/plans/2026-12-02-math-book-v1.md` |
| 태스크별 독립 검증 기록 | `docs/records/verification/tasks.md` |
| 마일스톤 실기 기록 | `docs/records/verification/2026-12-02-m0.md`, `-m1.md`, `-m2.md`, `2026-12-03-m4.md` (m3는 아직 없음) |
| 배포 기록 | `docs/records/deploy-log.md` |
| SDD 원장(결정·판정·미룬 문제) | `.superpowers/sdd/2026-12-02-math-book-v1/progress.md` (git 제외, 작업 PC에만) |

## 3. 작업 환경

- **작업 트리:** 작업 PC(`RELAY_HOST`)의 clone 하나뿐. 브랜치 main, 마일스톤 브랜치는 모두 병합 후 삭제(2026-12-08). 새 작업은 main에서 브랜치를 새로 딴다.
- **GitHub push:** 작업 PC는 GitHub에 닿지 않는다. 중계 clone에서 `git fetch dev177 main` → `git merge --ff-only FETCH_HEAD` → `git push origin main`. push 전에 사이트 값·음성 파일이 없는지 검사한다. push·main 병합·운영 반영은 아빠 승인.
- **Node:** 24 LTS. 원격 명령은 `source ~/.config/learning_book/env.sh` 경유(작업 PC의 원격 셸은 zsh라 `ssh ... bash -s` heredoc 사용).
- **주요 명령:** `npm run verify`(검사 묶음), `npm run test:cov`, `npx playwright test`(chromium·webkit·insecure, CPU 소프트웨어 렌더라 수 분), `npm run check:site`, `npm run voice:check -- --pack <팩> --strict`.
- **배포:** `deploy/deploy.sh --content quick|full`(스테이징), `deploy/promote.sh --sha <sha> --approved-by 아빠`(운영, G-5), `deploy/rollback.sh`, `deploy/voice.sh push <팩 폴더>` / `promote <id> --approved-by 아빠`(G-8). 스테이징은 홈 서버(`HOME_SERVER_HOST`)의 Docker, 외부 접속은 Cloudflare 터널 + Access(부모 Google 계정 2개, 설정 변경은 사람만).

## 4. 지금 상태

| 항목 | 상태 |
|---|---|
| main / GitHub | 6f6a1a2 (M0–M4 전부) |
| 스테이징 | f90627c, 내용 quick, 목소리 팩 `papa` v3(546개). 데이터는 2026-12-03 초기화 뒤 시험 데이터 |
| 운영 | 없음(운영 주소·`voices-prod` 미생성) |
| 아빠 목소리 | 팩 v3 청취 승인(K18), M4 실기 통과(일부 값 아빠 면제) |
| 엄마 목소리 | 보류(엄마 사정). 녹음 26문장 중 1–4·6–8번만 올라옴 |
| 검증 기간 허락 | 스테이징의 PIN 보호 설정은 에이전트가 직접 바꾸고 알린다(운영은 해당 없음) |

## 5. 남은 일 (권장 순서)

1. **운영 전 작은 개선 묶음(Task 27, feat/m5-prod 구현 후 검증 대기):** 원장의 `minor (deferred)` 중 운영에 영향 있는 것만 골라 한 태스크로(구현자 → 다른 검증자). 후보: 배포 스크립트 안전성(T1 same-sha 재시작이 health를 안 기다림, T11/T20 rollback·promote 점검, T25 `voice.sh push`가 권한을 755/644로 둠 → 700/600), T9 outbox 4xx 막힘, T8 토큰 Map 정리, T18 수식 단계 로그. 일부는 뒤 태스크에서 이미 고쳐졌을 수 있으니 코드로 확인 후 고른다.
2. **T21 (계획 Task 21):** ① 독립 검증자가 verify + 전체 e2e ② 스테이징 quick 배포 → **M3 점검표**(K1 50블록 fps, K2 첫 화면 시간, K8 두 기기, K9 이어 하기, K10 보상 연출 없음, K13 두 아이 분리, K15 PIN 5회 잠금, K4 스냅) — 아빠 실기 → `<날짜>-m3.md` ③ 스테이징 full 내용 → 아빠 확인 → **G-5** promote → 운영 health ④ K11 관찰(아이 혼자 1권 1단계) ⑤ 문서 동기화. 사전 조건: 아빠가 Cloudflare에 운영 주소(`APP_PUBLIC_HOST`)와 Access를 설정.
3. **I4 결정:** 운영 rollback 때 남길 승인자 라벨(아빠가 정함).
4. **G-8:** 운영 코드가 M4를 포함한 뒤 `deploy/voice.sh promote papa --approved-by 아빠`.
5. **엄마 목소리(재개 시):** 홈 서버 `~/voice-recorder/`의 녹음 앱(`app-mom`: 녹음마다 마이크를 새로 여는 수정본, 문장 26개 = 아빠와 같은 24개 + 31–40·41–49 세기)을 다시 띄움(토큰 새로, `timeout`) → 5·9–26번 녹음 → 작업 PC `~/voice-lab/data/`로 옮김 → 아빠 팩 v3와 같은 방식으로 생성(평서문 서술 녹음 참고, ‘?’ 문장 묻는 녹음 참고 6시드 선택, 숫자 1–49 실제 녹음) → 청취 승인 → `voice.sh push`(새 id, 코드 수정 없음). 아빠가 31–49 세기를 녹음하면 아빠 숫자도 전부 실제 녹음으로 바꿀 수 있다.

## 6. 목소리 작업 폴더 (저장소 밖, 본인 전용 700)

- 작업 PC `~/voice-lab/`: 모델·venv, 원본 녹음 `data/dad/`, 팩 `pack/papa`(현재 v3) · `pack/papa-v1` · `pack/papa-v2`(되돌림용), 생성 스크립트 `pack/gen.py`·`build.py`·`question.py`·`v2/`·`v3/`, 보고서 `pack/REPORT-*.md`. 청취 비교용 `listen-*`은 2026-12-08 삭제.
- 생성 규칙: `unshare -rn` + HF/TRANSFORMERS offline, umask 077, 음성 파일은 저장소·git·릴리스에 절대 넣지 않음(K14), 테스트는 임시 팩·ffmpeg 톤.
- 홈 서버: 스테이징 팩 `~/mathbook/voices-staging/papa`(700/600, `voice.sh push` 뒤 손으로 맞춤), 녹음 `~/voice-recorder/recordings/`.

## 7. 지켜야 할 것 (요약)

- 구현자 ≠ 검증자, 검증은 ① 단위 테스트 ② 실제 진입점 두 증거. 코드 변경 시 문서 동기화.
- 점수·별·타이머 같은 보상 연출은 넣지 않는다.
- 커밋 trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- 비가역(main 병합·push·운영 반영·Cloudflare/방화벽/공유기)은 아빠 게이트.
