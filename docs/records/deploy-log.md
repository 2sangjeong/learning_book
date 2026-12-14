# 배포 기록

## 스테이징 기록

| 시각 | 대상 | 동작 | sha | 결과 |
|---|---|---|---|---|
| 2026-12-02 12:08 | staging | deploy | 879551e | ok |
| 2026-12-02 12:08 | staging | deploy | f4b1cf2 | ok |
| 2026-12-02 12:09 | staging | rollback | 879551e | ok |
| 2026-12-02 12:13 | staging | deploy | e666711 | ok |
| 2026-12-02 12:15 | staging | deploy | 7a2f106 | 실패→복귀 |
| 2026-12-02 12:16 | staging | deploy | e666711 | ok |
| 2026-12-02 12:23 | staging | deploy | d982dc4 | ok |
| 2026-12-02 12:28 | staging | deploy | f297579 | ok |
| 2026-12-02 12:30 | staging | deploy | 845ffe3 | ok |
| 2026-12-02 16:01 | staging | deploy | 5a1aaad | ok(slice) |
| 2026-12-02 16:23 | staging | deploy | 324a296 | ok(slice) |
| 2026-12-02 19:42 | staging | deploy | 2d49339 | 실패→복귀 |
| 2026-12-02 20:35 | staging | deploy | 6463c37 | ok(slice) |
| 2026-12-03 12:13 | staging | deploy | 9165ce7 | ok(quick) |
| 2026-12-03 13:05 | staging | deploy | 559cb8d | ok(quick) |
| 2026-12-03 13:24 | staging | voice-push | 559cb8d | ok(papa) |
| 2026-12-03 14:08 | staging | deploy | fdf2050 | ok(quick) |
| 2026-12-03 16:07 | staging | deploy | 337a1a7 | ok(quick) |
| 2026-12-03 20:14 | staging | voice-push | 337a1a7 | ok(papa) |
| 2026-12-04 17:00 | staging | voice-push | 337a1a7 | ok(papa) |
| 2026-12-05 09:18 | staging | deploy | d227f7a | ok(quick) |
| 2026-12-05 10:10 | staging | deploy | f90627c | ok(quick) |
| 2026-12-08 14:46 | staging | deploy | a5e86bb | ok(quick) |
| 2026-12-08 16:02 | staging | deploy | 56d5442 | ok(quick) |
| 2026-12-08 16:08 | staging | deploy | 86e594e | ok(quick) |
| 2026-12-08 16:17 | staging | voice-push | 86e594e | ok(papa) |
| 2026-12-08 17:19 | staging | deploy | bff7157 | ok(quick) |
| 2026-12-08 19:40 | staging | deploy | ce170ea | ok(quick) |
| 2026-12-09 08:31 | staging | deploy | afc2a36 | ok(full) |
| 2026-12-09 10:27 | staging | deploy | 06ea7c3 | ok(full) |
| 2026-12-09 11:12 | staging | deploy | cf10246 | ok(full) |
| 2026-12-09 11:35 | staging | deploy | fc367bb | ok(full) |
| 2026-12-09 11:41 | staging | deploy | fb4535d | ok(full) |
| 2026-12-09 16:01 | staging | voice-push | fb4535d | ok(papa) |
| 2026-12-09 17:35 | staging | deploy | 8b4307e | ok(full) |
| 2026-12-09 17:51 | staging | deploy | 6a24112 | ok(full) |
| 2026-12-09 19:21 | staging | deploy | 1ffd93c | ok(full) |
| 2026-12-10 14:20 | staging | deploy | 95fdf2c | ok(quick) |
| 2026-12-10 14:56 | staging | deploy | 64c4d70 | ok(full) |
| 2026-12-10 16:02 | staging | voice-push | 64c4d70 | ok(papa) |
| 2026-12-10 19:22 | staging | deploy | 1295351 | ok(quick) |
| 2026-12-10 20:19 | staging | deploy | 95869ac | ok(full) |
| 2026-12-11 10:14 | staging | deploy | c897271 | ok(full) |
| 2026-12-11 13:58 | staging | voice-push | c897271 | ok(papa) |
| 2026-12-11 15:24 | staging | deploy | efd9147 | ok(full) |

## 운영 승인자 기록

| 날짜 | sha | stage | 종류 | 승인자 | 결과 |
|---|---|---|---|---|---|
| 2026-12-09 11:42 | fb4535d | prod | code | 아빠 | ok |
| 2026-12-09 17:51 | 6a24112 | prod | code | 아빠 | ok |
| 2026-12-09 19:21 | 1ffd93c | prod | code | 아빠 | ok |
| 2026-12-10 08:39 | 1ffd93c | prod | voice | 아빠 | ok(papa) |
| 2026-12-10 14:57 | 64c4d70 | prod | code | 아빠 | ok |
| 2026-12-10 16:06 | 64c4d70 | prod | voice | 아빠 | ok(papa) |
| 2026-12-10 20:20 | 95869ac | prod | code | 아빠 | ok |
| 2026-12-11 10:14 | c897271 | prod | code | 아빠 | ok |
| 2026-12-11 14:02 | c897271 | prod | voice | 아빠 | ok(papa) |
| 2026-12-11 15:25 | efd9147 | prod | code | 아빠 | ok |
| 2026-12-14 11:15 | fbd0d45 | prod | code | 아빠 | ok |
