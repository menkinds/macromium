# 2026-12-15 실행 중 두 번째 시작 막기

- `background.js` start(): 맨 앞에서 `getRun()` 을 읽고 `run.running` 이면 `{ ok: false, error: '이미 실행 중입니다. 먼저 중지하세요.' }` 를 돌려준다. 이 경우 타이머·알람을 지우지 않는다. 멈췄거나 끝난 실행이면 그대로 시작.
- 팝업은 바꾸지 않음(기존 `showError` 가 error 를 보여 줌).
- 테스트 2개 추가: (a) 두 번 start → 두 번째 `ok:false`, `startedAt` 동일. (b) stop 뒤 start 다시 성공. 둘 다 `instant:false` 로 실행이 끝나지 않게 함.
- 로컬 테스트: 이 환경에 node 가 없어 실행하지 못함. CI 로 확인 필요.
