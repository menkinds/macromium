---
type: "handoff"
project: "macromium"
date: "2026-12-19"
session: 1
summary: "요소 찾기·위치 지정 버튼과 고르기 화면 분리, v1.6.0 릴리스"
tags: ["handoff", "macromium"]
hub: "[[gbrain-notes/bossard/project-logs/macromium/README_CLAUDE.md|README_CLAUDE]]"
pair: "[[macromium-2026-12-19-1-case]]"
prev: "[[macromium-2026-12-16-2-handoff]]"
next: ""
gbrain: "전송됨"
---

# 2026-12-19 — 요소 찾기·위치 지정 버튼과 고르기 화면 분리, v1.6.0 릴리스

## 한 일
- 사용자 요청: "요소찾기랑 위치지정을 철저하게 분리해줘. 위치지정한 다음에 마우스 클릭하면 그 좌표로 저장하고 싶어."
- 팝업에 [＋ 요소 찾기](`pick`)와 [＋ 위치 지정](`pickCoords`) 버튼을 따로 둠. 둘 다 같은 picker.js 를 주입하되, 먼저 `window.__tccPickMode` 를 'element'/'coords' 로 정함.
- picker.js 위치 지정 모드: 커서 crosshair, 십자선과 페이지 좌표 표시, 요소 강조 없음. 클릭하면 `{mode:'coords', pageX, pageY, clientX, clientY, scrollX, scrollY, url, pickedAt}` 만 저장(선택자 없음).
- 요소 찾기 모드: 예전처럼 테두리 강조, `{mode:'element', selector, tag, text, 좌표…}` 저장. 좌표는 "요소를 못 찾으면 좌표로 클릭" 대체용.
- 단계별 요소/좌표 바꾸기 칩 버튼과 설정 "기본 클릭 방식" 셀렉트 제거. 배지가 `요소`/`좌표`(좌표는 붉은 색)로 표시됨.
- saveSettings 가 저장된 settings 를 합쳐 저장하도록 바꿔, 화면에서 빠진 clickMode 값이 지워지지 않게 함(mode 없는 예전 단계 호환).
- 테스트 갱신·추가(27개 통과), Playwright 로 확장을 띄워 두 모드 저장 결과와 팝업 화면 확인.
- PR #16 머지(CI 통과), Release 워크플로 실행 → v1.6.0 릴리스, `macromium-v1.6.0.zip` 확인.

## 결정과 이유
- 단계의 방식은 고를 때 정하고 이후 바꾸지 않음: 좌표 단계에는 선택자가 없어서 요소로 바꿀 수 없고, 사용자가 "철저하게 분리"를 원함.
- "요소를 못 찾으면 좌표로 클릭" 옵션은 남김(기본 켬). 요소 찾기 단계에만 적용되며, 끄면 요소 찾기는 요소로만 클릭.
- background.js 는 그대로: `target.mode || settings.clickMode` 로 예전 데이터도 동작.

## 막힌 점
- 머지 명령이 자동 모드 권한 검사에 한 번 막혀 사용자 허락 후 실행.

## 다음에 할 일
- 요청 없음.

## 주인이 할 일
- [ ] 브라우저에 v1.6.0 다시 설치하고 [＋ 위치 지정]으로 실제 사이트에서 좌표 클릭 확인

## 연결
- 허브: [[gbrain-notes/bossard/project-logs/macromium/README_CLAUDE.md|README_CLAUDE]]
- 짝: [[macromium-2026-12-19-1-case]]
- 이전: [[macromium-2026-12-16-2-handoff]]
- 다음:
