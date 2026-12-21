import type { DataMode } from "../../shared/casefile.ts";

export type QueryValue = string | number | string[] | undefined;
export type Query = Record<string, QueryValue>;

export interface UpstreamOk<T> {
  ok: true;
  data: T;
  origin: DataMode;
  /** 응답을 받은 시각(ISO). X-GenRank-Stale 이 붙은 답이면 GenRank.com 이 계산한 시각 */
  fetchedAt: string;
}

export interface UpstreamFail {
  ok: false;
  status: number;
  code: string;
  message: string;
  retryAfter?: number;
}

export type UpstreamResult<T> = UpstreamOk<T> | UpstreamFail;

export interface QuotaState {
  minuteRemaining: number | null;
  dayRemaining: number | null;
  monthRemaining: number | null;
  coolingDownUntil: string | null;
}

/** GenRank.com 읽기 API 를 부르는 쪽. 실제 키로 부르는 것과 예시 데이터로 답하는 것이 같은 모양을 따른다. */
export interface Upstream {
  readonly mode: "live" | "demo";
  get<T>(path: string, query: Query): Promise<UpstreamResult<T>>;
  quota(): QuotaState;
}

/** 같은 요청이면 같은 문자열. 배열 값(pin 등)은 순서를 지키며 반복 파라미터로 편다. */
export function toSearchParams(query: Query): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of Object.keys(query).sort()) {
    const value = query[key];
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const v of value) params.append(key, v);
    else params.append(key, String(value));
  }
  return params;
}

export function cacheKey(path: string, query: Query): string {
  const qs = toSearchParams(query).toString();
  return qs ? `${path}?${qs}` : path;
}

export function originRank(o: DataMode): number {
  return { live: 0, cache: 1, stale: 2, demo: 3 }[o];
}

/** 여러 응답을 엮었을 때 화면에 보일 상태는 가장 낡은 쪽을 따른다. */
export function worstOrigin(origins: DataMode[]): DataMode {
  return origins.reduce<DataMode>((acc, o) => (originRank(o) > originRank(acc) ? o : acc), "live");
}
