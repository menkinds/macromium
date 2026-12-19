# macromium

> 최종 갱신: 2026-12-19

## 무엇을 하는 프로젝트인가
Chrome·Edge·웨일용 확장 프로그램(MV3). 현재 창의 탭을 차례로 돌며 지정한 위치들을 클릭하고 탭을 닫는다. 마지막 탭은 클릭만 하고 남긴다.

## 현재 상태
- v1.7.0(2026-12-19): 진짜 입력(`settings.realInput`, chrome.debugger), 사람 확인 단계(`{type:'pause'}` + 팝업 [계속]), 위치 지정이 iframe 위에서도 좌표를 받음(투명 판).
- v1.6.0 배포 완료(2026-12-19, PR #16 머지, 릴리스 zip 확인): 요소 찾기·위치 지정 분리. 팝업 버튼 두 개(`pick`=요소, `pickCoords`=좌표), picker.js 가 `window.__tccPickMode` 로 다른 고르기 화면(테두리 / 십자선). 단계별 요소/좌표 바꾸기 버튼과 '기본 클릭 방식' 설정 제거.
- v1.5.0: 대기 단계(`{type:'wait', sec}`), 단계별 요소/좌표(`mode`), 설정 파일 관리 페이지(manage.html, 폴더에 .json 저장·불러오기), 팝업 버튼·글자 크기 정리.
- v1.4.0: 단계 순서 바꾸기(↑↓), 키 입력 단계(`{type:'key'}`), 새로고침 단계(`{type:'reload'}`).
- v1.3.0 배포 완료(2026-12-14, PR #5 머지, 릴리스 zip 확인). 한 탭에서 여러 단계 클릭, 탭 1개만 있어도 실행.
- v1.2.0: 마지막 탭도 클릭(닫지 않음), 첫 클릭 전 대기.

## 파일
| 파일 | 역할 |
|---|---|
| manifest.json | 확장 설정, 버전(릴리스 태그 기준) |
| background.js | 서비스 워커: 실행 상태(storage 'run'), 탭 순회, 단계 클릭, 닫기, 배지 |
| popup.html / popup.js / popup.css | 팝업: 단계 목록·추가·삭제, 설정, 진행 링 |
| manage.html / manage.js / manage.css | 설정 파일 관리: File System Access 로 고른 폴더에 {format:'macromium-config', settings, targets} .json 저장·불러오기. 폴더 핸들은 IndexedDB 'macromium' 에 기억 |
| picker.js | 페이지에 주입해 클릭 위치(선택자+좌표) 고르기 |
| test/macro.test.js | node:test 로 background·popup 을 vm 에서 돌리는 테스트 |
| .github/workflows/ci.yml | push·PR 마다 테스트 실행 |
| .github/workflows/release.yml | 수동 실행 릴리스: manifest 버전으로 태그·zip |
| README.md / README_KO.md | 설치·사용 설명. 설치 링크는 releases/latest 페이지(릴리스마다 고칠 필요 없음) |

## 확정된 결정
- 클릭 단계는 storage `targets` 배열. 예전 단일 `target` 은 1단계로 읽는다.
- 실행은 시작 시점의 단계 목록을 `run.targets` 에 복사해 쓴다(실행 중 편집이 그 실행을 깨지 않도록).
- 2단계부터 executeScript 가 끊기면(페이지 이동 중) 로딩을 기다려 최대 4번 다시 시도.
- 건너뛴 탭(대상 없음·이미 닫힘)도 `run.done` 에 센다. `run.skipped` 는 따로 유지. 건너뛴 탭은 열어 둔다.
- 실행 중(`run.running`)에 start 가 오면 거부하고 기존 실행을 건드리지 않는다.
- 새 실행의 `startedAt` 은 직전 실행보다 항상 커야 한다(같은 ms 면 +1). 같으면 setRun 의 중지 보호가 새 실행을 꺼 버린다.
- 단계 종류: type 없음 = 클릭(예전 데이터 그대로), 'key' = 포커스된 요소에 KeyboardEvent(가짜 이벤트라 브라우저 단축키 불가, 입력칸 Enter 는 requestSubmit), 'reload' = tabs.reload 후 로딩 대기.
- 대기 단계: 그 초가 다음 단계(또는 닫기)까지의 대기를 대신한다. 대기 단계 바로 앞 단계는 기본 대기 0.
- 클릭 단계는 고를 때 `mode`('element'|'coords')가 정해지고 바꾸지 않는다. 좌표 단계에는 selector 가 없다. 설정 clickMode 는 화면에 없고 mode 없는 예전 단계용으로만 남는다(saveSettings 가 기존 값을 지움 없이 유지).
- 진짜 입력: 디버거를 먼저 붙이고 0.5초 뒤 `clickInPage`/`keyInPage` 를 `locateOnly=true` 로 돌려 x,y 만 받고, `Input.dispatchMouseEvent`/`dispatchKeyEvent` 로 보낸다. 탭마다 한 번만 attach(`attachedTabs`), finish/stop/오류 때 `detachAll`. 새로고침 단계는 디버거를 쓰지 않는다.
- 사람 확인 단계: `run.paused=true` 면 tick 이 진행하지 않음. 메시지 `resume` → `afterStep`. stop 은 paused 를 푼다. 캡차 자동 통과 기능은 만들지 않는다(사용자에게 그렇게 안내함).
- 위치 지정 picker 는 coords 모드에서 화면 전체 투명 div(catcher)를 깔아 iframe 위 마우스도 받는다.
- 릴리스 zip 에 manage.* 포함(release.yml cp 목록). 새 파일을 만들면 그 목록에도 넣을 것.
- 마지막 탭은 닫지 않는다. 창에 탭 1개면 절대 닫지 않는 안전장치 유지.

## 다음에 할 일
- 요청 없음.

## 주의사항
- 테스트: `node --test test/macro.test.js` (폴더 `test/` 로 주면 실패함, 파일을 지정).
- popup 테스트 틀(loadPopup)에 없는 id 를 popup.js 가 쓰면 load 중 예외 → 인터벌이 남아 테스트가 끝나지 않고 멈춘다. 새 요소를 만들면 make 목록에도 넣을 것.
- 실제 브라우저 확인: Playwright `launchPersistentContext` + `--headless=new` + `--load-extension` 이어야 서비스 워커가 뜬다.
- 릴리스: manifest version 을 올린 뒤 Actions 의 Release 를 수동 실행. 같은 태그가 있으면 실패한다. 테스트가 실패해도 릴리스는 실패한다(zip 만들기 전에 실행).

## 세션 기록

- [[macromium-2026-12-19-1-handoff]] — 요소 찾기·위치 지정 버튼과 고르기 화면 분리, v1.6.0 릴리스 #2026-12
- [[macromium-2026-12-16-2-handoff]] — 대기 단계·단계별 좌표 클릭·설정 파일 관리, 팝업 크기 정리, v1.5.0 릴리스 #2026-12
- [[macromium-2026-12-16-1-handoff]] — 단계 순서 변경(↑↓), 키 입력·새로고침 단계 추가, v1.4.0 릴리스 #2026-12
- [[macromium-2026-12-16-1-step-types]] — 단계 순서 변경, 키 입력·새로고침 단계 추가, v1.4.0 #2026-12

- [[macromium-2026-12-15-5-latest-link]] — README 설치 링크를 releases/latest 로 변경(버전 고정 링크 제거) #2026-12

- [[macromium-2026-12-15-4-startedat-unique]] — start·stop·start 가 같은 ms 일 때 새 실행이 꺼지던 문제 수정 #2026-12

- [[macromium-2026-12-15-3-no-double-start]] — 실행 중 두 번째 start 거부(덮어쓰기 방지) #2026-12

- [[macromium-2026-12-15-2-skip-done]] — 건너뛴 탭도 done 에 세어 팝업이 완료로 표시 #2026-12

- [[macromium-2026-12-15-1-ci]] — CI 워크플로 추가, 릴리스 전 테스트 단계 추가 #2026-12

- [[macromium-2026-12-14-1-handoff]] — 여러 클릭 단계·탭 1개 실행 추가, 검토 수정, v1.3.0 머지·배포 #2026-12
