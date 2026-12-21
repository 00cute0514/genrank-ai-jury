// GenRank.com 의 한 주는 KST 일요일 00:00 에 시작한다. week_start 는 그 일요일(YYYY-MM-DD).

const DAY_MS = 86_400_000;

function parseDay(day: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isNaN(d.getTime()) ? null : d;
}

function md(d: Date): string {
  return `${d.getUTCMonth() + 1}.${d.getUTCDate()}`;
}

/** "2026-12-13" → "2026년 12월 13일 주 (12.13~12.19)" */
export function weekLabel(weekStart: string): string {
  const d = parseDay(weekStart);
  if (!d) return weekStart;
  const end = new Date(d.getTime() + 6 * DAY_MS);
  return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 주 (${md(d)}~${md(end)})`;
}

/** 짧은 표기: "12.13 주" */
export function weekShort(weekStart: string): string {
  const d = parseDay(weekStart);
  return d ? `${md(d)} 주` : weekStart;
}

/** 4주 창: "11.22~12.19" (from 주 시작 ~ to 주 끝) */
export function windowLabel(fromWeek: string, toWeek: string): string {
  const a = parseDay(fromWeek);
  const b = parseDay(toWeek);
  if (!a || !b) return `${fromWeek}~${toWeek}`;
  return `${md(a)}~${md(new Date(b.getTime() + 6 * DAY_MS))}`;
}

/** 지금(KST) 기준 다음 갱신 일요일. 새 주 측정은 일요일에 시작한다. */
export function nextSundayKst(now: Date): string {
  const kst = new Date(now.getTime() + 9 * 3_600_000);
  const dow = kst.getUTCDay();
  const add = dow === 0 ? 7 : 7 - dow;
  const next = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) + add * DAY_MS);
  return next.toISOString().slice(0, 10);
}

/** 방법론 주 버전("7.1" → 7). 읽을 수 없으면 null */
export function majorVersion(v: string | null): number | null {
  if (!v) return null;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}
