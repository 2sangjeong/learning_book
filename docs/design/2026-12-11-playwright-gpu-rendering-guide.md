# Playwright e2e를 하드웨어 GPU로 렌더링하기 (방안 B 실행 가이드)

날짜: 2026-12-11 · 대상: `playwright.config.ts`의 chromium/insecure 프로젝트

## 1. 배경

### 1.1 왜 지금 CPU로 그리고 있나

Chrome은 다중 프로세스 구조다. 브라우저 메인 프로세스 아래로 역할별 자식이 달린다:

| `--type` | 역할 |
|---|---|
| `gpu-process` | 렌더링 합성(compositing)·래스터라이즈 담당 |
| `renderer` | 탭별 페이지 실행(JS, DOM, 레이아웃) |
| `utility` | 네트워크·오디오 등 백그라운드 서비스 |
| `zygote` | 프로세스 스폰 |

`gpu-process`는 GPU 연산을 **SwiftShader(CPU로 구현한 소프트웨어 GL)** 로 하도록 강제되면 코어 몇 개를 계속 태운다. 이 프로젝트에서 `npx playwright test`를 돌리면 `--type=gpu-process`가 CPU 400%대를 기록하는 게 바로 이 때문이다.

### 1.2 누가 강제했나 — 프로젝트 설정이다 (Playwright 기본값이 아니다)

Playwright 1.65의 기본 인자에는 `--enable-unsafe-swiftshader`만 들어 있고 **`--use-angle=swiftshader`는 없다** (`playwright-core/lib/coreBundle.js`의 `chromiumSwitches` 확인함). 스윕셰이더를 강제하는 3종 세트는 `playwright.config.ts`가 직접 넣고 있다:

```ts
launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
```

chromium 프로젝트와 insecure 프로젝트, **두 군데**다. 즉 되돌리는 것도 설정 한 줄씩의 문제다.

각 플래그 의미:

- `--use-angle=swiftshader` — ANGLE(Chrome의 GL 추상화 계층) 백엔드를 CPU 소프트웨어 렌더링으로 고정
- `--enable-unsafe-swiftshader` — Chrome 137 이후 소프트웨어 GL은 이 플래그가 있어야 동작 (Playwright 기본값에도 포함됨)
- `--ignore-gpu-blocklist` — GPU 차단 목록 무시 (하드웨어 전환 후에도 유지하면 좋음)

### 1.3 이 머신의 현재 상태 (2026-12-11 확인)

- GPU: NVIDIA TITAN X(Pascal) 2장 + Intel HD 630. `nvidia-smi` 정상 인식, **utilization 0% — 완전히 놀고 있음**
- `/dev/dri/renderD128~130` 존재, 드라이버 로드됨
- CPU 8코어 — 테스트 하나가 그 절반을 점유 중
- `workers: 1`, `fullyParallel: false` — 브라우저는 한 번에 하나만 뜸 (GPU 전환 시 경합 위험 낮음)
- `toHaveScreenshot`/스냅샷 비교 테스트 없음 (grep 0건) — 렌더러를 바꿔도 재현성 부담이 작음

## 2. 목표 / 비목표

- **목표**: 렌더링 부담을 GPU로 옮겨 테스트 중 CPU 점유를 낮춘다. 원상복구를 쉽게 유지한다.
- **비목표**: 테스트 기능을 바꾸지 않는다. 스냅샷(시각 비교) 테스트 도입을 전제로 하지 않는다.

## 3. 사전 확인 (해야 하는 이유: Vulkan 백엔드가 서는지 먼저 판정)

TITAN X는 Pascal 세대다. NVIDIA 5xx 드라이버는 580 분기까지 Pascal을 지원하고 Vulkan 1.1을 노출하므로 대부분 그대로 되지만, 확인은 필요하다.

```bash
# 드라이버 세대 확인 (5xx면 통과 기대)
nvidia-smi --query-gpu=driver_version --format=csv

# Vulkan 노출 확인 (vulkan-tools 없으면: sudo apt install vulkan-tools)
vulkaninfo --summary | grep -A2 "GP102"
# → "apiVersion = 1.x" 가 보이면 ANGLE Vulkan 백엔드 사용 가능
```

`vulkaninfo`가 아예 없거나 실패하면 5.2절의 EGL 대체안으로 간다.

## 4. 방법 — 설정 변경

### 4.1 권장안: Vulkan 백엔드 + 환경변수 안전장치

렌더 인자를 상수로 빼고, `PW_GPU=1`일 때만 하드웨어 경로를 쓴다.
(CI·GPU 없는 PC에서는 아무 설정 없이 기존처럼 swiftshader로 돈다.)

`playwright.config.ts` 상단(상수 블록 근처)에 추가:

```ts
// e2e 렌더링 경로: PW_GPU=1이면 GPU(Vulkan), 아니면 CPU(SwiftShader) 그대로.
// 배경과 검증 절차: docs/design/2026-12-11-playwright-gpu-rendering-guide.md
const RENDER_ARGS = process.env.PW_GPU === '1'
  ? ['--use-angle=vulkan', '--enable-gpu-rasterization', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
```

그리고 기존 두 군데를 교체:

```diff
-        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
+        launchOptions: { args: RENDER_ARGS },
```

(insecure 프로젝트의 같은 줄도 동일하게 교체. 총 2곳.)

추가한 플래그 설명:

- `--use-angle=vulkan` — ANGLE을 NVIDIA Vulkan으로. X 세션 없이도 동작(renderD 노드 직접 사용)
- `--enable-gpu-rasterization` — 페이지 라스터까지 GPU로. 이게 없으면 합성만 GPU로 가고 텍스트 라스터는 CPU에 남아 체감이 작을 수 있음
- `--ignore-gpu-blocklist` — 유지

### 4.2 대체안: EGL (Vulkan이 안 될 때)

```ts
? ['--use-gl=angle', '--use-angle=egl', '--ignore-gpu-blocklist']
```

주의: EGL 경로는 디스플레이(X)나 GBM 의존성이 커서 NVIDIA + headless에서 취약한 편이다. 4.1이 실패할 때만 시도한다.

### 4.3 간단 실험안: 그냥 빼보기

3종 세트를 빈 배열로 바꾸고 Playwright/Chromium의 자동 탐지에 맡기는 방법. 결과 예측이 어려우므로(역시 swiftshader로 떨어질 수 있음) 가이드의 본문 방법은 4.1을 쓴다.

## 5. 검증 (변경이 실제로 적용됐는지 확인하는 순서)

### 5.1 베이스라인 저장 (변경 전, 한 번만)

```bash
cd ~/work/ddalggak/learning_book
time PW_SKIP_WEBKIT=1 npx playwright test 2>&1 | tail -5   # 총 소요시간 기록
```

### 5.2 GPU로 실행 + 3중 확인

터미널 A — 테스트 실행:

```bash
PW_GPU=1 PW_SKIP_WEBKIT=1 npx playwright test
```

터미널 B — 실행 중에:

```bash
# ① gpu-process 인자에 swiftshader 대신 vulkan이 붙었는가
ps aux | grep -- '--type=gpu-process' | grep -v grep

# ② GPU가 실제로 일하는가 (테스트 중 util이 0이 아니어야 함)
nvidia-smi dmon -s u -c 20
```

③ 페이지 관점 확인 (필요 시) — 임시 스펙 하나 추가해서 렌더러 문자열을 본다:

```ts
import { test } from '@playwright/test';

test('gpu 렌더러 확인', async ({ page }) => {
  await page.goto('/');
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'no webgl';
  });
  console.log({ renderer });
  // 기대: "ANGLE (NVIDIA, NVIDIA GeForce GTX TITAN X ... Vulkan ...)"
  // 실패: "SwiftShader" 가 보이면 4.1 적용이 안 된 것
});
```

### 5.3 안정성 확인

```bash
# 같은 명령을 2~3회 반복 실행해 재현/flake 여부 확인
PW_GPU=1 PW_SKIP_WEBKIT=1 npx playwright test
PW_GPU=1 PW_SKIP_WEBKIT=1 npx playwright test
```

통과 시간도 5.1 베이스라인과 비교해서 기록한다.

## 6. 트러블슈팅

| 증상 | 원인 | 조치 |
|---|---|---|
| ①②③ 모두 여전히 SwiftShader | Vulkan 초기화 실패 시 Chrome이 조용히 폴백 | `vulkaninfo` 결과 확인 → 안 되면 4.2 EGL, 그것도 안 되면 접고 swiftshader 유지 |
| 테스트 중 `browser closed` / `Target crashed` 간헐 | GPU 드라이버 크래시·리셋 | 다른 GPU 사용자(학습 등)와 경합 아닌지 확인. 재발하면 되돌리기(7절) |
| 스크린샷·화면이 검은색/깨짐 | GPU 라스터 버그 | `--enable-gpu-rasterization`만 빼보고(합성만 GPU) 재시도 |
| 체감 이득이 거의 없음 | 이 앱의 페이지가 DOM 위주라 원래 GPU 작업량이 적음 | swiftshader 자체가 낭비인 경우는 드물지만, 그렇다면 비용(불안정 리스크)이 없는 현상 유지가 답 |

## 7. 되돌리기

```bash
git checkout -- playwright.config.ts
```

설정 두 줄짜리 변경이라 되돌림 비용이 거의 없다. `PW_GPU` 게이트를 유지한 방식(4.1)이라면 기본 실행이 원래 동작(swiftshader)과 동일하므로, 커밋해도 CI·타 기기에는 영향이 없다.

## 8. 완료 기준 (체크포인트)

1. [ ] 5.1 베이스라인 시간 기록
2. [ ] `ps`에서 `--type=gpu-process` 인자에 `--use-angle=vulkan` 확인
3. [ ] `nvidia-smi dmon`에서 테스트 중 util > 0 확인
4. [ ] (선택) 페이지 `UNMASKED_RENDERER_WEBGL`이 ANGLE Vulkan 확인
5. [ ] 테스트 전체 통과 × 2회 연속, flake 없음
6. [ ] 총 소요시간이 베이스라인 대비 악화되지 않음
7. [ ] `PW_GPU` 없이 실행하면 기존과 동일(swiftshader)하게 동작 — 안전장치 검증
