# (2026-12-14) M9 완성 전 정리 · iPad 무음 모드 목소리 수정 · 아빠 결정 기록

## 요약
M9(잠긴 단계 미리 하기 PIN, M8.1 미룬 항목, 세로 화면 진단, 설계 문서 동기화)를 독립 검증한 뒤 운영에 반영했다(efd9147).
운영에서 "아빠 목소리를 고르면 아무 소리도 안 난다"는 보고가 들어와 원인을 찾았다. 원인은 iPad 무음 모드였다. 아빠 목소리를 내는 Web Audio를 'playback' 세션으로 재생하도록 고쳐 운영에 반영했다(fbd0d45). 무음 모드를 켠 채 iPad 실기도 통과했다.
마지막으로 아빠 실기 통과 3건과 결정 4건을 기록하고, 아빠가 만든 GPU Playwright 옵션을 커밋했다.

## 변경 사항

### M9 완성 전 정리 (T54–T57)
| 파일 | 변경 내용 |
|---|---|
| `src/client/mapModel.ts` | `PEEK_NEEDS_PIN = true`: 잠긴 단계를 미리 하려면 부모 PIN을 넣어야 한다 |
| `src/client/peekGrant.ts` | 미리 하기 허가 관리(`grantPeek`·`hasPeek`·`clearPeek`·`shouldKeepPeek`) |
| `src/client/screens/map.ts` | 허가는 지도가 살아 있을 때, 이동 직전에만 준다(`enter(route, before)`) |
| `src/client/main.ts` | 화면을 그리기 전에 다른 주소면 허가를 지운다 |
| 접시 상자(`boxActive`), `choiceSpecFor` | 점 세기 때 접시 상자를 그대로 두고, 곱하기 카드 배열이 없으면 오류를 던지게 해 분기를 명시했다(T55) |
| `tests/e2e/*` | 미리 하기 e2e를 지도 → 동그라미 → PIN 경로로 다시 썼고, 센 접시 색을 픽셀로 시험한다 |
| `docs/design/2026-12-02-math-book-v1-design.md`, `docs/design/2026-12-10-math-book-b3-b4-design.md` | T57: 상태·수치·경로를 M9 구현에 맞췄다(검토자가 사실 22개 대조) |
| `docs/records/verification/2026-12-11-m9.md` | M9 기기 점검표(→ 2026-12-14 통과) |

### iPad 무음 모드 목소리 수정
| 파일 | 변경 내용 |
|---|---|
| `src/client/clipPlayer.ts` | `preferPlaybackSession()` 추가. AudioContext를 만들기 전과 첫 터치 열기(`unlock`)에서 `navigator.audioSession.type = 'playback'`으로 지정한다(던지지 않음, API가 없으면 '없음') |
| `src/client/debug.ts`, `src/client/main.ts` | 확인용 화면에 "오디오 세션: <값>"을 보인다 |
| `tests/client/clipPlayer.test.ts`, `tests/e2e/voice.spec.ts` | 단위 시험 5개를 추가하고 e2e 기대값을 갱신했다 |
| `docs/design/2026-12-02-math-book-v1-design.md` | 무음 모드 대응을 한 줄로 적었다 |

### 기록·결정·기타
| 파일 | 변경 내용 |
|---|---|
| `docs/STATUS.md` | 운영 수정 단락, M9 점검 통과, 결정 4건, v7 검사 실패 청취 통과, 운영 판(fbd0d45) |
| `docs/records/verification/tasks.md` | 무음 모드 수정 검증 행(실기 통과 포함) |
| `docs/records/deploy-log.md` | 운영 promote fbd0d45 |
| `playwright.config.ts`, `docs/design/2026-12-11-playwright-gpu-rendering-guide.md` | `PW_GPU=1`이면 GPU(Vulkan)로 그린다(아빠 작성, 커밋만 함) |

## 결정 기록

### 아빠 목소리 무음: 원인을 먼저 확정하고 고침
- **상황**: 운영 iPad에서 "기기 음성은 나오는데 아빠 목소리는 아무 소리도 안 난다"는 보고가 들어왔다.
- **조사**:
  - 서버 `/api/voices` papa 1158개, 클립 200 audio/mp4, 파일 1158개 AAC LC 24kHz mono 정상 디코딩
  - 마지막으로 iPad에서 소리가 난 0d1c3af부터 efd9147까지 문장 재생 코드는 바뀌지 않았다
  - 아이 프로필은 `device`였지만, 저장 실패라면 기기 음성이 났을 것이라 원인에서 뺐다
- **선택지**:
  - (a) 무음 모드 확인을 아빠에게 다시 부탁한다. 그러나 앱 안에서 제어 센터가 열리지 않았다.
  - (b) 'playback' 세션으로 고친 판을 스테이징에 먼저 올려 비교한다.
- **결정**: (b). 기능이 없는 브라우저에서는 효과가 없을 뿐 해가 없다. 실제 브라우저에 API가 있는지는 미확인이라, 확인용 화면에 값을 보이게 했다.
- **결과**:
  - 아빠 확인 "아이패드 무음모드 때문이었어"
  - 무음 모드를 켠 채 iPad 실기 통과("1,2,3 passed")

### 아빠 결정 4건 (2026-12-14)
- 4권 "묶음" 낱말 5개를 K18 청취 승인에 넣는다("accept").
- 상시 승인을 설계 원칙으로 올린다. 독립 검증을 통과하면 실제 운영까지 반영한다("almost everytime, accept apply real production."). G-8·Cloudflare·데이터 삭제는 예외로 그대로 둔다.
- 세로 화면은 이번에는 가로만 쓴다("This time, use landscape only."). 세로 전용 배치와 카메라 회전은 하지 않는다.
- 177 NVIDIA 자동 업데이트는 끄지 않는다(Titan X를 쓰기 위해). GPU 작업 전에 `nvidia-smi`로 드라이버 어긋남을 확인한다.

## 문제 및 해결

### iPad 무음 모드에서 아빠 목소리 안 들림
- **증상**: "아빠 목소리"를 고르면 무음이고, "기기 음성"은 잘 나온다.
- **원인**: iPadOS 무음 모드는 Web Audio(기본 ambient 세션)만 끄고 speechSynthesis는 끄지 않는다. 오류 없이 무음으로 재생되어 기기 음성 폴백도 타지 않는다.
- **해결**: Audio Session API를 'playback'으로 지정했다(fbd0d45).
- **검증**:
  - ① 독립 검증자 `npm run test:cov` 1213 passed, lines 99.46 / branches 96.97
  - ② 실제 서버와 webkit에서 확인용 화면에 "오디오 세션" 줄이 보임(그 webkit에는 API가 없어 값은 '없음')
  - ③ 구현자 `npm run verify` 통과, voice.spec chromium·webkit 22 passed
  - ④ 아빠 iPad 실기 통과

### M9 T54 PIN 허가 수명
- **증상**: 처음 고친 판은 허가를 너무 일찍 주어서, 지도를 떠난 뒤에도 허가가 남을 수 있었다.
- **해결**: 허가는 지도가 살아 있을 때 이동 직전에만 준다. 다른 화면을 그리면 지운다.
- **검증**: 미리 하기 e2e chromium·webkit 6+6, 전체 playwright 210 passed

### 작업 중 걸린 것들
- **원격 셸**: 177의 기본 셸이 zsh라 복잡한 명령은 base64로 bash에 넘겼다. 스크립트 안의 ssh는 `-n`이 없으면 남은 스크립트 입력을 먹어 버렸다.
- **worktree**: `node_modules` 심볼릭 링크가 `deploy.sh`의 깨끗한 트리 검사에 걸렸다. 공용 `info/exclude`에 잠시 넣었다가 정리 뒤 지웠다.
- **기록 손실**: worktree를 강제로 지우면서 스테이징 배포 기록 한 줄(fbd0d45)을 잃었다. 운영 반영 기록은 남아 있다.
- **node 버전**: 177의 시스템 node는 v20이라 better-sqlite3가 죽는다. `~/.nvm`의 v24를 쓴다.

## 아키텍처

```mermaid
sequenceDiagram
    participant U as 아이(첫 터치)
    participant CP as ClipPlayer
    participant AS as navigator.audioSession
    participant AC as AudioContext
    U->>CP: unlock()
    CP->>AS: type = 'playback' (있으면)
    CP->>AC: new AudioContext() 앞에서도 한 번 더 지정
    AC-->>U: 클립 재생(무음 모드에서도 들림)
```

## Git 히스토리
| 커밋 | 메시지 |
|---|---|
| `e388a36` | docs(m9): 완성 전 정리 계획·K11·T29 통과·keepGoing 색 그대로 기록 |
| `241a0fa` | feat(m9): 잠긴 단계 미리 하기에 부모 PIN 켜기(PEEK_NEEDS_PIN)·peekGrant 단위 시험 |
| `1835314` | test(m9): 미리 하기 e2e를 PIN 경로로(openPeek 지도 경유, T33 시험 재작성·추가) |
| `f123beb` | fix(m9): PIN 허가는 지도를 떠날 때 남지 않게·시험 주석 |
| `1b9911f` | fix(m9): 점 세기 때 접시 상자 그대로·곱하기 카드 분기 명시·센 접시 색 픽셀 시험 |
| `466150f` | fix(m9): 최종 검토 반영 — 화면을 그리기 전 다른 화면이면 미리 하기 허가 지움·주석·시험 |
| `efd9147` | docs(m9): 검증 기록(T54–T56·최종)·기기 점검표·STATUS·계획 상태 |
| `fd2d8bf` | docs(m9): 운영 반영 기록(efd9147, 아빠 상시 승인)·STATUS |
| `5ce3ab5` | docs: 설계 문서를 M9까지의 구현에 맞춤(T21 Step 7) |
| `daf4ada` | docs: 설계 문서 동기화 검토 반영 |
| `f05f4f3` | docs(m9): 설계 문서 동기화 병합 기록·계획 완료 |
| `fbd0d45` | fix(audio): iPad 무음 모드에서도 목소리 클립이 들리게 Audio Session을 playback으로 지정 |
| `946ff85` | docs: iPad 무음 모드 목소리 수정 검증·운영 반영 기록(fbd0d45, 아빠 상시 승인) |
| `fab2c8a` | docs: 아빠 실기 통과(무음 모드 수정·M9 점검·v7 검사 실패 청취)·결정 기록(K18 묶음 낱말, 상시 승인 설계 원칙, 가로 화면만) |
| `50845a1` | chore(e2e): PW_GPU=1이면 Playwright가 GPU(Vulkan)로 그리게 하는 옵션·가이드(아빠 작성) |

## 현재 상태
- **운영·스테이징**: fbd0d45, 내용 2026-12-11.1, 아빠 목소리 papa 1158개
- **main**: 50845a1, GitHub push 완료

## 다음 할 일
- [ ] 엄마 목소리 팩(보류)
- [ ] 미룬 작은 문제 7개: 무음 모드 수정 3개(`debug.ts` 빈 줄, 초기값 '미적용' 시험, 모듈 상태 시험 누수 가능), T55 4개(f6dc8a 정규식 고정값, COUNTED_NEAR 45, 1180×820 스크린숏 한정, jsdom 연결 시험 없음)
- [ ] (선택) 잃은 스테이징 배포 기록 한 줄(fbd0d45) 다시 적기
