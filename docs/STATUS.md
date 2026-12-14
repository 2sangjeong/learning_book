# 현재 상태와 다음 작업 (인계 문서)

갱신: 2026-12-14(무음 모드 수정 실기 통과·M9 기기 점검 통과·아빠 결정 4건 기록 뒤). 새 세션은 이 문서 → 설계 문서 → 계획 → SDD 원장 순서로 읽는다. 사이트 값(IP·호스트·도메인)은 쓰지 않고 키 이름만 쓴다(값은 `.env.site`, git 제외).

## 1. 한 줄 요약

**운영 수정(2026-12-12~14): iPad 무음 모드에서 아빠 목소리 안 들림.** 아빠 보고 "기기음성은 잘 나오는데 아빠목소리 고르면 아무소리도 안난다". 서버·음원(1158, AAC) 정상 확인. 원인: iPad 무음 모드가 Web Audio(클립)만 끄고 기기 음성은 남긴다 — 오류 없이 무음 재생이라 기기 음성 폴백도 없음(아빠 확인 2026-12-14 "아이패드 무음모드 때문이었어"). 수정 fbd0d45: Audio Session API를 'playback'으로 지정(AudioContext 만들기 전·첫 터치 열기), 확인용 화면에 "오디오 세션" 값. 독립 검증 통과 → 스테이징 → 아빠 상시 승인으로 main 병합·**운영 promote fbd0d45**(운영 health fbd0d45·papa 1158). **무음 모드를 켠 채 iPad 실기 통과(아빠 2026-12-14 "1,2,3 passed").**

**M9(2026-12-11): 완성 전 정리**(계획 `docs/superpowers/plans/2026-12-11-math-book-m9-finish.md`, 아빠 "1~3 진행해"). T54 잠긴 단계 미리 하기에 부모 PIN 켬(`PEEK_NEEDS_PIN = true`), T55 M8.1 미룬 항목(점 세기 때 접시 상자 그대로, 곱하기 카드 분기 명시, 센 접시 색 픽셀 시험), T56 세로 화면 장면 크기 진단(가로 폭에 맞춰 작음 — 키우려면 세로 전용 배치가 필요해 아빠 결정 대기, 코드 변경 없음). SDD 태스크별 독립 검토 + opus 최종 검토 → 수정·재검토, verify·E2E 210. 아빠 상시 승인으로 병합·push·스테이징 full·**운영 promote efd9147**(운영 health efd9147·내용 2026-12-11.1·목소리 papa 1158). T57 설계 문서 동기화(T21 Step 7) — 독립 검토(사실 22개 대조) 뒤 아빠 "main에 병합해줘"로 병합(daf4ada, 2026-12-11). 설계 의도와 구현이 다른 9곳 중 아빠 판단 2곳 **결정(2026-12-14):** "묶음" 낱말 5개는 K18 청취 승인에 넣음("accept"), 상시 승인을 설계 원칙으로 올림("almost everytime, accept apply real production."). T56 세로 화면은 **이번에는 가로만 쓰기로 결정**("This time, use landscape only."). **M9 아빠 기기 점검 통과(2026-12-14, `docs/records/verification/2026-12-11-m9.md`).**

**M8.1(2026-12-11): 4권 아빠 실기 요청 3건 운영 반영 c897271**(계획 `docs/superpowers/plans/2026-12-11-math-book-m8-1-feedback.md`, T51 몇의 몇 배 파란 접시를 접시 줄 위로, T52 뛰어 세기 센 접시·막대 살구색 유지, T53 그림을 식으로 × "□개씩 □묶음" 두 줄 카드 → "{a} × {b}은/는 얼마일까?"; SDD 태스크별 독립 검토·스크린숏 + opus 최종 검토 → 수정·재검토, verify 통과·E2E 200, 아빠 상시 승인으로 병합·push·스테이징 full·운영 promote, 운영 health c897271·내용 2026-12-11.1). 그 밖의 M8 실기 항목은 보고 없음(미확인). **M8·M8.1 아빠 실기 통과(2026-12-11, "다 통과로 적고 v7 진행해", `docs/records/verification/2026-12-10-m8.md`).** **목소리 팩 v7(1158 = v6 995 + 4권 163) 스테이징 올림(2026-12-11, 통과 143·검사 실패 20 — 거의 "묶음" ASR 오인식, 귀 확인 필요), → **운영 반영 2026-12-11(G-8 아빠 "운영에도 반영해.", `voice.sh promote` 성공, 운영 `/api/voices` papa 1158, 이전 팩 v6는 `voices-prod/.prev-papa`). 검사 실패 20개 아빠 청취 통과(2026-12-14 "well, passed").** SDD 원장 `.superpowers/sdd/2026-12-11-math-book-m8-1-feedback/progress.md`.

**M8(2026-12-10): 4권 곱하기 산 5단계 운영 반영 95869ac**(T43–T50, SDD 태스크별 독립 검토 + opus 최종 검토 With fixes → 수정·재검토, verify 1185·E2E 198, 아빠 상시 승인으로 병합·push·스테이징 full·운영 promote, 운영 health 95869ac·내용 2026-12-10.2·4권 available). 4권 새 문장 161개(문장 156 + 묶음 낱말 5)는 목소리 팩 v7 전까지 기기 음성. **아빠 실기 점검표 `docs/records/verification/2026-12-10-m8.md` 결과 대기.** 발열 제한: 작업 PC 긴 작업은 한 번에 하나, 온도 확인.

**M7(2026-12-10): 3권 빼기 강 4단계 운영 반영 64c4d70**(T36–T42, SDD 태스크별 독립 검토 + opus 최종 검토 With fixes → 수정·재검토, verify 983·E2E 172 통과, 아빠 상시 승인으로 병합·push·스테이징 full·운영 promote, 운영 `/api/health` 64c4d70·내용 2026-12-10.1·3권 available 확인). 새 문장 440개는 목소리 팩 v6 승인 전까지 기기 음성(여는 순서 A). **M7 아빠 실기 통과(2026-12-10, "괜찮았어. 막대를 끌어보려했지만 곧 눌러서 해체했음", `docs/records/verification/2026-12-10-m7.md`).**

v1(M0–M4, T1–T26), 운영 전 정비 M5(T27–T30), 부모 피드백 M5b(T31 더한 블록 색, T32 묶은 뒤 안내·자동 옮김)는 구현·독립 검증·아빠 실기를 마치고 main에 병합·push됐다(fb4535d, G-4 아빠 승인 2026-12-09). **운영(prod)은 fb4535d로 반영됐다(G-5 아빠 승인 2026-12-09, `/api/health` version 확인).** 운영 주소(키 `APP_PUBLIC_HOST`)는 Cloudflare Access 뒤에 있다(로그인 화면 확인). **운영 목소리: 아빠 팩 `papa` v5(555개) 반영(G-8 아빠 승인 2026-12-10, keepGoing 청취 "괜찮아").**

**M6a(2026-12-09):** T33 지도에서 단계 골라 들어가기(끝낸 단계 복습, 잠긴 단계 미리 하기 — **PIN은 개발 중 보류였고 M9에서 켬(2026-12-11)**), T34 배포 스크립트 보강(복귀 실패 exit 5, deploy-log 표 분리), T35 지도 동그라미를 번호 1–4 원 버튼 + 단계 이름으로(아빠 "과정고르기 안보이는데?"). 독립 검증 뒤 main 병합·push, **운영 1ffd93c 반영**(아빠 상시 승인 2026-12-09: "운영브랜치에 그냥 바로바로 넣어도 돼" — 독립 검증 통과 뒤 병합·push·운영 반영은 묻지 않고 진행, G-8·Cloudflare·데이터 삭제는 제외).

## 2. 문서 위치

| 무엇 | 위치 |
|---|---|
| 설계(아빠 승인) | `docs/design/2026-12-02-math-book-v1-design.md` (부모 목소리 §6.10), 3·4권 덧붙임 `docs/design/2026-12-10-math-book-b3-b4-design.md` |
| 계획(LLD·평가·태스크·게이트 G-1~G-8) | `docs/superpowers/plans/2026-12-02-math-book-v1.md` |
| M7(3권) 계획(아빠 승인 2026-12-10, T36–T42) | `docs/superpowers/plans/2026-12-10-math-book-m7-b3.md` |
| M8(4권) 계획(아빠 승인 2026-12-10, T43–T50) | `docs/superpowers/plans/2026-12-10-math-book-m8-b4.md` |
| M8.1(4권 실기 반영, 2026-12-11, T51–T54) | `docs/superpowers/plans/2026-12-11-math-book-m8-1-feedback.md` |
| 태스크별 독립 검증 기록 | `docs/records/verification/tasks.md` |
| 마일스톤 실기 기록 | `docs/records/verification/2026-12-02-m0.md`, `-m1.md`, `-m2.md`, `2026-12-03-m4.md`, `2026-12-08-m3.md`(M3 실기 통과, K1 53.8 fps, 나머지 세부 값 아빠 면제) |
| 배포 기록 | `docs/records/deploy-log.md` |
| SDD 원장(결정·판정·미룬 문제) | `.superpowers/sdd/2026-12-02-math-book-v1/progress.md` (git 제외, 작업 PC에만) |

## 3. 작업 환경

- **작업 트리:** 작업 PC(`RELAY_HOST`)의 clone 하나뿐. 현재 브랜치 main. `feat/m5-prod`·`feat/m5b-feedback`은 main에 병합됨(2026-12-09). 새 작업은 main에서 브랜치를 새로 딴다.
- **GitHub push:** 작업 PC는 GitHub에 닿지 않는다. 중계 clone에서 `git fetch dev177 main` → `git merge --ff-only FETCH_HEAD` → `git push origin main`. push 전에 사이트 값·음성 파일이 없는지 검사한다. push·main 병합·운영 반영은 아빠 승인.
- **Node:** 24 LTS. 원격 명령은 `source ~/.config/learning_book/env.sh` 경유(작업 PC의 원격 셸은 zsh라 `ssh ... bash -s` heredoc 사용).
- **주요 명령:** `npm run verify`(검사 묶음), `npm run test:cov`, `npx playwright test`(chromium·webkit·insecure, CPU 소프트웨어 렌더라 수 분), `npm run check:site`, `npm run voice:check -- --pack <팩> --strict`.
- **배포:** `deploy/deploy.sh --content quick|full`(스테이징), `deploy/promote.sh --sha <sha> --approved-by 아빠`(운영, G-5), `deploy/rollback.sh prod --approved-by 아빠`(운영 되돌리기도 승인자 라벨 필수, promote처럼 기록), `deploy/voice.sh push <팩 폴더>` / `promote <id> --approved-by 아빠`(G-8). 스테이징은 홈 서버(`HOME_SERVER_HOST`)의 Docker, 외부 접속은 Cloudflare 터널 + Access(부모 Google 계정 2개, 설정 변경은 사람만).

## 4. 지금 상태

| 항목 | 상태 |
|---|---|
| main / GitHub | c897271 (M0–M8.1, T1–T53). 그 뒤 기록 커밋은 push로 함께 올림 |
| 스테이징 | c897271, 내용 full(2026-12-11.1), 목소리 팩 `papa` 995개(`/api/voices` 2026-12-11 확인). 데이터는 2026-12-03 초기화 뒤 시험 데이터 |
| 운영 | fbd0d45, 내용 full·버전 2026-12-11.1(2026-12-14 iPad 무음 모드 목소리 수정, 아빠 상시 승인, 되돌릴 이전 판 efd9147). 운영 목소리 팩 `papa` v5(555개, G-8 아빠 승인 2026-12-10 "운영에 반영해줘", `voice.sh promote` exit 0, `/api/voices` 확인, 이전 팩 없음). 운영 데이터는 새로 시작(data-prod). 운영 주소는 cf-host 등록(Access 로그인 확인) |
| M3 실기 | 통과(`2026-12-08-m3.md`). K1 53.8 fps, 기기별 값·K2 측정 방식은 아빠 면제 |
| 아빠 목소리 | **팩 v7(1158개 = v6 995 + 4권 163) 운영 반영 2026-12-11(G-8 아빠 "운영에도 반영해.", 운영 `/api/voices` papa 1158, 이전 팩 v6는 `voices-prod/.prev-papa`). 스테이징 올림 2026-12-11(`voice.sh push`, 스테이징 `/api/voices` papa 1158, `voice:check --strict --verify-hash` 빠진 키 0, 검사 실패 20 — 듣기 `~/voice-lab/pack/v7/listen/` 50개, 보고 `~/voice-lab/pack/REPORT-v7.md`). 검사 실패 20개 아빠 청취 통과(2026-12-14 "well, passed").** 앞선 판: **팩 v6(995개 = v5 555 + 3권 440) 운영 반영 2026-12-10(G-8 아빠 "운영에 반영해줘", `voice.sh promote` exit 0, 운영 `/api/voices` papa 995, 이전 팩 v5는 `voices-prod/.prev-papa`). 검사 실패 12개 개별 청취 결과는 따로 보고 없음** — 듣기 `~/voice-lab/pack/v6/listen/`(40개, 검사 실패 12 포함), 보고 `~/voice-lab/pack/REPORT-v6.md`. 팩 v3 청취 승인(K18), M4 실기 통과(일부 값 아빠 면제). 팩 v4의 새 문장 9개(b1.s2)는 청취 "괜찮음"(2026-12-09). keepGoing은 팩 v5에 생성(2026-12-09, 시드 6개 모두 필터 통과·시드 1 선택, `voice:check --strict` exit 0) → 아빠 청취 "괜찮아"(2026-12-10, K18) → 운영 반영(G-8) |
| 엄마 목소리 | 보류(엄마 사정). 녹음 26문장 중 1–4·6–8번만 올라옴(5·9–26번 남음) |
| 검증 기간 허락 | 스테이징의 PIN 보호 설정은 에이전트가 직접 바꾸고 알린다(운영은 해당 없음) |

## 5. 남은 일 (권장 순서)

1. **완료:** Task 27–30(운영 전 정비·확인용 화면 접기·2권 4단계 그림→식·운영 rollback 승인자 라벨 "아빠"·webkit 간헐 실패), 독립 검증은 `docs/records/verification/tasks.md`. M5 최종 전체 검토 With fixes → I-1 수정·재검토, I-2 아빠 값·면제. G-4 병합·push(afc2a36), 스테이징 full 재배포, cf-host 운영 주소 등록(2026-12-09). M5b(T31·T32) 독립 검증·최종 검토 수정·재검토 → G-4 병합·push(fb4535d) → **G-5 운영 반영 fb4535d**(2026-12-09).
2. **남은 순서:** M7(3권)·v6 목소리·**M8(4권) 운영 반영 95869ac(2026-12-10)** 완료 → M8 아빠 실기(요청 3건 → **M8.1 운영 반영 c897271, 2026-12-11**) → M8.1 재점검 **통과(2026-12-11)** → 목소리 팩 v7(4권 **163개** = 문장 158 + 묶음 낱말 5, M8.1 뒤 다시 셈; **운영 반영 2026-12-11(G-8)**) → 완성 전 할 일(3-3, `PEEK_NEEDS_PIN`). K11·T29 통과(2026-12-11). 다음: **M9 완성 전 정리**(계획 `docs/superpowers/plans/2026-12-11-math-book-m9-finish.md`, T54 PIN 켜기·T55 M8.1 미룬 항목·T56 세로 화면 진단·T57 설계 문서 동기화; 아빠 "1~3 진행해"). 되돌리기가 필요하면 `deploy/rollback.sh prod --approved-by 아빠`.
3. **G-8 선행 조건(충족·반영 완료 2026-12-10; T29 묶음 쉼 귀 체감은 답 없이 아빠가 반영 승인):** 아빠가 팩 v4의 새 b1.s2 클립 9개를 듣고 승인(K18), T29 묶음 쉼의 귀 체감도 확인. 승인 없이 올리면 b1.s2 질문만 기기 음성으로 섞인다. 그리고 T32의 keepGoing 클립을 팩에 생성해 넣거나, 아빠가 면제(그 한 줄은 기기 음성으로 둠)해야 한다. 그 전에는 `voice:check -- --pack <팩> --strict`가 exit 1이다(`voice.sh`의 push·promote는 `--strict`를 쓰지 않아 반영 자체는 막히지 않음).
3-1. **부모(아빠) 결정(M5b, 2026-12-09 답):** 자동 옮김은 학습 기록에 남기지 않는다(변경 없음). b1.s2 공급 더미가 처음부터 연두인 것은 의도대로다(지금 동작 그대로, 코드 변경 없음). 새 b1.s2 클립 9개는 청취 "괜찮음". keepGoing은 아빠 목소리로 만든다(팩 v5로 생성 중, 생성 뒤 스테이징에서 청취 → K18 → G-8 별도 승인). **결정 완료(2026-12-11):** keepGoing 강조 동안 남은 연두 낱개가 옅은 노랑으로 깜빡이는 것과 최종 색 연두(`COLORS.added`)는 **지금 그대로**(아빠 "연두색으로 두자" → 확인 질문에 "지금 그대로", 코드 변경 없음). T29 묶음 쉼 귀 체감은 아빠 "자연스러워보여"(통과). K11도 통과(`docs/records/verification/2026-12-08-m3.md`).
3-2. **3·4권(2026-12-10 아빠 승인):** 설계 덧붙임 `docs/design/2026-12-10-math-book-b3-b4-design.md` **승인**(advisor 커리큘럼 검토·빌더 검토 반영, × = 몇씩 몇 묶음은 2-1 지도서로 확인). 3권 4단계(덜어내기·10에서 빼기·막대 풀어 빼기(핵심)·그림을 식으로), 4권 **5단계**(같은 수씩 묶기·2·5·10씩 뛰어 세기·몇씩 몇 묶음(핵심)·몇의 몇 배·그림을 식으로 ×). 운영 여는 순서 **A**(검증 뒤 바로 열고 새 문장은 v6 목소리 승인 전까지 기기 음성). 3권 = **M7**, 4권 = **M8**, 계획은 마일스톤마다 따로. **M7 계획 초안 작성(2026-12-10, `docs/superpowers/plans/2026-12-10-math-book-m7-b3.md`, T36–T42, 브랜치 `feat/m7-b3`) → **아빠 승인(2026-12-10, "모두 권장안대로 진행해줘")** → SDD 구현 → **병합·운영 반영 64c4d70(2026-12-10)**.** SDD 원장 `.superpowers/sdd/2026-12-10-math-book-m7-b3/progress.md`(작업 PC, git 제외). 최종 검토에서 미룬 Minor는 원장에. T41에서 3권을 열고(`available:true`, 내용 버전 2026-12-10.1) 조형물을 더함. **v6 입력 [확인]:** 전체 문장 946·낱말 49, 3권에만 있는 새 문장 **440개**(낱말 0개). 합성 팩 `voice:check` exit 0, 빠진 키 440개. **4권(M8) T49(2026-12-10, 브랜치 `feat/m8-b4`, 아직 main 병합 전):** 4권을 열고(`available:true`, 내용 버전 2026-12-10.2) 조형물 `math.b4.svg` 추가, 4권 완주 E2E. **v7 입력 [확인]:** 전체 키 1,156개(문장 1,102·낱말 54), 4권에만 있는 키 **161개**(문장 156 + 묶음 낱말 5개). 1–3권 995개는 v6 운영 팩과 같다.
3-3. **완성 전 할 일 — 완료(M9, 2026-12-11):** `PEEK_NEEDS_PIN = true`, PIN 경로 e2e, `peekGrant` 단위 시험, 허가 수명(같은 주소 다시 그리기 경로는 없음을 확인, 다른 화면을 그리면 허가를 지움). 기기 점검표 `docs/records/verification/2026-12-11-m9.md`.
4. **완료(T34, 2026-12-09):** `promote.sh` 같은 sha 실패 분기와 `rollback.sh` 실패 분기가 health 확인 없이 재시작함(`deploy.sh`에서 고친 D1과 같은 모양) → health 확인·실패 종료 코드 분리(세 스크립트 모두 복귀 실패는 exit 5; README "실패 종료 코드"). `deploy-log.md`에 5열 스테이징 행이 6열 승인자 표 아래에 붙는 문제 → 표 분리.
5. **엄마 목소리(재개 시, 현재 보류):** 홈 서버 `~/voice-recorder/`의 녹음 앱(`app-mom`: 녹음마다 마이크를 새로 여는 수정본, 문장 26개 = 아빠와 같은 24개 + 31–40·41–49 세기)을 다시 띄움(토큰 새로, `timeout`) → 5·9–26번 녹음 → 작업 PC `~/voice-lab/data/`로 옮김 → 아빠 팩 v3와 같은 방식으로 생성(평서문 서술 녹음 참고, ‘?’ 문장 묻는 녹음 참고 6시드 선택, 숫자 1–49 실제 녹음) → 청취 승인 → `voice.sh push`(새 id, 코드 수정 없음). 아빠가 31–49 세기를 녹음하면 아빠 숫자도 전부 실제 녹음으로 바꿀 수 있다.

## 6. 목소리 작업 폴더 (저장소 밖, 본인 전용 700)

- 작업 PC `~/voice-lab/`: 모델·venv, 원본 녹음 `data/dad/`, 팩 `pack/papa`(v4, 554개) · `pack/v5/papa`(v5, 555개, 스테이징에 올라간 판) · `pack/papa-v1`·`-v2`·`-v3`·`-v4`(되돌림용), 생성 스크립트 `pack/gen.py`·`build.py`·`question.py`·`v2/`·`v3/`, 보고서 `pack/REPORT-*.md`. 청취 비교용 `listen-*`은 2026-12-08 삭제.
- 생성 규칙: `unshare -rn` + HF/TRANSFORMERS offline, umask 077, 음성 파일은 저장소·git·릴리스에 절대 넣지 않음(K14), 테스트는 임시 팩·ffmpeg 톤.
- 홈 서버: 스테이징 팩 `~/mathbook/voices-staging/papa`(700/600, `voice.sh push` 뒤 손으로 맞춤), 녹음 `~/voice-recorder/recordings/`.

## 7. 지켜야 할 것 (요약)

- 구현자 ≠ 검증자, 검증은 ① 단위 테스트 ② 실제 진입점 두 증거. 코드 변경 시 문서 동기화.
- 점수·별·타이머 같은 보상 연출은 넣지 않는다.
- 커밋 trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- 비가역(main 병합·push·운영 반영·Cloudflare/방화벽/공유기)은 아빠 게이트.