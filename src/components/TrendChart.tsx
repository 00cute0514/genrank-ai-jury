import type { Candidate, CandidateEvidence } from "../../shared/casefile.ts";
import { STABILITY_LABEL } from "../../shared/labels.ts";
import { weekShort } from "../../shared/week.ts";

interface TrendChartProps {
  candidates: Candidate[];
  evidence: CandidateEvidence[];
  partial: boolean;
}

interface WeekSlot {
  weekStart: string;
  version: string | null;
}

interface VersionSpan {
  version: string;
  startIdx: number;
  endIdx: number;
}

const CAND_STROKES = ["#1A3E5C", "#9A3422", "#1F5C48", "#7A4E15"];

export function TrendChart({ candidates, evidence, partial }: TrendChartProps) {
  const longest = [...evidence].sort((a, b) => b.trend.length - a.trend.length)[0];
  const weeks: WeekSlot[] = (longest?.trend ?? []).map((t) => ({
    weekStart: t.weekStart,
    version: t.methodologyVersion ?? null,
  }));

  const allRanks = evidence.flatMap((e) => e.trend.map((p) => p.rank).filter((r): r is number => r !== null));
  const anyCut = evidence.some((e) => e.trendCut);

  if (partial || weeks.length === 0) {
    return (
      <section className="dossier-section" aria-labelledby="trend-heading" data-testid="trend-section">
        <div className="section-header">
          <div>
            <span className="chapter-tag">제3장 주차별 순위 변화 추이</span>
            <h2 id="trend-heading" className="section-title">
              최근 8주 순위 흐름과 방법론 경계
            </h2>
          </div>
        </div>
        <div className="empty-box">
          이번 요청에서 주차별 순위 기록을 불러오지 못했습니다. 제1장과 제2장의 평결은 최근 4주 매트릭스 응답으로 정상
          집계되었습니다.
        </div>
      </section>
    );
  }

  const maxRank = Math.max(5, ...allRanks);
  const minRank = 1;

  // 연속된 방법론 버전 구간과 버전 전환 경계 계산
  const spans: VersionSpan[] = [];
  const boundaryIndices: number[] = [];
  weeks.forEach((w, idx) => {
    const ver = w.version ? `v${w.version}` : "버전 미상";
    const last = spans.at(-1);
    if (!last || last.version !== ver) {
      if (last) boundaryIndices.push(idx);
      spans.push({ version: ver, startIdx: idx, endIdx: idx });
    } else {
      last.endIdx = idx;
    }
  });

  const width = 760;
  const height = 296;
  const padLeft = 58;
  const padRight = 50;
  const plotTop = 62;
  const plotBottom = 238;
  const plotWidth = width - padLeft - padRight;
  const stepX = weeks.length > 1 ? plotWidth / (weeks.length - 1) : 0;

  const xOf = (idx: number) => (weeks.length > 1 ? padLeft + idx * stepX : padLeft + plotWidth / 2);
  const yOf = (rank: number) => {
    if (maxRank === minRank) return (plotTop + plotBottom) / 2;
    return plotTop + ((rank - minRank) / (maxRank - minRank)) * (plotBottom - plotTop);
  };

  // Y축 눈금 (1위부터 maxRank까지 4~5개 눈금)
  const yTicks = Array.from(new Set([1, Math.max(2, Math.round(maxRank / 2)), maxRank])).sort((a, b) => a - b);

  return (
    <section className="dossier-section" aria-labelledby="trend-heading" data-testid="trend-section">
      <div className="section-header">
        <div>
          <span className="chapter-tag">제3장 주차별 순위 변화 추이</span>
          <h2 id="trend-heading" className="section-title">
            한 주의 반짝 상승인가, 8주 내내 굳건한 흐름인가
          </h2>
        </div>
        <p className="section-desc">
          위로 갈수록 상위 순위(1위)입니다. 방법론 버전이 바뀐 주차 사이에는 수직 점선 경계를 표시해 측정 규칙 변경 시점을
          함께 대조할 수 있습니다.
        </p>
      </div>

      <div className="trend-legend">
        {candidates.map((cand) => {
          const ev = evidence.find((e) => e.candidateId === cand.id);
          return (
            <div key={cand.id} className="trend-legend__item">
              <span className={`cand-line-swatch cand-line-swatch--c${cand.color}`} aria-hidden="true" />
              <strong>{cand.name}</strong>
              <span className="trend-legend__state">{ev ? STABILITY_LABEL[ev.stability] : "기록 없음"}</span>
            </div>
          );
        })}
      </div>

      {boundaryIndices.length > 0 || anyCut ? (
        <div className="methodology-note" data-testid="methodology-boundary-note">
          <strong>방법론 버전 경계 안내:</strong>{" "}
          {boundaryIndices.length > 0 ? (
            <span>
              기록 구간 내 방법론이 <strong>{spans.map((s) => s.version).join(" → ")}</strong> 순서로 갱신되었습니다(차트
              상단 구간 막대 및 수직 점선 표시). v4.x~v7.x 구간은 연속 비교가 가능합니다.{" "}
            </span>
          ) : null}
          {anyCut ? <span>직접 비교할 수 없는 이전 주 버전 구간은 왜곡을 막기 위해 차트에서 제외했습니다.</span> : null}
        </div>
      ) : null}

      {allRanks.length === 0 ? (
        <div className="empty-box">선택한 후보들이 최근 {weeks.length}주 동안 상위 20위 안에 든 기록이 없습니다.</div>
      ) : (
        <div className="trend-chart-frame">
          <svg
            className="trend-svg"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="최근 8주 후보별 카테고리 순위 추이 및 방법론 버전 경계 차트"
          >
            {/* 상단 방법론 버전 구간 막대 */}
            {spans.map((sp) => {
              const left = sp.startIdx === 0 ? padLeft - 22 : (xOf(sp.startIdx - 1) + xOf(sp.startIdx)) / 2 + 3;
              const right =
                sp.endIdx === weeks.length - 1
                  ? padLeft + plotWidth + 32
                  : (xOf(sp.endIdx) + xOf(sp.endIdx + 1)) / 2 - 3;
              const boxW = Math.max(44, right - left);
              return (
                <g key={`${sp.version}-${sp.startIdx}`}>
                  <rect
                    x={left}
                    y={12}
                    width={boxW}
                    height={24}
                    rx={4}
                    fill="#EFE9DD"
                    stroke="#C9BFAE"
                    strokeWidth="1"
                  />
                  <text
                    x={left + boxW / 2}
                    y={28}
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="600"
                    fill="#3E3A34"
                  >
                    방법론 {sp.version}
                  </text>
                </g>
              );
            })}

            {/* 가로 순위 기준선 */}
            {yTicks.map((tick) => {
              const y = yOf(tick);
              return (
                <g key={tick}>
                  <line x1={padLeft - 8} y1={y} x2={padLeft + plotWidth + 8} y2={y} stroke="#DFD8CA" strokeWidth="1" />
                  <text x={padLeft - 14} y={y + 4} textAnchor="end" fontSize="12.5" fontWeight="600" fill="#57524A">
                    {tick}위
                  </text>
                </g>
              );
            })}

            {/* 방법론 변경 수직 점선 경계 */}
            {boundaryIndices.map((bIdx) => {
              const midX = (xOf(bIdx - 1) + xOf(bIdx)) / 2;
              return (
                <g key={`boundary-${bIdx}`}>
                  <line
                    x1={midX}
                    y1={40}
                    x2={midX}
                    y2={plotBottom + 12}
                    stroke="#8F241E"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                </g>
              );
            })}

            {/* 하단 주차 라벨 */}
            {weeks.map((w, idx) => (
              <text
                key={w.weekStart}
                x={xOf(idx)}
                y={height - 20}
                textAnchor="middle"
                fontSize="12.5"
                fontWeight={idx === weeks.length - 1 ? "700" : "500"}
                fill={idx === weeks.length - 1 ? "#161513" : "#57524A"}
              >
                {weekShort(w.weekStart).replace(" 주", "")}
              </text>
            ))}

            {/* 후보별 추이 선과 포인트 */}
            {candidates.map((cand) => {
              const ev = evidence.find((e) => e.candidateId === cand.id);
              if (!ev) return null;
              const stroke = CAND_STROKES[cand.color] ?? CAND_STROKES[0]!;
              const rankByWeek = new Map(ev.trend.map((p) => [p.weekStart, p.rank]));

              // 끊기지 않는 연속 구간별로 선분 생성
              const segments: { x: number; y: number; rank: number; weekStart: string }[][] = [];
              weeks.forEach((w, idx) => {
                const r = rankByWeek.get(w.weekStart) ?? null;
                if (r === null) {
                  segments.push([]);
                  return;
                }
                if (segments.length === 0) segments.push([]);
                segments.at(-1)!.push({ x: xOf(idx), y: yOf(r), rank: r, weekStart: w.weekStart });
              });

              return (
                <g key={cand.id}>
                  {segments
                    .filter((seg) => seg.length >= 2)
                    .map((seg, si) => (
                      <polyline
                        key={si}
                        fill="none"
                        stroke={stroke}
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={seg.map((pt) => `${pt.x},${pt.y}`).join(" ")}
                      />
                    ))}
                  {segments.flat().map((pt) => (
                    <g key={`${cand.id}-${pt.weekStart}`}>
                      <circle cx={pt.x} cy={pt.y} r="5" fill="#FCFBF7" stroke={stroke} strokeWidth="2.5" />
                    </g>
                  ))}
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* 모바일과 스크린리더에서도 모든 주차 숫자를 한 글자도 놓치지 않는 요약 기록표 */}
      <div className="trend-matrix" aria-label="후보별 주차 순위 상세 기록">
        {candidates.map((cand) => {
          const ev = evidence.find((e) => e.candidateId === cand.id);
          const rankByWeek = new Map((ev?.trend ?? []).map((p) => [p.weekStart, p.rank]));
          return (
            <div key={cand.id} className="trend-matrix__row">
              <div className="trend-matrix__head">
                <span className="juror-tally__cand">
                  <span className={`cand-dot cand-dot--c${cand.color}`} aria-hidden="true" />
                  <strong>{cand.name}</strong>
                </span>
                <span className="trend-matrix__badge">{ev ? STABILITY_LABEL[ev.stability] : "-"}</span>
              </div>
              <div className="trend-matrix__cells">
                {weeks.map((w) => {
                  const r = rankByWeek.get(w.weekStart) ?? null;
                  return (
                    <div key={w.weekStart} className="trend-cell">
                      <span className="trend-cell__wk">{weekShort(w.weekStart).replace(" 주", "")}</span>
                      <strong className="trend-cell__rk">{r !== null ? `${r}위` : "-"}</strong>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
