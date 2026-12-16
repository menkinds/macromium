---
type: "handoff"
project: "macromium"
date: "2026-12-16"
session: 1
summary: "단계 순서 변경(↑↓), 키 입력·새로고침 단계 추가, v1.4.0 릴리스"
tags: ["handoff", "macromium"]
hub: "[[gbrain-notes/bossard/project-logs/macromium/README_CLAUDE.md|README_CLAUDE]]"
pair: "[[macromium-2026-12-16-1-case]]"
prev: "[[macromium-2026-12-14-1-handoff]]"
next: "[[macromium-2026-12-16-2-handoff]]"
gbrain: "전송됨"
---

# 2026-12-16 — 단계 순서 변경(↑↓), 키 입력·새로고침 단계 추가, v1.4.0 릴리스

## 한 일
- 팝업 단계 목록에 ↑↓ 버튼(순서 바꾸기), 키 입력칸 + [키 추가], [새로고침 추가] 추가 (popup.js/html/css).
- background.js: 단계 `type: 'reload'` 는 `chrome.tabs.reload` 후 로딩 대기, `type: 'key'` 는 `keyInPage` 를 주입해 포커스된 요소에 KeyboardEvent. 입력칸 Enter 는 `form.requestSubmit()`. type 없음 = 기존 클릭.
- 로그 문구 "클릭 완료" → "완료", 시작 로그 "M단계 클릭" → "M단계".
- 테스트 3개 추가(혼합 단계 실행, 순서 이동, 키·새로고침 추가). 21개 통과.
- Playwright 로 실제 확장 확인: 탭 2개에서 클릭 → Ctrl+K → 새로고침, 첫 탭 닫고 마지막 탭 유지, 페이지가 Ctrl+K 2번 받음.
- manifest 1.4.0, README/README_KO 갱신. PR #12 squash 머지, Release 워크플로 성공, v1.4.0 zip 내려받아 새 코드 포함 확인.

## 결정과 이유
- 순서 변경은 드래그 대신 ↑↓ 버튼: 팝업이 작고, 코드가 가장 짧음.
- 키 입력은 가짜 KeyboardEvent: chrome.debugger 를 쓰면 진짜 키가 되지만 권한 추가와 "디버깅 중" 막대가 뜸. 한계(브라우저 단축키 불가)는 README_KO 에 적음.
- 예전 저장 단계(type 없음)는 클릭으로 그대로 읽음.

## 막힌 점
- 첫 Playwright 실행이 about:blank 탭에서 스크립트 주입 실패로 중지됨(기존 동작, 테스트 스크립트에서 빈 탭을 닫아 해결). 코드 문제 아님.
- 테스트에서 vm 안 객체는 deepEqual 이 다른 realm 이라 실패 → JSON 으로 바꿔 비교.

## 다음에 할 일
- 요청 없음. 필요하면 단계별 대기 시간, 진짜 키 입력(chrome.debugger) 옵션이 후보.

## 주인이 할 일
- [ ] 브라우저에서 v1.4.0 zip 으로 확장 업데이트 후 실제 사이트에서 키·새로고침 단계 확인

## 연결
- 허브: [[gbrain-notes/bossard/project-logs/macromium/README_CLAUDE.md|README_CLAUDE]]
- 짝: [[macromium-2026-12-16-1-case]]
- 이전: [[macromium-2026-12-14-1-handoff]]
- 다음: [[macromium-2026-12-16-2-handoff]]
