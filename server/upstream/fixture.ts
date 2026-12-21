import { readFileSync } from "node:fs";
import type {
  BulkResultsResponse,
  CategoriesResponse,
  CategoryHistoryResponse,
  CategoryMatrixResponse,
  CategoryQuestionsResponse,
  CategoryRankingsResponse,
  EntityGraphResponse,
  EntitySearchHit,
  EntitySearchResponse,
  Meta,
  QuestionResult,
} from "../genrank/types.ts";
import type { Query, QuotaState, Upstream, UpstreamResult } from "./types.ts";

/** 예시 데이터 한 벌. scripts/make-fixtures.ts 가 만든다. 브랜드와 숫자는 모두 가상이다. */
export interface DemoDataset {
  note: string;
  meta: Meta;
  categories: CategoriesResponse;
  byCategory: Record<
    string,
    {
      rankings: CategoryRankingsResponse;
      matrix: CategoryMatrixResponse;
      history: CategoryHistoryResponse;
      questions: CategoryQuestionsResponse;
    }
  >;
  results: Record<string, QuestionResult>;
  graphs: Record<string, EntityGraphResponse>;
  entities: EntitySearchHit[];
}

const num = (v: Query[string], def: number, min: number, max: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : def;
};
const list = (v: Query[string]): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [String(v)]);

/**
 * 키가 없을 때 쓰는 GenRank.com 대역. 문서에 적힌 파라미터 뜻(limit, offset, pin, top, weeks, slugs)을
 * 그대로 따라 답하므로, 화면과 서버 로직은 실제 API 와 같은 길로 돈다.
 */
export class FixtureUpstream implements Upstream {
  readonly mode = "demo" as const;
  private readonly data: DemoDataset;

  constructor(data: DemoDataset) {
    this.data = data;
  }

  static fromFile(path: string): FixtureUpstream {
    return new FixtureUpstream(JSON.parse(readFileSync(path, "utf8")) as DemoDataset);
  }

  quota(): QuotaState {
    return { minuteRemaining: null, dayRemaining: null, monthRemaining: null, coolingDownUntil: null };
  }

  async get<T>(path: string, query: Query): Promise<UpstreamResult<T>> {
    const body = this.route(path, query);
    if (body === null) return { ok: false, status: 404, code: "NOT_FOUND", message: "No such entity, question or category in this language" };
    return { ok: true, data: body as T, origin: "demo", fetchedAt: this.data.meta.generated_at };
  }

  private route(path: string, q: Query): unknown {
    const d = this.data;
    const seg = path.split("/").filter(Boolean).map(decodeURIComponent);

    if (seg[0] === "categories" && seg.length === 1) {
      const needle = typeof q.q === "string" ? q.q.toLowerCase() : "";
      const all = d.categories.categories.filter((c) => !needle || (c.name_ko ?? "").toLowerCase().includes(needle) || c.key.includes(needle));
      const offset = num(q.offset, 0, 0, 100000);
      const limit = num(q.limit, 1000, 1, 1000);
      return { ...d.categories, total: all.length, categories: all.slice(offset, offset + limit) } satisfies CategoriesResponse;
    }

    if (seg[0] === "categories" && seg.length === 3) {
      const cat = d.byCategory[seg[1]!];
      if (!cat) return null;
      switch (seg[2]) {
        case "rankings": {
          const offset = num(q.offset, 0, 0, 10000);
          const limit = num(q.limit, 50, 1, 100);
          return { ...cat.rankings, offset, rankings: cat.rankings.rankings.slice(offset, offset + limit) } satisfies CategoryRankingsResponse;
        }
        case "matrix": {
          const limit = num(q.limit, 15, 1, 50);
          const pins = list(q.pin).slice(0, 5);
          const ranked = cat.matrix.rows.filter((r) => r.rank !== null).sort((a, b) => a.rank! - b.rank!);
          const top = ranked.slice(0, limit).map((r) => ({ ...r, pinned: pins.includes(r.id) || (r.slug !== null && pins.includes(r.slug)) }));
          const extra = cat.matrix.rows
            .filter((r) => !top.some((t) => t.id === r.id) && (pins.includes(r.id) || (r.slug !== null && pins.includes(r.slug))))
            .map((r) => ({ ...r, pinned: true }));
          return { ...cat.matrix, rows: [...top, ...extra] } satisfies CategoryMatrixResponse;
        }
        case "history": {
          const weeks = num(q.weeks, 26, 1, 104);
          const topN = num(q.top, 10, 1, 50);
          const keptWeeks = cat.history.weeks.slice(-weeks);
          const weekSet = new Set(keptWeeks.map((w) => w.week_start));
          const extraId = typeof q.entity === "string" ? q.entity : null;
          const entities = cat.history.entities
            .filter((e) => (e.current_rank !== null && e.current_rank <= topN) || e.id === extraId || e.slug === extraId);
          const ids = new Set(entities.map((e) => e.id));
          return {
            ...cat.history,
            weeks: keptWeeks,
            entities,
            points: cat.history.points.filter((p) => weekSet.has(p.week_start) && ids.has(p.entity_id)),
          } satisfies CategoryHistoryResponse;
        }
        case "questions": {
          const offset = num(q.offset, 0, 0, 100000);
          const limit = num(q.limit, 100, 1, 200);
          return { ...cat.questions, questions: cat.questions.questions.slice(offset, offset + limit) } satisfies CategoryQuestionsResponse;
        }
        default:
          return null;
      }
    }

    if (seg[0] === "questions" && seg[1] === "results" && seg.length === 2) {
      const slugs = String(q.slugs ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50);
      return {
        meta: d.meta,
        results: slugs.flatMap((s) => (d.results[s] ? [d.results[s]] : [])),
        missing: slugs.filter((s) => !d.results[s]),
        unchanged: [],
      } satisfies BulkResultsResponse;
    }

    if (seg[0] === "entities" && seg[1] === "search") {
      const needle = String(q.q ?? "").toLowerCase();
      const limit = num(q.limit, 10, 1, 20);
      const hits = d.entities
        .filter((e) => needle.length >= 2 && (e.name.toLowerCase().includes(needle) || e.aliases.some((a) => a.toLowerCase().includes(needle))))
        .slice(0, limit)
        .map((e) => ({ ...e, match: { kind: e.name.toLowerCase() === needle ? "exact" : "name", score: 1 } }));
      return { meta: d.meta, entities: hits } satisfies EntitySearchResponse;
    }

    if (seg[0] === "entities" && seg.length === 3 && seg[2] === "graph") {
      const id = seg[1]!;
      const g = d.graphs[id] ?? Object.values(d.graphs).find((x) => x.entity.slug === id);
      if (!g) return null;
      const limit = num(q.limit, 30, 1, 100);
      return { ...g, co_mentions: g.co_mentions.slice(0, limit), sources: g.sources.slice(0, limit) } satisfies EntityGraphResponse;
    }

    return null;
  }
}
