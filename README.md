# AI 배심원단 (ai-jury)

**AI 배심원단(ai-jury)**은 정수기 렌탈, 무선 이어폰, 포장이사, 외식 프랜차이즈처럼 결제나 계약 직전 최종 후보 2~4곳 사이에서 망설이는 소비자와 실무 담당자가 결정 직전에 여는 AI 추천 비교 서비스입니다. 지금은 사람들이 ChatGPT, Gemini, Claude, 네이버, 구글 탭을 일일이 열어 같은 질문을 반복해 묻고도 방금 본 답변 하나나 특정 포털 후기에 치우쳐 결정하지만, 이 서비스에 후보를 올려놓으면 주요 AI 서비스 여섯 곳이 최근 4주 동안 누구를 얼마나 자주, 어떤 출처를 근거로 추천했는지 한 장의 평결문과 실제 답변 원문으로 즉시 대조할 수 있어 여러 탭을 오가며 손품 파는 시간과 단일 AI 편향을 함께 줄여 줍니다.

- 데이터 출처: **출처: GenRank.com** (https://www.genrank.com/ko-kr)
- 제작: Team NoA
- 코드 라이선스: MIT

---

## 무엇을 보여 주는가

1위 브랜드 하나만 다시 그리는 순위표가 아니라, 한 사건 기록 안에서 다섯 가지 근거를 엮어 판단을 돕습니다.

1. **제1장 주문 및 평결 요약**: 배심원 머릿수 표결(몇 곳의 AI에서 1순위인가)과 GenRank.com 지수 반영 가중 비중을 나란히 대조하고, 집계에서 바로 읽히는 차이(특정 회사 AI 쏠림, 4주 연속 미언급 AI, 출처 편중, 소표본 주의)를 원래 숫자와 함께 문장으로 정리합니다.
2. **제2장 AI 배심원단 개별 표결표**: ChatGPT, 구글 AI 개요, 네이버 AI 브리핑, Gemini, 네이버 AI탭, Claude 등 각 표면의 지수 반영 비중과 후보별 4주 언급률(`언급 / 시행`)을 비교합니다. 언급률 격차가 2%p 미만이면 동률로, 0회면 기권으로 구분합니다.
3. **제3장 최근 8주 순위 변화 추이와 방법론 경계**: 단기 급등인지 꾸준한 상위권인지 8주 흐름을 분류하고, GenRank.com 방법론 버전이 바뀐 주차 경계(`v4.3` -> `v7.0` -> `v7.1`)를 차트 위에 점선과 구간 막대로 표시합니다. 직접 비교할 수 없는 이전 주 버전 구간은 자동으로 잘라 왜곡을 막습니다.
4. **제4장 인용 출처 유형과 주요 도메인**: 각 후보를 추천한 AI 답변들이 포털, 커뮤니티, 언론, 백과와 자료, 쇼핑, 리뷰와 지도, SNS, 공공기관 중 어디를 주된 근거로 삼았는지 비중과 상위 도메인으로 대조합니다.
5. **제5장 실제 AI 답변 원문 증거물(Exhibits)과 대안 후보**: 후보 이름이 실제로 등장한 AI 답변 문장을 배심원별로 발췌해 보여 주고, 현재 고른 후보들과 같은 답변에 자주 나란히 언급된 다른 브랜드를 찾아 클릭 한 번으로 재심리에 추가할 수 있게 합니다. 모든 사건 조합은 주소창 쿼리(`?category=...&c=...`)로 바로 공유할 수 있습니다.

---

## 로컬 설치 및 실행 방법

Node.js **22.18 이상**이 필요합니다(외부 트랜스파일러 없이 Node의 기본 TypeScript 실행을 사용합니다).

```bash
# 1. 의존성 설치
npm install

# 2. 환경변수 파일 준비 (선택)
cp .env.example .env
```

`.env` 파일에 [GenRank.com API 키 발급 페이지](https://www.genrank.com/api-key)에서 받은 `grk_`로 시작하는 키를 넣으면 실제 주간 지수를 조회합니다. **`GENRANK_API_KEY`를 비워 둔 채로 실행해도 서버가 멈추지 않고**, GenRank.com OpenAPI v2.11.1 응답 스키마 검증을 통과한 가상 브랜드 예시 데이터(`demo` 배지 표시)로 모든 기능을 처음부터 끝까지 실행할 수 있습니다.

```ini
GENRANK_API_KEY=
PORT=8787
QUOTA_RESERVE=15
```

```bash
# 3. 프로덕션 빌드 및 서버 실행 (http://localhost:8787)
npm run build
npm start
```

개발 중 화면과 API 서버를 따로 띄우거나 검증할 때는 아래 명령을 씁니다.

```bash
npm run dev          # API 서버 워치 모드 (기본 포트 8787)
npm run dev:web      # Vite 개발 화면 (포트 5173, /api 프록시 연결)
npm run warm         # 주요 카테고리 응답을 data/cache 에 미리 예열
npm test             # 도메인, OpenAPI 스키마, 라우트, UI 렌더링 테스트
npm run scan:secrets # 저장소 내 API 키 및 개인정보 노출 0건 검사
npm run check        # typecheck + test + build + scan:secrets 일괄 검증
```

---

## API 호출 한도 보호 및 보안 구조

GenRank.com 주간 한국어 지수는 매주 일요일(KST) 새로 측정되므로 같은 응답을 반복 호출하지 않도록 다단계 보호 장치를 두었습니다.

- **키 격리**: `GENRANK_API_KEY`는 서버의 `GenRankClient` 내부에서 `Authorization` 헤더로만 쓰이며, 브라우저 응답이나 오류 메시지에 절대 노출되지 않습니다.
- **메모리 및 디스크 캐시**: 한 번 읽은 응답은 메모리와 `data/cache/` 디스크에 함께 저장해 신선 시간(기본 3시간) 안에는 재요청하지 않고, 서버를 재시작해도 한도를 다시 소모하지 않습니다.
- **ETag 조건부 재검증 및 동시 요청 합치기**: 신선 시간이 지난 뒤에는 `If-None-Match` 헤더로 변경 여부만 물어 `304 Not Modified`를 활용하고, 같은 경로로 동시에 들어온 요청은 하나의 업스트림 호출로 합칩니다.
- **한도 여유분 보호와 폴백**: 응답 헤더의 `X-RateLimit-*`, `X-Quota-Remaining`, `X-Quota-Month-Remaining`을 추적해 남은 한도가 `QUOTA_RESERVE`(기본 15건) 이하로 내려가면 새 호출을 멈추고 저장된 응답을 돌려줍니다. `429`, `503`, `X-GenRank-Stale` 또는 일시적 통신 장애가 생겨도 보조 기록 누락 여부(`partial`)와 데이터 상태 배지(`live` / `cache` / `stale` / `demo`)를 화면에 투명하게 알립니다.

---

## 디렉터리 구조

```text
.
├── index.html                  # 웹 진입 문서 및 한국어 타이포그래피 로드
├── public/favicon.svg          # 서비스 아이콘
├── shared/                     # 서버와 화면이 함께 쓰는 사건 파일 타입, 한국어 조사, 주간 날짜 표기
├── server/
│   ├── index.ts                # HTTP 정적 파일 서빙, 보안 헤더(CSP), /api 연결
│   ├── api.ts                  # /api/status, /categories, /candidates, /search, /case 라우터
│   ├── config.ts               # .env 로더 및 실시간/예시 업스트림 선택
│   ├── domain/                 # 평결(verdict), 심리 요지(findings), 순위 추이(trend), 출처(sources), 증거물(exhibits)
│   ├── upstream/               # GenRank.com API v2 클라이언트, ETag/디스크 캐시, 픽스처 대역
│   └── fixtures/demo.json      # 키 미설정 환경을 위한 가상 브랜드 예시 데이터
├── src/
│   ├── App.tsx                 # 사건 선택, 주소창 쿼리 동기화, 오류/부분 실패 복구 흐름
│   ├── presets.ts              # 대표 사건 프리셋 및 쿼리 파서
│   ├── api-client.ts           # 브라우저 /api 호출 래퍼
│   ├── styles.css              # 사건 기록부 조판 및 390px 모바일 반응형 스타일
│   └── components/             # 헤더, 사건 접수대, 제1~5장 본문, 공정성 푸터
├── scripts/
│   ├── make-fixtures.ts        # OpenAPI 규격 예시 데이터 생성기
│   ├── warm-cache.ts           # 서버 공개 전 디스크 캐시 예열 스크립트
│   └── scan-secrets.ts         # API 키, 토큰, 이메일, 전화번호 노출 자동 검사기
├── spec/genrank-openapi.json   # GenRank.com 공식 OpenAPI 2.11.1 사본 (스키마 검증용)
└── tests/                      # 도메인, OpenAPI 스키마, API 라우트, 프론트엔드 렌더링 테스트
```

---

## 사용한 오픈소스와 AI 도구

### 오픈소스 및 글꼴

- 런타임: `react`, `react-dom` (MIT License)
- 개발 및 검증: `typescript` (Apache-2.0), `vite`, `@vitejs/plugin-react`, `vitest`, `ajv`, `@types/node`, `@types/react`, `@types/react-dom` (MIT License)
- 웹폰트: `Pretendard Variable` (SIL Open Font License 1.1), `Noto Serif KR` (SIL Open Font License 1.1)

### AI 도구 사용 범위

- 사용한 도구: Claude, Gemini, GPT 계열 코딩 보조 모델
- 사용한 범위: 백엔드 도메인 집계 모듈(`server/domain/*`) 및 캐시/쿼터 보호 클라이언트(`server/upstream/*`) 작성 보조, 사건 기록부 React 화면 컴포넌트(`src/*`)와 반응형 스타일시트 작성, OpenAPI 스키마 정합성 테스트(`tests/*`) 및 실행 문서 정리. 모든 집계 규칙, 스키마 일치 여부, 모바일 및 데스크톱 화면 동작은 자동화 테스트와 실제 브라우저 조작으로 검증했습니다.

---

## 데이터 출처 및 공정성 안내

- 이 서비스의 모든 실제 측정 지수와 답변 데이터의 출처는 **GenRank.com**입니다 (**출처: GenRank.com**, https://www.genrank.com/ko-kr).
- 화면의 평결과 숫자는 제품이나 브랜드의 실제 품질, 판매량, 안전성, 적합성을 평가하거나 보증하지 않습니다. GenRank.com이 정해진 주기로 AI 서비스에 질문을 묻고 답변에 언급된 브랜드와 인용 출처를 집계한 결과를 비교용으로 재구성한 참고 자료입니다.
- 저장소에 포함된 `server/fixtures/demo.json`은 API 키 없이 로컬에서 실행할 때만 쓰이는 가상의 브랜드 예시이며, 실제 GenRank.com 측정 결과가 아닙니다.
