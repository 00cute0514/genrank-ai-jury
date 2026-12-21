import type { Stability, TrendPoint } from "../../shared/casefile.ts";
import { majorVersion } from "../../shared/week.ts";
import type { CategoryHistoryResponse } from "../genrank/types.ts";

/**
 * 비교할 수 있는 방법론 구간. API 문서(2.9.4): 3.x 와 4.x 는 비교할 수 없고,
 * 4.x, 5.x, 6.x 는 7.x 로 이어진다. 그 뒤의 주 버전은 다시 끊긴다.
 */
export function comparableEra(version: string | null): number | null {
  const major = majorVersion(version);
  if (major === null) return null;
  if (major >= 4 && major <= 7) return 4;
  return major;
}

export interface TrendResult {
  trend: TrendPoint[];
  stability: Stability;
  cut: boolean;
}

/** 카테고리 기록에서 한 후보의 주별 순위를 꺼낸다. 마지막 주와 비교할 수 없는 앞 구간은 잘라 낸다. */
export function trendFor(history: CategoryHistoryResponse, entityId: string): TrendResult {
  const weeks = history.weeks;
  const lastEra = comparableEra(weeks.at(-1)?.methodology_version ?? null);
  let start = 0;
  for (let i = weeks.length - 1; i >= 0; i--) {
    const era = comparableEra(weeks[i]?.methodology_version ?? null);
    if (era !== null && lastEra !== null && era !== lastEra) {
      start = i + 1;
      break;
    }
  }
  const kept = weeks.slice(start);
  const byWeek = new Map(history.points.filter((p) => p.entity_id === entityId).map((p) => [p.week_start, p.rank]));
  const trend = kept.map((w) => ({
    weekStart: w.week_start,
    rank: byWeek.get(w.week_start) ?? null,
    methodologyVersion: w.methodology_version ?? null,
  }));
  return { trend, stability: classify(trend), cut: start > 0 };
}

/** 처음과 끝 순위가 이만큼 벌어지면 오름/내림, 주간 평균 변동이 이만큼이면 오르내림이 크다고 본다. */
export const MOVE = 2;
export const SWING = 2;

export function classify(trend: TrendPoint[]): Stability {
  const ranked = trend.filter((p): p is { weekStart: string; rank: number } => p.rank !== null);
  if (ranked.length === 0) return "unranked";
  if (ranked.length < 3) return "new";
  const first = ranked[0]!.rank;
  const last = ranked.at(-1)!.rank;
  let jumps = 0;
  for (let i = 1; i < ranked.length; i++) jumps += Math.abs(ranked[i]!.rank - ranked[i - 1]!.rank);
  const volatility = jumps / (ranked.length - 1);
  const delta = first - last;
  if (delta >= MOVE) return "rising";
  if (delta <= -MOVE) return "falling";
  if (volatility >= SWING) return "volatile";
  return "steady";
}
