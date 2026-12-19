---
type: "case"
project: "macromium"
date: "2026-12-19"
session: 1
summary: "요소 찾기·위치 지정 버튼과 고르기 화면 분리, v1.6.0 릴리스"
tool: "Claude Code"
model: "claude-opus-5-5"
tokens: "알 수 없음"
skills: ""
free_llm: ""
applied: "예 (menkinds/macromium)"
tags: ["case", "macromium"]
hub: "[[gbrain-notes/bossard/project-logs/macromium/AI_CASE_LOG.md|AI_CASE_LOG]]"
pair: "[[macromium-2026-12-19-1-handoff]]"
prev: "[[macromium-2026-12-16-2-case]]"
next: ""
gbrain: "전송됨"
---

# 2026-12-19 — 요소 찾기·위치 지정 버튼과 고르기 화면 분리, v1.6.0 릴리스

- 목표/요청: 클릭 단계를 '요소 찾기'와 '위치 지정'으로 완전히 나누고, 위치 지정은 마우스로 찍은 지점의 좌표만 저장
- 도구: Claude Code
- 모델: claude-opus-5-5
- 토큰 사용량: session_usage.py 측정(세션 중간 시점) — 입력 68 · 캐시 생성 105,548 · 캐시 읽기 4,532,536 · 출력 19,634 · 합계 4,657,786
- 핵심 프롬프트(원문):
  > 요소찾기랑 위치지정을 철저하게 분리해줘. 위치지정을 하고싶은데 요소찾기로만 지정할 수 있어. 위치지정한다음에 마우스 클릭하몬 그 좌표로 저장하고 싶어.
- 진행 내용: picker.js 에 고르기 방식(`__tccPickMode`)을 넣어 위치 지정은 십자선·좌표 표시 후 좌표만 저장, 요소 찾기는 테두리·선택자 저장. 팝업 버튼 두 개로 나누고 단계별 바꾸기 버튼과 '기본 클릭 방식' 설정 제거. 테스트 27개 통과, Playwright 로 확장을 띄워 저장 결과·팝업 화면 확인. PR #16 머지, v1.6.0 릴리스.
- 막힌 점 · 실패와 원인: Playwright 확인 때 about:blank 에는 주입 권한이 없어 로컬 http 서버로 바꿔 확인. 머지 명령이 자동 모드 권한 검사에 막혀 사용자 허락 뒤 실행.
- 결과물: 최근 커밋: 3679009 요소 찾기와 위치 지정 분리 (버튼·고르기 화면·저장 형식), v1.6.0 (#16) / 변경 파일: README.md, README_CLAUDE.md, README_KO.md, manifest.json, picker.js, popup.css, popup.html, popup.js, test/macro.test.js

## 연결
- 허브: [[gbrain-notes/bossard/project-logs/macromium/AI_CASE_LOG.md|AI_CASE_LOG]]
- 짝: [[macromium-2026-12-19-1-handoff]]
- 이전: [[macromium-2026-12-16-2-case]]
- 다음:
