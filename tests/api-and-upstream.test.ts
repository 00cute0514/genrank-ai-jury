import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApiHandler } from "../server/api.ts";
import { ResponseCache } from "../server/upstream/cache.ts";
import { FixtureUpstream } from "../server/upstream/fixture.ts";
import { GenRankClient } from "../server/upstream/genrank.ts";
import type { CaseFile, CategoryList, SearchResult, ServiceStatus } from "../shared/casefile.ts";

const demo = FixtureUpstream.fromFile(join(import.meta.dirname, "..", "server", "fixtures", "demo.json"));

describe("/api 라우트 핸들러 (createApiHandler)", () => {
  const handler = createApiHandler({
    upstream: demo,
    allowedOrigins: ["https://jury.example"],
  });

  it("GET /api/status 는 모드와 API 버전을 돌려주고 키는 포함하지 않는다", async () => {
    const res = await handler(new Request("http://localhost:8787/api/status"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as ServiceStatus;
    expect(body.mode).toBe("demo");
    expect(body.apiVersion).toBe("2.11.1");
    expect(JSON.stringify(body)).not.toContain("apiKey");
  });

  it("GET /api/categories 와 /api/categories/:key/candidates 가 정상 응답한다", async () => {
    const catRes = await handler(new Request("http://localhost:8787/api/categories"));
    expect(catRes.status).toBe(200);
    const cats = (await catRes.json()) as CategoryList;
    expect(cats.categories.length).toBeGreaterThanOrEqual(4);

    const candRes = await handler(new Request("http://localhost:8787/api/categories/demo-chicken/candidates"));
    expect(candRes.status).toBe(200);
    const cands = (await candRes.json()) as { candidates: { slug: string }[] };
    expect(cands.candidates[0]?.slug).toBe("basakmaru");
  });

  it("잘못된 파라미터와 허용되지 않은 메서드를 정확히 거절한다", async () => {
    const badCat = await handler(new Request("http://localhost:8787/api/categories/INVALID_KEY!/candidates"));
    expect(badCat.status).toBe(400);

    const shortSearch = await handler(new Request("http://localhost:8787/api/search?q=a"));
    expect(shortSearch.status).toBe(400);

    const okSearch = await handler(new Request("http://localhost:8787/api/search?q=%EB%B0%94%EC%82%AD"));
    expect(okSearch.status).toBe(200);
    const hits = (await okSearch.json()) as SearchResult;
    expect(hits.hits[0]?.name).toBe("바삭마루");

    const tooMany = await handler(
      new Request("http://localhost:8787/api/case?category=demo-chicken&c=a,b,c,d,e"),
    );
    expect(tooMany.status).toBe(400);

    const onlyOne = await handler(
      new Request("http://localhost:8787/api/case?category=demo-chicken&c=basakmaru"),
    );
    expect(onlyOne.status).toBe(422);

    const postRes = await handler(new Request("http://localhost:8787/api/status", { method: "POST" }));
    expect(postRes.status).toBe(405);

    const unknownRes = await handler(new Request("http://localhost:8787/api/nope"));
    expect(unknownRes.status).toBe(404);
  });

  it("GET /api/case 는 주별 방법론 버전과 notFound 정보를 함께 돌려준다", async () => {
    const res = await handler(
      new Request("http://localhost:8787/api/case?category=demo-chicken&c=basakmaru,crunchbro,ghost-item"),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as CaseFile;
    expect(body.notFound).toEqual(["ghost-item"]);
    expect(body.candidates.map((c) => c.slug)).toEqual(["basakmaru", "crunchbro"]);
    const versions = body.evidence[0]?.trend.map((t) => t.methodologyVersion);
    expect(versions).toContain("4.3");
    expect(versions).toContain("7.0");
    expect(versions).toContain("7.1");
  });

  it("허용된 Origin 에만 CORS 헤더를 붙인다", async () => {
    const allowed = await handler(
      new Request("http://localhost:8787/api/status", { headers: { Origin: "https://jury.example" } }),
    );
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe("https://jury.example");

    const denied = await handler(
      new Request("http://localhost:8787/api/status", { headers: { Origin: "https://other.example" } }),
    );
    expect(denied.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("GenRankClient 캐시 및 한도 보호", () => {
  const fakeKey = ["grk", "unitTestKeyOnly"].join("_");

  it("신선한 캐시 히트, ETag 304 재검증, 429 시 stale 폴백, 키 마스킹을 수행한다", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "ai-jury-cache-"));
    try {
      let nowMs = Date.parse("2026-12-19T00:00:00Z");
      let calls = 0;
      let nextStatus = 200;

      const fakeFetch: typeof fetch = async (_input, init) => {
        calls += 1;
        const headers = new Headers(init?.headers);
        expect(headers.get("Authorization")).toBe(`Bearer ${fakeKey}`);

        if (nextStatus === 304 && headers.get("If-None-Match") === '"v1"') {
          return new Response(null, {
            status: 304,
            headers: { "X-Quota-Remaining": "88", "X-Quota-Month-Remaining": "900" },
          });
        }
        if (nextStatus === 429) {
          return new Response(JSON.stringify({ error: "Too many", code: "RATE_LIMITED" }), {
            status: 429,
            headers: { "Retry-After": "15" },
          });
        }
        if (nextStatus === 401) {
          return new Response(JSON.stringify({ error: `invalid ${fakeKey}`, code: "UNAUTHORIZED" }), {
            status: 401,
          });
        }

        return new Response(JSON.stringify({ okData: true }), {
          status: 200,
          headers: {
            ETag: '"v1"',
            "X-RateLimit-Remaining": "9",
            "X-RateLimit-Reset": String(Math.floor((nowMs + 60_000) / 1000)),
            "X-Quota-Remaining": "90",
            "X-Quota-Month-Remaining": "910",
          },
        });
      };

      const cache = new ResponseCache(tempDir);
      const client = new GenRankClient({
        apiKey: fakeKey,
        cache,
        fetchImpl: fakeFetch,
        now: () => nowMs,
        freshMs: 60_000,
        quotaReserve: 10,
      });

      // 1. 첫 호출 -> live
      const first = await client.get<{ okData: boolean }>("/categories", { language: "ko" });
      expect(first).toMatchObject({ ok: true, origin: "live", data: { okData: true } });
      expect(calls).toBe(1);

      // 2. 신선 시간 내 두 번째 호출 -> 네트워크 호출 없이 cache
      const second = await client.get<{ okData: boolean }>("/categories", { language: "ko" });
      expect(second).toMatchObject({ ok: true, origin: "cache" });
      expect(calls).toBe(1);

      // 3. 만료 후 ETag 304 응답 -> cache 로 갱신
      nowMs += 120_000;
      nextStatus = 304;
      const third = await client.get<{ okData: boolean }>("/categories", { language: "ko" });
      expect(third).toMatchObject({ ok: true, origin: "cache" });
      expect(calls).toBe(2);

      // 4. 다시 만료 후 429 한도 초과 발생 -> 깨지지 않고 저장된 응답을 stale 로 반환
      nowMs += 120_000;
      nextStatus = 429;
      const fourth = await client.get<{ okData: boolean }>("/categories", { language: "ko" });
      expect(fourth).toMatchObject({ ok: true, origin: "stale" });

      // 5. 캐시가 없는 경로에서 401 인증 실패 시 키 문자열을 절대 노출하지 않는다
      nowMs += 30_000;
      nextStatus = 401;
      const authFail = await client.get("/models", { language: "ko" });
      expect(authFail.ok).toBe(false);
      if (!authFail.ok) {
        expect(authFail.code).toBe("UPSTREAM_AUTH");
        expect(authFail.message).not.toContain(fakeKey);
      }
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
