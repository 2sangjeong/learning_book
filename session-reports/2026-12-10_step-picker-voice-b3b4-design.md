# (2026-12-10) 단계 고르기·운영 아빠 목소리·3·4권 설계

## 요약
2026-12-09–10 세션. 지도에서 단계를 골라 들어가는 기능(T33·T35)과 배포 스크립트 보강(T34)을 독립 검증 뒤 운영 1ffd93c에 반영했다. 아빠 목소리 팩 v5(keepGoing 1문장 추가, 555개)를 G-8 승인으로 운영에 올렸다. 3권 빼기 강·4권 곱하기 산 설계 덧붙임을 쓰고, 빌더 검토·advisor 커리큘럼 검토·교사용 지도서 확인을 거쳐 아빠 승인을 받았다.

## 변경 사항

### M6a T33 — 지도에서 단계 골라 들어가기
| 파일 | 변경 내용 |
|---|---|
| `src/client/mapModel.ts` | `dotAction`, `canEnterStep`, `effectiveMode`(잠긴 단계만 peek, 끝낸 단계만 review), `PEEK_NEEDS_PIN = false`(개발 중 보류) |
| `src/client/peekGrant.ts` | 미리 하기 메모리 허가(PIN 켤 때 사용) |
| `src/client/router.ts`, `screens/step.ts` | `/review`·`/peek` 주소, 진도와 맞지 않는 mode는 `history.replaceState`로 바로잡음, 오프라인이면 지도로 |
| `src/client/stepController.ts` | 이벤트에 `mode`, review/peek에서는 단계 완료·설명 요청 없음 |
| `src/logic/events.ts`, `src/server/routes/events.ts` | `mode`는 'review'·'peek'만 허용, mode 이벤트는 진도에 세지 않음 |
| `src/client/screens/parent.ts` | 부모 요약에서 mode 이벤트 제외 |
| 설계 §3·§6.3·K15 | PIN 보류 임시 예외 기록 |

### M6a T34 — 배포 스크립트 보강
| 파일 | 변경 내용 |
|---|---|
| `deploy/promote.sh`, `rollback.sh`, `deploy.sh` | 실패 분기에서 health 확인, 이전 판 복귀 실패는 세 스크립트 모두 exit 5 (promote의 exit 3 = sha 불일치는 그대로) |
| `deploy/lib.sh` | `log_append`가 스테이징 표(`log_row`)와 운영 승인자 표(`log_promote_row`)를 나눠 씀 |
| `docs/records/deploy-log.md` | "스테이징 기록" / "운영 승인자 기록" 표 분리 |
| `deploy/README` | "실패 종료 코드" 절 |

### M6a T35 — 과정 고르기가 보이게
| 파일 | 변경 내용 |
|---|---|
| `src/client/screens/map.ts` | 번호 1–4가 적힌 48px 원 버튼 + 단계 이름(2줄, 말줄임), 안내 "번호를 누르면 그 단계로 가요" |
| `src/client/styles.css` | 지도 세로 스크롤, 높이 ≥ 501px에서 "이어서 하기" 하단 고정 |
| `tests/e2e/book.spec.ts` | 세 화면 크기에서 번호·이름·누르는 영역·겹침 검사 |

### 목소리 (저장소 밖 + 기록)
| 위치 | 변경 내용 |
|---|---|
| 작업 PC `~/voice-lab/pack/v5/papa` | keepGoing 1문장 생성(오프라인, 시드 6개 필터 통과, 시드 1 선택), 555개 |
| 스테이징 → 운영 `voices-prod/papa` | `voice.sh push`(2026-12-09) → `voice.sh promote papa --approved-by 아빠`(2026-12-10, dry-run 후 실행, exit 0) |

### 문서
| 파일 | 변경 내용 |
|---|---|
| `docs/design/2026-12-10-math-book-b3-b4-design.md` | 새 설계 덧붙임: 3권 4단계, 4권 5단계, 활동 7개, K21–K24, 목소리·여는 순서 (승인됨) |
| `docs/design/2026-12-02-math-book-v1-design.md` | §3 비목표에서 3·4권을 덧붙임 설계로 옮김 |
| `docs/superpowers/plans/2026-12-02-math-book-v1.md` | M6a(T33–T35) 절 |
| `docs/records/verification/2026-12-08-m3.md` | K11 아빠 보고("곧잘 하는것 같음") 원문, 판정은 대기 |
| `docs/records/verification/tasks.md` | T33·T34·T35 독립 검증 기록 |
| `docs/STATUS.md` | 운영 1ffd93c, 운영 목소리, 3·4권 승인, 다음 작업 = M7 계획 |

## 결정 기록

### 잠긴 단계 미리 하기의 PIN 보류
- **상황**: 아빠가 2권 3단계를 직접 가 보기 어려워 "원하는 과정 선택"을 요청
- **선택지**: PIN 뒤에만 열기 / 개발 중 PIN 없이 열기
- **결정**: 아빠 결정 "개발단계니까 PIN은 일단 보류, 완성하고나서 걸자". `PEEK_NEEDS_PIN = false`, K15에 임시 예외 기록
- **결과**: 완성 전에 true로 켜고 그 경로의 화면·E2E·`peekGrant` 단위 시험을 더해야 함

### main 병합·운영 반영 상시 허락
- **상황**: 아빠 "운영브랜치에 그냥 바로바로 넣어도 돼, 커밋으로 rollback도 가능"
- **결정**: 독립 검증 통과 뒤 병합·push·`promote.sh --approved-by 아빠`는 묻지 않고 진행. G-8(운영 목소리)·Cloudflare·데이터 삭제는 별도 승인
- **결과**: T33·T34(6a24112), T35(1ffd93c) 운영 반영

### 복귀 실패 종료 코드 통일
- **상황**: T34 검토에서 promote의 exit 3(sha 불일치)과 새 복귀 실패 코드가 충돌
- **결정**: 복귀 실패는 세 스크립트 모두 exit 5
- **결과**: README와 시험 동기화

### 3권·4권 접근안
- **선택지**: A 공용 부품 재사용 + `to-equation` 연산 넓히기 / B 단계마다 새로 작성 / C 2D 위주
- **결정**: A. 3권 = M7, 4권 = M8로 따로 계획·반영(검증·목소리 묶음을 작게, 3권 실기를 4권에 반영)

### 커리큘럼 수정 (advisor 검토)
- **3권 4단계 그림**: 칸 두 개를 나란히 두면 블록이 a + b개 보여 남은 수를 셀 수 없음 → 한 칸 안에서 덜어 낸 b개를 옅게 + 빗금, 받아내림이면 막대 하나를 풀린 낱개 10개로 그림
- **4권 3단계(핵심)**: 빈 접시를 정확히 m개 주면 묶음 수가 주어짐 → 접시 5개를 주고 k와 m을 둘 다 아이가 정함
- 그 밖: 두 틀 낱개 모으기, 막대 0 카드, K22·K23·K24 문구, 4권 같이 세기는 하나씩 + 접시 사이 쉼

### "×" 관례와 "몇의 몇 배"
- **확인**: 2015 개정 2-1 곱셈 단원 교사용 지도서(공개본) "2개씩 6묶음 → 2 × 6", "6의 5배는 6씩 5묶음". 받아내림은 "십 모형 1개를 일 모형 10개로 바꾸는 조작" 먼저(3권 3단계와 같음). 1학년 2학기 "10에서 빼기" 지도 방식은 미확인
- **아빠 결정**: "몇의 몇 배"는 별도 단계 → 4권 5단계(묶기·뛰어 세기·몇씩 몇 묶음·몇의 몇 배·그림을 식으로 ×)
- **여는 순서**: A — 검증 뒤 바로 열고, 새 문장은 v6 목소리 승인 전까지 기기 음성

## 문제 및 해결

### "스테이징에 과정고르기 안보이는데?"
- **증상**: T33 반영 뒤에도 아빠가 단계 고르기를 찾지 못함
- **원인**: 누를 수 있게 된 동그라미가 예전 진도 점과 똑같이 보임
- **해결**: T35 — 번호 원 버튼 + 단계 이름 + 안내 한 줄
- **검증**: 독립 검증(sonnet 검토 Approved, test:cov 845, playwright 144/144), 세 화면 크기 스크린샷, 운영 health 1ffd93c

### T33 검토 지적
- **증상**: 열린 단계에 peek·review 주소로 들어가면 풀이가 조용히 진도에 안 세짐, e2e 간헐 실패
- **해결**: 1fc5973 — 열린 단계의 peek·review는 normal로, mode 검증, e2e 안정화

### 원격 실행 함정
- **증상**: `ssh ... bash -s` heredoc 안의 내부 ssh가 stdin을 삼켜 뒤 명령이 실행되지 않음
- **해결**: 내부 명령에 `</dev/null`, 또는 `printf %s <스크립트> | ssh ... bash -s`
- 그 밖: cf-host 확인은 작업 PC가 아니라 미니 PC에서(`remote`), Fact-Forcing Gate는 사실 진술 뒤 재시도

## Git 히스토리
| 커밋 | 메시지 |
|---|---|
| `70f9cc3` | docs: K11 아빠 보고와 M5b 부모 결정 기록(2026-12-09) |
| `d6df5ea` | docs: 스테이징 목소리 팩 v5(keepGoing 추가) 기록 |
| `9af02c0` | docs(plan): M6a — T33 단계 골라 들어가기, T34 배포 스크립트 보강 |
| `8b0f174` | feat: 지도에서 단계 고르기 — 끝낸 단계 복습, 잠긴 단계 미리 하기(PIN은 개발 중 보류) |
| `ba364d6` | docs(plan): T33 PIN 보류 결정 반영 |
| `1fc5973` | fix: T33 리뷰 1차 |
| `73f9db9` | docs: T33 독립 검증 기록 |
| `8b4307e` | Merge feat/m6a-step-pick: T33 |
| `b6c972e` | docs: 스테이징 배포 기록(8b4307e) |
| `5ab925c` | fix: 운영 반영·되돌리기 실패 분기에 health 확인 |
| `5763429` | fix: T34 리뷰 1차 |
| `e28053a` | fix: T34 복귀 실패 종료 코드 exit 5로 통일 |
| `e2c1590` | docs: T34 독립 검증 기록 |
| `6a24112` | Merge feat/m6a-deploy-guard: T34 |
| `01d514d` | docs: 스테이징 배포 기록(6a24112) |
| `76705e5` | docs: 운영 반영 기록(6a24112) |
| `16865b5` | docs(plan): T35 |
| `0f78e7e` | feat: T35 지도 동그라미를 번호 원 버튼으로 |
| `7d928d3` | docs: T35 독립 검증 기록 |
| `1ffd93c` | Merge feat/m6a-dot-visible: T35 |
| `32d7488` | docs: 스테이징 배포 기록(1ffd93c) |
| `139615f` | docs: 운영 반영 기록(1ffd93c) |
| `e448001` | docs: 운영 목소리 팩 papa 반영 기록(G-8) |
| `cc2dce5` | docs: 3·4권 설계 덧붙임 초안 |
| `e934f4d` | docs: 3·4권 설계 — advisor 커리큘럼 검토 반영, × 관례 확인 |
| `fe5e236` | docs: 3·4권 설계 승인 — 여는 순서 A, 4권 5단계 |

## 다음 할 일
- [ ] M7(3권) 계획 작성(writing-plans) → SDD 구현 → 독립 검증 → 운영 반영(상시 승인)
- [ ] M7 새 문장 아빠 목소리 팩 v6 생성 → 스테이징 청취(K18) → G-8 별도 승인
- [ ] M8(4권, 5단계) 계획·구현
- [ ] 운영 태블릿에서 아빠 목소리 실제 재생 확인(미확인) — 운영 프로필에서 "아빠 목소리" 선택 필요
- [ ] 아빠 답 대기: K11 통과 판정, T29 묶음 쉼 귀 체감
- [ ] 완성 전: `PEEK_NEEDS_PIN = true` + 그 경로 E2E·`peekGrant` 단위 시험
- [ ] 미뤄 둔 Minor: 폰 세로에서 "이어서 하기"가 2권 번호를 가림, book.spec webkit 미실행
- [ ] 문서 동기화(T21 Step 7)
