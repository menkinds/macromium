# 2026-12-15 건너뛴 탭도 완료로 센다

- `background.js` doClick: 탭이 이미 닫힌 경우와 대상 못 찾음(`onNotFound: 'skip'`) 경로에서 `run.skipped` 와 함께 `run.done` 도 1 올린다. 탭 처리는 그대로(건너뛴 탭은 열려 있음).
- 종료 로그: `완료: 3/5 처리 (건너뜀 2), N개 닫음 ...` 형식. 건너뜀 수를 항상 표시.
- `popup.js` renderCountdown: 실행 중이 아니고 `done >= total` 이면 "완료"(✓).
- 테스트: 탭 2 대상 없음, 탭 2가 이미 닫힘 두 경우 추가(`done === total`, `skipped === 1`). 기존 skip 테스트에 `done === 3` 확인 추가. 하네스에 `notFoundTabs`, `onClick` 옵션 추가.
- 로컬 테스트: 이 환경에 node 가 없어 실행하지 못함. CI 로 확인 필요.
