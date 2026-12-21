import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCase, CaseError, listCandidates, listCategories, searchEntities } from "../server/domain/case.ts";
import { FixtureUpstream } from "../server/upstream/fixture.ts";
import type { Query, Upstream, UpstreamResult } from "../server/upstream/types.ts";

const demo = FixtureUpstream.fromFile(join(import.meta.dirname, "..", "server", "fixtures", "demo.json"));
const name = (c: Awaited<ReturnType<typeof buildCase>>, id: string | null) => c.candidates.find((x) => x.id === id)?.name;

/** 특정 경로만 실패시키는 대역. 나머지는 예시 데이터가 답한다. */
function failing(pattern: RegExp, status = 429): Upstream {
  return {
    mode: "live",
    quota: () => demo.quota(),
    get<T>(path: string, query: Query): Promise<UpstreamResult<T>> {
      if (pattern.test(path)) return Promise.resolve({ ok: false, status, code: status === 429 ? "RATE_LIMITED" : "UNAVAILABLE", message: "x", retryAfter: 30 });
      return demo.get<T>(path, query);
    },
  };
}

describe("사건 파일 (buildCase)", () => {
  it("후보를 고르지 않으면 상위 3개로 재판을 연다: 치킨은 4 대 2 과반", async () => {
    const c = await buildCase(demo, "demo-chicken", []);
    expect(c.candidates.map((x) => x.name)).toEqual(["바삭마루", "황금닭집", "크런치브로"]);
    expect(c.verdict.kind).toBe("majority");
    expect(name(c, c.verdict.leaderId)).toBe("바삭마루");
    expect(c.verdict.headline).toBe("4 대 2, 바삭마루 쪽으로 기울었습니다");
    expect(c.week).toMatchObject({ weekStart: "2026-12-13", windowFrom: "2026-11-22", methodologyVersion: "7.1" });
    expect(c.dataMode).toBe("demo");
    expect(c.partial).toEqual([]);
  });

  it("네이버 두 곳에서만 이긴 후보를 짚어 준다", async () => {
    const c = await buildCase(demo, "demo-chicken", []);
    const f = c.findings.find((x) => x.kind === "surface" && x.text.startsWith("황금닭집은"));
    expect(f?.text).toContain("네이버 AI 브리핑, 네이버 AI탭에서만 1순위");
    expect(f?.text).toContain("두 곳 같은 회사의 AI");
  });

  it("오르는 후보의 순위 흐름을 문장으로 남긴다", async () => {
    const c = await buildCase(demo, "demo-chicken", []);
    const crunch = c.evidence.find((e) => name(c, e.candidateId) === "크런치브로")!;
    expect(crunch.stability).toBe("rising");
    expect(crunch.trend).toHaveLength(8);
    expect(c.findings.some((f) => f.kind === "trend" && f.text.startsWith("크런치브로는"))).toBe(true);
  });

  it("직접 고른 후보(slug)는 순위와 상관없이 불러오고, 한 번도 말하지 않은 AI 를 적는다", async () => {
    const c = await buildCase(demo, "demo-chicken", ["basakmaru", "yetnal-tongdak"]);
    expect(c.candidates.map((x) => x.name)).toEqual(["바삭마루", "옛날통닭공방"]);
    expect(c.findings.some((f) => f.text.startsWith("Claude: 4주 동안 옛날통닭공방을 한 번도"))).toBe(true);
  });

  it("세 후보가 2표씩 나누면 의견 갈림, 지수 비중으로는 누가 앞서는지 말한다", async () => {
    const c = await buildCase(demo, "demo-earbuds", []);
    expect(c.verdict.kind).toBe("split");
    expect(c.verdict.leaderId).toBeNull();
    expect(name(c, c.verdict.weightedLeaderId)).toBe("소닉웨이브 Pro");
    expect(c.verdict.headline).toContain("소닉웨이브 Pro 쪽");
  });

  it("여섯 곳이 모두 같은 쪽이면 만장일치, 떨어지는 후보도 보인다", async () => {
    const c = await buildCase(demo, "demo-water-rental", []);
    expect(c.verdict.kind).toBe("unanimous");
    expect(c.verdict.headline).toBe("6곳 모두 맑은샘케어 쪽입니다");
    const aqua = c.evidence.find((e) => name(c, e.candidateId) === "아쿠아온")!;
    expect(aqua.stability).toBe("falling");
  });

  it("증거물은 실제 답변에서 그 이름이 나온 문장이고, 같은 AI 는 한 번만 쓴다", async () => {
    const c = await buildCase(demo, "demo-chicken", []);
    for (const e of c.evidence) {
      const n = name(c, e.candidateId)!;
      const models = e.exhibits.map((x) => x.modelId);
      expect(new Set(models).size).toBe(models.length);
      for (const x of e.exhibits) expect(x.excerpt).toContain(n);
    }
    expect(c.evidence[0]!.exhibits.length).toBeGreaterThan(0);
  });

  it("후보 목록에 없는 '함께 거론된 이름'을 대안으로 보여 준다", async () => {
    const c = await buildCase(demo, "demo-chicken", []);
    const ids = new Set(c.candidates.map((x) => x.id));
    expect(c.alternatives.length).toBeGreaterThan(0);
    for (const a of c.alternatives) expect(ids.has(a.id)).toBe(false);
  });

  it("보조 자료(기록, 출처, 증거물)가 막혀도 평결은 내고 빠진 부분을 알린다", async () => {
    const c = await buildCase(failing(/\/(history|graph|questions)/), "demo-chicken", []);
    expect(c.verdict.kind).toBe("majority");
    expect(c.partial.sort()).toEqual(["exhibits", "sources", "trend"]);
    expect(c.evidence.every((e) => e.trend.length === 0 && e.exhibits.length === 0)).toBe(true);
  });

  it("평결의 바탕인 매트릭스가 막히면 상태와 기다릴 시간을 그대로 올린다", async () => {
    await expect(buildCase(failing(/\/matrix$/), "demo-chicken", [])).rejects.toMatchObject({ status: 429, code: "RATE_LIMITED", retryAfter: 30 });
  });

  it("후보를 하나도 못 찾으면 422", async () => {
    const err = await buildCase(demo, "demo-chicken", ["nope-a", "nope-b"]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CaseError);
    expect(err).toMatchObject({ status: 422, code: "TOO_FEW_CANDIDATES" });
  });

  it("없는 후보는 notFound 로 알려 주고 나머지로 진행한다", async () => {
    const c = await buildCase(demo, "demo-chicken", ["basakmaru", "crunchbro", "ghost-brand"]);
    expect(c.notFound).toEqual(["ghost-brand"]);
    expect(c.candidates).toHaveLength(2);
  });
});

describe("목록과 검색", () => {
  it("카테고리 목록은 비교할 수 있는 것만 (상위 분류는 뺀다)", async () => {
    const l = await listCategories(demo);
    expect(l.categories.map((c) => c.key)).toContain("demo-chicken");
    expect(l.categories.some((c) => c.key === "demo-food")).toBe(false);
    expect(l.categories.find((c) => c.key === "demo-chicken")?.parentName).toBe("외식");
    expect(l.week).toBe("2026-12-13");
  });

  it("상위 롤업 분류에 leaders 집계가 들어 있어도 하위 분류가 있으면 목록에서 뺀다", async () => {
    const rollupUpstream: Upstream = {
      mode: "live",
      quota: () => demo.quota(),
      async get<T>(path: string, query: Query): Promise<UpstreamResult<T>> {
        const res = await demo.get<T>(path, query);
        if (!res.ok || path !== "/categories") return res;
        const cloned = structuredClone(res.data) as {
          categories: Array<{ key: string; brands: number; questions: number; leaders: unknown[] }>;
        };
        const leaf = cloned.categories.find((c) => c.key === "demo-chicken")!;
        const parent = cloned.categories.find((c) => c.key === "demo-food")!;
        parent.brands = 120;
        parent.questions = 40;
        parent.leaders = leaf.leaders;
        return { ...res, data: cloned as T };
      },
    };
    const l = await listCategories(rollupUpstream);
    expect(l.categories.some((c) => c.key === "demo-food")).toBe(false);
    expect(l.categories.some((c) => c.key === "demo-chicken")).toBe(true);
  });

  it("후보 목록은 이번 주 순위와 지난주 순위를 준다", async () => {
    const l = await listCandidates(demo, "demo-chicken");
    expect(l.candidates[0]).toMatchObject({ name: "바삭마루", rank: 1 });
    expect(l.candidates.every((c) => typeof c.previousRank === "number")).toBe(true);
    expect(l.category.genrankUrl).toBe("https://www.genrank.com/ko-kr/c/demo-chicken");
  });

  it("브랜드 검색은 별칭으로도 찾는다", async () => {
    const r = await searchEntities(demo, "에어린");
    expect(r.hits.map((h) => h.name)).toContain("에어린 3");
  });
});
