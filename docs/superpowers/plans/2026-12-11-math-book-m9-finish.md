# M9 완성 전 정리 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**상태:** 완료(2026-12-11). T54–T55 운영 efd9147, T56 진단만, T57 main 병합 daf4ada. 아빠 "1~3 진행해"(2026-12-11) — 남은 일 1(PIN 켜기), 2(미룬 작은 항목), 3(설계 문서 동기화).

**Goal:** 잠긴 단계 미리 하기에 부모 PIN을 켜고(완성 전 약속), M8.1에서 미룬 작은 항목을 정리하고, 설계 문서를 지금 코드에 맞춘다.

**Architecture:** `PEEK_NEEDS_PIN`을 true로 바꾸면 지도의 잠긴 단계 → PIN 패드 → 메모리 허가(`peekGrant`) → peek 단계 화면 경로만 남는다. 주소로 바로 들어가는 peek는 지도로 돌아간다. e2e의 `openPeek` 도우미는 이 실제 경로(지도 → 동그라미 → PIN)로 바꾼다. 나머지는 기존 부품의 작은 고침이다.

**Tech Stack:** TypeScript strict, Vite, Three.js, Vitest(커버리지), Playwright(chromium·webkit), Fastify.

**Spec:** `docs/design/2026-12-02-math-book-v1-design.md`(§6.3 전체 메뉴, §6.9 프로필·PIN), M6a T33 기록(`.superpowers/sdd/2026-12-02-math-book-v1/progress.md` 323–329행: "Parked: PEEK_NEEDS_PIN=true 경로 테스트·peekGrant 단위 테스트·재렌더 허가 소실(PIN 켜기 전 필수)"), M8.1 원장(`.superpowers/sdd/2026-12-11-math-book-m8-1-feedback/progress.md` 17·21·27행 미룬 Minor).

## Global Constraints

- 새 말풍선 문장 0개: `npx tsx scripts/voice-manifest.ts --out <파일>`의 키가 지금과 같다(문장 1104 + 낱말 54 = 1158, 운영 팩 papa 1158과 빠진 키 0).
- `content/math.json` 내용과 내용 버전(2026-12-11.1)은 바꾸지 않는다.
- 보상 효과(점수·별·축하 연출) 추가 금지.
- 사이트 값(IP·호스트·도메인·포트)은 코드·문서·커밋에 쓰지 않는다(키 이름만).
- 커버리지 80% 이상 유지(지금 99% 수준), `npm run verify` 통과.
- 브랜치 `feat/m9-finish`(T54–T56). T57은 별도 브랜치 `docs/design-sync`(아빠 확인 뒤 병합).
- 발열 제한: 작업 PC에서 무거운 작업은 한 번에 하나(전체 Playwright는 마지막 한 번), 온도 확인.

## Review Focus

1. **PIN 우회:** 새로고침, 주소 직접 입력, 다른 단계·다른 아이 주소, 단계를 떠난 뒤 뒤로 가기로 peek 단계가 PIN 없이 열리면 안 된다. 모두 지도로 돌아가야 한다.
2. **허가 잃음:** PIN을 맞혀 들어간 peek 단계가 같은 주소 다시 그리기(`main.ts` `go()`가 같은 hash면 `render()` 직접 호출 → `screen.unmount` → `step.ts` `clearPeek`)로 지도로 튕기면 안 된다.
3. **패드 닫기:** PIN 패드를 닫으면 지도에 그대로 남고, 다시 누르면 패드가 다시 뜬다. 잘못된 PIN은 단계에 들어가지 않는다.
4. **끝낸 단계 복습·열린 단계는 PIN 없음:** review·play·explain 경로는 지금처럼 PIN 없이 열린다.
5. **강조 규칙 변경의 파급:** 점 하나 강조가 접시 상자를 굵게 하지 않게 바꿀 때, 접시 단위 강조(`p{i}u`)는 지금처럼 상자를 굵게 한다.

---

### Task 54: 잠긴 단계 미리 하기에 부모 PIN 켜기

**Files:**
- Modify: `src/client/mapModel.ts`(`PEEK_NEEDS_PIN = true`, 주석), `src/client/screens/step.ts`(허가 지우는 시점), 필요하면 `src/client/main.ts`·`src/client/peekGrant.ts`
- Test: `tests/client/peekGrant.test.ts`(새), `tests/client/mapModel.test.ts`(105행 `toBe(false)` → true), `tests/e2e/helpers.ts`(`openPeek`), `tests/e2e/steps.spec.ts`(1406행 이후 T33 시험), `tests/e2e/groups.spec.ts`·`subtract.spec.ts`(`openPeek` 호출부, 각 9곳)

**Interfaces:**
- Consumes: `grantPeek(profileId, stepId)`, `hasPeek(profileId, stepId)`, `clearPeek()`(`src/client/peekGrant.ts`), `canEnterStep(state, mode, hasGrant, needsPin)`(`mapModel.ts`), `ctx.requireParent(): Promise<string | null>`, e2e `typePin(page, pin)`, `makeChild(api, pin = '1234')`.
- Produces: `openPeek(page, origin, id, step, vp, pin = '1234')` — 지도(`#/map/<id>` 형식은 `formatRoute`를 따른다)에서 `[data-step="<step>"]`를 누르고 PIN을 넣어 peek 단계에 들어간다. 반환·대기 조건은 지금과 같다(`[data-screen="step"][data-mode="peek"]` 보임, `__mb.state() !== null`).

- [ ] **Step 1: peekGrant 단위 시험(실패 먼저 확인 불필요 — 기존 코드의 계약 시험)**
  `tests/client/peekGrant.test.ts`: 처음엔 `hasPeek('a','s')` false / `grantPeek('a','s')` 뒤 true / 다른 단계·다른 아이는 false / 두 번째 `grantPeek`는 앞 허가를 대신한다 / `clearPeek()` 뒤 false. 시험끼리 섞이지 않게 `afterEach(clearPeek)`.
- [ ] **Step 2: 허가 잃음 재현 시험 작성 → 실패 확인**
  같은 주소 다시 그리기가 실제로 일어나는 경로를 `main.ts`(`go`의 `location.hash === h2` 분기, `render`의 `screen.unmount`), 인증 관문 재진입, 목소리 색인 도착을 읽고 찾는다. 찾은 경로마다 e2e 또는 단위 시험으로 "PIN으로 들어간 peek 단계가 그 일 뒤에도 peek로 남는다"를 쓴다. 실제로 일어나는 경로가 없으면 그 근거(호출부 목록)를 보고서에 적고 이 단계는 생략한다.
- [ ] **Step 3: 허가 수명 고침**
  규칙: 허가는 "PIN을 맞힌 그 단계 화면이 살아 있는 동안"만 유효하다. 같은 (profileId, stepId, peek) 화면을 다시 그릴 때는 유지하고, 다른 화면(지도·다른 단계·프로필·어른 화면)으로 가면 지운다. 구현 방법(예: unmount에서 바로 지우지 않고 다음 render가 다른 화면일 때 지움)은 구현자가 고른다. `peekGrant.ts` 주석의 "새로고침하거나 주소를 직접 치면 없다"는 그대로 지킨다.
- [ ] **Step 4: `PEEK_NEEDS_PIN = true`**, `mapModel.ts` 주석("완성 뒤 true로 …")을 "2026-12-11 켬(아빠 '1~3 진행해')"로 고치고 `mapModel.test.ts` 105행을 true로.
- [ ] **Step 5: e2e 도우미와 T33 시험 고침**
  `openPeek`를 지도 → 잠긴 동그라미 → `typePin` 경로로 바꾼다(PIN 기본 '1234', `makeChild`와 같음). `steps.spec.ts` T33 시험(1406행 이후)을 PIN 켠 동작으로 고친다. 그리고 다음 시험을 더한다(Review Focus 1·3·4):
  - 잠긴 동그라미 → PIN 패드가 뜬다 → 닫기 → 지도에 남음(단계 화면 0개) → 다시 누르면 패드가 다시 뜬다
  - 틀린 PIN → 단계에 들어가지 않는다
  - 맞는 PIN → `data-mode="peek"` 단계, 주소 끝이 `/peek`
  - peek 단계에서 새로고침 → 지도 / peek 주소 직접 입력(새 페이지) → 지도 / 지도로 갔다가 뒤로 가기 → 지도(또는 PIN 다시)
  - 같은 아이의 다른 잠긴 단계 peek 주소 → 지도
  - 끝낸 단계(review)·열린 단계(play)는 PIN 패드 없이 열린다
- [ ] **Step 6: 시험 실행**
  Run: `npm run verify` → exit 0. Run: `npx playwright test tests/e2e/steps.spec.ts tests/e2e/groups.spec.ts tests/e2e/subtract.spec.ts --project=chromium` → 모두 통과(전체 실행은 마지막 태스크 뒤 한 번).
- [ ] **Step 7: 커밋** `feat(m9): 잠긴 단계 미리 하기에 부모 PIN 켜기(PEEK_NEEDS_PIN)·허가 수명·시험`

### Task 55: M8.1에서 미룬 작은 항목 3개

**Files:**
- Modify: `src/client/view3d/views/pictureOverlay.ts`(155행 `id.startsWith(b.pieces)`), `src/client/choiceSpec.ts`(19–42행)
- Test: `tests/client/*`(해당 시험 파일), `tests/e2e/groups.spec.ts`

**Interfaces:**
- Consumes: 강조 id 규칙 — 점은 `p{i}u{j}`, 접시 상자는 `b.pieces === 'p{i}u'`. `choiceSpecFor(p, askStage)`.
- Produces: 바뀐 규칙 — 상자는 강조 id가 정확히 `p{i}u`일 때만 굵어진다(점 하나 강조는 점만 칠한다).

- [ ] **Step 1: 점 세기 때 접시 상자가 굵어지지 않게** — 실패 시험 먼저: 그림 겹침에서 `p0u1` 강조 시 상자 `p0u`는 active가 아니고, `p0u` 강조 시 상자는 active. 그다음 155행 규칙을 정확히 같음(또는 같은 뜻)으로 고친다. 접시 단위 강조를 쓰는 곳(`toEquation` 곱하기 흐름의 접시 강조 등)을 찾아 목록을 보고서에 적는다.
- [ ] **Step 2: `choiceSpecFor`의 닿지 않는 대체 분기** — op 'x'인데 `eachChoices`·`groupChoices`가 없는 경우는 스키마(`schema.ts`)와 생성기가 막는다. 대체 분기 `{ kind: 'equations', choices: p.eqChoices }`가 op 'x'에서 실행되지 않음을 확인하고, op 'x'와 그 밖을 나눠 분명히 쓴다(op 'x'에 두 배열이 없으면 오류를 던진다). 단위 시험 하나 추가.
- [ ] **Step 3: 센 접시 색(counted, 0xf4b183) e2e 픽셀 시험** — `groups.spec.ts`에서 뛰어 세기(4권 2단계)를 peek로 열고 접시 하나를 센 뒤 그 접시 자리 픽셀이 살구색에 가깝고(`rgbDist` 기준은 기존 픽셀 시험과 같은 방식), 다음 접시를 센 뒤에도 앞 접시가 살구색으로 남음을 확인. `pixelsAt`·`meanRgb`·`rgbDist` 도우미를 쓴다.
- [ ] **Step 4: 화면 증거** — 4권 5단계(그림을 식으로 ×) 점 세기 중, 접시 단위 강조 중 스크린숏 각 1장(가로 1280×800). 보고서에 경로.
- [ ] **Step 5: 시험** `npm run verify` exit 0, `npx playwright test tests/e2e/groups.spec.ts --project=chromium` 통과.
- [ ] **Step 6: 커밋** `fix(m9): 점 세기 때 접시 상자 그대로·곱하기 카드 분기 명시·센 접시 색 픽셀 시험`

### Task 56: 세로 화면에서 장면이 작은 문제 진단(고칠 수 있으면 고침)

**Files:**
- Read/Modify: `src/client/view3d/` 카메라 맞춤 코드(장면 경계 → 카메라 거리·시야 계산), 필요하면 `views/*`의 bounds
- Test: 해당 단위 시험, `tests/e2e/*` 스크린숏 비교

- [ ] **Step 1: 진단** — 세로(태블릿 세로 800×1280, 휴대폰 390×844)에서 1권 1단계, 3권 3단계, 4권 3·5단계의 무대가 화면 높이의 몇 %를 쓰는지 잰다(장면 경계를 화면 좌표로 투영). 무엇이 크기를 정하는지(가로 폭에 맞춤인지, 말풍선·카드 영역 때문인지) 코드 위치와 함께 보고서에 적는다.
- [ ] **Step 2: 판단** — 가로 폭 제약 때문이라 키울 수 없으면(블록이 잘림) 고치지 않고 근거·스크린숏을 보고서에 남긴다(판정은 통제자가 원장에 Ruling으로). 세로 여유가 있는데 쓰지 않는 것이라면 Step 3.
- [ ] **Step 3: 고침** — 세로일 때만 맞춤 규칙을 바꿔 무대가 더 크게 보이게 한다. 가로(1280×800, 1024×768)는 카메라 값이 바뀌지 않아야 한다(단위 시험으로 고정). 기존 e2e의 좌표·드래그 시험이 그대로 통과해야 한다.
- [ ] **Step 4: 화면 증거** — 위 4개 단계 × 세로 2 크기의 전·후 스크린숏, 가로 1장씩(변화 없음 확인).
- [ ] **Step 5: 시험** `npm run verify` exit 0, 관련 e2e 통과.
- [ ] **Step 6: 커밋** `fix(m9): 세로 화면 무대 크기(…)` 또는 고치지 않으면 커밋 없이 보고.

### Task 57: 설계 문서 동기화(T21 Step 7, 별도 브랜치)

**Files:**
- Modify: `docs/design/2026-12-02-math-book-v1-design.md`(§6·§8 상태), 필요하면 `docs/design/2026-12-10-math-book-b3-b4-design.md`

- [ ] **Step 1:** v1 계획 T21 Step 7이 적은 항목(§8 상태, Node 24, "개" 붙이기 문장 규칙, T2 레버 기본값 등)과 M4–M9에서 바뀐 사실(지도 단계 고르기·PIN, 목소리 팩 v7 1158, 3·4권 열림, 발열 제한 등)을 사실만 반영한다. 의도가 코드와 다른 곳(T33 검토의 "설계 문구 반대" 등)은 고치지 말고 표로 모아 보고서에 남긴다.
- [ ] **Step 2:** 문서 링크·코드 경로가 실제로 있는지 확인(`ls`/`grep`).
- [ ] **Step 3: 커밋(브랜치 `docs/design-sync`)** `docs: 설계 문서를 M9까지의 구현에 맞춤(T21 Step 7)` — main 병합은 아빠가 변경 요약을 보고 확인한 뒤.

## Evaluation Plan (KPI)

| 태스크 | KPI | 목표 | 확인 |
|---|---|---|---|
| T54 | PIN 없이 peek 단계가 열리는 경로 | 0개(Review Focus 1의 5경로 e2e) | e2e |
| T54 | PIN으로 들어간 peek가 같은 화면 다시 그리기 뒤 유지 | 100%(찾은 경로 모두) | e2e/단위 |
| T54 | peekGrant 단위 시험 | 5개 이상 통과 | vitest |
| T55 | 점 하나 강조 시 접시 상자 active | 0 | 단위 |
| T55 | 센 접시 살구색 유지 | 앞 접시 픽셀이 살구색 기준 안 | e2e 픽셀 |
| T56 | 가로 화면 카메라 값 변화 | 0 | 단위 |
| 전체 | `npm run verify` / 커버리지 | exit 0 / ≥ 80% | 명령 |
| 전체 | 전체 Playwright(chromium·webkit·insecure) | 실패 0 | 마지막 한 번 |
| 전체 | voice manifest 키 | 1158, 운영 팩 대비 빠진 키 0 | voice:check --strict |

## 반영

독립 검증(태스크별 검토 + 최종 검토, 단위 시험 + 실제 화면) 뒤 상시 승인으로 main 병합·push·스테이징 full·운영 promote. **PIN 켜기는 운영에서 아이가 잠긴 단계를 혼자 미리 할 수 없게 바뀌는 변화**라 반영 뒤 아빠 기기 확인을 요청한다. T57은 아빠 확인 뒤 병합.