---
type: "handoff"
project: "macromium"
date: "2026-12-14"
session: 1
summary: "여러 클릭 단계·탭 1개 실행 추가, 검토 수정, v1.3.0 머지·배포"
tags: ["handoff", "macromium"]
hub: "[[gbrain-notes/bossard/project-logs/macromium/README_CLAUDE.md|README_CLAUDE]]"
pair: "[[macromium-2026-12-14-1-case]]"
prev: ""
next: "[[macromium-2026-12-16-1-handoff]]"
gbrain: "전송됨"
---

# 2026-12-14 — 여러 클릭 단계·탭 1개 실행 추가, 검토 수정, v1.3.0 머지·배포

## 한 일
- 탭 1개만 있어도 실행되게 함(2개 이상 제한 제거, 그 탭은 클릭만 하고 유지).
- 한 탭에서 여러 클릭 단계: storage `targets` 배열, 팝업 [단계 추가]/삭제/모두 지우기, "클릭 단계 사이 대기"(기본 1초), 진행 표시 `2/3`.
- 코드 검토(code-review, medium) 4건 수정: 실행 중 단계 편집 영향(run.targets 스냅숏), 페이지 이동 중 다음 단계 실패(재시도), 오류 문구 버튼명, 팝업 단계 수 불일치.
- 테스트 8 → 14개, 모두 통과. 실제 Chromium 에서 탭 1개 × 2단계 실행 확인(제목 "AB").
- PR #5 squash 머지, Release 워크플로 실행 성공, v1.3.0 zip 내려받아 버전 확인.

## 결정과 이유
- 단계 사이 대기는 전체 공통 하나만 둠(요소 찾기 최대 대기가 이미 로딩을 기다려 줌).
- 단계 고를 때 피커가 클릭을 막으므로, 1단계 뒤에야 보이는 위치는 사용자가 직접 1단계를 눌러 띄운 뒤 [단계 추가]. README_KO 에 적음.

## 막힌 점
- `node --test test/` 는 MODULE_NOT_FOUND 로 실패 → 파일 경로로 실행.
- Playwright 기본 headless 에서는 확장 서비스 워커가 안 떠서 `--headless=new` 로 해결.

## 다음에 할 일
- 요청 없음.

## 주인이 할 일
- [ ] 쓰는 브라우저에 v1.3.0 zip 을 풀어 덮고 확장 페이지에서 새로고침(개발자 모드 설치라 자동 업데이트 안 됨)
- [ ] 실제 쓰는 사이트에서 여러 단계 동작 확인

## 연결
- 허브: [[gbrain-notes/bossard/project-logs/macromium/README_CLAUDE.md|README_CLAUDE]]
- 짝: [[macromium-2026-12-14-1-case]]
- 이전:
- 다음: [[macromium-2026-12-16-1-handoff]]
