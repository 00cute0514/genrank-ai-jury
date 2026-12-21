import type { CaseFile, FindingKind } from "../../shared/casefile.ts";
import { STABILITY_LABEL, VERDICT_LABEL } from "../../shared/labels.ts";
import { weekLabel, windowLabel } from "../../shared/week.ts";

interface VerdictSectionProps {
  caseFile: CaseFile;
}

const FINDING_LABEL: Record<FindingKind, string> = {
  consensus: "집계 기준 차이",
  surface: "배심원 편차",
  trend: "순위 흐름",
  source: "인용 출처",
  caution: "표본 주의",
};

function fmtVoteCount(n: number): string {
  return Number.isInteger(n) ? `${n}표` : `${n.toFixed(1)}표`;
}

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

export function VerdictSection({ caseFile }: VerdictSectionProps) {
  const { verdict, candidates, evidence, findings, week, category, dataMode } = caseFile;
  const totalVotes = Math.max(
    verdict.votingJurors,
    Object.values(verdict.votes).reduce((a, b) => a + b, 0),
  );
  const categorySourceHref = dataMode === "demo" ? "https://www.genrank.com/ko-kr" : category.genrankUrl;

  return (
    <section className="dossier-section verdict-card" aria-labelledby="verdict-heading" data-testid="verdict-section">
      <div className="verdict-card__top">
        <div className="verdict-card__case-id">
          <span className="chapter-tag">제1장 주문 및 평결</span>
          <span className="verdict-card__docket">
            사건 분야: <strong>{category.name}</strong>
          </span>
        </div>
        <div className="verdict-card__citation">
          <span>
            측정 기준: <strong>{week.weekStart} 측정 주</strong> ({weekLabel(week.weekStart)}
            {week.windowFrom ? `, 4주 누적 창 ${windowLabel(week.windowFrom, week.weekStart)}` : ""})
          </span>
          <span className="masthead__sep">|</span>
          <a href={categorySourceHref} target="_blank" rel="noopener noreferrer" className="inline-source-link">
            출처: GenRank.com
          </a>
        </div>
      </div>

      <div className="verdict-card__hero">
        <div className={`verdict-seal verdict-seal--${verdict.kind}`}>
          <span className="verdict-seal__sub">배심원단 평결</span>
          <strong className="verdict-seal__label">{VERDICT_LABEL[verdict.kind]}</strong>
        </div>
        <div className="verdict-card__headline-wrap">
          <h2 id="verdict-heading" className="verdict-card__headline" data-testid="verdict-headline">
            “{verdict.headline}”
          </h2>
          <p className="verdict-card__subcopy">
            지수 반영 배심원 <strong>{verdict.votingJurors}곳</strong>의 최근 4주 추천 응답 빈도를 집계한 결과입니다.
            단순 인기나 제품 품질 순위가 아니라 각 AI 서비스가 질문에 답하며 후보를 언급한 비율을 대조합니다.
          </p>
        </div>
      </div>

      <div className="tally-bars" aria-label="배심원 표수와 지수 반영 비중 비교">
        <div className="tally-bar-row">
          <div className="tally-bar-row__meta">
            <strong>배심원 머릿수 표결</strong>
            <span>누가 더 많은 AI에서 1순위로 꼽혔는가</span>
          </div>
          <div className="tally-bar-row__track-wrap">
            <div className="segmented-bar" aria-hidden="true">
              {candidates.map((cand) => {
                const v = verdict.votes[cand.id] ?? 0;
                const widthPct = totalVotes > 0 ? (v / totalVotes) * 100 : 0;
                if (v <= 0) return null;
                return (
                  <div
                    key={cand.id}
                    className={`segmented-bar__seg segmented-bar__seg--c${cand.color}`}
                    style={{ width: `${widthPct}%` }}
                  />
                );
              })}
              {totalVotes === 0 ? <div className="segmented-bar__empty" /> : null}
            </div>
            <div className="tally-Breakdown">
              {candidates.map((cand) => {
                const v = verdict.votes[cand.id] ?? 0;
                return (
                  <span key={cand.id} className="tally-chip">
                    <span className={`cand-dot cand-dot--c${cand.color}`} aria-hidden="true" />
                    <span>{cand.name}</span>
                    <strong>{fmtVoteCount(v)}</strong>
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        <div className="tally-bar-row">
          <div className="tally-bar-row__meta">
            <strong>GenRank 지수 가중 비중</strong>
            <span>각 AI의 국내 이용 비중 가중치를 곱한 우세도</span>
          </div>
          <div className="tally-bar-row__track-wrap">
            <div className="segmented-bar" aria-hidden="true">
              {candidates.map((cand) => {
                const share = verdict.weightedShare[cand.id] ?? 0;
                const widthPct = share * 100;
                if (share <= 0) return null;
                return (
                  <div
                    key={cand.id}
                    className={`segmented-bar__seg segmented-bar__seg--c${cand.color}`}
                    style={{ width: `${widthPct}%` }}
                  />
                );
              })}
              {Object.values(verdict.weightedShare).every((s) => s <= 0) ? (
                <div className="segmented-bar__empty" />
              ) : null}
            </div>
            <div className="tally-Breakdown">
              {candidates.map((cand) => {
                const share = verdict.weightedShare[cand.id] ?? 0;
                return (
                  <span key={cand.id} className="tally-chip">
                    <span className={`cand-dot cand-dot--c${cand.color}`} aria-hidden="true" />
                    <span>{cand.name}</span>
                    <strong>{pct(share)}</strong>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="candidate-summary-grid">
        {candidates.map((cand) => {
          const ev = evidence.find((e) => e.candidateId === cand.id);
          const votes = verdict.votes[cand.id] ?? 0;
          const share = verdict.weightedShare[cand.id] ?? 0;
          const isLeader = verdict.leaderId === cand.id || (!verdict.leaderId && verdict.weightedLeaderId === cand.id);
          const entityHref = dataMode === "demo" ? "https://www.genrank.com/ko-kr" : cand.genrankUrl;

          return (
            <article
              key={cand.id}
              className={`cand-card cand-card--c${cand.color} ${isLeader ? "cand-card--leader" : ""}`}
            >
              <div className="cand-card__header">
                <span className={`cand-tag cand-tag--c${cand.color}`}>후보 {cand.color + 1}</span>
                <span className="cand-card__rank">
                  {cand.rank !== null ? `${category.name} 전체 ${cand.rank}위` : "상위 순위권 밖"}
                </span>
              </div>

              <h3 className="cand-card__name">{cand.name}</h3>

              <dl className="cand-card__stats">
                <div>
                  <dt>배심원 득표</dt>
                  <dd>
                    {fmtVoteCount(votes)} <span className="stat-sub">(비중 {pct(share)})</span>
                  </dd>
                </div>
                <div>
                  <dt>4주 평균 언급률</dt>
                  <dd>
                    {ev ? pct(ev.total.rate) : "0%"}{" "}
                    <span className="stat-sub">
                      ({ev?.total.mentions ?? 0}/{ev?.total.trials ?? 0}회)
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>최근 순위 흐름</dt>
                  <dd>{ev ? STABILITY_LABEL[ev.stability] : "기록 없음"}</dd>
                </div>
              </dl>

              <div className="cand-card__footer">
                <a href={entityHref} target="_blank" rel="noopener noreferrer" className="cand-card__link">
                  {dataMode === "demo" ? "GenRank.com 지수 안내 보기" : "GenRank.com 브랜드 기록 보기"}
                </a>
              </div>
            </article>
          );
        })}
      </div>

      {findings.length > 0 ? (
        <div className="findings-box" aria-label="핵심 심리 요지">
          <h3 className="findings-box__title">판결 이유 및 핵심 심리 요지</h3>
          <ol className="findings-list">
            {findings.map((f, idx) => (
              <li key={`${f.kind}-${idx}`} className="findings-list__item">
                <div className="findings-list__main">
                  <span className={`finding-badge finding-badge--${f.kind}`}>{FINDING_LABEL[f.kind]}</span>
                  <span className="findings-list__text">{f.text}</span>
                </div>
                <span className="findings-list__evidence">{f.evidence}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
