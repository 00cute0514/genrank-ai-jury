import { useState, type ReactNode } from "react";
import type { Alternative, Candidate, CandidateEvidence, Exhibit } from "../../shared/casefile.ts";
import { josa } from "../../shared/josa.ts";
import { weekShort } from "../../shared/week.ts";

interface ExhibitsSectionProps {
  candidates: Candidate[];
  evidence: CandidateEvidence[];
  alternatives: Alternative[];
  partial: boolean;
  onAddAlternative: (slugOrId: string) => void;
}

function highlightBrand(text: string, brandName: string): ReactNode {
  if (!brandName) return text;
  const idx = text.toLowerCase().indexOf(brandName.toLowerCase());
  if (idx < 0) return text;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + brandName.length);
  const after = text.slice(idx + brandName.length);
  return (
    <>
      {before}
      <mark className="exhibit-highlight">{match}</mark>
      {after}
    </>
  );
}

export function ExhibitsSection({
  candidates,
  evidence,
  alternatives,
  partial,
  onAddAlternative,
}: ExhibitsSectionProps) {
  const [filterId, setFilterId] = useState<string>("all");

  // 탭 선택값이 새 사건의 후보 목록에 없으면 자동으로 전체 보기로 되돌린다
  const activeFilter = filterId === "all" || candidates.some((c) => c.id === filterId) ? filterId : "all";

  const flatExhibits: { candidate: Candidate; exhibit: Exhibit; code: string }[] = [];
  candidates.forEach((cand, ci) => {
    const ev = evidence.find((e) => e.candidateId === cand.id);
    (ev?.exhibits ?? []).forEach((ex, ei) => {
      flatExhibits.push({
        candidate: cand,
        exhibit: ex,
        code: `증거 제${ci + 1}-${ei + 1}호`,
      });
    });
  });

  const visibleExhibits =
    activeFilter === "all" ? flatExhibits : flatExhibits.filter((item) => item.candidate.id === activeFilter);

  const nameById = new Map(candidates.map((c) => [c.id, c.name]));

  return (
    <section className="dossier-section" aria-labelledby="exhibits-heading" data-testid="exhibits-section">
      <div className="section-header">
        <div>
          <span className="chapter-tag">제5장 실제 AI 답변 증거물과 대안 후보</span>
          <h2 id="exhibits-heading" className="section-title">
            AI가 실제로 어떻게 말했는지 원문 발췌로 확인하기
          </h2>
        </div>
        <p className="section-desc">
          숫자만으로는 어떤 맥락에서 추천됐는지 알 수 없습니다. 각 후보의 이름이 실제로 등장한 AI 답변 문장을 배심원별로
          하나씩 뽑아 증거물로 첨부합니다.
        </p>
      </div>

      <div className="exhibit-tabs" role="tablist" aria-label="후보별 증거물 필터">
        <button
          type="button"
          role="tab"
          aria-selected={activeFilter === "all"}
          className={`exhibit-tab ${activeFilter === "all" ? "exhibit-tab--active" : ""}`}
          onClick={() => setFilterId("all")}
          data-testid="exhibit-tab-all"
        >
          전체 증거물 ({flatExhibits.length})
        </button>
        {candidates.map((cand) => {
          const count = evidence.find((e) => e.candidateId === cand.id)?.exhibits.length ?? 0;
          const selected = activeFilter === cand.id;
          return (
            <button
              key={cand.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`exhibit-tab ${selected ? `exhibit-tab--active exhibit-tab--c${cand.color}` : ""}`}
              onClick={() => setFilterId(cand.id)}
              data-testid={`exhibit-tab-${cand.slug ?? cand.id}`}
            >
              <span className={`cand-dot cand-dot--c${cand.color}`} aria-hidden="true" />
              <span>
                {cand.name} ({count})
              </span>
            </button>
          );
        })}
      </div>

      {partial && flatExhibits.length === 0 ? (
        <div className="empty-box">이번 요청에서 질문별 AI 답변 원문을 불러오지 못했습니다.</div>
      ) : visibleExhibits.length === 0 ? (
        <div className="empty-box">이 후보에 대해 발췌할 수 있는 최근 측정 답변 문장이 없습니다.</div>
      ) : (
        <div className="exhibits-list">
          {visibleExhibits.map(({ candidate, exhibit, code }) => (
            <article key={`${code}-${exhibit.modelId}-${exhibit.questionSlug}`} className="exhibit-card">
              <div className="exhibit-card__meta">
                <div className="exhibit-card__tags">
                  <span className="exhibit-code">{code}</span>
                  <span className={`cand-tag cand-tag--c${candidate.color}`}>{candidate.name}</span>
                  <strong className="exhibit-juror">{exhibit.modelName}</strong>
                </div>
                <div className="exhibit-card__right">
                  <span>{weekShort(exhibit.weekStart)}</span>
                  <span className="masthead__sep">/</span>
                  <span>답변 내 {exhibit.position}번째 언급</span>
                </div>
              </div>

              <p className="exhibit-card__question">
                <span className="exhibit-q-label">측정 질문</span>
                <span>“{exhibit.questionText}”</span>
              </p>

              <blockquote className="exhibit-card__quote">
                {highlightBrand(exhibit.excerpt, candidate.name)}
              </blockquote>
            </article>
          ))}
        </div>
      )}

      {alternatives.length > 0 ? (
        <div className="alternatives-box" data-testid="alternatives-box">
          <div className="alternatives-box__head">
            <h3 className="alternatives-box__title">놓친 후보는 없으신가요? 같은 답변에 자주 함께 거론된 브랜드</h3>
            <p className="alternatives-box__desc">
              현재 비교 중인 후보들과 동일한 AI 답변에 나란히 등장한 다른 브랜드입니다. 눌러서 바로 재심리에 올릴 수
              있습니다.
            </p>
          </div>
          <div className="alternatives-grid">
            {alternatives.map((alt) => {
              const withNames = alt.withCandidates.map((id) => nameById.get(id)).filter(Boolean);
              return (
                <div key={alt.id} className="alt-card">
                  <div className="alt-card__body">
                    <div className="alt-card__top">
                      <strong className="alt-card__name">{alt.name}</strong>
                      <span className="alt-card__count">동시 언급 {alt.answers}회</span>
                    </div>
                    {withNames.length > 0 ? (
                      <p className="alt-card__with">{withNames.join(", ")} 언급 답변에 함께 등장</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-secondary--full"
                    onClick={() => onAddAlternative(alt.slug ?? alt.id)}
                    data-testid={`add-alt-${alt.slug ?? alt.id}`}
                  >
                    {josa(alt.name, "을를")} 넣어 다시 심리
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
