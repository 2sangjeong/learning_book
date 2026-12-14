# (2026-12-08) Cloudflare 주소 등록 자동화 — 미니 PC cf-host 스킬

## 요약
Cloudflare 대시보드에서 손으로 하던 공개 주소 등록(Access 앱 + 터널 공개 호스트 + DNS)을 미니 PC(ubuntu120) Claude Code의 `cf-host` 스킬로 자동화했다. 스크립트를 만들어 가짜 API 테스트와 두 차례 독립 검증(1차 FAIL → 수정 → PASS)을 거쳐 전달했다. 아빠가 미니 PC에 설치한 뒤 실제 API로 조회·미리보기를 확인했다. 이때 `list` 의 Access 표시 버그가 나왔고, 미니 PC Claude가 고친 것을 이 세션에서 다시 검증했다. 실제 등록·삭제(`--apply`)는 아직 한 번도 하지 않았다.

> 사이트 값(도메인, LAN IP)은 적지 않고 `<zone>`, `HOME_SERVER_LAN_IP` 로 쓴다. 서브도메인 이름만 남긴다.

## 진행 흐름
1. **질문:** "매번 domain 등록이 귀찮은데 muse나 aside로 자동화할 수 있어?"
   - 답: aside(`/btw`)는 곁가지 질문에 답만 하는 명령이고, muse는 다른 에이전트 실행 환경이라 자동화 도구가 아니다.
   - 대안으로 와일드카드 설정과 API 스크립트 두 가지를 제시했다.
2. **아빠 선택:** 스크립트로 자동 등록. 그다음 "미니 PC의 Claude Code가 직접, 스킬로 등록" 방식을 정했다.
3. **미니 PC 조사(읽기만):**
   - Claude Code와 `~/.claude/skills` 가 이미 있다.
   - cloudflared는 Docker `npm-cloudflared-1`(네트워크 `npm_default`)로 돌고, 토큰 방식이라 대시보드에서 관리하는 터널이다.
   - 미니 PC에서 Cloudflare API에 접속된다. 서비스는 20여 개다.
4. **구현:** 스크립트와 SKILL.md를 만들고 가짜 API 테스트 21개를 통과했다.
5. **독립 검증 1차 FAIL:** 정책 섞어 보내기, 404 원본을 공개로 못 봄, 여러 주소를 보호하는 앱 삭제 등의 지적이 나왔다.
6. **수정 → 테스트 31개 → 재검증 PASS:** 권고된 `verify` 종료 코드와 신호 중단 기록도 반영했다.
7. **전달:** 177 file_bridge `Private/cf-host-SKILL.md`.
8. **아빠 설치 후 실제 확인:**
   - 해시가 맞았고, 실제 API로 `list` 가 성공했다.
   - `add` 미리보기에서 템플릿 정책 `home-google`(공용)이 연결되는 것을 확인했다.
   - `list` 와 `verify` 가 4곳에서 어긋나는 버그를 찾았다.
9. **미니 PC Claude에게 수정 프롬프트 전달:** `Private/cf-host-fix-prompt.md` 와 `cf-host-test.mjs`.
10. **미니 PC Claude 수정 보고 → 이 세션에서 재검증:** 테스트 38/38 통과, 14곳 모두 `list` 와 `verify` 가 맞았다.

## 변경 사항

### 미니 PC 스킬 (저장소 밖)
| 파일 | 변경 내용 |
|---|---|
| `~/.claude/skills/cf-host/SKILL.md` (ubuntu120) | 스킬 본문을 담았다: 설치 절차(해시 확인 후 설치), 토큰 권한 4개, 요청 처리 순서(list → 미리보기 → 승인 → --apply → 보고), 금지 사항, 되돌리기, 미확인 항목. 부록에 스크립트 원문과 sha256(현재 `8318fd42…5556`)이 있다 |
| `~/.claude/skills/cf-host/cf-host.sh` | bash + curl + jq 스크립트. 명령은 `list`, `add`, `remove`, `verify`, `restore-ingress` 다. 기본은 미리보기이고, `--apply` 를 붙일 때만 바꾼다 |
| `~/.claude/skills/cf-host/test.mjs` | 가짜 Cloudflare API와 테스트 38개 |
| `~/.config/cf-host/env` | 권한 600. 토큰과 도메인은 아빠가 넣었다. `CF_ACCESS_TEMPLATE`, `CF_ORIGIN_HOST` 는 비어 있었다(마지막 확인 기준) |
| `~/.claude/skill-backups/cf-host.bak-202612080702` | 미니 PC Claude가 수정 전에 만든 백업 |

### 177 file_bridge `Private/`
| 파일 | 내용 |
|---|---|
| `cf-host-SKILL.md` | 처음 전달한 스킬(sha256 `009fd296…c80b` 판) |
| `cf-host-fix-prompt.md` | 미니 PC Claude에게 준 `list` 버그 수정 프롬프트 |
| `cf-host-test.mjs` | 테스트 31개(수정 전 기준) |

### 메모리
| 파일 | 내용 |
|---|---|
| `memory/cf-host-skill.md`, `MEMORY.md` | Cloudflare 주소 등록은 cf-host 스킬로 한다는 결정, 설치와 토큰은 아빠 몫 |

learning_book 저장소의 코드와 문서는 바꾸지 않았다(커밋 없음).

## 결정 기록

### 자동화 방식: 와일드카드 대신 API 스크립트
- **상황:** 새 서브도메인마다 대시보드에서 Access, 터널, DNS를 손으로 등록해야 했다.
- **선택지:**
  - 와일드카드: 처음 한 번만 설정하고, 이후에는 프록시만 고친다.
  - API 스크립트: 주소마다 자동으로 등록한다.
- **결정:** 아빠가 스크립트 방식을 골랐다. 실행 주체는 미니 PC의 Claude Code로 정했다. 터널과 서비스가 그 PC에 있어 포트를 바로 확인할 수 있고, 다른 프로젝트에도 쓸 수 있기 때문이다.

### 승인 방식
- 미리보기가 기본이다. 아빠가 대화에서 승인해야 `--apply` 한다.
- 실행 기록(`~/.local/state/cf-host/log.md`)을 남기고, 터널 설정은 바꾸기 전에 백업한다.
- learning_book 문서의 "Cloudflare 설정은 아빠만" 문구는 아직 고치지 않았다.

### 안전 순서와 확인
- 만들 때는 Access → 터널 → DNS, 지울 때는 DNS → 터널 → Access 순서다. 로그인 없이 열리는 순간을 없애기 위해서다.
- 적용 뒤 로그인 없이 접속했을 때 결과로 판정한다.
  - `*.cloudflareaccess.com/cdn-cgi/access/` 로 넘어가면 OK.
  - 원본 서버가 응답하면(2xx, 다른 3xx, 404, 500 등) 공개로 보고, 방금 만든 DNS를 지운다(종료 코드 3).
  - 401·403은 미확인(종료 코드 4)이다.

### 정책 연결 방식
- 템플릿 앱의 **공용(reusable) 정책만** id로 연결한다. 앱 전용 정책이 있으면 멈춘다.
- 이유: API가 공용 정책과 앱 전용 정책을 섞어 받지 않는다(openapi에 "mutually exclusive"라고 되어 있음). 내용을 복사하면 승인·MFA 설정이 빠질 수 있다.

### 토큰 처리
- 토큰은 curl에 표준입력 설정(`-K -`)으로 넘기고, 요청 본문은 임시 파일로 보낸다. 그래서 `ps` 에 드러나지 않는다.
- `set +x` 로 `bash -x` 실행 때도 찍히지 않게 했다.
- Claude는 토큰을 보지 않는다. 토큰 입력은 Claude Code 밖의 터미널에서 한다.
- 테스트용 API 주소 바꾸기는 `CF_HOST_TEST=1` 일 때만 된다.

### 스킬 배포 형태
- 아빠 요청대로 md 파일 하나로 만들었다. 스크립트는 부록에 넣었다.
- 설치할 때 임시 파일로 꺼내고, sha256이 맞을 때만 `install -m 700` 한다.

## 문제 및 해결

### 독립 검증 1차 FAIL (구현자와 다른 서브에이전트)
- **High 1. 정책 섞어 보내기:** 공용 정책과 앱 전용 정책을 한 요청에 섞어 보냈다. → 공용 정책만 id로 연결하게 바꿨다.
- **High 2. 공개 상태 판정 누락:** 원본이 404나 500을 주면 공개 상태인데 "미확인"으로 넘어갔다. Location에 `cloudflareaccess.com` 글자만 들어가도 OK로 봤다. → Location 형태를 엄격히 보고, 원본 응답은 모두 공개로 판정하게 했다.
- **High 3. 여러 주소를 보호하는 앱 삭제:** `remove` 가 그런 앱도 지웠다. → 그런 앱은 남긴다.
- **그 밖:**
  - `list` 가 와일드카드 앱이나 domain 없는 앱이 있으면 죽었다.
  - 경로만 보호하는 앱을 "있음"으로 표시했다.
  - 실패 경로에 기록을 남기지 않았다(→ `trap EXIT` 로 `중단` 기록).
  - `bash -x` 로 돌리면 토큰이 찍혔다.
  - 이메일이 `ps` 에 보였다.
  - 템플릿 보호를 우회할 수 있었다.
  - 포트 범위를 검사하지 않았다.
  - 설치할 때 해시가 틀려도 파일이 남았다.
  - 설정 파일을 덮어쓸 수 있었다.
- **검증:**
  - 테스트 31/31 통과. SKILL.md 설치 절차로 꺼낸 스크립트로 돌렸다.
  - 재검증 PASS: 추가 공격 케이스 33개.
  - 이후 `verify` 종료 코드(0/3/4/5)와 신호 중단 기록을 추가로 고쳤다.

### 작업 중 실수
- **증상:** 스크립트를 고칠 때 JS `String.replace` 의 치환 문자열 안에 있던 `$'` 가 특수 패턴으로 확장되어 파일 내용이 중복됐다.
- **해결:** 첫 번째 `main "$@"` 뒤를 잘라 복구했다. 이후 수정은 함수 치환이나 문자열 분할 방식으로 했다.

### 실제 환경에서 나온 `list` 버그
- **증상:** `list` 가 poster, pogolife, npm, ledger를 `Access:없음 ⚠` 로 표시했다. 그런데 `verify` 결과는 넷 다 OK였다.
- **원인(미니 PC Claude가 읽기 전용 API로 확인):**
  - ledger는 home 앱에 묶여 있다.
  - poster, pogolife, npm은 `private-services` 앱(대표 주소 noco)에 묶여 있다.
  - 스크립트는 앱의 `.domain` 만 보고, `self_hosted_domains` 와 `destinations` 는 보지 않았다.
- **해결(미니 PC Claude):**
  - 주소를 모으는 함수 `JQ_HOSTS` 와 `app_cover_name` 을 추가했다.
  - `add` 는 이미 보호된 주소면 Access 단계를 건너뛰고, `remove` 는 다른 앱이 보호하는 주소면 앱을 남긴다.
- **검증(이 세션, 120 PC에서 읽기만):**
  - 해시 두 곳이 설치본과 같다. 설치 절차를 재현하면 같은 파일이 나온다.
  - 테스트 38/38 통과. 수정 전 스크립트는 32/38로, 새 테스트가 버그를 잡는다.
  - `list` 와 `verify` 가 14곳 모두 맞는다(보호 7, 공개 7).
  - 쓰기 흔적이 없다.

## 아키텍처

```mermaid
sequenceDiagram
    participant U as 아빠
    participant C as 미니 PC Claude Code
    participant S as cf-host.sh
    participant CF as Cloudflare API
    U->>C: "<이름> 도메인 등록해줘"
    C->>S: list / add <이름> <서비스> (미리보기)
    S->>CF: GET apps·policies·tunnel config·dns
    C-->>U: 계획 보여 줌
    U->>C: 승인
    C->>S: add ... --apply
    S->>CF: POST access/apps (공용 정책 id 연결)
    S->>CF: PUT tunnel configurations (백업 후, 규칙 맨 앞 추가)
    S->>CF: POST dns_records (CNAME, proxied)
    S->>S: verify — Access 로그인으로 넘어가는지
    S-->>C: 결과 + log.md 기록
    C-->>U: 확인/미확인 보고
```

## 확인 / 추정 / 미확인
- **확인:**
  - 설치와 해시가 맞다.
  - 실제 API로 `list` 와 `add` 미리보기가 동작한다.
  - 템플릿 정책 `home-google` 은 공용 정책이다.
  - 테스트 38/38 통과.
  - `list` 와 `verify` 가 14곳 모두 맞는다.
  - Cloudflare 설정을 바꾼 적이 없다.
- **추정:** draw, calcmhn, stamps, game, crypto, npoint, survey는 Cloudflare 로그인 없이 열린다. 각 서비스에 자체 로그인이 있는지는 보지 않았다.
- **미확인:**
  - 실제 `add --apply` 와 `remove --apply`. 특히 실제 API가 Access 앱 생성을 받아들이는지.
  - Nginx Proxy Manager를 거치는 서비스 등록. 스크립트 범위 밖이다.

## Git 히스토리
이번 세션에서 learning_book 저장소에 만든 커밋은 없다.

## 다음 할 일
- [ ] `~/.config/cf-host/env` 에 `CF_ACCESS_TEMPLATE=math-staging`, `CF_ORIGIN_HOST=HOME_SERVER_LAN_IP값` 넣기(아빠)
- [ ] 버려도 되는 이름(예: `cfhost-selftest`)으로 `add` → `verify` → `remove` 실제 왕복 시험(아빠 승인)
- [ ] 공개 상태 주소(특히 crypto, npoint)가 의도된 것인지 확인(아빠)
- [ ] 실사용이 확인되면 learning_book 문서(설계, 계획, `STATUS.md`)의 "Cloudflare 설정은 아빠만" 문구를 "cf-host 스킬 + 아빠 승인"으로 고치기(T21 운영 주소 등록에 쓰기)
- [ ] (선택) 작은 문제 정리: 템플릿 앱을 대표 주소로만 찾음, 대표 주소 대문자 비교, `SKILL.md` 권한 664 → 600
