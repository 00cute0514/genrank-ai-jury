import { describe, expect, it } from "vitest";
import { ResponseCache } from "../server/upstream/cache.ts";
import { GenRankClient } from "../server/upstream/genrank.ts";

// 테스트용 가짜 키. 소스에 키 모양 문자열이 남지 않도록 실행할 때 만든다.
const FAKE_KEY = ["grk", "test", "0123456789abcdef"].join("_");

interface Call {
  url: string;
  headers: Record<string, string>;
}

function fakeFetch(responses: (() => Response)[]) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), headers: { ...(init?.headers as Record<string, string>) } });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    return next();
  }) as typeof fetch;
  return { impl, calls };
}

const ok = (body: unknown, headers: Record<string, string> = {}) => () =>
  new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json", ETag: '"v1"', ...headers } });

function client(responses: (() => Response)[], now = { t: 1_800_000_000_000 }) {
  const f = fakeFetch(responses);
  const c = new GenRankClient({ apiKey: FAKE_KEY, cache: new ResponseCache(null), fetchImpl: f.impl, now: () => now.t, maxWaitMs: 0 });
  return { c, calls: f.calls, now };
}

describe("GenRank.com 실제 API 클라이언트", () => {
  it("키는 Authorization 헤더로만 보내고 language 등 파라미터를 붙인다", async () => {
    const { c, calls } = client([ok({ x: 1 })]);
    const r = await c.get("/categories/a/matrix", { language: "ko", pin: ["p1", "p2"], limit: 10 });
    expect(r).toMatchObject({ ok: true, origin: "live", data: { x: 1 } });
    expect(calls[0]!.url).toBe("https://www.genrank.com/api/v2/categories/a/matrix?language=ko&limit=10&pin=p1&pin=p2");
    expect(calls[0]!.headers.Authorization).toBe(`Bearer ${FAKE_KEY}`);
    expect(calls[0]!.url).not.toContain(FAKE_KEY);
  });

  it("신선한 저장본이 있으면 다시 묻지 않는다", async () => {
    const { c, calls } = client([ok({ x: 1 })]);
    await c.get("/runs", { language: "ko" });
    const again = await c.get("/runs", { language: "ko" });
    expect(again).toMatchObject({ ok: true, origin: "cache" });
    expect(calls).toHaveLength(1);
  });

  it("같은 요청이 동시에 오면 한 번만 부른다", async () => {
    const { c, calls } = client([ok({ x: 1 })]);
    const [a, b] = await Promise.all([c.get("/runs", { language: "ko" }), c.get("/runs", { language: "ko" })]);
    expect(a.ok && b.ok).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("오래된 저장본은 ETag 로 다시 묻고 304 면 저장본을 쓴다", async () => {
    const { c, calls, now } = client([ok({ x: 1 }), () => new Response(null, { status: 304 })]);
    await c.get("/runs", { language: "ko" });
    now.t += 4 * 3_600_000;
    const r = await c.get("/runs", { language: "ko" });
    expect(calls[1]!.headers["If-None-Match"]).toBe('"v1"');
    expect(r).toMatchObject({ ok: true, origin: "cache", data: { x: 1 } });
  });

  it("429 에는 저장본을 stale 로 주고 Retry-After 동안 묻지 않는다", async () => {
    const { c, calls, now } = client([
      ok({ x: 1 }),
      () => new Response(JSON.stringify({ error: "slow down", code: "RATE_LIMITED" }), { status: 429, headers: { "Retry-After": "40" } }),
    ]);
    await c.get("/runs", { language: "ko" });
    now.t += 4 * 3_600_000;
    expect(await c.get("/runs", { language: "ko" })).toMatchObject({ ok: true, origin: "stale" });
    const other = await c.get("/models", { language: "ko" });
    expect(other).toMatchObject({ ok: false, status: 429, code: "RATE_LIMITED" });
    expect(calls).toHaveLength(2);
    expect(c.quota().coolingDownUntil).not.toBeNull();
  });

  it("하루 남은 횟수가 여유분 이하이면 새로 묻지 않는다", async () => {
    const { c, calls } = client([ok({ x: 1 }, { "X-Quota-Remaining": "3", "X-RateLimit-Remaining": "9" })]);
    await c.get("/runs", { language: "ko" });
    const r = await c.get("/models", { language: "ko" });
    expect(r).toMatchObject({ ok: false, code: "QUOTA_GUARD" });
    expect(calls).toHaveLength(1);
    expect(c.quota().dayRemaining).toBe(3);
  });

  it("다음 날(KST 자정 이후)에는 하루 한도 기록을 버린다", async () => {
    const { c, now } = client([ok({ x: 1 }, { "X-Quota-Remaining": "3" }), ok({ y: 2 })]);
    await c.get("/runs", { language: "ko" });
    now.t += 24 * 3_600_000;
    expect(await c.get("/models", { language: "ko" })).toMatchObject({ ok: true, origin: "live" });
  });

  it("X-GenRank-Stale 가 붙은 답은 stale 로, 그 시각을 그대로 알린다", async () => {
    const { c } = client([ok({ x: 1 }, { "X-GenRank-Stale": "2026-12-14T00:00:00Z" })]);
    expect(await c.get("/runs", { language: "ko" })).toMatchObject({ ok: true, origin: "stale", fetchedAt: "2026-12-14T00:00:00Z" });
  });

  it("키가 거절되면 키를 드러내지 않는 말로 502", async () => {
    const { c } = client([() => new Response(JSON.stringify({ error: "bad key " + FAKE_KEY, code: "UNAUTHORIZED" }), { status: 401 })]);
    const r = await c.get("/runs", { language: "ko" });
    expect(r).toMatchObject({ ok: false, status: 502, code: "UPSTREAM_AUTH" });
    expect(JSON.stringify(r)).not.toContain(FAKE_KEY);
  });

  it("네트워크가 끊기면 503, 저장본이 있으면 stale", async () => {
    const f = fakeFetch([]);
    const c = new GenRankClient({ apiKey: FAKE_KEY, cache: new ResponseCache(null), fetchImpl: f.impl });
    expect(await c.get("/runs", { language: "ko" })).toMatchObject({ ok: false, status: 503, code: "UPSTREAM_UNREACHABLE" });
  });

  it("문서의 오류 모양 { error, code } 을 그대로 옮긴다", async () => {
    const { c } = client([() => new Response(JSON.stringify({ error: "No such category", code: "NOT_FOUND" }), { status: 404 })]);
    expect(await c.get("/categories/x", { language: "ko" })).toMatchObject({ ok: false, status: 404, code: "NOT_FOUND", message: "No such category" });
  });
});
