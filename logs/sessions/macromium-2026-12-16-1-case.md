---
type: "case"
project: "macromium"
date: "2026-12-16"
session: 1
summary: "단계 순서 변경(↑↓), 키 입력·새로고침 단계 추가, v1.4.0 릴리스"
tool: "Claude Code (클라우드 세션)"
model: "claude-opus-5-5"
tokens: ""
skills: ""
free_llm: ""
applied: "예 (menkinds/macromium)"
tags: ["case", "macromium"]
hub: "[[gbrain-notes/bossard/project-logs/macromium/AI_CASE_LOG.md|AI_CASE_LOG]]"
pair: "[[macromium-2026-12-16-1-handoff]]"
prev: "[[macromium-2026-12-14-1-case]]"
next: "[[macromium-2026-12-16-2-case]]"
gbrain: "전송됨"
---

# 2026-12-16 — 단계 순서 변경(↑↓), 키 입력·새로고침 단계 추가, v1.4.0 릴리스

- 목표/요청: 클릭 단계끼리 순서를 바꾸고, 단계로 키보드 단축키·새로고침도 넣기. 이어서 머지·배포·zip 까지.
- 도구: Claude Code (클라우드 세션), Playwright(Chromium), GitHub Actions
- 모델: claude-opus-5-5
- 토큰 사용량: 미확인
- 핵심 프롬프트(원문):
  > 기능 추가
  > 단계 추가 기능에서 단계들끼리 서로 순서 바꿀 수 있고 단계에 키보드 단축키나 새로고침도 할 수 있게 하기.
  > 머지하고 배포하고 집파일까지 워크플로우 쭉 진행해
- 진행 내용: 실패하는 테스트 3개를 먼저 쓰고 → 팝업 ↑↓·키 입력칸·새로고침 버튼, background 의 reload/key 단계 구현 → 21개 테스트 통과 → Playwright 로 실제 확장 실행 확인 → v1.4.0 으로 올려 PR #12 머지 → Release 워크플로 실행 → zip 내려받아 내용 확인.
- 막힌 점 · 실패와 원인: 첫 실제 실행이 about:blank 탭 주입 실패로 멈춤(테스트 환경 문제, 빈 탭 닫아 해결). vm 객체 비교가 realm 차이로 실패해 JSON 비교로 바꿈. 가짜 키 이벤트라 브라우저 자체 단축키는 못 보냄(한계로 문서화).
- 결과물: macromium v1.4.0 릴리스와 zip (https://github.com/menkinds/macromium/releases/tag/v1.4.0)

## 연결
- 허브: [[gbrain-notes/bossard/project-logs/macromium/AI_CASE_LOG.md|AI_CASE_LOG]]
- 짝: [[macromium-2026-12-16-1-handoff]]
- 이전: [[macromium-2026-12-14-1-case]]
- 다음: [[macromium-2026-12-16-2-case]]
