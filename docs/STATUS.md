# 현재 상태와 다음 작업 (인계 문서)

갱신: 2026-12-08. 새 세션은 이 문서 → 설계 문서 → 계획 → SDD 원장 순서로 읽는다. 사이트 값(IP·호스트·도메인)은 쓰지 않고 키 이름만 쓴다(값은 `.env.site`, git 제외).

## 1. 한 줄 요약

v1(M0–M4, 태스크 T1–T26)은 구현·독립 검증·아빠 실기를 마치고 main에 병합·push됐다(6f6a1a2). 그 위에 `feat/m5-prod`(HEAD 51b0b4e, main보다 27커밋 앞, **아직 병합 안 함**)가 Task 27–30을 끝냈고 모두 독립 검증됐다. 브랜치 전체 최종 검토 판정은 "With fixes(문서만)"이며, 이 문서 갱신이 그 지적(I-1)의 수정이다. 스테이징은 이 브랜치 내용(ce170ea)으로 동작한다. **운영(prod)은 아직 배포 전이다** — 다음은 G-4(병합 승인)부터 아래 §5 순서대로.

## 2. 문서 위치

| 무엇 | 위치 |
|---|---|
| 설계(아빠 승인) | `docs/design/2026-12-02-math-book-v1-design.md` (부모 목소리 §6.10) |
| 계획(LLD·평가·태스크·게이트 G-1~G-8) | `docs/superpowers/plans/2026-12-02-math-book-v1.md` |
| 태스크별 독립 검증 기록 | `docs/records/verification/tasks.md` |
| 마일스톤 실기 기록 | `docs/records/verification/2026-12-02-m0.md`, `-m1.md`, `-m2.md`, `2026-12-03-m4.md`, `2026-12-08-m3.md`(M3 실기 통과, K1 fps 값은 미보고 — 아빠 면제 또는 값 대기) |
| 배포 기록 | `docs/records/deploy-log.md` |
| SDD 원장(결정·판정·미룬 문제) | `.superpowers/sdd/2026-12-02-math-book-v1/progress.md` (git 제외, 작업 PC에만) |

## 3. 작업 환경

- **작업 트리:** 작업 PC(`RELAY_HOST`)의 clone 하나뿐. 현재 브랜치 `feat/m5-prod`(미병합, G-4 승인 대기). M0–M4 브랜치는 병합 후 삭제(2026-12-08). 병합 뒤 새 작업은 main에서 브랜치를 새로 딴다.
- **GitHub push:** 작업 PC는 GitHub에 닿지 않는다. 중계 clone에서 `git fetch dev177 main` → `git merge --ff-only FETCH_HEAD` → `git push origin main`. push 전에 사이트 값·음성 파일이 없는지 검사한다. push·main 병합·운영 반영은 아빠 승인.
- **Node:** 24 LTS. 원격 명령은 `source ~/.config/learning_book/env.sh` 경유(작업 PC의 원격 셸은 zsh라 `ssh ... bash -s` heredoc 사용).
- **주요 명령:** `npm run verify`(검사 묶음), `npm run test:cov`, `npx playwright test`(chromium·webkit·insecure, CPU 소프트웨어 렌더라 수 분), `npm run check:site`, `npm run voice:check -- --pack <팩> --strict`.
- **배포:** `deploy/deploy.sh --content quick|full`(스테이징), `deploy/promote.sh --sha <sha> --approved-by 아빠`(운영, G-5), `deploy/rollback.sh prod --approved-by 아빠`(운영 되돌리기도 승인자 라벨 필수, promote처럼 기록), `deploy/voice.sh push <팩 폴더>` / `promote <id> --approved-by 아빠`(G-8). 스테이징은 홈 서버(`HOME_SERVER_HOST`)의 Docker, 외부 접속은 Cloudflare 터널 + Access(부모 Google 계정 2개, 설정 변경은 사람만).

## 4. 지금 상태

| 항목 | 상태 |
|---|---|
| main / GitHub | 6f6a1a2 (M0–M4 전부) |
| feat/m5-prod | 51b0b4e, main(a9fd73c)보다 27커밋 앞, 미병합. Task 27–30 완료·독립 검증(`tasks.md`), 최종 검토 With fixes(문서만) |
| 스테이징 | ce170ea, 내용 quick, 목소리 팩 `papa` v4(554개). 데이터는 2026-12-03 초기화 뒤 시험 데이터 |
| 운영 | 배포 전. 운영 주소 키 `APP_PUBLIC_HOST`는 `.env.site`에 설정됨. cf-host 운영 호스트 등록은 미리보기까지 했고 아빠 승인 뒤 `--apply` 대기 |
| M3 실기 | 통과(`2026-12-08-m3.md`). K1 fps 값 미보고 — 아빠의 면제 또는 값 대기 |
| 아빠 목소리 | 팩 v3 청취 승인(K18), M4 실기 통과(일부 값 아빠 면제). 팩 v4의 새 문장 9개(b1.s2)는 청취 대기 |
| 엄마 목소리 | 보류(엄마 사정). 녹음 26문장 중 1–4·6–8번만 올라옴(5·9–26번 남음) |
| 검증 기간 허락 | 스테이징의 PIN 보호 설정은 에이전트가 직접 바꾸고 알린다(운영은 해당 없음) |

## 5. 남은 일 (권장 순서)

1. **완료(feat/m5-prod):** Task 27(운영 전 개선 묶음)·28·29(2권 4단계 묶음 쉼·b1.s2 질문 문장)·30 완료, 독립 검증은 `docs/records/verification/tasks.md`. I4(운영 rollback 승인자 라벨)는 "아빠"로 결정되어 `rollback.sh prod --approved-by`로 반영됨.
2. **남은 순서:** G-4 병합 승인 → main 병합 sha로 스테이징 full 내용 재배포 + 아빠 확인 → **G-5** `deploy/promote.sh --sha <sha> --approved-by 아빠`(기록 커밋 sha는 exit 3 거절이 정상) → cf-host 운영 호스트 `--apply`(아빠 승인 뒤) → K11 관찰(아이 혼자 1권 1단계) → **G-8** `deploy/voice.sh promote papa --approved-by 아빠` → 문서 동기화.
3. **G-8 선행 조건:** 아빠가 팩 v4의 새 b1.s2 클립 9개를 듣고 승인(K18), T29 묶음 쉼의 귀 체감도 확인. 승인 없이 올리면 b1.s2 질문만 기기 음성으로 섞인다.
4. **열린 기록:** M3 K1 fps 값(2기종)은 아빠 면제 또는 값을 받아 `2026-12-08-m3.md`에 적는다(G-4 승인 요청 때 함께 묻는다).
5. **두 번째 운영 변경 전 후속(검토 Minor):** `promote.sh` 같은 sha 실패 분기와 `rollback.sh` 실패 분기가 health 확인 없이 재시작함(`deploy.sh`에서 고친 D1과 같은 모양) → health 확인·exit 2 분리. `deploy-log.md`에 5열 스테이징 행이 6열 승인자 표 아래에 붙는 문제 → 표 분리(G-5 전에 하면 좋음).
6. **엄마 목소리(재개 시, 현재 보류):** 홈 서버 `~/voice-recorder/`의 녹음 앱(`app-mom`: 녹음마다 마이크를 새로 여는 수정본, 문장 26개 = 아빠와 같은 24개 + 31–40·41–49 세기)을 다시 띄움(토큰 새로, `timeout`) → 5·9–26번 녹음 → 작업 PC `~/voice-lab/data/`로 옮김 → 아빠 팩 v3와 같은 방식으로 생성(평서문 서술 녹음 참고, ‘?’ 문장 묻는 녹음 참고 6시드 선택, 숫자 1–49 실제 녹음) → 청취 승인 → `voice.sh push`(새 id, 코드 수정 없음). 아빠가 31–49 세기를 녹음하면 아빠 숫자도 전부 실제 녹음으로 바꿀 수 있다.

## 6. 목소리 작업 폴더 (저장소 밖, 본인 전용 700)

- 작업 PC `~/voice-lab/`: 모델·venv, 원본 녹음 `data/dad/`, 팩 `pack/papa`(현재 v3) · `pack/papa-v1` · `pack/papa-v2`(되돌림용), 생성 스크립트 `pack/gen.py`·`build.py`·`question.py`·`v2/`·`v3/`, 보고서 `pack/REPORT-*.md`. 청취 비교용 `listen-*`은 2026-12-08 삭제.
- 생성 규칙: `unshare -rn` + HF/TRANSFORMERS offline, umask 077, 음성 파일은 저장소·git·릴리스에 절대 넣지 않음(K14), 테스트는 임시 팩·ffmpeg 톤.
- 홈 서버: 스테이징 팩 `~/mathbook/voices-staging/papa`(700/600, `voice.sh push` 뒤 손으로 맞춤), 녹음 `~/voice-recorder/recordings/`.

## 7. 지켜야 할 것 (요약)

- 구현자 ≠ 검증자, 검증은 ① 단위 테스트 ② 실제 진입점 두 증거. 코드 변경 시 문서 동기화.
- 점수·별·타이머 같은 보상 연출은 넣지 않는다.
- 커밋 trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- 비가역(main 병합·push·운영 반영·Cloudflare/방화벽/공유기)은 아빠 게이트.
