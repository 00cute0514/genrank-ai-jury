import type { ApiProblem, ServiceStatus } from "../shared/casefile.ts";
import { buildCase, CaseError, listCandidates, listCategories, MAX_CANDIDATES, searchEntities } from "./domain/case.ts";
import type { Upstream } from "./upstream/types.ts";

export const API_VERSION = "2.11.1";
const KEY_RE = /^[a-z0-9][a-z0-9-]{1,99}$/;
const ID_RE = /^[^\s/?#\\]{1,160}$/u;

export interface AppOptions {
  upstream: Upstream;
  allowedOrigins?: string[];
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": status === 200 ? "private, max-age=60" : "no-store", ...extra },
  });
}

function problem(status: number, code: string, message: string, retryAfter?: number): Response {
  const body: ApiProblem = { code, message, ...(retryAfter !== undefined ? { retryAfter } : {}) };
  return json(body, status, retryAfter !== undefined ? { "Retry-After": String(retryAfter) } : {});
}

/** 화면이 부르는 /api 경로. GenRank.com 키는 upstream 안에만 있고 여기서 나가는 응답에는 들어가지 않는다. */
export function createApiHandler({ upstream, allowedOrigins = [] }: AppOptions): (req: Request) => Promise<Response> {
  const withCors = (req: Request, res: Response): Response => {
    const origin = req.headers.get("Origin");
    if (origin && allowedOrigins.includes(origin)) {
      res.headers.set("Access-Control-Allow-Origin", origin);
      res.headers.set("Vary", "Origin");
    }
    return res;
  };

  return async (req) => {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return withCors(req, new Response(null, { status: 204, headers: { "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "600" } }));
    if (req.method !== "GET") return withCors(req, problem(405, "METHOD_NOT_ALLOWED", "GET 만 받습니다."));
    try {
      return withCors(req, await route(url, upstream));
    } catch (err) {
      if (err instanceof CaseError) return withCors(req, problem(err.status, err.code, err.message, err.retryAfter));
      console.error("[api] unexpected", err instanceof Error ? err.message : "unknown");
      return withCors(req, problem(500, "INTERNAL_ERROR", "서버 안에서 문제가 생겼습니다."));
    }
  };
}

async function route(url: URL, upstream: Upstream): Promise<Response> {
  const path = url.pathname.replace(/\/+$/, "");

  if (path === "/api/status") {
    const q = upstream.quota();
    const body: ServiceStatus = {
      mode: upstream.mode,
      apiVersion: API_VERSION,
      quota: { minuteRemaining: q.minuteRemaining, dayRemaining: q.dayRemaining, monthRemaining: q.monthRemaining },
      coolingDownUntil: q.coolingDownUntil,
    };
    return json(body, 200, { "Cache-Control": "no-store" });
  }

  if (path === "/api/categories") return json(await listCategories(upstream));

  const cand = /^\/api\/categories\/([^/]+)\/candidates$/.exec(path);
  if (cand) {
    const key = decodeURIComponent(cand[1]!);
    if (!KEY_RE.test(key)) return problem(400, "VALIDATION_ERROR", "카테고리 키 모양이 맞지 않습니다.");
    return json(await listCandidates(upstream, key));
  }

  if (path === "/api/search") {
    const q = (url.searchParams.get("q") ?? "").trim();
    if (q.length < 2 || q.length > 100) return problem(400, "VALIDATION_ERROR", "검색어는 2~100자입니다.");
    return json(await searchEntities(upstream, q));
  }

  if (path === "/api/case") {
    const key = url.searchParams.get("category") ?? "";
    if (!KEY_RE.test(key)) return problem(400, "VALIDATION_ERROR", "카테고리 키 모양이 맞지 않습니다.");
    const ids = (url.searchParams.get("c") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length > MAX_CANDIDATES) return problem(400, "VALIDATION_ERROR", `후보는 최대 ${MAX_CANDIDATES}개입니다.`);
    if (ids.some((id) => !ID_RE.test(id))) return problem(400, "VALIDATION_ERROR", "후보 id 모양이 맞지 않습니다.");
    return json(await buildCase(upstream, key, [...new Set(ids)]));
  }

  return problem(404, "NOT_FOUND", "없는 경로입니다.");
}
