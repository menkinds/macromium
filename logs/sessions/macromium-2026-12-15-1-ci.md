# 2026-12-15 CI 테스트 추가

- `.github/workflows/ci.yml` 새로 만듦: push·pull_request, checkout@v5, setup-node@v4(Node 22), `node --test test/macro.test.js`.
- `release.yml`: "Build zip" 앞에 setup-node(Node 22)와 테스트 단계 추가. 테스트가 실패하면 릴리스도 실패한다.
- 확장 코드는 바꾸지 않음.
- 로컬 테스트: 이 환경에 node 가 없어 실행하지 못함. 첫 CI 실행으로 확인 필요.
