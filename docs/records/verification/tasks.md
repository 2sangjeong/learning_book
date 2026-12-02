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
