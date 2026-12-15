# 워커 종단 시험 노트 (T-004) — 2026-12-15

## 시험 목적
coding-worker(CPUS)의 종단 경로 실증: 브리지 큐 파일 읽기 → 상태 전이 → 작은 수정(이 노트) →
feature 브랜치 push(1회) → Draft PR 생성 → Evidence 기록. 머지는 디스패처/오너 진행.

## 실행 신원
- 워커: bot:coding-worker @ CPUS (Orca 등록 bot:274ae54a)
- Git 전송로: remote `origin` = `git@github-learning_book:2sangjeong/learning_book.git`
- SSH 별칭 확인 기록: `~/.ssh/config` 의 `Host github-learning_book` → `IdentityFile ~/.ssh/github_learning_book`,
  `IdentitiesOnly yes`. `ssh -G github-learning_book` 재확인 동일.
- 실제 인증 결과: `ssh -T git@github-learning_book` → `Hi 2sangjeong/learning_book!` (저장소 deploy key)
- GitHub API(PR 생성): `gh` = `coding-worker-lb` fine-grained PAT (T-004 시작 조건 기록)

## 수행 시각
- 2026-12-15 13:35~13:40 KST (CPUS 로컬 시계; 브리지 로그와 어긋남은 T-004 Log 주석 참조)

## 이 태스크까지 읽은 파일
- sj_bot_bridge: `TASKS.md`, `README.md`(규칙·전이 확인), `tasks/T-004.md`(본 임무),
  `tasks/T-001.md`·`tasks/T-003.md`(로그 관례 참고용 꼬부분)
- learning_book: 저장소 루트 파일 목록만 확인(수정 전 코드 미열람 — 노트 1건 추가가 임무 범위)
- 기타: `~/.ssh/config`(별칭 검증)
