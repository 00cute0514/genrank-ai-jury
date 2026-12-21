import type { Ballot, Candidate, Juror, JurorVote } from "../../shared/casefile.ts";

interface JurorRollCallProps {
  jurors: Juror[];
  votes: JurorVote[];
  candidates: Candidate[];
}

function ballotBadge(ballot: Ballot, candidates: Candidate[]): { label: string; colorClass: string } {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  switch (ballot.kind) {
    case "pick": {
      const picked = byId.get(ballot.candidateId);
      const marginPct = Math.round(ballot.margin * 100);
      return {
        label: `${picked?.name ?? ballot.candidateId} 우세 (+${marginPct}%p)`,
        colorClass: picked ? `ballot-pill--c${picked.color}` : "",
      };
    }
    case "tie": {
      const names = ballot.candidateIds.map((id) => byId.get(id)?.name ?? id).join(", ");
      return { label: `${names} 동률`, colorClass: "ballot-pill--tie" };
    }
    case "abstain":
      return { label: "기권 (4주 언급 0회)", colorClass: "ballot-pill--abstain" };
  }
}

export function JurorRollCall({ jurors, votes, candidates }: JurorRollCallProps) {
  const voteByModel = new Map(votes.map((v) => [v.modelId, v]));

  return (
    <section className="dossier-section" aria-labelledby="rollcall-heading" data-testid="juror-section">
      <div className="section-header">
        <div>
          <span className="chapter-tag">제2장 배심원단 개별 표결표</span>
          <h2 id="rollcall-heading" className="section-title">
            AI 서비스 여섯 곳은 각각 누구의 손을 들었는가
          </h2>
        </div>
        <p className="section-desc">
          같은 질문이라도 검색 기반 AI와 대화형 AI의 추천 성향이 다릅니다. 두 후보의 4주 언급률 차이가 2%p 미만이면 동률로
          세고, 참관 AI는 참고용으로만 표시합니다.
        </p>
      </div>

      <div className="juror-grid">
        {jurors.map((juror) => {
          const vote = voteByModel.get(juror.modelId);
          const badge = vote ? ballotBadge(vote.ballot, candidates) : { label: "기록 없음", colorClass: "" };

          return (
            <article key={juror.modelId} className={`juror-card ${!juror.voting ? "juror-card--observed" : ""}`}>
              <div className="juror-card__head">
                <div>
                  <h3 className="juror-card__name">{juror.name}</h3>
                  <span className="juror-card__weight">
                    {juror.voting ? `지수 반영 비중 ${Math.round(juror.weight * 100)}%` : "참관 배심원 (비중 미반영)"}
                  </span>
                </div>
                <span className={`ballot-pill ${badge.colorClass}`}>{badge.label}</span>
              </div>

              <div className="juror-card__tallies">
                {candidates.map((cand) => {
                  const tally = vote?.tallies.find((t) => t.candidateId === cand.id);
                  const rate = tally?.rate ?? 0;
                  const pctNum = Math.round(rate * 100);
                  const isTop =
                    (vote?.ballot.kind === "pick" && vote.ballot.candidateId === cand.id) ||
                    (vote?.ballot.kind === "tie" && vote.ballot.candidateIds.includes(cand.id));

                  return (
                    <div key={cand.id} className={`juror-tally ${isTop ? "juror-tally--top" : ""}`}>
                      <div className="juror-tally__label-row">
                        <span className="juror-tally__cand">
                          <span className={`cand-dot cand-dot--c${cand.color}`} aria-hidden="true" />
                          <span>{cand.name}</span>
                        </span>
                        <span className="juror-tally__nums">
                          <strong>{pctNum}%</strong>
                          <span className="stat-sub">
                            ({tally?.mentions ?? 0}/{tally?.trials ?? 0}회)
                          </span>
                        </span>
                      </div>
                      <div className="meter-track" aria-hidden="true">
                        <div
                          className={`meter-fill meter-fill--c${cand.color}`}
                          style={{ width: `${Math.min(100, Math.max(rate > 0 ? 3 : 0, rate * 100))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
