# 4권 실기 반영(M8.1) 구현 계획

- 상태: **완료: main·운영 c897271(2026-12-11)**, 재점검표 `docs/records/verification/2026-12-10-m8.md` "M8.1 재점검" · (2026-12-11, 아빠 실기 요청 3건을 그대로 반영. 이 계획의 [제안]은 저위험·가역이라 자율 확정 후 기록하고 완료 보고에서 알린다) · 작성: Claude(오케스트레이터)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 4권 실기(2026-12-11)에서 아빠가 요청한 3건을 반영한다. ① 몇의 몇 배의 파란 기준 접시를 접시 줄 위로 떼어 놓는다. ② 뛰어 세기에서 센 접시(막대)는 색이 바뀐 채로 남는다. ③ 그림을 식으로(×)는 "□개씩 □묶음"의 두 수를 먼저 고르고, 맞히면 "{a} × {b}은/는 얼마일까?"로 곱을 묻는다.

**Architecture:** M8 부품을 그대로 쓴다. ①은 `plateCore.REF_CENTER`와 뷰 범위(`plates.ts boundsOf`)만, ②는 원판 tone `counted`와 조각 표시 `counted`(막대), ③은 `to-equation`의 op 'x' 첫 질문을 식 카드 대신 두 줄 카드(`groupsOf`)로 바꾼다. 답 모양은 지금의 식 답 `{ a, b, op: 'x' }`를 그대로 써서 판정·기록·문제 키가 바뀌지 않는다.

**Tech Stack:** 기존과 같다.

**Spec:** 아빠 실기 요청(2026-12-11, 아래 원문) + `docs/design/2026-12-10-math-book-b3-b4-design.md` §4.2 4권 + M8 계획 `docs/superpowers/plans/2026-12-10-math-book-m8-b4.md`(§1.2 좌표, §1.3 색, §1.4 흐름, §1.5 문장).

> 아빠 원문: "'몇의 몇배' : 파란접시가 같은 y축에 있지 않고 위에 있거나 구분되었으면 좋겠어. '2,5,10씩 뛰어 세기': 클릭한 접시는 색이 변경된채로 유지되었으면 좋겠어. '그림을 식으로': n개씩 m묶음 이라고 하고, n과 m을 정답으로 고르도록 해줘. n,m을 맞추면 n*m이 뭔지 물어보고"

## Global Constraints

- M8 계획의 Global Constraints는 모두 그대로다. 특히: 반목표(점수·별·타이머·보상 연출 없음, 색만 바뀌고 연출 없음), "×"는 `math.b4.s5`에서만(K24), 코드 값 op는 ASCII `'x'`, 세는 말은 COUNT_WORDS·GROUP_WORDS만, 커버리지 80%, 1–3권 불변(manifest 스냅숏 `tests/fixtures/manifest-b123.txt` 995키 그대로).
- **문제 키·기록 불변:** `equation:4x3`, `groups:4x3` 키와 기록 모양(식 답 `{ a, b, op: 'x' }`, 곱 답 number)이 바뀌지 않는다.
- **발열 제한 [결정 2026-12-10]:** 177에서 긴 작업은 한 번에 하나. 태스크마다 전체 Playwright는 돌리지 않고 **바뀐 spec만**(`tests/e2e/groups.spec.ts`, 필요하면 `steps.spec.ts -g "4권"`) 돌린다. 전체 Playwright는 T54에서 한 번. 시작 전·도중 `sensors`·`nvidia-smi` 온도(CPU 92°C 넘으면 멈춘다).
- 브랜치 `feat/m8-1`(main에서). T54 전에는 main에 병합하지 않는다. 병합·push·운영 반영은 독립 검증 뒤 아빠 상시 승인으로.
- 커밋 trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **내용 버전:** 내용 JSON을 바꾸는 T53이 `version`을 `2026-12-10.2` → **`2026-12-11.1`** 로 올린다(`content/math.json`만 버전을 갖는다: `content/math.quick.json`은 `math.json`에서 생성되는 git 무시 파일이라 git에는 `math.json`만 버전이 남는다).
- **문제 객체는 저장·재개하지 않는다 [확인 2026-12-11: 클라이언트 저장소는 outbox(기록)뿐]**: 그래서 운영에서 이미 나간 op 'x' 문제에 새 필드가 없어도 되살아날 일이 없다. T53 구현자는 outbox 기록에 Problem 객체 전체가 들어가지 않는지 다시 확인하고, 들어가면 보고한다.
- **화면 증거:** 요청 ①②는 눈으로 보는 불만이라 단위 시험만으로 검증 완료라 하지 않는다. 검토자(또는 컨트롤러)가 진입점에서 스크린숏을 찍어 본다: ① 몇의 몇 배 k = 5 가로·세로(파란 접시가 말풍선·윗막대에 가리지 않는가, 가로 화면 블록이 눈에 띄게 작아지지 않았는가), ② 뛰어 세기 k = 5·10에서 누른 뒤(센 접시·막대가 한눈에 구분되는가. 원판만으로 안 보이면 그 접시 블록에도 `counted` 색을 입힌다).

## Review Focus

1. **몇의 몇 배에서 k = 4·5(가장 큰 원판, 반지름 2.2)** → 파란 접시와 접시 줄의 원판이 겹치지 않고 1.0 넘게 떨어진다. 세로 화면에서도 파란 접시가 잘리지 않는다(뷰 범위에 포함). (T51)
2. **뛰어 세기에서 같은 접시를 두 번 누름 / 오답 뒤 같이 세기 / 다음 문제** → 센 접시 색은 그 문제 동안 유지, 새 문제에서는 모두 처음 색. 강조(테두리) 깜빡임이 끝나도 색이 돌아가지 않는다. (T52)
3. **그림을 식으로에서 n과 m을 바꿔 고름(4개씩 3묶음에 "3개씩 4묶음")** → 맞지 않다. 도움은 두 수 모두 틀렸으므로 첫 접시를 하나부터 세고, 이어서 접시를 "한 묶음, 두 묶음…"으로 센다. (T53)
4. **한 줄만 고르고 기다림** → 답이 나가지 않는다(두 줄을 다 골라야 답). 오답 도움 뒤 카드 선택 표시는 지워진다. (T53)
5. **2권 4단계·3권 4단계(op 없음·'-')** → 식 카드 3장 흐름이 지금과 같다. (T53 회귀)

---

## 1. 결정 사항 [제안]

### 1.1 몇의 몇 배 기준 접시 (요청 ①)

- `REF_CENTER`를 `(−5, 0)`에서 **`(9.2, −5.6)`** 으로 옮긴다: 접시 줄(접시 0–4, x 0–18.4)의 가로 가운데 위. 가장 큰 원판(반지름 2.2)끼리 세로 간격 5.6 − 4.4 = 1.2.
- 뷰 범위(`boundsOf`): 기준 접시가 있으면 `minY = REF_CENTER.y − MAX_DISC`, `minX`는 모든 접시 활동에서 `−MAX_DISC`(기준 접시가 더는 왼쪽으로 나가지 않는다).
- 색·칸 id(`ref{j}`)·zone(`plate:ref`)·흐름·문장은 그대로.

### 1.2 뛰어 세기 센 접시 색 (요청 ②)

- `PlateView.tone`에 **`'counted'`** 를 더한다. 색 `COLORS.counted = 0xf4b183`(연한 살구색: 원판 베이지·찬 접시·파란 기준·연두 added·노랑 강조와 모두 다르다).
- 뛰어 세기 접시: 센 접시(`state.counted`에 든 번호)의 원판 tone이 `counted`, 아직 안 센 접시는 지금처럼 `done`. 블록 색은 그대로.
- 10씩(막대): `PieceView`에 **`counted?: true`** 를 더하고, 센 막대에 붙인다. 블록 뷰는 `counted` 조각을 `COLORS.counted`로 그린다(막대·낱개 모두. 우선순위 highlight > counted > taken > added > 종류 색).
- 누르는 순간의 강조(`highlight`)는 지금처럼 잠깐이고, 그 뒤 색이 남는다. 새 문제는 `init`에서 `counted: []`이므로 처음 색.

### 1.3 그림을 식으로 × (요청 ③)

흐름(`askStage` 이름은 그대로 `'equation'` → `'sum'`):

1. 그림(접시 m개, 점 k개씩)과 함께 `introPicture` "접시마다 같은 수씩 있네." → `askEquation` "몇 개씩 몇 묶음일까?"
2. 카드: 두 줄 — 윗줄 `[2][3][4][5]` 뒤에 글자 "개씩", 아랫줄 `[2][3][4][5]` 뒤에 글자 "묶음". 한 줄에 한 장씩 고르고(고른 카드 표시), **두 줄을 다 고르면** 답 `{ a: 윗줄, b: 아랫줄, op: 'x' }`이 나간다. 판정은 지금의 식 답 판정(`a === p.a && b === p.b && op === 'x'`).
3. 맞으면 `readTimes` "4개씩 3묶음은 4의 3배, 4 × 3"(읽기 "네개씩 세 묶음은 사의 세 배, 사 곱하기 삼") → 그림 아래 "4 × 3" 표시(지금과 같음) → `ask` "4 × 3은 얼마일까?"(읽기 "사 곱하기 삼은 얼마일까?") → 곱 카드 3장(지금의 `choices`).
4. 곱을 맞히면 `equation` "4 × 3 = 12, 4 + 4 + 4 = 12"(지금과 같음).
5. **두 수 오답 도움**("같이 세어 볼까?" 뒤): 윗줄(개씩)이 틀렸으면 첫 접시의 점을 "하나, 둘…"로 세고(강조 id는 점 `p0u{j}`), 아랫줄(묶음)이 틀렸으면 접시를 "한 묶음, 두 묶음…"으로 센다(강조 id는 접시 칸 `p{i}u` — 그림 덮개의 접두사 규칙으로 칸 테두리만 강조된다. 묶음 사이 쉼 `groupStarts`). 둘 다 틀렸으면 두 셈을 차례로(사이 쉼). 도움 뒤 `askEquation`을 다시 말하고 카드 선택 표시는 지워진다.
6. 곱 오답 도움은 지금과 같다(점을 누적으로 세고 접시 사이 쉼).

판정 M8.1-1: readTimes의 "개씩 " 조각에는 say가 없다 — 읽기는 s1·s3와 같은 붙임 읽기("네개씩")다.

문제·생성기:

- `equation` 문제에 선택 필드 **`eachChoices?: number[]`**, **`groupChoices?: number[]`** 를 더한다. op 'x'일 때만 있고, 생성기가 생성 규칙의 a 범위·b 범위의 정수 전부(오름차순, 4권은 `[2,3,4,5]`)로 채운다. op 'x'의 `eqChoices`는 `[]`.
- 내용 생성 규칙(`math.b4.s5.gen`)에서 `eqChoices`를 뺀다. 스키마: `eqChoices`는 op가 'x'가 아니면 필수, op 'x'면 없어야 한다. `timesEqChoices`는 지운다(쓰는 곳이 없다).
- `choiceSpecFor`: op 'x'의 `'equation'` 단계는 새 모양 **`{ kind: 'groupsOf'; each: number[]; groups: number[] }`**, `'sum'` 단계는 지금처럼 `number`.
- 묶음 낱말 `GROUP_WORDS`를 `math.b4.s5` manifest 낱말에도 넣는다(지금은 1·3단계). K17의 단계별 묶음 낱말 검사도 s5를 포함한다.

문장(`math.b4.s5`, 화면 / 읽는 말):

| 줄 | 조각 |
|---|---|
| introPicture | `접시마다 같은 수씩 있네.` |
| askEquation | `몇 개씩 몇 묶음일까?` |
| readTimes | `{a}`(native-counter) `개씩 ` `{b}`(native-counter) `묶음`/" 묶음" `은 ` `{a}`(sino) `의 ` `{b}`(native-counter) `배`/" 배" `, ` `{a}`(sino) ` × `/" 곱하기 " `{b}`(sino) |
| ask | `{a}`(sino) ` × `/" 곱하기 " `{b}`(sino) `은/는 얼마일까?`(조사 쌍은 M7 T37 규칙: 글자 맨 앞 조사 쌍) |
| equation, help | 그대로 |

- 2권 4단계(op 없음)·3권 4단계(op '-')의 줄·카드·흐름은 바뀌지 않는다.

## 2. 태스크 (브랜치 `feat/m8-1`)

### Task 51: 몇의 몇 배 기준 접시를 위로

**Files:** `src/logic/activities/plateCore.ts`(REF_CENTER·머리 주석), `src/client/view3d/views/plates.ts`(boundsOf), 시험 `tests/logic/*timesOf*`·`tests/client/*plates*`(있는 시험 파일을 찾아 고친다), 문서 M8 계획 §1.2 한 줄.

- [ ] 실패 시험: `REF_CENTER`가 `{ x: 9.2, y: -5.6 }`(부동소수 비교는 toBeCloseTo); k = 2..5 모두 기준 원판과 접시 0..4 원판 사이 거리 − 두 반지름 ≥ 1.0; `boundsOf(…, 기준 칸 있음)`의 minY ≤ −5.6 − 2.2, minX = −MAX_DISC; 기준 칸 없음은 지금 값.
- [ ] 구현 → 시험 통과 → `npm run verify` → `npx playwright test tests/e2e/groups.spec.ts`(몇의 몇 배가 끌어 놓는 좌표를 쓰면 고친다) → 커밋.

### Task 52: 뛰어 세기 센 접시·막대 색 유지

**Files:** `src/logic/activities/contract.ts`(PlateView.tone 'counted', PieceView.counted), `src/logic/activities/skipCount.ts`(platesOf·pieces), `src/client/view3d/blocks.ts`(COLORS.counted, PLATE_TONE, BlockItem tone/colorOf), `src/client/view3d/views/blockView.ts`(counted → tone), 시험(skipCount 단위·blocks colorOf·E2E groups.spec 뛰어 세기).

- [ ] 실패 시험: 접시 g를 누른 뒤 `plates(state)`에서 g만 tone `counted`, 나머지 `done`; 효과 소비·같은 접시 재누름·오답 도움 뒤에도 유지; 10씩은 누른 막대 조각만 `counted: true`; `colorOf({kind:'rod', tone:'counted'})` = `COLORS.counted`, highlight가 우선.
- [ ] 구현 → 시험 통과 → `npm run verify` → `npx playwright test tests/e2e/groups.spec.ts` → 커밋.

### Task 53: 그림을 식으로 × — "□개씩 □묶음" 고르고 곱 묻기

**Files:** `src/logic/problem.ts`(eachChoices·groupChoices), `src/content/schema.ts`의 `ACTIVITY_VARS`·`REQUIRED_LINES`(to-equation 변수·필수 줄이 바뀌면), `tests/fixtures/steps.ts`(EquationGen 모양), `src/logic/generators/{index,types,space}.ts`(op 'x' 생성, timesEqChoices 삭제), `src/content/schema.ts`·`loader.ts`(op 'x'면 eqChoices 없음), `content/math.json`·`content/math.quick.json`(s5 gen·문장), `src/logic/activities/toEquation.ts`(오답 도움 나누기), `src/client/choiceSpec.ts`(groupsOf), `src/client/screens/step.ts`(두 줄 카드: 글자가 카드 뒤), manifest 낱말(GROUP_WORDS에 s5), 시험(K5 b4.s5 부분, K17, K24, `tests/content/b4s5Lines.test.ts`, validate, toEquation 단위, choiceSpec, E2E `groups.spec.ts` S5·`steps.spec.ts` 4권 완주).

- [ ] 실패 시험: (a) 생성기 b4.s5 문제는 `eachChoices = groupChoices = [2,3,4,5]`, `eqChoices = []`, 키 `equation:{a}x{b}`; (b) `choiceSpecFor(p, 'equation')` = `{kind:'groupsOf', each, groups}`, op 없음·'-'는 지금 그대로; (c) toEquation: `{a:k,b:m,op:'x'}` → readTimes·ask(sum 단계), `{a:m,b:k}`(바꿈) → help + 첫 접시 점 셈 + 접시 묶음 셈(사이 쉼), a만 틀림 → 첫 접시 점 셈만, b만 틀림 → 묶음 셈만(spoken = GROUP_WORDS 앞 m개, highlight `p{i}u`); 같이 세기 실행기(stepController)·K16·K17이 강조 id를 조각 id나 `plate:*`로만 가정하지 않는지 시험으로 확인(`p{i}u` 강조가 그림 칸 테두리를 켠다); (d) 문장 시험이 §1.3 표의 화면·읽는 말과 같다("4 × 3은 얼마일까?" / "사 곱하기 삼은 얼마일까?", "2 × 2는 얼마일까?"); (e) E2E: 두 줄 중 한 줄만 고르면 답이 안 나가고, 두 줄을 고르면 그림 아래 "k × m"과 곱 카드가 나온다.
- [ ] 구현 → 시험 통과 → `npm run verify` → `npx playwright test tests/e2e/groups.spec.ts` + `npx playwright test tests/e2e/steps.spec.ts -g "4권|2권|3권"`(2·3권 4단계 회귀) → 커밋.
- [ ] 문서: M8 계획 §1.4 그림을 식으로 ×·§1.5 s5 줄을 이 계획 §1.3으로 맞추고(이 계획 링크), 설계 문서 §4.2 5단계 줄에 "2026-12-11 아빠 실기 반영" 한 줄.

### Task 54: 통합 — 최종 검토 · 병합 · 운영 반영 · 기록

- [ ] 브랜치 전체 최종 검토(가장 강한 모델) → 고칠 것 한 번에 → 범위 재검토.
- [ ] 전체 Playwright 한 번(온도 감시) + `npm run verify` 기록 → `docs/records/verification/tasks.md` 행 T51–T53·M8.1 최종.
- [ ] main 병합·push → `deploy/deploy.sh --content full` → `deploy/promote.sh --sha <sha> --approved-by 아빠` → 운영 health·내용 버전 확인 → `docs/records/deploy-log.md`.
- [ ] `docs/records/verification/2026-12-10-m8.md`에 아빠 실기 결과(요청 3건, 그 밖 항목은 보고 없음 = 미확인)와 M8.1 반영을 적고, `docs/STATUS.md`·메모리 갱신. v7 목소리 키 수는 바뀐 문장으로 다시 센다.

## 3. 자체 점검

- 요청 ①②③ → T51·T52·T53. 문제 키·기록 모양 불변(Global Constraints), 2·3권 회귀(T53 E2E), 1–3권 manifest 스냅숏 불변(verify 안).
- 새 클립: s5 문장 4줄이 바뀌고 GROUP_WORDS가 s5에도 쓰인다. 4권은 아직 아빠 목소리 클립이 없어(v7 전) 버려지는 클립은 없다 [확인: 운영 팩 995키는 1–3권].
