# 2026-12-15 README 설치 링크를 최신 릴리스 페이지로 변경

- 문제: README.md 설치 1단계가 v1.3.0 zip 직접 링크라서 다음 릴리스 후 옛 버전을 가리킨다. zip 이름에 버전이 있어 `releases/latest/download/...` 는 쓸 수 없다.
- 수정: 링크를 `https://github.com/menkinds/macromium/releases/latest` 로 바꾸고, Assets 에서 `macromium-v<버전>.zip` 을 받도록 문구 수정.
- README_KO.md: 고정 버전 링크 없음. 바꾸지 않음.
- README_CLAUDE.md "주의사항": README 링크를 손으로 고치라는 메모가 없었음. 삭제한 기록 없음.
- 확인: `grep -rn "download/v" README.md README_KO.md` 결과 없음. 이 환경에 node 가 없어 `node --test` 는 실행하지 못함.
