import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureUpstream } from "../server/upstream/fixture.ts";
import type { Query } from "../server/upstream/types.ts";
import { loadSpec } from "./openapi.ts";

const up = FixtureUpstream.fromFile(join(import.meta.dirname, "..", "server", "fixtures", "demo.json"));
const schema = loadSpec();

// 예시 데이터가 GenRank.com 공식 OpenAPI 문서의 응답 모양을 그대로 따르는지, 서버가 실제로 부르는 요청 그대로 확인한다.
const CALLS: [string, Query, string][] = [
  ["/categories", { language: "ko", limit: 1000 }, "CategoriesResponse"],
  ["/categories/demo-chicken/rankings", { language: "ko", limit: 20 }, "CategoryRankingsResponse"],
  ["/categories/demo-chicken/matrix", { language: "ko", limit: 10, pin: ["basakmaru", "kkokko-maeul"] }, "CategoryMatrixResponse"],
  ["/categories/demo-earbuds/history", { language: "ko", weeks: 8, top: 20 }, "CategoryHistoryResponse"],
  ["/categories/demo-water-rental/questions", { language: "ko", limit: 20 }, "CategoryQuestionsResponse"],
  ["/questions/results", { language: "ko", slugs: "demo-chicken-best,demo-chicken-party,nope" }, "BulkResultsResponse"],
  ["/entities/basakmaru/graph", { language: "ko", limit: 12 }, "EntityGraphResponse"],
  ["/entities/search", { language: "ko", q: "바삭", limit: 8 }, "EntitySearchResponse"],
];

describe("예시 데이터는 GenRank.com OpenAPI 2.11.1 응답 모양을 따른다", () => {
  for (const [path, query, name] of CALLS) {
    it(`${path} → ${name}`, async () => {
      const r = await up.get(path, query);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const validate = schema(name);
      const valid = validate(r.data);
      expect(validate.errors ?? []).toEqual([]);
      expect(valid).toBe(true);
    });
  }

  it("검사기는 모양이 틀린 응답을 실제로 잡아낸다", async () => {
    const r = await up.get<Record<string, unknown>>("/categories/demo-chicken/matrix", { language: "ko" });
    if (!r.ok) throw new Error("fixture");
    const broken = { ...r.data, meta: { ...(r.data.meta as object), extra_field: 1 } };
    expect(schema("CategoryMatrixResponse")(broken)).toBe(false);
  });

  it("없는 카테고리는 문서대로 404 NOT_FOUND", async () => {
    const r = await up.get("/categories/no-such/matrix", { language: "ko" });
    expect(r).toMatchObject({ ok: false, status: 404, code: "NOT_FOUND" });
  });
});
