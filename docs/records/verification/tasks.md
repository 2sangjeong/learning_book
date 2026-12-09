# 태스크 검증 기록

검증자 행 형식: `| 날짜 | 태스크 | sha | 검증자 | ① | ② | ③ | 판정 |`. 기록 없는 통과는 통과로 치지 않는다. 판정은 검증자가 채운다.

| 날짜 | 태스크 | sha | 검증자 | ① | ② | ③ | 판정 |
|---|---|---|---|---|---|---|---|

## T1 구현자 기록 (2026-12-02, 판정 아님)

- Node 일정 [확인: nodejs/Release schedule.json, 2026-12-02 조회]: Node 20 지원 종료 2026-04-30(이미 끝남), Node 22 종료 2027-04-30, Node 24 LTS(2025-10-28 시작, maintenance 2026-10-20) 종료 2028-04-30. G-1(Node 24) 유지.
- 원격 환경 [확인]: 개발 PC → 미니 PC 비대화형 ssh 성공(`remote()`에 직접 연결로 고정). 미니 PC는 x86_64, docker를 sudo 없이 실행 가능, `docker compose version` 성공, `docker pull node:24-bookworm-slim` 성공(컨테이너 Node v24.23.0), curl·tar 있음. 호스트 uid 1000(개발 PC도 1000이라 데이터 폴더 소유자 조정 불필요, deploy 스크립트는 다를 때만 chown). 호스트는 LXC.
- 스테이징 배포 [확인]: `deploy/deploy.sh` exit 0, 원격 `curl localhost:$STAGING_PORT/api/health`의 version이 HEAD sha와 일치. 호스트의 `0.0.0.0:$STAGING_PORT` 수신 확인(`ss -ltn`). `.env.site`의 `STAGING_PORT`는 구현자가 채웠다(5자리, 사용 중이 아니고 추적 파일에 없는 값). `APP_PORT`는 비워 둠.
- 되돌리기 [확인]: 두 번째 커밋 배포 → `deploy/rollback.sh staging` → health version이 첫 sha로 복귀. deploy-log 세 줄(배포, 배포, 되돌리기).
- 중계 PC에서 미니 PC LAN 주소로 접속 시도 [참고값]: curl 시간 초과(exit 28). 같은 주소로 ping, ssh도 실패하므로 포트 문제가 아니라 중계 PC에서 그 주소로 가는 경로가 없는 것으로 보임 [추정]. 태블릿 접속을 증명하지 않음.
- LXC `ufw status`: root 권한이 필요해 읽지 못함 [미확인]. Proxmox 방화벽: 중계 PC에서 하이퍼바이저 비대화형 ssh 실패로 읽지 못함 [미확인].
- 이후 태스크로 미룸: `deploy.sh --content` 옵션, `promote.sh`, `check-size.mjs`, 사이트 값 검사의 시드 파일 이름 항목(시드 파일이 생기는 태스크에서 추가).
- 수정 라운드 1 [확인]: 커밋 trailer를 재작성해서 sha가 바뀌었다(예전 2d6dc67→879551e, a1641a1→f4b1cf2). deploy-log의 옛 sha도 같은 대응으로 고쳤다. 배포 실패 복귀 경로를 스테이징에서 실행했다: 기동 시 예외를 던지는 임시 브랜치(7a2f106)를 배포 → deploy.sh exit 1, health 실패, 이전 sha(e666711)로 복귀, health version e666711. 임시 브랜치는 삭제했고 feat/m0-gate HEAD(e666711)를 다시 배포해 스테이징이 그 sha를 서비스한다. 이후 기록 커밋은 문서만 바꾸므로 스테이징 sha는 마지막 코드 커밋이다.
| 2026-12-02 | T1 | 24a3155 | Evaluator(다른 서브에이전트) | test:cov exit 0 (35 passed, src/server 100%) | 스테이징 /api/health version=2d6dc67·stage=staging, CSP default-src 'self' 확인(검토 시점) | check:site·check:empty-tests exit 0 | 통과(수정 1회 후 재검토: 지적 4건 해소, e666711 스테이징 배포·실패 복귀 실행) |

## T2 구현자 기록 (2026-12-02, 판정 아님)

- 구현 [확인]: 코드 커밋 d982dc4(feat: M0 실기 프로브). 단위 테스트(fpsMeter 6, probe 라우트 7) green, test:cov exit 0(src/server 100%), Playwright chromium e2e 4개 통과(개발 PC 중계 PC, headless, SwiftShader 소프트웨어 GL이라 fps 값은 기기 성능과 무관).
- 스테이징 [확인]: deploy.sh 완료, health version이 d982dc4. 원격 localhost에서 /probe.html, /probe-sw.js, manifest, 아이콘 3개 모두 200, CSP default-src 'self'. POST /api/probe-report = 204, 16KB+1 = 413, probe-reports.jsonl에 한 줄(소유자 uid 1000, 컨테이너 node 사용자의 bind mount 쓰기 성공). 이 한 줄({"test":true})은 결과 기록에서 뺀다.
- 미확인: 실기(아이패드, 갤럭시 탭) 열림, fps, 음성, 제스처, 홈 화면 실행 전부. 점검표는 docs/records/verification/2026-12-02-m0.md. Step 7 이후는 아빠 실행과 판정 대기.
| 2026-12-02 | T2(Steps 1–6) | b0faee3 | Evaluator(다른 서브에이전트) | test:cov·check:site·check:empty-tests·build exit 0, probe.spec 7/7 | 스테이징 /api/health version=845ffe3, /probe.html·manifest·icons 200, CSP 확인 | check:site exit 0 | 통과(수정 1회 후 재검토 해소). 실기(Step 7~)는 아빠 대기 |
| 2026-12-02 | T3 | 66e8864 | Evaluator(다른 서브에이전트) | test:cov 92 passed, korean/lines 커버리지 100%/88.6%+ | sim read 23/0/30 정상, read 100 RangeError exit 1 | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-02 | T4 | b2d18c9 | Evaluator(다른 서브에이전트) | test:cov 133 passed, K5 3.7s, branches 97.9% | sim gen b2.s2/b1.s3/b2.s4 각 5줄 §1.3 규칙 충족 | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-02 | T5 | f3b99d3 | Evaluator(다른 서브에이전트) | test:cov 170 passed, K12 픽스처 14종 거부 | bad-range → exit 1 + 경로, math.json → health contentVersion 2026-12-02.1, /api/content 8단계 | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-02 | T6 | de0d17d | Evaluator(다른 서브에이전트) | test:cov 202 passed, activities 100%/98%, K4 속성 테스트 | sim play b2.s2 seed 7: 정답 clean=true, 오답 clean=false, 효과 순서 정상 | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-02 | T7 | b6ef740 | Evaluator(다른 서브에이전트) | test:cov 217 passed, mastery 100%/100%, K16 속성 테스트 | sim progress: math.json b1.s1 complete·b1.s2 open, slice b2.s2 open | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-02 | T8 | 21d640c | Evaluator(다른 서브에이전트) | test:cov 261 passed, 동시 PIN 오입력 30건 회귀 테스트 | 로컬 서버: PIN·프로필·이벤트·진도·중복 3건·토큰 없는 403, 동시 오입력 30건 → 401×4·423×26 | check:site·check:empty-tests 통과 | 통과(수정 1회 후 재검토: PIN 잠금 경쟁 조건 해소) |
| 2026-12-02 | T9 | 75000cc | Evaluator(다른 서브에이전트) | test:cov 311 passed, E2E chromium 14·webkit 7 | shell.spec webkit/chromium 7/7, 스크린샷 반목표 요소 없음 | check:site·check:empty-tests 통과 | 통과(수정 1회 후 재검토) |
| 2026-12-02 | T10 | e0b6e6c | Evaluator(다른 서브에이전트) | test:cov 통과(333), E2E chromium tenFrameAdd 4·webkit shell 7 | build+check:size 151,105 B ≤ 409,600 B | check:site·check:empty-tests 통과 | 통과 |

## T11 구현자 기록 (2026-12-02, 판정 아님)

- 구현 [확인]: 코드 커밋 5a1aaad. T10 검토 반영(ActivityView.reset 새 문제 신호, 필요할 때만 그리기, mountStage 실패 정리, 마우스 button 0만 끌기, 두 엔진 실행, 계획 L10 동기화), slice.spec 5개, deploy.sh --content slice|quick|full.
- 시험 [확인]: test:cov 42 파일 355 passed, check:site·check:empty-tests·typecheck exit 0. E2E(개발 PC, headless, SwiftShader): chromium·webkit·insecure 프로젝트 44개 통과. tenFrameAdd.spec은 두 엔진 합쳐 10회 반복 140개 통과(카메라 재맞춤 경쟁을 시험 도우미에서 고친 뒤).
- 스테이징 [확인]: deploy.sh --content slice 완료, 원격 health version = 5a1aaad, 상태 파일 content=slice, 내용 버전 끝이 -slice, /probe.html 200, POST /api/probe-report 204(시험 줄 {"test":true} 한 줄이 쌓였으므로 결과 기록에서 뺀다), 릴리스 묶음에 content/math.quick.json 포함.
- 미확인: 도메인(Cloudflare Access 뒤) 경유 접속, 태블릿 실기 전부(M1 점검표 docs/records/verification/2026-12-02-m1.md는 비어 있음). 하이퍼바이저 확인은 이 태스크에 필요하지 않아 하지 않았다.
| 2026-12-02 | T11(에이전트 단계) | e8c4f93 | Evaluator(다른 서브에이전트) | test:cov 355 passed, slice.spec 3엔진 반복 27/27 | 스테이징 health 324a296·content slice, /probe.html 200 | check:site·check:empty-tests 통과 | 통과(수정 1회 후 재검토). 아빠 M1 실기(태블릿 M0 포함) 대기 |
| 2026-12-02 | T12 | 0d2e85c | Evaluator(다른 서브에이전트) | test:cov 387 passed, steps.spec chromium·webkit 10/10 | sim play b1.s1 seed 5(count)·7(compare) 정답·오답 경로 정상 | check:site·check:empty-tests 통과 | 통과(수정 1회: 음성 줄 서기, 비교 카드 제거, tap 기록) |
| 2026-12-02 | T13 | f18794c | Evaluator(다른 서브에이전트) | test:cov 405 passed, steps.spec b1.s2 chromium·webkit 4/4 | sim play b1.s2 seed 3 정답 clean=true·오답 같이 세기 후 clean=false | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-02 | T14 | 122bbb0 | Evaluator(다른 서브에이전트) | test:cov 430 passed, steps.spec b1.s3 chromium·webkit 6/6 | sim play b1.s3 seed 3·6(n=20) 정답·오답 경로, explain→PIN→완료 E2E | check:site·check:empty-tests 통과 | 통과(omitIfZero 판정 반영 후 재검토) |
| 2026-12-02 | T15 | 4a46efb | Evaluator(다른 서브에이전트) | test:cov 470 passed, steps+tenFrameAdd chromium·webkit 46 passed | sim play b1.s4 seed 6(build)·8(picture) 정답·오답 경로 | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-02 | T16 | 7ccf925 | Evaluator(다른 서브에이전트) | test:cov 485 passed, steps.spec b2.s1 chromium·webkit 4/4 | sim play b2.s1 seed 3 정답·오답 경로, 전 단계 문장 읽기 렌더 확인(고유어 관형형 정상) | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-02 | T17 | a742240 | Evaluator(다른 서브에이전트) | test:cov 503 passed, crossTen 문제 공간 전수 시험 | sim play b2.s3 seed 3 both, steps.spec b2.s3·b1.s3 chromium·webkit 12/12(PIN 확인·취소 포함) | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-02 | T18 | 35aea3d | Evaluator(다른 서브에이전트) | test:cov 529 passed, 전체 playwright 92 passed(3엔진), 8단계 완주 E2E(K8) | sim play b2.s4 seed 3, 두 번째 이해했어요·어른 화면 재진입 시 PIN 재요구 E2E | check:site·check:empty-tests 통과 | 통과(수정 1회: 부모 토큰 재사용 제거) |
| 2026-12-02 | T19 | 7b94b6e | Evaluator(다른 서브에이전트) | test:cov 540 passed, steps.spec 전체 chromium 24·webkit 24, book.spec 3/3 | K8 완주에서 권 카드 권당 1회·도장 유지, 부모 보기 PIN 후 표 | check:site·check:empty-tests 통과 | 통과(수정 1회: K8 회귀·:511 시험 결함·완료일 로컬 날짜) |
| 2026-12-02 | T20 | 6ab36b9 | Evaluator(다른 서브에이전트) | npm run verify exit 0(test:cov 556, check:size 158,206 B, content:check) | promote.sh 인자 exit 2/3·dry-run 명령만 출력, rollback prod dry-run, 깨진 slice 내용 배포→자동 복귀, 운영 컨테이너 없음 확인 | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-02 | 최종 수정(I1~I3 등) | 7bd0305 | Evaluator(다른 서브에이전트) | npm run verify exit 0(typecheck 포함), vitest 573 | 전체 playwright 99 passed, 식 2초 이상 유지 E2E, 운영에서 /probe.html 404 | check:site·check:empty-tests 통과 | 통과(최종 검토 후 수정 1회, 재검토 해소) |
| 2026-12-03 | T22 | bab6e89 | Evaluator(sonnet) | test:cov 595 passed(임계값 통과, voice.ts 100/93.75), voice·k17 22 passed | voice:manifest exit 0: 문장 497·낱말 30(COUNT_WORDS 30 전부 word), 무작위 10줄 말풍선 문장, b2.s2 8+5 식·소개 직접 대조 일치 | check:site·check:empty-tests 통과 | 통과 |
| 2026-12-03 | T23 서버·배포(목소리 팩·API·설정 형식·검사) | 2523d6d | Evaluator(sonnet) | test:cov exit 0 (66 files/624 tests, server 줄 98.89·분기 95.79) | build 후 합성음 팩으로 서버 실행: voices/index/clip 헤더·404·PUT /voice(토큰 없음)·voice:check·voice.sh dry-run 확인 | check:site·check:empty-tests exit 0 | 통과 |
| 2026-12-03 | T24 | 94e7b66 | Evaluator(opus 검토 + sonnet 재검토) | test:cov exit 0 (임계값 통과) | 전체 playwright 109 passed(chromium·webkit·insecure) EXIT=0, 새로고침·복원 첫 터치 AudioContext.resume 0회→1회 이상→재터치 불변 | check:site·check:empty-tests exit 0 | 통과 |
| 2026-12-03 | M4 최종 수정 | f41817f | Evaluator(sonnet 재검토) | test:cov exit 0 (674 passed, lines 99.91·branches 96.41, 임계값 통과) | 전체 playwright 109 passed EXIT=0(chromium·webkit·insecure), voice:check --strict 팩 546개 빠진 키 0 | check:site(306개)·check:empty-tests exit 0 | 통과 |
| 2026-12-03 | T26 | 0d11129 | Evaluator(sonnet) | test:cov exit 0 (685 passed, lines 99.91·branches 96.41, 임계값 통과), speech·debugGaps 테스트 5회 반복 32/32 통과 | voice.spec webkit·chromium 각 6 passed EXIT=0, debug-gaps-webkit.png에 확인용 화면의 쉼 슬라이더 둘·들어 보기만 확인(반목표 요소 없음) | check:site(309개)·check:empty-tests exit 0 | 통과 |
| 2026-12-03 | T26 후속 | 9330947 | Evaluator(sonnet 재검토) | ① test:cov exit 0, check:site 0, check:empty-tests 0, 전체 playwright 115 passed EXIT=0 | ② 폰 844x390·390x844 e2e(조절 칸이 뷰포트·상자 안, 막대 높이 ≥32, 조작 가능) + 기본값 600/550·저장값 우선 단위 테스트 | ③ 활동 화면 조절 칸 접기는 확인용 전용이라 허용(지도에서 조절). 실제 폰 터치 느낌은 미확인 | 통과 |
| 2026-12-05 | T24 후속 b(잠자기 뒤 소리) | 9712638 | Evaluator(sonnet) | ① test:cov exit 0 (696 passed, lines 99.91·branches 96.41, 임계값 통과) | ② voice.spec chromium·webkit 18 passed, 깨어남 흉내(visibility hidden→visible) 뒤 탭에서 AudioContext 1개 새로 생성·다음 말풍선 클립 재생·지연 값 숫자 | ③ 실제 iPad 잠자기 복구는 미확인(아빠 실기) | 통과 |
| 2026-12-05 | M4 최종 검토(델타 f41817f..2ab7eb8) 수정 | 0d1c3af | Evaluator(opus 검토 + sonnet 재검토) | ① test:cov exit 0 (701 passed, lines 99.91·branches 96.41, 임계값 통과) | ② voice.spec chromium·webkit 18 passed(쉼 900/150 반영·지금 speaker에 바로 반영·깨어남 1회 처리), 검토 때 전체 playwright 117 passed | ③ I-2·M-3·M-1·M-5·M-4 모두 ADDRESSED, M-2·M-6 남김. 실기 값(Galaxy Tab, 지연 ms, cf-cache-status)은 사람 게이트로 남음 | 통과 |
| 2026-12-08 | T27 운영 전 정비 | 95256e9 | Evaluator(opus 검토 + sonnet 재검토) | ① test:cov exit 0 (742 passed, lines 99.91·branches 96.45, 임계값 통과) | ② dry-run 진입점: deploy.sh·voice.sh push(D700,F600)·voice.sh promote(운영 릴리스 확인 → 형식·해시 검사 순서), voice·slice e2e chromium·webkit 30 passed | ③ D1–D7·A1–A4 고침, A1은 408·429 재시도 유지(판정), 비JSON 4xx는 버리지 않음 | 통과 |
| 2026-12-08 | T21 Step 1(운영 전 전체 확인) | 89aaf57 | Evaluator(sonnet) | ① verify exit 0(typecheck·test:cov 742 passed·check:empty-tests·check:site 318·build·check:size 163356/409600 B·content:check K5) | ② 전체 playwright 121 passed(chromium 65·webkit 55·insecure 1), 실패·재시도 0 | ③ 실기·운영 진입점은 M3 점검표와 G-5에서 | 통과 |
| 2026-12-08 | T28 확인용 화면 접기/펴기 | 922544f | Evaluator(sonnet) | ① test:cov exit 0 (746 passed, lines 99.91) | ② e2e chromium·webkit: 접기 → 단계 화면 끌기 가능 → 새로고침 뒤 유지 → 펴기, 844x390·390x844에서 버튼 화면 안·높이 ≥32 | ③ 실제 태블릿 확인은 아빠 | 통과 |
| 2026-12-08 | T29 그림을 식 모양으로(2권 4단계) | 8016fb0 | Evaluator(opus 검토 + sonnet 재검토) | ① test:cov exit 0 (775 passed, lines 99.39) | ② steps·voice e2e chromium·webkit: b2.s4 배치·단계별 숫자·합·칸 강조 순서 통과(71/72, 실패 1은 webkit b1.s3 간헐, 반복 6/6·기준 8/8 통과) + 스크린샷 판정 | ③ 묶음 경계 쉼 팩=단어 쉼+문장 쉼, 기기 음성=묶음별 발화. 실제 쉼 체감은 아빠 확인 | 통과 |
| 2026-12-08 | T30 운영 되돌리기 승인자(I4)·webkit 간헐 실패 | 76922ee | Evaluator(opus) | ① test:cov exit 0 (783 passed, lines 99.39) | ② dry-run 진입점: rollback.sh prod 라벨 없음 → exit 1·쓰기 없음, prod --approved-by 시험 → 명령·기록 행 표시만, staging → 기존 그대로. b1.s3 webkit 10회 30/30 통과. 컨트롤러 전체 playwright 3회 125·125·125 passed, 실패 0 | ③ 원인 둘: 펼친 확인용 버튼이 끌기를 가로챔(시험), 효과 재생 뒤 카드 재생성으로 선택 지워짐(앱, 고침). Minor 6 남김 | 통과 |
| 2026-12-09 | T31 있던 블록·옮겨서 더할 블록 색 나누기 | 8b1557f | Evaluator(opus 검토 + sonnet 재검토) | ① test:cov exit 0 (805 passed, lines 99.91) | ② 색 e2e b1.s2·b2.s3 chromium·webkit 4/4(실제 화면 픽셀, 색과 무관한 판정), 스크린샷 판정(있던 노랑·옮긴 연두 구분 또렷), 구현자 전체 playwright 129 passed | ③ 범위 네 활동(ten-frame-fill·ten-frame-add·cross-ten·combine), 색은 COLORS.added 한 곳(연두 임시값). 수정 1회: 테스트가 초록에 묶인 문제. Minor 남김 | 통과 |
| 2026-12-09 | T32 2권 3단계 묶은 뒤 멈춤 — 안내 후 자동 옮김 | c948cc6 | Evaluator(opus) | ① test:cov exit 0 (820 passed, branch 96.36) | ② b2.s3 e2e(직접 옮김·자동 옮김) chromium·webkit repeat 3 → 12/12, flaky 0. 구현자 전체 playwright 133 passed | ③ 원인 조사(기록 6/6 재현) 뒤 수정. 문장 끝 + 8초 무조작 → autoPlace, 읽기 실패해도 watchdog으로 최악 약 28초 뒤 자동. keepGoing 아빠 목소리 클립 없음(K18 대상), 자동 옮김 이벤트 없음(Minor) | 통과 |
| 2026-12-09 | T33 지도에서 단계 골라 들어가기(복습·미리 하기, PIN 개발 중 보류) | 1fc5973 | Evaluator(opus 검토 + sonnet 재검토) | ① test:cov exit 0 (831 passed, lines 99.91, branch 96.38) | ② 재검토자 전체 playwright 143 passed, T33 e2e 5개 chromium·webkit repeat 3 → 30/30(채워진 동그라미 복습 계속, 잠긴 2권 3단계 바로 열림, peek 주소 직접, peek 뒤 진도 locked 유지, 열린 단계의 peek·review 주소 → normal) | ③ 수정 1회: 열린 단계를 review·peek 주소로 열면 풀이가 조용히 버려짐(effectiveMode로 normal), compare 문제로 흔들린 e2e. PIN 경로는 PEEK_NEEDS_PIN=false 뒤 보관(켜기 전 화면·e2e 시험 필요, K15 임시 예외). src/client는 커버리지 게이트 밖(기존 정책) | 통과 |
