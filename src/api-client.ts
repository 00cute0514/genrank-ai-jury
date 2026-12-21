import type {
  ApiProblem,
  CandidateList,
  CaseFile,
  CategoryList,
  SearchResult,
  ServiceStatus,
} from "../shared/casefile.ts";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter: number | undefined;

  constructor(status: number, problem: ApiProblem) {
    super(problem.message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = problem.code;
    this.retryAfter = problem.retryAfter;
  }
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiClientError(0, {
      code: "NETWORK_ERROR",
      message: "서버와 연결하지 못했습니다. 네트워크 상태나 서버 실행 여부를 확인해 주세요.",
    });
  }

  if (!res.ok) {
    let body: ApiProblem = {
      code: `HTTP_${res.status}`,
      message: `요청을 처리하지 못했습니다 (상태 코드 ${res.status}).`,
    };
    try {
      const parsed = (await res.json()) as Partial<ApiProblem>;
      if (parsed && typeof parsed.message === "string") {
        body = {
          code: typeof parsed.code === "string" ? parsed.code : body.code,
          message: parsed.message,
          ...(typeof parsed.retryAfter === "number" ? { retryAfter: parsed.retryAfter } : {}),
        };
      }
    } catch {
      // JSON 응답이 아니면 기본 오류 문구를 유지한다.
    }
    throw new ApiClientError(res.status, body);
  }

  return (await res.json()) as T;
}

export function fetchStatus(signal?: AbortSignal): Promise<ServiceStatus> {
  return fetchJson<ServiceStatus>("/api/status", signal);
}

export function fetchCategories(signal?: AbortSignal): Promise<CategoryList> {
  return fetchJson<CategoryList>("/api/categories", signal);
}

export function fetchCandidates(categoryKey: string, signal?: AbortSignal): Promise<CandidateList> {
  return fetchJson<CandidateList>(`/api/categories/${encodeURIComponent(categoryKey)}/candidates`, signal);
}

export function fetchSearch(query: string, signal?: AbortSignal): Promise<SearchResult> {
  const params = new URLSearchParams({ q: query });
  return fetchJson<SearchResult>(`/api/search?${params.toString()}`, signal);
}

export function fetchCaseFile(categoryKey: string, candidates: string[], signal?: AbortSignal): Promise<CaseFile> {
  const params = new URLSearchParams({ category: categoryKey });
  if (candidates.length > 0) {
    params.set("c", candidates.join(","));
  }
  return fetchJson<CaseFile>(`/api/case?${params.toString()}`, signal);
}
