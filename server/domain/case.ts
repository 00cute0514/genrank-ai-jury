import type {
  Candidate,
  CandidateEvidence,
  CandidateList,
  CaseFile,
  CategoryList,
  DataMode,
  SearchResult,
} from "../../shared/casefile.ts";
import type {
  BulkResultsResponse,
  CategoriesResponse,
  CategoryHistoryResponse,
  CategoryMatrixResponse,
  CategoryQuestionsResponse,
  CategoryRankingsResponse,
  EntityGraphResponse,
  EntitySearchResponse,
  MatrixRow,
} from "../genrank/types.ts";
import { worstOrigin, type Upstream, type UpstreamFail, type UpstreamResult } from "../upstream/types.ts";
import { exhibitsFor } from "./exhibits.ts";
import { findingsFor } from "./findings.ts";
import { alternativesFrom, sourceMix, topDomains } from "./sources.ts";
import { trendFor } from "./trend.ts";
import { castVotes, decide, jurorsFrom } from "./verdict.ts";

const LANG = "ko";
export const MAX_CANDIDATES = 4;
export const MIN_CANDIDATES = 2;
/** 순위 흐름은 최근 8주, 상위 20위까지 읽는다 */
const HISTORY_WEEKS = 8;
const HISTORY_TOP = 20;
/** 증거물로 읽을 질문 수. /questions/results 는 질문 하나를 1건으로 센다 */
const EXHIBIT_QUESTIONS = 3;

export const genrankCategoryUrl = (key: string) => `https://www.genrank.com/ko-kr/c/${encodeURIComponent(key)}`;
export const genrankEntityUrl = (slugOrId: string) => `https://www.genrank.com/ko-kr/e/${encodeURIComponent(slugOrId)}`;

export class CaseError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter: number | undefined;
  constructor(fail: UpstreamFail) {
    super(fail.message);
    this.status = fail.status;
    this.code = fail.code;
    this.retryAfter = fail.retryAfter;
  }
}

function must<T>(r: UpstreamResult<T>): { data: T; origin: DataMode; fetchedAt: string } {
  if (!r.ok) throw new CaseError(r);
  return r;
}

export async function listCategories(up: Upstream): Promise<CategoryList> {
  const r = must(await up.get<CategoriesResponse>("/categories", { language: LANG, limit: 1000 }));
  const nameByKey = new Map(r.data.categories.map((c) => [c.key, c.name_ko ?? c.name_en]));
  const parentKeys = new Set(
    r.data.categories.map((c) => c.parent_key).filter((k): k is string => Boolean(k)),
  );
  const categories = r.data.categories
    .filter(
      (c) =>
        !parentKeys.has(c.key) &&
        c.questions > 0 &&
        c.brands >= MIN_CANDIDATES &&
        c.leaders.length >= MIN_CANDIDATES,
    )
    .map((c) => ({
      key: c.key,
      name: c.name_ko ?? c.name_en,
      parentName: c.parent_key ? nameByKey.get(c.parent_key) ?? null : null,
      brands: c.brands,
      questions: c.questions,
      leaders: c.leaders.map((l) => l.name),
    }));
  return { week: r.data.meta.week_start, dataMode: r.origin, categories };
}

export async function listCandidates(up: Upstream, key: string): Promise<CandidateList> {
  const r = must(await up.get<CategoryRankingsResponse>(`/categories/${encodeURIComponent(key)}/rankings`, { language: LANG, limit: 20 }));
  return {
    category: { key, name: r.data.category.name_ko ?? r.data.category.name_en, genrankUrl: genrankCategoryUrl(key) },
    week: r.data.week_start ?? r.data.meta.week_start,
    dataMode: r.origin,
    candidates: r.data.rankings.map((x) => ({ id: x.id, slug: x.slug, name: x.name, rank: x.rank, previousRank: x.previous_rank })),
  };
}

export async function searchEntities(up: Upstream, q: string): Promise<SearchResult> {
  const r = must(await up.get<EntitySearchResponse>("/entities/search", { language: LANG, q, limit: 8 }));
  return {
    dataMode: r.origin,
    hits: r.data.entities.map((e) => ({
      id: e.id,
      slug: e.slug,
      name: e.name,
      categories: e.categories.map((c) => ({ key: c.key, name: c.name_ko ?? c.name_en })),
    })),
  };
}

/** 요청한 후보(id 또는 slug)를 매트릭스 행에서 찾는다. 합쳐진 브랜드는 API 가 새 id 로 돌려주므로 slug 로도 맞춘다. */
function resolveCandidates(matrix: CategoryMatrixResponse, requested: string[]): { candidates: Candidate[]; rows: Map<string, MatrixRow>; notFound: string[] } {
  const rows = new Map<string, MatrixRow>();
  const picked: MatrixRow[] = [];
  const notFound: string[] = [];
  const wanted = requested.length > 0 ? requested : matrix.rows.filter((r) => r.rank !== null).slice(0, 3).map((r) => r.id);
  for (const want of wanted) {
    const row = matrix.rows.find((r) => r.id === want || r.slug === want);
    if (!row) notFound.push(want);
    else if (!picked.includes(row)) picked.push(row);
  }
  const candidates = picked.slice(0, MAX_CANDIDATES).map((r, i) => {
    rows.set(r.id, r);
    return { id: r.id, slug: r.slug, name: r.name, rank: r.rank, color: i, genrankUrl: genrankEntityUrl(r.slug ?? r.id) };
  });
  return { candidates, rows, notFound };
}

export async function buildCase(up: Upstream, categoryKey: string, requested: string[]): Promise<CaseFile> {
  const key = encodeURIComponent(categoryKey);
  const matrixRes = must(
    await up.get<CategoryMatrixResponse>(`/categories/${key}/matrix`, { language: LANG, limit: 10, pin: requested.slice(0, MAX_CANDIDATES) }),
  );
  const matrix = matrixRes.data;
  const { candidates, rows, notFound } = resolveCandidates(matrix, requested);
  if (candidates.length < MIN_CANDIDATES) {
    throw new CaseError({ ok: false, status: 422, code: "TOO_FEW_CANDIDATES", message: "이 카테고리에서 비교할 후보를 두 개 이상 찾지 못했습니다." });
  }

  const origins: DataMode[] = [matrixRes.origin];
  const partial: string[] = [];
  const take = <T>(r: UpstreamResult<T>, part: string): T | null => {
    if (!r.ok) {
      if (!partial.includes(part)) partial.push(part);
      return null;
    }
    origins.push(r.origin);
    return r.data;
  };

  const [historyRes, questionsRes, ...graphRes] = await Promise.all([
    up.get<CategoryHistoryResponse>(`/categories/${key}/history`, { language: LANG, weeks: HISTORY_WEEKS, top: HISTORY_TOP }),
    up.get<CategoryQuestionsResponse>(`/categories/${key}/questions`, { language: LANG, limit: 20 }),
    ...candidates.map((c) => up.get<EntityGraphResponse>(`/entities/${encodeURIComponent(c.id)}/graph`, { language: LANG, limit: 12 })),
  ]);
  const history = take(historyRes, "trend");
  const questions = take(questionsRes, "exhibits");
  const graphs = new Map<string, EntityGraphResponse>();
  graphRes.forEach((r, i) => {
    const g = take(r, "sources");
    if (g) graphs.set(candidates[i]!.id, g);
  });

  let results: BulkResultsResponse | null = null;
  if (questions) {
    const slugs = questions.questions
      .filter((q) => q.status === "active" && q.gate?.published !== false)
      .sort((a, b) => (b.rank.score ?? 0) - (a.rank.score ?? 0))
      .slice(0, EXHIBIT_QUESTIONS)
      .map((q) => q.slug);
    if (slugs.length > 0) results = take(await up.get<BulkResultsResponse>("/questions/results", { language: LANG, slugs: slugs.join(",") }), "exhibits");
  }

  const jurors = jurorsFrom(matrix);
  const votes = castVotes(matrix, candidates, rows);
  const verdict = decide(jurors, votes, candidates);
  const modelNames = new Map(matrix.surfaces.map((s) => [s.model_id, s.name]));

  const evidence: CandidateEvidence[] = candidates.map((c) => {
    const row = rows.get(c.id);
    const total = row?.total ?? { trials: 0, mentions: 0 };
    const t = history ? trendFor(history, c.id) : { trend: [], stability: "unranked" as const, cut: false };
    const g = graphs.get(c.id);
    return {
      candidateId: c.id,
      total: { candidateId: c.id, ...total, rate: total.trials > 0 ? total.mentions / total.trials : 0 },
      trend: t.trend,
      stability: t.stability,
      trendCut: t.cut,
      sourceMix: g ? sourceMix(g) : [],
      topDomains: g ? topDomains(g) : [],
      exhibits: results ? exhibitsFor(results.results, { id: c.id, names: [c.name] }, modelNames) : [],
    };
  });

  const weekStart = matrix.meta.week_start ?? matrix.window?.to_week ?? "";
  return {
    category: { key: categoryKey, name: matrix.category.name_ko ?? matrix.category.name_en, genrankUrl: genrankCategoryUrl(categoryKey) },
    week: { weekStart, windowFrom: matrix.window?.from_week ?? null, methodologyVersion: matrix.meta.methodology_version },
    dataMode: worstOrigin(origins),
    fetchedAt: matrixRes.fetchedAt,
    jurors,
    candidates,
    votes,
    verdict,
    findings: findingsFor(jurors, votes, verdict, candidates, evidence),
    evidence,
    alternatives: alternativesFrom(graphs, new Set(candidates.map((c) => c.id))),
    partial,
    notFound,
  };
}
