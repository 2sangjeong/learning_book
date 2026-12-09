# 인터랙션 수학 교과서

아이가 태블릿에서 손으로 만지며 푸는 수학 교과서 웹앱이다. 한 번에 한 단계씩, 규칙에서 나온 문제를 풀고, 원리를 이해했다고 어른이 확인해 주면 다음 단계가 열린다. 서버 하나(Node, SQLite)가 화면과 기록을 모두 맡으며, 외부 서비스에 의존하지 않는다.

설계는 `docs/` 아래 문서가, 구현 계획과 평가 기준은 `docs/superpowers/plans/`가 정본이다.

## 다른 가정에서 설치하기

저장소 전체를 받을 필요 없이 아래 세 가지만 있으면 된다. 서버에는 Docker만 있으면 된다.

1. 릴리스 묶음 `mathbook-<sha>.tar.gz`(`deploy/pack.sh`가 만든다)를 풀어 둔 폴더
2. `deploy/compose.yaml`
3. (선택) 아이 프로필을 미리 넣을 파일: `config/profiles.example.json`을 복사해 고친다. 없으면 앱 첫 화면에서 부모 PIN을 정하고 아이를 추가하면 된다.

```sh
mkdir -p releases/<sha> data
tar -xzf mathbook-<sha>.tar.gz -C releases/<sha>
cp <고친 프로필 파일> data/profiles.json   # 선택

RELEASE=<sha> RELEASE_DIR=$PWD/releases/<sha> DATA_DIR=$PWD/data \
PORT=8080 STAGE=prod \
  docker compose -f deploy/compose.yaml up -d
```

- `PORT`: 태블릿이 접속할 호스트 포트
- `DATA_DIR`: 진행 기록(SQLite)이 쌓이는 폴더. 컨테이너 사용자(1000)가 쓸 수 있어야 한다.
- `APP_VERSION`(compose가 `RELEASE`로 채운다): `/api/health`가 알려 주는 버전
- `STAGE`: `staging` 또는 `prod`
- `PROFILES_SEED_FILE`: 프로필 파일을 미리 넣을 때만(컨테이너 안 경로. 위 예시는 `DATA_DIR`에 둔 파일). 시작할 때 이름·아이콘을 갱신한다. `deploy/compose.yaml`이 그대로 컨테이너에 넘겨 주며, 비워 두면 쓰지 않는다.
- 내용 파일을 바꾸려면 `CONTENT_FILE`(컨테이너 안 경로, 기본 `/app/content/math.json`)을 지정한다.

한 번 띄운 뒤에는 `/api/health`가 `{"version":"<sha>"}`를 돌려주는지 확인한다. 외부 접속(터널·접근 제어)은 각 가정의 네트워크에 맞게 따로 정한다. 이 저장소에는 가정별 주소·포트·이름을 두지 않는다(`config/site.example.env`는 빈 양식이다).

## 개발과 검사

```sh
npm ci
npm run verify      # 단위시험+커버리지, 빈 시험 검사, 가정별 값 검사, 빌드, 크기, 내용 검사
npm run content:check   # 내용 JSON 스키마·의미 검사 + K5(단계당 10,000문제) + quick 내용 재생성
```

`verify`가 exit 0이어야 반영 후보가 된다. Node 24가 필요하다.

## 우리 집 반영 흐름

```
스테이징 배포 → 아빠 태블릿 확인 → (승인) → 운영 반영 → 문제 시 되돌리기
```

1. `deploy/deploy.sh [--content slice|quick|full]`: 깨끗한 트리에서 묶음을 만들어 스테이징에 올린다. health의 버전이 sha와 같아지지 않으면 이전 버전으로 자동 복귀하고(같은 sha 재배포가 실패하면 같은 릴리스를 다시 띄워 health까지 확인한다. 그것도 실패하면 exit 3), 이번에 올렸다가 실패한 릴리스 폴더는 지운다(cur/prev가 가리키는 폴더, 복귀까지 실패한 경우는 남긴다). `--dry-run`은 묶음 만들기와 원격 변경 없이 명령만 보여 준다. 묶음을 만들 때 `content/math.json`이 없으면 멈춘다. 결과는 `docs/records/deploy-log.md`에 남는다.
2. 아빠가 태블릿으로 스테이징을 확인한다.
3. 아빠가 승인하면 `deploy/promote.sh --sha <sha> --approved-by <라벨> [--kind code|content]`로 운영에 올린다. `--dry-run`을 붙이면 실행할 명령만 보여 준다. sha가 스테이징에서 확인한 릴리스와 다르면(exit 3), 또는 스테이징 `/api/health`의 version이 그 sha가 아니면(exit 4) 올리지 않고, 인자가 빠지면(exit 2) 아무것도 하지 않는다. 다시 띄운 뒤에도 실패한 경우의 대처는 아래 "실패 종료 코드" 참고. 운영 health가 실패하면 이전 운영 버전으로 자동 복귀하고 exit 1로 끝난다(복귀한 버전이 정상). 복귀(재기동)까지 health 확인에 실패하면 exit 5: 운영이 내려가 있을 수 있다.
4. 문제가 생기면 `deploy/rollback.sh staging`, 운영은 `deploy/rollback.sh prod --approved-by <라벨>`로 한 단계 전 릴리스로 돌아간다(`--dry-run` 지원). 운영은 승인자 라벨이 없으면 아무것도 바꾸지 않고 멈추고(exit 1), 기록은 promote.sh와 같은 승인자 표에 `종류=rollback`으로 남는다(라벨에 실명은 쓰지 않는다). 다시 실행하면 원래대로 돌아온다. 되돌릴 릴리스에 지금 쓰는 내용 파일(`content/math.quick.json` 등)이 없으면 시작 전에 멈춘다. 되돌리기 health가 실패하면 원래 버전을 다시 띄워 확인하고(정상이면 exit 1), 그것도 실패하거나 다시 띄울 버전이 없으면 exit 3이다.

**실패 종료 코드(deploy.sh·promote.sh·rollback.sh 공통 뜻):** exit 1 = 실패했지만 이전 버전으로 돌아가 정상이다(deploy-log에 `실패→복귀` 등). 복귀까지 실패하면 대상이 내려가 있을 수 있다(deploy.sh·rollback.sh는 exit 3, promote.sh는 exit 3이 이미 "sha 불일치"라서 exit 5. deploy-log에 `복귀 실패`/`재기동 실패`). 이때는 ① 대상의 `/api/health`를 확인하고 ② 정상이 아니면 `deploy/rollback.sh <대상>`(운영은 `--approved-by <라벨>`)이나 `deploy/deploy.sh`를 다시 실행하고 ③ 그래도 안 되면 부모에게 알린다. 남은 릴리스 폴더(복귀 실패 시 지우지 않음)는 상태 파일의 cur/prev가 가리킨다.

운영을 처음 띄울 때는 아빠의 승인(G-5)이 먼저 필요하다.

## 목소리 팩 (부모 목소리, M4)

앱은 기본으로 기기 음성(`device`)으로 말한다. 부모 목소리 팩이 설치되어 있으면 아이가 PIN 없이 목소리를 `off` · `device` · 팩 id 중에서 고른다(`PUT /api/profiles/:id/voice`). 팩을 지운 경우 그 팩을 가리키던 설정은 클라이언트가 `device`로 다룬다.

**원본 녹음, 생성한 소리 파일, 팩은 저장소·`dist/`·릴리스 묶음·커밋에 넣지 않는다.** 미니 PC의 `$REMOTE_DIR/voices-staging`, `voices-prod`와 중계 PC의 `~/voice-lab`에만 둔다. `npm run check:site`는 git 추적 파일과 `dist/`의 음성 파일(`.m4a .wav .webm .mp3 .ogg .opus`)을 막고, `deploy/pack.sh`는 묶음에 음성 파일이 있으면 멈춘다. 소리 응답은 `Cache-Control: private`이다.

### 팩 형식

`<id>/` 폴더 하나가 팩 하나다.

```
<id>/manifest.json   { "id": "<id>", "label": "아빠 목소리", "model": "(선택)", "createdAt": "(선택)", "clips": { "<speechKey>": "<file>" } }
<id>/<16자리 hex>.m4a   파일 바이트 sha256의 앞 16자리(내용이 같으면 이름도 같다). AAC 32kbps mono
```

- `id`: `/^[a-z0-9-]{1,32}$/`, 폴더 이름과 같아야 한다. `off`, `device`는 쓸 수 없다. 실명 대신 역할 이름(예: `dad`)을 쓴다.
- `label`: 1~20자. `clips`의 키는 `npm run voice:manifest`가 만드는 문장 목록의 `key`(speechKey), 값은 폴더 안에 실제로 있는 파일 이름이다.
- 서버는 시작할 때 한 번 읽는다. 형식이 틀린 팩은 로그를 남기고 건너뛰며(서버는 뜬다), 팩을 바꾸면 컨테이너를 다시 띄운다(`voice.sh`가 한다). 점(`.`)으로 시작하는 폴더는 읽지 않는다.
- 서버 경로: `GET /api/voices`, `GET /api/voices/:id/index`, `GET /api/voices/:id/clips/:file`. 환경변수 `VOICES_DIR`(기본 `/voices`).

### 검사하고 올리는 법

```
npm run voice:check -- --pack <팩 폴더> [--content content/math.json] [--strict]   # 형식 검사(틀리면 exit 1), 빠진 키 개수·키 출력. --strict면 빠진 키가 있어도 exit 1
deploy/voice.sh push <팩 폴더> [--dry-run]                       # 형식 검사 → rsync → 스테이징 재시작 → /api/voices 확인 → deploy-log
deploy/voice.sh promote <id> --approved-by <라벨> [--dry-run]    # 아빠가 스테이징에서 확인한 뒤: 스테이징 팩을 내려받아 형식·파일 이름(sha256) 검사 → 운영으로 복사 → 운영 재시작 → health → deploy-log
```

인자가 빠지면 exit 2다. `push`는 홈 서버에 700/600(폴더/파일)으로 둔다(컨테이너 사용자 = 파일 소유자). `promote`는 `--dry-run`에서도 검사를 실제로 하고, 검사에 실패하면 복사하지 않는다(exit 1). `promote`가 바꾼 팩의 이전 판은 `voices-prod/.prev-<id>`에 한 벌 남는다. 처음 한 번은 compose에 `/voices` 볼륨이 들어간 릴리스를 `deploy/deploy.sh`(스테이징)와 `deploy/promote.sh`(운영)로 먼저 올려야 한다. 시험용 팩은 실제 목소리 대신 ffmpeg로 만든 합성음으로 만든다.

## 내용만 바꾸는 길 (설계 §6.7)

문제 범위·대사·단계 설정처럼 `content/math.json`만 바뀌는 변경의 길이다. 코드는 건드리지 않는다.

1. 아빠가 바꿀 내용을 요청한다.
2. `content/math.json`을 고친다.
3. `npm run content:check`: 스키마·의미 검사, K5, quick 내용 재생성이 모두 통과해야 한다(실패하면 exit 1).
4. 커밋한 뒤 `deploy/deploy.sh`로 스테이징에 올린다.
   내용만 바꿀 때도 단계 id(`math.b1.s1` 같은 것)는 이름을 바꾸거나 없애지 않는다. 내용에 없는 단계의 이벤트는 서버가 거절(rejected)하고 저장하지 않는다.
5. 아빠가 태블릿에서 확인한다.
6. 아빠가 승인한다(G-7).
7. `deploy/promote.sh --sha <sha> --approved-by 아빠 --kind content`

이 길에는 독립 검증(별도 검증자의 코드 검사)이 없다. 내용 검사(3)와 아빠의 확인(5)·승인(6)이 그 자리를 맡는다.
