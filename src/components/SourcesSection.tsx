import type { Candidate, CandidateEvidence } from "../../shared/casefile.ts";
import { sourceTypeLabel } from "../../shared/labels.ts";

interface SourcesSectionProps {
  candidates: Candidate[];
  evidence: CandidateEvidence[];
  partial: boolean;
}

const SOURCE_TONE: Record<string, string> = {
  portal: "src-tone--portal",
  community: "src-tone--community",
  media: "src-tone--media",
  reference: "src-tone--reference",
  shopping: "src-tone--shopping",
  directory: "src-tone--directory",
  social: "src-tone--social",
  public: "src-tone--public",
  other: "src-tone--other",
};

export function SourcesSection({ candidates, evidence, partial }: SourcesSectionProps) {
  return (
    <section className="dossier-section" aria-labelledby="sources-heading" data-testid="sources-section">
      <div className="section-header">
        <div>
          <span className="chapter-tag">제4장 인용 출처 유형과 도메인 구성</span>
          <h2 id="sources-heading" className="section-title">
            AI들은 어떤 웹사이트를 근거로 이 후보를 추천했는가
          </h2>
        </div>
        <p className="section-desc">
          최근 4주 동안 후보를 언급한 답변들이 함께 인용한 출처를 유형별로 묶었습니다(한 답변이 여러 곳을 인용하면 각각
          집계). 언론과 백과 중심인지, 블로그나 쇼핑몰 후기 중심인지 대조해 보세요.
        </p>
      </div>

      {partial && evidence.every((e) => e.sourceMix.length === 0) ? (
        <div className="empty-box">이번 요청에서 인용 출처 그래프를 불러오지 못했습니다.</div>
      ) : (
        <div className="sources-grid">
          {candidates.map((cand) => {
            const ev = evidence.find((e) => e.candidateId === cand.id);
            const mix = ev?.sourceMix ?? [];
            const domains = ev?.topDomains ?? [];
            const totalCitations = mix.reduce((acc, s) => acc + s.answers, 0);

            return (
              <article key={cand.id} className={`source-card source-card--c${cand.color}`}>
                <div className="source-card__head">
                  <span className="juror-tally__cand">
                    <span className={`cand-dot cand-dot--c${cand.color}`} aria-hidden="true" />
                    <h3 className="source-card__title">{cand.name}</h3>
                  </span>
                  <span className="source-card__total">총 인용 {totalCitations}건</span>
                </div>

                {mix.length === 0 ? (
                  <p className="empty-inline">최근 4주 답변에서 집계된 외부 링크 인용이 없습니다.</p>
                ) : (
                  <>
                    <div className="source-stack" aria-label={`${cand.name} 출처 유형 비중`}>
                      {mix.map((slice) => (
                        <div
                          key={slice.type}
                          className={`source-stack__seg ${SOURCE_TONE[slice.type] ?? "src-tone--other"}`}
                          style={{ width: `${Math.max(4, slice.share * 100)}%` }}
                          title={`${slice.label}: ${Math.round(slice.share * 100)}% (${slice.answers}건)`}
                        />
                      ))}
                    </div>

                    <ul className="source-legend">
                      {mix.slice(0, 4).map((slice) => (
                        <li key={slice.type} className="source-legend__item">
                          <span
                            className={`source-swatch ${SOURCE_TONE[slice.type] ?? "src-tone--other"}`}
                            aria-hidden="true"
                          />
                          <span className="source-legend__label">{slice.label}</span>
                          <strong className="source-legend__pct">{Math.round(slice.share * 100)}%</strong>
                          <span className="stat-sub">({slice.answers}건)</span>
                        </li>
                      ))}
                    </ul>

                    {domains.length > 0 ? (
                      <div className="domain-box">
                        <h4 className="domain-box__title">주요 인용 도메인</h4>
                        <ul className="domain-list">
                          {domains.map((d) => (
                            <li key={d.domain} className="domain-list__item">
                              <span className="domain-list__host">{d.domain}</span>
                              <span className="domain-list__meta">
                                <span className="domain-type-tag">{sourceTypeLabel(d.type)}</span>
                                <strong>{d.answers}건</strong>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
