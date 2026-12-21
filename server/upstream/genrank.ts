import type { ApiErrorBody } from "../genrank/types.ts";
import type { ResponseCache, CacheEntry } from "./cache.ts";
import { cacheKey, toSearchParams, type Query, type QuotaState, type Upstream, type UpstreamResult } from "./types.ts";

export const GENRANK_BASE = "https://www.genrank.com/api/v2";

export interface LiveOptions {
  apiKey: string;
  cache: ResponseCache;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** 저장된 응답을 다시 묻지 않고 쓰는 시간 */
  freshMs?: number;
  /** 하루, 한 달 남은 횟수가 이만큼 이하이면 새로 묻지 않고 저장본만 쓴다 */
  quotaReserve?: number;
  /** 분당 한도가 찼을 때 이 시간 안에 풀리면 기다린다 */
  maxWaitMs?: number;
  timeoutMs?: number;
}

const kstDay = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const kstMonth = (ms: number) => kstDay(ms).slice(0, 7);

function intHeader(h: Headers, name: string): number | null {
  const v = h.get(name);
  if (v === null || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * 실제 키로 GenRank.com 을 부른다. 키는 이 객체 안에서 Authorization 헤더로만 쓰고 어디에도 내보내지 않는다.
 * - 저장된 응답이 신선하면 묻지 않는다.
 * - 오래됐으면 ETag 로 다시 묻는다(304).
 * - 429, 503, 네트워크 오류에는 저장본을 stale 로 돌려준다.
 * - 응답 헤더의 X-RateLimit-*, X-Quota-* 를 읽어 한도를 넘기 전에 멈춘다.
 */
export class GenRankClient implements Upstream {
  readonly mode = "live" as const;
  private readonly apiKey: string;
  private readonly cache: ResponseCache;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly freshMs: number;
  private readonly quotaReserve: number;
  private readonly maxWaitMs: number;
  private readonly timeoutMs: number;
  private readonly inflight = new Map<string, Promise<UpstreamResult<unknown>>>();

  private minuteRemaining: number | null = null;
  private minuteResetAt = 0;
  private day: { on: string; remaining: number } | null = null;
  private month: { on: string; remaining: number } | null = null;
  private coolUntil = 0;

  constructor(opts: LiveOptions) {
    if (!opts.apiKey) throw new Error("GENRANK_API_KEY is empty");
    this.apiKey = opts.apiKey;
    this.cache = opts.cache;
    this.baseUrl = opts.baseUrl ?? GENRANK_BASE;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.now = opts.now ?? Date.now;
    this.freshMs = opts.freshMs ?? 3 * 3_600_000;
    this.quotaReserve = opts.quotaReserve ?? 15;
    this.maxWaitMs = opts.maxWaitMs ?? 8_000;
    this.timeoutMs = opts.timeoutMs ?? 12_000;
  }

  quota(): QuotaState {
    const t = this.now();
    return {
      minuteRemaining: t < this.minuteResetAt ? this.minuteRemaining : null,
      dayRemaining: this.day?.on === kstDay(t) ? this.day.remaining : null,
      monthRemaining: this.month?.on === kstMonth(t) ? this.month.remaining : null,
      coolingDownUntil: t < this.coolUntil ? new Date(this.coolUntil).toISOString() : null,
    };
  }

  get<T>(path: string, query: Query): Promise<UpstreamResult<T>> {
    const key = cacheKey(path, query);
    const running = this.inflight.get(key);
    if (running) return running as Promise<UpstreamResult<T>>;
    const p = this.load<T>(path, query, key).finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  private async load<T>(path: string, query: Query, key: string): Promise<UpstreamResult<T>> {
    const cached = this.cache.get(key);
    if (cached && this.now() - cached.storedAt < this.freshMs) return this.fromCache<T>(cached, "cache");

    const blocked = await this.waitForBudget();
    if (blocked) return cached ? this.fromCache<T>(cached, "stale") : blocked;

    const url = `${this.baseUrl}${path}?${toSearchParams(query).toString()}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: "application/json",
    };
    if (cached?.etag) headers["If-None-Match"] = cached.etag;

    let res: Response;
    try {
      res = await this.fetchImpl(url, { headers, signal: AbortSignal.timeout(this.timeoutMs) });
    } catch {
      return cached
        ? this.fromCache<T>(cached, "stale")
        : { ok: false, status: 503, code: "UPSTREAM_UNREACHABLE", message: "GenRank.com 에 닿지 못했습니다." };
    }
    this.readLimits(res.headers);

    if (res.status === 304 && cached) {
      const refreshed: CacheEntry = { ...cached, storedAt: this.now() };
      this.cache.set(key, refreshed);
      return this.fromCache<T>(refreshed, "cache");
    }

    if (res.ok) {
      const body = (await res.json()) as T;
      const upstreamStaleAt = res.headers.get("X-GenRank-Stale");
      const entry: CacheEntry = { body, etag: res.headers.get("ETag"), storedAt: this.now(), upstreamStaleAt };
      this.cache.set(key, entry);
      return {
        ok: true,
        data: body,
        origin: upstreamStaleAt ? "stale" : "live",
        fetchedAt: upstreamStaleAt ?? new Date(entry.storedAt).toISOString(),
      };
    }

    const retryAfter = intHeader(res.headers, "Retry-After") ?? undefined;
    if (res.status === 429 || res.status === 503) {
      if (retryAfter !== undefined) this.coolUntil = Math.max(this.coolUntil, this.now() + retryAfter * 1000);
      if (cached) return this.fromCache<T>(cached, "stale");
    }
    const problem = await readProblem(res);
    if (res.status === 401 || res.status === 403) {
      // 키 문제는 화면에 키를 드러내지 않는 말로만 알린다.
      return { ok: false, status: 502, code: "UPSTREAM_AUTH", message: "서버에 넣은 GenRank.com API 키가 거절됐습니다." };
    }
    return { ok: false, status: res.status, code: problem.code, message: problem.error, ...(retryAfter !== undefined ? { retryAfter } : {}) };
  }

  /** 한도 때문에 지금 묻지 말아야 하면 실패 값을, 물어도 되면 null 을 준다. */
  private async waitForBudget(): Promise<UpstreamResult<never> | null> {
    const t = this.now();
    if (t < this.coolUntil) {
      return { ok: false, status: 429, code: "RATE_LIMITED", message: "GenRank.com 호출 한도에 걸려 잠시 쉬는 중입니다.", retryAfter: Math.ceil((this.coolUntil - t) / 1000) };
    }
    const q = this.quota();
    if ((q.dayRemaining !== null && q.dayRemaining <= this.quotaReserve) || (q.monthRemaining !== null && q.monthRemaining <= this.quotaReserve)) {
      return { ok: false, status: 429, code: "QUOTA_GUARD", message: "오늘 쓸 수 있는 GenRank.com 호출이 거의 다 찼습니다. 저장된 응답만 보여 줍니다." };
    }
    if (q.minuteRemaining !== null && q.minuteRemaining <= 0) {
      const wait = this.minuteResetAt - t;
      if (wait > this.maxWaitMs) {
        return { ok: false, status: 429, code: "RATE_LIMITED", message: "분당 호출 한도가 찼습니다.", retryAfter: Math.ceil(wait / 1000) };
      }
      await new Promise((r) => setTimeout(r, Math.max(0, wait)));
    }
    if (this.minuteRemaining !== null) this.minuteRemaining -= 1;
    return null;
  }

  private readLimits(h: Headers): void {
    const t = this.now();
    const minute = intHeader(h, "X-RateLimit-Remaining");
    const reset = intHeader(h, "X-RateLimit-Reset");
    if (minute !== null) this.minuteRemaining = minute;
    if (reset !== null) this.minuteResetAt = reset * 1000;
    const day = intHeader(h, "X-Quota-Remaining");
    if (day !== null) this.day = { on: kstDay(t), remaining: day };
    const month = intHeader(h, "X-Quota-Month-Remaining");
    if (month !== null) this.month = { on: kstMonth(t), remaining: month };
  }

  private fromCache<T>(entry: CacheEntry, origin: "cache" | "stale"): UpstreamResult<T> {
    return {
      ok: true,
      data: entry.body as T,
      origin: entry.upstreamStaleAt ? "stale" : origin,
      fetchedAt: entry.upstreamStaleAt ?? new Date(entry.storedAt).toISOString(),
    };
  }
}

async function readProblem(res: Response): Promise<ApiErrorBody> {
  try {
    const body = (await res.json()) as Partial<ApiErrorBody>;
    return { error: String(body.error ?? res.statusText), code: String(body.code ?? `HTTP_${res.status}`) };
  } catch {
    return { error: res.statusText || "오류", code: `HTTP_${res.status}` };
  }
}
