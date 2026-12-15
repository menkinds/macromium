# 2026-12-15 startedAt 겹침 수정 (PR #9 CI)

- 증상: 테스트 "start works again after stop" 실패 (running 기대 true, 실제 false).
- 원인(코드로 확인): start·stop·start 가 같은 ms 에 일어나면 새 실행의 `startedAt`(Date.now())이 중지된 실행과 같다. `setRun()` 보호가 "같은 startedAt + 저장본이 stopped + 새 실행은 stopped 아님"으로 보고 새 실행을 `running=false` 로 바꾼다.
- 수정: `background.js` start() 에서 직전 실행(`current`)의 startedAt 이 현재 시각 이상이면 `current.startedAt + 1` 을 쓴다. `setRun()` 보호는 그대로 둔다. 테스트·팝업은 바꾸지 않음.
- 로컬 테스트: 이 환경에 node 가 없어 실행하지 못함. CI 로 확인 필요.
