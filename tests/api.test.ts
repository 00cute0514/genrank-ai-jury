import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CaseFile, ServiceStatus } from "../shared/casefile.ts";
import { createApiHandler } from "../server/api.ts";
import { ResponseCache } from "../server/upstream/cache.ts";
import { FixtureUpstream } from "../server/upstream/fixture.ts";
import { GenRankClient } from "../server/upstream/genrank.ts";

const demo = FixtureUpstream.fromFile(join(import.meta.dirname, "..", "server", "fixtures", "demo.json"));
const api = createApiHandler({ upstream: demo, allowedOrigins: ["https://team-noa.github.io"] });
const get = (path: string, headers: Record<string, string> = {}) => api(new Request(`http://localhost${path}`, { headers }));

describe("/api 경로 (화면이 부르는 서버)", () => {
  it("상태: 키가 없으면 demo", async () => {
    const r = await get("/api/status");
    const body = (await r.json()) as ServiceStatus;
    expect(body.mode).toBe("demo");
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });

  it("사건 파일을 돌려준다", async () => {
    const r = await get("/api/case?category=demo-chicken&c=basakmaru,hwanggeum-dakjip");
    expect(r.status).toBe(200);
    const c = (await r.json()) as CaseFile;
    expect(c.candidates.map((x) => x.name)).toEqual(["바삭마루", "황금닭집"]);
    expect(c.week.weekStart).toBe("2026-12-13");
  });

  it("목록, 후보, 검색", async () => {
    expect((await get("/api/categories")).status).toBe(200);
    expect((await get("/api/categories/demo-coffee/candidates")).status).toBe(200);
    expect((await get("/api/search?q=%EB%B0%94%EC%82%AD")).status).toBe(200);
  });

  it("입력 검사: 키 모양, 후보 수, 검색어 길이", async () => {
    expect((await get("/api/case?category=../../etc")).status).toBe(400);
    expect((await get("/api/case?category=demo-chicken&c=a,b,c,d,e")).status).toBe(400);
    expect((await get("/api/case?category=demo-chicken&c=a%2Fb,c")).status).toBe(400);
    expect((await get("/api/search?q=a")).status).toBe(400);
    expect((await get("/api/categories/BAD KEY/candidates")).status).toBe(400);
  });

  it("오류 모양은 { code, message }, 없는 경로는 404", async () => {
    const r = await get("/api/nope");
    expect(r.status).toBe(404);
    expect(await r.json()).toMatchObject({ code: "NOT_FOUND" });
    const m = await api(new Request("http://localhost/api/case", { method: "POST" }));
    expect(m.status).toBe(405);
  });

  it("CORS 는 허용한 주소에만 연다 (같은 서버에서 화면을 내보내면 필요 없다)", async () => {
    const allowed = await get("/api/categories", { Origin: "https://team-noa.github.io" });
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe("https://team-noa.github.io");
    const other = await get("/api/categories", { Origin: "https://evil.example" });
    expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("실제 키로 돌 때도 응답 어디에도 키가 나오지 않는다", async () => {
    const key = ["grk", "live", "abcdefabcdef0123"].join("_");
    const seen: string[] = [];
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      seen.push(String((init?.headers as Record<string, string>).Authorization));
      const path = new URL(String(input)).pathname.replace("/api/v2", "");
      const r = await demo.get(path, Object.fromEntries(new URL(String(input)).searchParams));
      return new Response(JSON.stringify(r.ok ? r.data : { error: "x", code: "NOT_FOUND" }), { status: r.ok ? 200 : 404, headers: { "X-Quota-Remaining": "900" } });
    }) as typeof fetch;
    const live = createApiHandler({ upstream: new GenRankClient({ apiKey: key, cache: new ResponseCache(null), fetchImpl }) });
    for (const path of ["/api/status", "/api/categories", "/api/case?category=demo-chicken", "/api/search?q=%EB%B0%94%EC%82%AD"]) {
      const r = await live(new Request(`http://localhost${path}`));
      const text = await r.text();
      expect(text).not.toContain(key);
      for (const v of r.headers.values()) expect(v).not.toContain(key);
    }
    expect(seen.every((h) => h === `Bearer ${key}`)).toBe(true);
    const status = (await (await live(new Request("http://localhost/api/status"))).json()) as ServiceStatus;
    expect(status.mode).toBe("live");
    expect(status.quota.dayRemaining).toBe(900);
  });
});
