// GenRank.com 읽기 API v2.11.1 응답 중 이 서비스가 읽는 부분의 타입.
// 원문: https://www.genrank.com/api/v2/openapi.json (사본: spec/genrank-openapi.json)
// nullable 표시는 OpenAPI 문서의 nullable: true 를 그대로 옮겼다.

export type Language = "ko" | "en";
export type GeoMode = "city" | "metro" | "country";
export type SourceType =
  | "portal"
  | "social"
  | "community"
  | "directory"
  | "shopping"
  | "media"
  | "reference"
  | "public"
  | "other";

export interface Meta {
  api_version: "v2";
  language: Language;
  scope: "national" | "regional";
  region_id: string | null;
  methodology_version: string | null;
  week_start: string | null;
  measured_at: string | null;
  generated_at: string;
}

export interface CategoryRef {
  key: string;
  name_ko: string | null;
  name_en: string;
  level: number;
  geo_mode: GeoMode | null;
}

export interface Leader {
  id: string;
  slug: string | null;
  name: string;
  score: number | null;
}

export interface CategoryNode extends CategoryRef {
  parent_key: string | null;
  questions: number;
  regional_questions: number;
  brands: number;
  leaders: Leader[];
  match: { kind: "exact" | "name" | "question"; score: number } | null;
}

export interface CategoriesResponse {
  meta: Meta;
  total: number;
  categories: CategoryNode[];
}

export interface RankingRow {
  id: string;
  slug: string | null;
  name: string;
  rank: number;
  score: number | null;
  previous_rank: number | null;
}

export interface CategoryRankingsResponse {
  meta: Meta;
  category: CategoryRef;
  week_start: string | null;
  previous_week: string | null;
  methodology_version: string | null;
  total: number;
  offset: number;
  rankings: RankingRow[];
}

export interface Surface {
  model_id: string;
  name: string;
  role: "scored" | "observed";
  weight: number;
}

export interface MatrixCell {
  model_id: string;
  trials: number;
  mentions: number;
}

export interface MatrixRow {
  id: string;
  slug: string | null;
  name: string;
  rank: number | null;
  pinned: boolean;
  cells: MatrixCell[];
  total: { trials: number; mentions: number };
}

export interface CategoryMatrixResponse {
  meta: Meta;
  category: CategoryRef;
  window: { from_week: string; to_week: string } | null;
  surfaces: Surface[];
  rows: MatrixRow[];
}

export interface HistoryPoint {
  week_start: string;
  entity_id: string;
  rank: number;
  score: number | null;
}

export interface CategoryHistoryResponse {
  meta: Meta;
  category: CategoryRef;
  weeks: { week_start: string; methodology_version: string | null }[];
  entities: { id: string; slug: string | null; name: string; current_rank: number | null }[];
  points: HistoryPoint[];
}

export interface EntityGraphResponse {
  meta: Meta;
  entity: { id: string; slug: string | null; name: string };
  scope: "national" | "regional";
  window: { to_week: string | null; weeks: 4 };
  co_mentions: { id: string; slug: string | null; name: string; answers: number; questions: number; surfaces: number }[];
  sources: { domain: string; type: string | null; answers: number; questions: number; surfaces: number }[];
}

export interface CategoryQuestion {
  id: string;
  slug: string;
  text: string;
  intent: "best" | "compare" | "choose" | "transactional" | null;
  topic: string | null;
  region_id: string | null;
  status: "active" | "retired";
  retired_at: string | null;
  replaced_by: string | null;
  rank: {
    score: number | null;
    search_component: number | null;
    estimate_component: number | null;
    basis: "none" | "search_only" | "estimate_only" | "combined";
    computed_at: string | null;
  };
  signals: { naver_pc: number | null; naver_mobile: number | null; google: number | null; fetched_at: string | null } | null;
  estimates: { model_id: string; rank: number }[];
  first_measured_week: string | null;
  weeks_measured: number;
  gate: { published: boolean; entities: number; models_agreeing: number; weeks: number } | null;
}

export interface CategoryQuestionsResponse {
  meta: Meta;
  category: CategoryRef & { priority: string | null; t: string | null };
  questions: CategoryQuestion[];
  total: number;
}

export interface AnswerEntity {
  id: string;
  slug: string | null;
  name: string;
  rank: number;
  role: "answer";
}

export interface AnswerResponse {
  model_id: string;
  measured_at: string;
  week_start: string;
  route: "direct" | "openrouter" | "batch";
  search_location: null;
  response_text: string;
  entities: AnswerEntity[];
  citations: { url: string; domain: string | null; title: string | null; type: string | null }[];
  status: "ok" | "empty" | "failed";
}

export interface QuestionResult {
  question: {
    id: string;
    slug: string;
    text: string;
    status: "active" | "retired";
    replaced_by: string | null;
    region_id: string | null;
    intent: string | null;
    topic: string | null;
    categories: string[];
  };
  week_start: string | null;
  methodology_version: string | null;
  models: { model_id: string; name: string; provider: string; weight: number | null; web_search: boolean; collection: "api" | "serp" }[];
  responses: AnswerResponse[];
  cells_4w: {
    from_week: string | null;
    to_week: string | null;
    cells: { model_id: string; trials: number; mentions: number; mean_rank: number | null; cited: number | null; entity_id: string }[];
  };
  entities: { id: string; slug: string | null; name: string }[];
}

export interface BulkResultsResponse {
  meta: Meta;
  results: QuestionResult[];
  missing: string[];
  unchanged: string[];
}

export interface EntitySearchHit {
  id: string;
  slug: string | null;
  name: string;
  type: string | null;
  aliases: string[];
  website: string | null;
  region_id: string | null;
  parent_entity_id: string | null;
  categories: CategoryRef[];
  score_summary: { inclusion_rate_4w: number | null; trials_4w: number; mentions_4w: number; questions: number };
  match: { kind: string; score: number };
}

export interface EntitySearchResponse {
  meta: Meta;
  entities: EntitySearchHit[];
}

export interface ApiErrorBody {
  error: string;
  code: string;
}
