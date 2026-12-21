// 키가 없을 때 쓰는 예시 데이터를 만든다. 브랜드, 숫자, 답변 문장은 모두 지어낸 것이다.
// 응답 모양은 GenRank.com OpenAPI 2.11.1 을 그대로 따른다(tests/fixtures.schema.test.ts 가 검사).
// 실행: npm run fixtures  →  server/fixtures/demo.json

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  AnswerResponse,
  CategoriesResponse,
  CategoryHistoryResponse,
  CategoryMatrixResponse,
  CategoryNode,
  CategoryQuestion,
  CategoryQuestionsResponse,
  CategoryRankingsResponse,
  CategoryRef,
  EntitySearchHit,
  Meta,
  SourceType,
} from "../server/genrank/types.ts";
import type { DemoDataset } from "../server/upstream/fixture.ts";
import { josa } from "../shared/josa.ts";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "server", "fixtures", "demo.json");

// ---- 고정값 -------------------------------------------------------------

const WEEKS = ["2026-10-25", "2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22", "2026-11-29", "2026-12-06", "2026-12-13"];
const VERSION_OF = (w: string) => (w >= "2026-12-13" ? "7.1" : w >= "2026-12-06" ? "7.0" : "4.3");
const LATEST = WEEKS.at(-1)!;
const WINDOW_FROM = WEEKS.at(-4)!;
const GENERATED_AT = "2026-12-14T03:00:00.000Z";
const MEASURED_AT = "2026-12-14T01:20:00.000Z";

interface SurfaceSpec {
  id: string;
  name: string;
  provider: string;
  weight: number;
  collection: "api" | "serp";
  style: "list" | "brief" | "prose" | "bullets";
}

const SURFACES: SurfaceSpec[] = [
  { id: "openai/chatgpt-demo", name: "ChatGPT", provider: "OpenAI", weight: 0.24, collection: "api", style: "list" },
  { id: "google/ai-overviews-demo", name: "구글 AI 개요", provider: "Google", weight: 0.2, collection: "serp", style: "bullets" },
  { id: "naver/ai-briefing-demo", name: "네이버 AI 브리핑", provider: "NAVER", weight: 0.18, collection: "serp", style: "brief" },
  { id: "google/gemini-demo", name: "Gemini", provider: "Google", weight: 0.14, collection: "api", style: "bullets" },
  { id: "naver/ai-tab-demo", name: "네이버 AI탭", provider: "NAVER", weight: 0.12, collection: "serp", style: "brief" },
  { id: "anthropic/claude-demo", name: "Claude", provider: "Anthropic", weight: 0.12, collection: "api", style: "prose" },
];

const DOMAINS: Record<SourceType, string[]> = {
  portal: ["blog.naver.com", "post.naver.com", "tistory.com"],
  community: ["cafe.naver.com", "theqoo.net", "clien.net", "dcinside.com"],
  directory: ["place.naver.com", "map.kakao.com", "mangoplate.com"],
  shopping: ["danawa.com", "coupang.com", "11st.co.kr"],
  media: ["hankyung.com", "zdnet.co.kr", "chosun.com"],
  reference: ["namu.wiki", "ko.wikipedia.org"],
  social: ["youtube.com", "instagram.com"],
  public: ["kca.go.kr"],
  other: [],
};

// ---- 결정적 난수 ---------------------------------------------------------

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261213);
const pick = <T>(xs: T[]): T => xs[Math.floor(rng() * xs.length)]!;

// ---- 카테고리 설계 -------------------------------------------------------

interface BrandSpec {
  name: string;
  slug: string;
  /** 표면별 언급률(ChatGPT, 구글 AI 개요, 네이버 AI 브리핑, Gemini, 네이버 AI탭, Claude 순) */
  rates: [number, number, number, number, number, number];
  /** 8주 동안 점수 배율. 마지막 값은 1 */
  path?: number[];
  sources: Partial<Record<SourceType, number>>;
  traits: [string, string];
  aliases?: string[];
}

interface CategorySpec {
  key: string;
  name: string;
  nameEn: string;
  parent: { key: string; name: string; nameEn: string };
  trials: [number, number, number, number, number, number];
  questions: { slug: string; text: string; intent: CategoryQuestion["intent"] }[];
  brands: BrandSpec[];
}

const flat = (r: number): [number, number, number, number, number, number] => [r, r, r, r, r, r];

const CATEGORIES: CategorySpec[] = [
  {
    key: "demo-chicken",
    name: "치킨 프랜차이즈",
    nameEn: "Fried chicken franchises",
    parent: { key: "demo-food", name: "외식", nameEn: "Dining" },
    trials: [40, 40, 40, 36, 36, 28],
    questions: [
      { slug: "demo-chicken-best", text: "요즘 제일 맛있는 치킨 브랜드 추천해 줘", intent: "best" },
      { slug: "demo-chicken-party", text: "여럿이 시켜 먹기 좋은 치킨 프랜차이즈 어디야?", intent: "choose" },
      { slug: "demo-chicken-crispy", text: "바삭한 후라이드 치킨으로 유명한 곳 알려줘", intent: "best" },
      { slug: "demo-chicken-value", text: "가성비 좋은 치킨 프랜차이즈 비교해 줘", intent: "compare" },
    ],
    brands: [
      { name: "바삭마루", slug: "basakmaru", rates: [0.62, 0.55, 0.3, 0.58, 0.26, 0.5], path: [1, 1, 1.02, 0.98, 1, 1.01, 1, 1], sources: { reference: 9, media: 7, portal: 6, directory: 4 }, traits: ["얇은 튀김옷과 일정한 맛으로 자주 추천됩니다", "매장마다 맛 차이가 적다는 평이 많습니다"] },
      { name: "황금닭집", slug: "hwanggeum-dakjip", rates: [0.34, 0.31, 0.64, 0.27, 0.58, 0.22], path: [1.05, 1.03, 1, 1, 0.98, 1, 1.01, 1], sources: { portal: 14, community: 11, directory: 3, reference: 2 }, traits: ["블로그 후기에서 양념 맛 칭찬이 특히 많습니다", "동네 단골이 많은 브랜드로 소개됩니다"] },
      { name: "크런치브로", slug: "crunchbro", rates: [0.41, 0.38, 0.29, 0.4, 0.25, 0.35], path: [0.42, 0.48, 0.55, 0.63, 0.74, 0.85, 0.93, 1], sources: { social: 8, media: 6, portal: 5, community: 3 }, traits: ["최근 신메뉴로 화제가 된 브랜드입니다", "젊은 층 사이에서 언급이 늘었습니다"] },
      { name: "옛날통닭공방", slug: "yetnal-tongdak", rates: [0.22, 0.18, 0.33, 0.14, 0.3, 0], sources: { portal: 8, community: 6, directory: 5 }, traits: ["시장 통닭 스타일로 가격 부담이 적습니다", "한 마리 통째로 튀기는 방식이 특징입니다"] },
      { name: "숯불닭장", slug: "sutbul-dakjang", rates: [0.18, 0.2, 0.16, 0.19, 0.14, 0.2], sources: { directory: 6, portal: 4, reference: 2 }, traits: ["구운 치킨을 찾는 사람에게 추천됩니다", "기름기가 적다는 점이 자주 언급됩니다"] },
      { name: "치킨플랜트", slug: "chicken-plant", rates: [0.12, 0.15, 0.09, 0.16, 0.08, 0.13], sources: { media: 4, shopping: 3, social: 2 }, traits: ["순살 메뉴 구성이 다양합니다", "포장 할인 행사가 잦습니다"] },
      { name: "꼬꼬마을", slug: "kkokko-maeul", rates: [0.08, 0.06, 0.12, 0.05, 0.13, 0.04], sources: { community: 4, portal: 3 }, traits: ["아이 동반 가족 손님이 많습니다", "소스 종류가 많습니다"] },
      { name: "매콤하우스", slug: "maekom-house", rates: [0.1, 0.09, 0.07, 0.11, 0.06, 0.12], sources: { social: 3, portal: 2 }, traits: ["매운맛 단계를 고를 수 있습니다", "야식 메뉴로 자주 추천됩니다"] },
    ],
  },
  {
    key: "demo-earbuds",
    name: "무선 이어폰",
    nameEn: "Wireless earbuds",
    parent: { key: "demo-electronics", name: "전자기기", nameEn: "Electronics" },
    trials: [44, 44, 40, 40, 36, 40],
    questions: [
      { slug: "demo-earbuds-best", text: "노이즈 캔슬링 잘 되는 무선 이어폰 추천해 줘", intent: "best" },
      { slug: "demo-earbuds-commute", text: "출퇴근용 무선 이어폰 뭐 사면 좋아?", intent: "choose" },
      { slug: "demo-earbuds-compare", text: "20만 원대 무선 이어폰 비교해 줘", intent: "compare" },
    ],
    brands: [
      { name: "소닉웨이브 Pro", slug: "sonicwave-pro", rates: [0.6, 0.57, 0.3, 0.42, 0.28, 0.44], path: [0.98, 1, 1, 1.01, 0.99, 1, 1, 1], sources: { media: 10, reference: 6, shopping: 5 }, traits: ["노이즈 캔슬링 성능으로 가장 자주 거론됩니다", "통화 품질이 좋다는 평이 많습니다"], aliases: ["소닉웨이브"] },
      { name: "에어린 3", slug: "airlyn-3", rates: [0.44, 0.4, 0.27, 0.6, 0.25, 0.58], path: [1.3, 0.8, 1.25, 0.85, 1.2, 0.9, 1.15, 1], sources: { media: 7, social: 6, reference: 4 }, traits: ["착용감이 가볍다는 점이 강조됩니다", "스마트폰 연동 기능이 많습니다"], aliases: ["에어린"] },
      { name: "노바버즈", slug: "novabuds", rates: [0.31, 0.3, 0.62, 0.29, 0.6, 0.24], path: [0.95, 0.97, 1, 1.02, 1, 0.99, 1, 1], sources: { shopping: 18, portal: 7, community: 3 }, traits: ["쇼핑몰 후기 수가 많고 할인 소식이 잦습니다", "가격 대비 구성이 좋다는 평입니다"] },
      { name: "퀘이어 Q7", slug: "quire-q7", rates: [0.25, 0.27, 0.12, 0.22, 0.1, 0.3], sources: { media: 6, reference: 3 }, traits: ["음질을 중시하는 사람에게 추천됩니다", "코덱 지원 폭이 넓습니다"] },
      { name: "비트로 Fit", slug: "bitro-fit", rates: [0.2, 0.18, 0.15, 0.24, 0.14, 0.12], path: [1.5, 1.4, 1.35, 1.25, 1.18, 1.1, 1.04, 1], sources: { social: 5, shopping: 4 }, traits: ["운동할 때 잘 빠지지 않는 모양입니다", "방수 등급이 높습니다"] },
      { name: "하모니 S", slug: "harmony-s", rates: [0.12, 0.11, 0.18, 0.1, 0.17, 0.08], sources: { shopping: 5, portal: 3 }, traits: ["입문용으로 자주 추천됩니다", "배터리 시간이 깁니다"] },
      { name: "루멘 에어", slug: "lumen-air", rates: [0.09, 0.1, 0.06, 0.12, 0.05, 0.1], sources: { media: 2, social: 2 }, traits: ["디자인이 눈에 띕니다", "케이스가 작습니다"] },
    ],
  },
  {
    key: "demo-water-rental",
    name: "정수기 렌탈",
    nameEn: "Water purifier rental",
    parent: { key: "demo-living", name: "생활 서비스", nameEn: "Home services" },
    trials: [36, 36, 36, 32, 32, 32],
    questions: [
      { slug: "demo-water-best", text: "정수기 렌탈 어디가 제일 좋아?", intent: "best" },
      { slug: "demo-water-care", text: "관리 서비스 좋은 정수기 렌탈 회사 추천해 줘", intent: "choose" },
      { slug: "demo-water-compare", text: "정수기 렌탈 업체 비교해 줘", intent: "compare" },
    ],
    brands: [
      { name: "맑은샘케어", slug: "malgeunsaem-care", rates: [0.66, 0.61, 0.58, 0.63, 0.55, 0.6], path: [0.9, 0.92, 0.95, 0.97, 0.98, 1, 1, 1], sources: { reference: 8, media: 8, portal: 6, public: 2 }, traits: ["방문 관리 주기가 짧다는 점이 자주 언급됩니다", "렌탈 기간 중 필터 교체가 포함됩니다"] },
      { name: "아쿠아온", slug: "aquaon", rates: [0.38, 0.35, 0.4, 0.33, 0.37, 0.3], path: [2.0, 1.85, 1.7, 1.5, 1.3, 1.15, 1.05, 1], sources: { portal: 7, community: 5, media: 4 }, traits: ["직수형 모델 선택지가 많습니다", "가입 사은품 행사가 잦습니다"] },
      { name: "퓨어라인", slug: "pureline", rates: [0.42, 0.4, 0.33, 0.44, 0.31, 0.45], sources: { media: 6, reference: 5, shopping: 3 }, traits: ["살균 기능을 강조하는 브랜드입니다", "소형 모델이 1인 가구에 맞습니다"] },
      { name: "물결렌탈", slug: "mulgyeol-rental", rates: [0.2, 0.18, 0.28, 0.16, 0.27, 0.12], sources: { portal: 6, community: 4, directory: 2 }, traits: ["월 요금이 낮은 편으로 소개됩니다", "약정 기간을 고를 수 있습니다"] },
      { name: "청수홈", slug: "cheongsu-home", rates: [0.15, 0.17, 0.12, 0.14, 0.11, 0.16], sources: { shopping: 4, portal: 2 }, traits: ["자가 관리형 모델이 있습니다", "설치비가 없다는 점이 언급됩니다"] },
      { name: "하이드로핏", slug: "hydrofit", rates: [0.08, 0.07, 0.1, 0.09, 0.09, 0.06], sources: { media: 2, social: 2 }, traits: ["탄산수 기능이 있는 모델이 있습니다", "디자인 가전으로 소개됩니다"] },
    ],
  },
  {
    key: "demo-coffee",
    name: "카페 프랜차이즈",
    nameEn: "Coffee chains",
    parent: { key: "demo-food", name: "외식", nameEn: "Dining" },
    trials: [40, 40, 40, 36, 36, 32],
    questions: [
      { slug: "demo-coffee-best", text: "커피 맛있는 카페 프랜차이즈 추천해 줘", intent: "best" },
      { slug: "demo-coffee-work", text: "카공하기 좋은 프랜차이즈 카페 어디야?", intent: "choose" },
      { slug: "demo-coffee-value", text: "저렴한 카페 프랜차이즈 비교해 줘", intent: "compare" },
    ],
    brands: [
      { name: "온더빈", slug: "on-the-bean", rates: [0.55, 0.52, 0.44, 0.5, 0.4, 0.53], sources: { reference: 7, media: 6, social: 5 }, traits: ["원두 선택지가 많다는 점이 언급됩니다", "매장이 넓어 오래 머물기 좋습니다"] },
      { name: "모닝브루", slug: "morning-brew-demo", rates: [0.47, 0.44, 0.5, 0.42, 0.49, 0.38], path: [0.7, 0.74, 0.8, 0.85, 0.9, 0.95, 0.98, 1], sources: { portal: 9, community: 6, directory: 4 }, traits: ["가격이 저렴해 매일 들르기 좋다는 평입니다", "대용량 음료가 인기입니다"] },
      { name: "로스터리 하루", slug: "roastery-haru", rates: [0.3, 0.33, 0.2, 0.36, 0.18, 0.4], sources: { media: 5, social: 5, reference: 2 }, traits: ["스페셜티 원두로 소개됩니다", "디저트 구성이 좋습니다"] },
      { name: "카페 잇다", slug: "cafe-itda", rates: [0.22, 0.2, 0.3, 0.18, 0.28, 0.15], sources: { directory: 6, portal: 4 }, traits: ["동네마다 매장이 많습니다", "앱 주문이 편하다는 평입니다"] },
      { name: "빈스앤밀크", slug: "beans-n-milk", rates: flat(0.12), sources: { shopping: 3, social: 2 }, traits: ["라떼 메뉴가 다양합니다", "시즌 음료가 자주 바뀝니다"] },
    ],
  },
  {
    key: "demo-moving",
    name: "포장이사 업체",
    nameEn: "Moving services",
    parent: { key: "demo-living", name: "생활 서비스", nameEn: "Home services" },
    trials: [32, 32, 36, 28, 32, 28],
    questions: [
      { slug: "demo-moving-best", text: "포장이사 잘하는 업체 추천해 줘", intent: "best" },
      { slug: "demo-moving-safe", text: "파손 걱정 없는 이사 업체 어디야?", intent: "choose" },
      { slug: "demo-moving-compare", text: "포장이사 업체 가격 비교해 줘", intent: "compare" },
    ],
    brands: [
      { name: "한결이사", slug: "hangyeol-moving", rates: [0.4, 0.42, 0.36, 0.44, 0.33, 0.38], sources: { portal: 6, directory: 6, public: 2 }, traits: ["견적 안내가 투명하다는 평입니다", "파손 보상 기준을 공개합니다"] },
      { name: "새집익스프레스", slug: "saejip-express", rates: [0.37, 0.35, 0.46, 0.3, 0.44, 0.33], sources: { portal: 10, community: 5 }, traits: ["후기 이벤트가 많습니다", "주말 예약이 쉽다는 평입니다"] },
      { name: "두손이사", slug: "duson-moving", rates: [0.3, 0.33, 0.28, 0.35, 0.26, 0.41], path: [1.2, 0.85, 1.15, 0.9, 1.1, 0.95, 1.05, 1], sources: { directory: 5, media: 3 }, traits: ["1인 가구 소형 이사로 자주 추천됩니다", "정리 수납 서비스가 있습니다"] },
      { name: "든든무빙", slug: "deundeun-moving", rates: [0.15, 0.14, 0.2, 0.13, 0.19, 0.1], sources: { community: 4, portal: 3 }, traits: ["장거리 이사 경험이 많습니다", "사다리차 비용이 포함됩니다"] },
    ],
  },
];

// ---- 만들기 -------------------------------------------------------------

const meta = (extra: Partial<Meta> = {}): Meta => ({
  api_version: "v2",
  language: "ko",
  scope: "national",
  region_id: null,
  methodology_version: VERSION_OF(LATEST),
  week_start: LATEST,
  measured_at: MEASURED_AT,
  generated_at: GENERATED_AT,
  ...extra,
});

const uuidOf = (seed: string) => {
  const h = createHash("sha1").update(seed).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const idOf = (slug: string) => uuidOf(`entity:${slug}`);
const qidOf = (slug: string) => uuidOf(`question:${slug}`);
const round3 = (n: number) => Math.round(n * 1000) / 1000;

function categoryRef(spec: CategorySpec): CategoryRef {
  return { key: spec.key, name_ko: spec.name, name_en: spec.nameEn, level: 2, geo_mode: "country" };
}

function build(): DemoDataset {
  const byCategory: DemoDataset["byCategory"] = {};
  const results: DemoDataset["results"] = {};
  const graphs: DemoDataset["graphs"] = {};
  const entities: EntitySearchHit[] = [];
  const nodes: CategoryNode[] = [];
  const parents = new Map<string, CategorySpec["parent"]>();

  for (const spec of CATEGORIES) {
    parents.set(spec.parent.key, spec.parent);
    const ref = categoryRef(spec);

    // 매트릭스: 표면별 시행과 언급
    const rows = spec.brands.map((b) => {
      const cells = SURFACES.map((s, i) => {
        const trials = spec.trials[i]!;
        const mentions = Math.min(trials, Math.round(trials * b.rates[i]!));
        return { model_id: s.id, trials, mentions };
      });
      const total = cells.reduce((a, c) => ({ trials: a.trials + c.trials, mentions: a.mentions + c.mentions }), { trials: 0, mentions: 0 });
      const score = round3(cells.reduce((a, c, i) => a + SURFACES[i]!.weight * (c.mentions / c.trials) * 100, 0));
      return { b, cells, total, score };
    });

    // 주별 점수 → 주별 순위
    const weekly = WEEKS.map((w, wi) => {
      const scored = rows.map((r) => ({ r, score: round3(r.score * (r.b.path?.[wi] ?? 1)) }));
      scored.sort((a, b) => b.score - a.score);
      return { week: w, ranks: new Map(scored.map((x, i) => [x.r.b.slug, { rank: i + 1, score: x.score }])) };
    });
    const rankNow = weekly.at(-1)!.ranks;
    const rankPrev = weekly.at(-2)!.ranks;
    const ordered = [...rows].sort((a, b) => rankNow.get(a.b.slug)!.rank - rankNow.get(b.b.slug)!.rank);

    const matrix: CategoryMatrixResponse = {
      meta: meta(),
      category: ref,
      window: { from_week: WINDOW_FROM, to_week: LATEST },
      surfaces: SURFACES.map((s) => ({ model_id: s.id, name: s.name, role: "scored", weight: s.weight })),
      rows: ordered.map((r) => ({
        id: idOf(r.b.slug),
        slug: r.b.slug,
        name: r.b.name,
        rank: rankNow.get(r.b.slug)!.rank,
        pinned: false,
        cells: r.cells,
        total: r.total,
      })),
    };

    const rankings: CategoryRankingsResponse = {
      meta: meta(),
      category: ref,
      week_start: LATEST,
      previous_week: WEEKS.at(-2)!,
      methodology_version: VERSION_OF(LATEST),
      total: ordered.length,
      offset: 0,
      rankings: ordered.map((r) => ({
        id: idOf(r.b.slug),
        slug: r.b.slug,
        name: r.b.name,
        rank: rankNow.get(r.b.slug)!.rank,
        score: rankNow.get(r.b.slug)!.score,
        previous_rank: rankPrev.get(r.b.slug)!.rank,
      })),
    };

    const history: CategoryHistoryResponse = {
      meta: meta(),
      category: ref,
      weeks: WEEKS.map((w) => ({ week_start: w, methodology_version: VERSION_OF(w) })),
      entities: ordered.map((r) => ({ id: idOf(r.b.slug), slug: r.b.slug, name: r.b.name, current_rank: rankNow.get(r.b.slug)!.rank })),
      points: weekly.flatMap((wk) =>
        ordered.map((r) => ({ week_start: wk.week, entity_id: idOf(r.b.slug), rank: wk.ranks.get(r.b.slug)!.rank, score: wk.ranks.get(r.b.slug)!.score })),
      ),
    };

    const questions: CategoryQuestionsResponse = {
      meta: meta(),
      category: { ...ref, priority: null, t: null },
      total: spec.questions.length,
      questions: spec.questions.map((q, qi) => ({
        id: qidOf(q.slug),
        slug: q.slug,
        text: q.text,
        intent: q.intent,
        topic: null,
        region_id: null,
        status: "active",
        retired_at: null,
        replaced_by: null,
        rank: { score: round3(1 - qi * 0.17), search_component: null, estimate_component: round3(1 - qi * 0.17), basis: "estimate_only", computed_at: GENERATED_AT },
        signals: null,
        estimates: [],
        first_measured_week: WEEKS[0]!,
        weeks_measured: WEEKS.length,
        gate: { published: true, entities: Math.min(10, spec.brands.length), models_agreeing: SURFACES.length, weeks: 4 },
      })),
    };

    byCategory[spec.key] = { rankings, matrix, history, questions };

    // 질문별 실제 답변처럼 보이는 예시 문장
    for (const q of spec.questions) {
      const responses: AnswerResponse[] = SURFACES.map((s, si) => answerFor(spec, s, si));
      const named = new Map<string, { id: string; slug: string; name: string }>();
      for (const r of responses) for (const e of r.entities) named.set(e.id, { id: e.id, slug: e.slug!, name: e.name });
      results[q.slug] = {
        question: { id: qidOf(q.slug), slug: q.slug, text: q.text, status: "active", replaced_by: null, region_id: null, intent: q.intent, topic: null, categories: [spec.key] },
        week_start: LATEST,
        methodology_version: VERSION_OF(LATEST),
        models: SURFACES.map((s) => ({ model_id: s.id, name: s.name, provider: s.provider, weight: s.weight, web_search: true, collection: s.collection })),
        responses,
        cells_4w: {
          from_week: WINDOW_FROM,
          to_week: LATEST,
          cells: [...named.values()].flatMap((e) =>
            SURFACES.map((s, si) => {
              const b = spec.brands.find((x) => idOf(x.slug) === e.id)!;
              const mentions = Math.min(4, Math.round(4 * b.rates[si]! + rng() * 0.6));
              return { model_id: s.id, trials: 4, mentions, mean_rank: mentions > 0 ? round3(1 + rng() * 3) : null, cited: null, entity_id: e.id };
            }),
          ),
        },
        entities: [...named.values()],
      };
    }

    // 브랜드별 함께 언급된 이름과 인용 출처
    for (const r of rows) {
      const id = idOf(r.b.slug);
      const avg = (b: BrandSpec) => b.rates.reduce((a, x) => a + x, 0) / b.rates.length;
      const co = spec.brands
        .filter((o) => o !== r.b)
        .map((o) => {
          const answers = Math.round(avg(r.b) * avg(o) * 160);
          return { id: idOf(o.slug), slug: o.slug, name: o.name, answers, questions: Math.min(spec.questions.length, 1 + Math.round(answers / 6)), surfaces: Math.min(6, 2 + Math.round(answers / 5)) };
        })
        .filter((c) => c.answers > 0)
        .sort((a, b) => b.answers - a.answers);
      const sources = (Object.entries(r.b.sources) as [SourceType, number][]).flatMap(([type, n]) => {
        const doms = DOMAINS[type];
        return doms.slice(0, Math.min(doms.length, n >= 8 ? 3 : n >= 4 ? 2 : 1)).map((domain, k) => {
          const answers = Math.max(1, Math.round(n / (k + 1.4)));
          return { domain, type, answers, questions: Math.min(spec.questions.length, 1 + Math.floor(answers / 3)), surfaces: Math.min(6, 1 + Math.floor(answers / 2)) };
        });
      });
      sources.push({ domain: `${r.b.slug}.example`, type: "other", answers: 2, questions: 1, surfaces: 1 });
      sources.sort((a, b) => b.answers - a.answers);
      graphs[id] = {
        meta: meta(),
        entity: { id, slug: r.b.slug, name: r.b.name },
        scope: "national",
        window: { to_week: LATEST, weeks: 4 },
        co_mentions: co,
        sources,
      };
      entities.push({
        id,
        slug: r.b.slug,
        name: r.b.name,
        type: "brand",
        aliases: r.b.aliases ?? [],
        website: `https://${r.b.slug}.example`,
        region_id: null,
        parent_entity_id: null,
        categories: [ref],
        score_summary: { inclusion_rate_4w: round3(r.total.mentions / r.total.trials), trials_4w: r.total.trials, mentions_4w: r.total.mentions, questions: spec.questions.length },
        match: { kind: "name", score: 1 },
      });
    }

    nodes.push({
      ...ref,
      parent_key: spec.parent.key,
      questions: spec.questions.length,
      regional_questions: 0,
      brands: spec.brands.length,
      leaders: ordered.slice(0, 3).map((r) => ({ id: idOf(r.b.slug), slug: r.b.slug, name: r.b.name, score: rankNow.get(r.b.slug)!.score })),
      match: null,
    });
  }

  for (const p of parents.values()) {
    nodes.unshift({ key: p.key, name_ko: p.name, name_en: p.nameEn, level: 1, geo_mode: "country", parent_key: null, questions: 0, regional_questions: 0, brands: 0, leaders: [], match: null });
  }

  const categories: CategoriesResponse = { meta: meta(), total: nodes.length, categories: nodes };
  return {
    note: "예시 데이터. 브랜드, 숫자, 답변 문장은 모두 지어낸 것이며 GenRank.com 의 측정 결과가 아니다. 응답 모양만 GenRank.com API v2.11.1 을 따른다.",
    meta: meta(),
    categories,
    byCategory,
    results,
    graphs,
    entities,
  };
}

/** 표면마다 말투가 다른 예시 답변. 언급률이 높은 브랜드일수록 앞에, 자주 나온다. */
function answerFor(spec: CategorySpec, s: SurfaceSpec, si: number): AnswerResponse {
  const mentioned = spec.brands
    .map((b) => ({ b, draw: b.rates[si]! * (0.75 + rng() * 0.5) }))
    .filter((x) => x.draw > 0.13)
    .sort((a, b) => b.draw - a.draw)
    .slice(0, 5)
    .map((x) => x.b);
  const lines: string[] = [];
  const topic = spec.name;
  switch (s.style) {
    case "list":
      lines.push(`${josa(topic, "을를")} 고를 때 자주 언급되는 곳을 정리하면 다음과 같습니다.`, "");
      mentioned.forEach((b, i) => lines.push(`${i + 1}. **${b.name}**: ${b.traits[0]}.`));
      lines.push("", "지역과 매장에 따라 경험이 다를 수 있으니 최근 후기도 함께 확인해 보세요.");
      break;
    case "bullets":
      lines.push(`**${topic} 검색 요약**`, "");
      mentioned.forEach((b) => lines.push(`* ${b.name} - ${b.traits[rng() < 0.5 ? 0 : 1]}.`));
      lines.push("", "검색 결과를 바탕으로 정리했으며 개인 취향에 따라 선택이 달라질 수 있습니다.");
      break;
    case "brief":
      if (mentioned[0]) lines.push(`블로그와 카페 후기를 종합하면 가장 자주 언급되는 곳은 ${mentioned[0].name}입니다. ${mentioned[0].traits[0]}.`);
      for (const b of mentioned.slice(1)) lines.push(`${b.name}의 경우 ${b.traits[1]}.`);
      break;
    case "prose":
      if (mentioned.length === 0) lines.push(`${josa(topic, "은는")} 개인 상황에 따라 맞는 곳이 다릅니다. 몇 가지 기준을 먼저 정해 보시길 권합니다.`);
      else {
        lines.push(`${josa(topic, "을를")} 고르실 때는 무엇을 중요하게 보시는지가 먼저입니다.`);
        lines.push(mentioned.map((b) => `${b.name} 쪽은 ${b.traits[1]}`).join(". ") + ".");
        lines.push("어느 곳이든 직접 조건을 비교해 보시는 것이 좋습니다.");
      }
      break;
  }
  const citeTypes = (Object.entries(mentioned[0]?.sources ?? { portal: 1 }) as [SourceType, number][]).map(([t]) => t);
  const citations = citeTypes.slice(0, 2).flatMap((t) => {
    const domain = DOMAINS[t][0];
    return domain ? [{ url: `https://${domain}/demo/${spec.key}`, domain, title: `${topic} 관련 글 (예시)`, type: t }] : [];
  });
  return {
    model_id: s.id,
    measured_at: MEASURED_AT,
    week_start: LATEST,
    route: s.collection === "serp" ? "direct" : pick(["direct", "batch"] as const),
    search_location: null,
    response_text: lines.join("\n"),
    entities: mentioned.map((b, i) => ({ id: idOf(b.slug), slug: b.slug, name: b.name, rank: i + 1, role: "answer" as const })),
    citations,
    status: "ok",
  };
}

const data = build();
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(data, null, 1) + "\n", "utf8");
console.log(`demo.json: ${Object.keys(data.byCategory).length} categories, ${Object.keys(data.results).length} questions, ${data.entities.length} brands`);
