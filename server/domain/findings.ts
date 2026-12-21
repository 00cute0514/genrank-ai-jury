import type { Candidate, CandidateEvidence, Finding, Juror, JurorVote, Verdict } from "../../shared/casefile.ts";
import { josa } from "../../shared/josa.ts";
import { weekShort } from "../../shared/week.ts";

/** 한 AI 의 표본(시행 수)이 이보다 적으면 조심하라고 적는다. */
export const SMALL_SAMPLE = 20;
/** 한 출처 유형이 인용의 이만큼을 차지하면 쏠림으로 적는다. */
export const SOURCE_SKEW = 0.4;

const pct = (r: number) => `${Math.round(r * 100)}%`;

/**
 * 숫자에서 바로 읽히는 사실만 문장으로 만든다. 각 문장에는 근거 숫자를 붙인다.
 * 품질이나 판매 순위처럼 들리는 말은 쓰지 않는다. "AI 가 얼마나 자주 말했나"만 말한다.
 */
export function findingsFor(
  jurors: Juror[],
  votes: JurorVote[],
  verdict: Verdict,
  candidates: Candidate[],
  evidence: CandidateEvidence[],
): Finding[] {
  const out: Finding[] = [];
  const name = (id: string) => candidates.find((c) => c.id === id)?.name ?? id;
  const voting = jurors.filter((j) => j.voting);

  // 1. 머릿수와 지수 비중이 다른 선두를 가리킬 때
  if (verdict.leaderId && verdict.weightedLeaderId && verdict.leaderId !== verdict.weightedLeaderId) {
    out.push({
      kind: "consensus",
      text: `AI 곳 수로 세면 ${name(verdict.leaderId)}, 지수에 반영되는 비중으로 세면 ${josa(name(verdict.weightedLeaderId), "이가")} 앞섭니다.`,
      evidence: `비중 합 ${pct(verdict.weightedShare[verdict.weightedLeaderId] ?? 0)} 대 ${pct(verdict.weightedShare[verdict.leaderId] ?? 0)}`,
    });
  }

  // 2. 소수 배심원에게서만 1순위인 후보 (같은 회사 서비스끼리 뭉치면 그것도 적는다)
  for (const c of candidates) {
    if (c.id === verdict.leaderId) continue;
    const won = votes.filter((v) => voting.some((j) => j.modelId === v.modelId) && v.ballot.kind === "pick" && v.ballot.candidateId === c.id);
    if (won.length === 0 || won.length * 2 >= verdict.votingJurors) continue;
    const rateOn = (v: JurorVote) => v.tallies.find((t) => t.candidateId === c.id)?.rate ?? 0;
    const rest = votes.filter((v) => voting.some((j) => j.modelId === v.modelId) && !won.includes(v));
    const avgWon = won.reduce((a, v) => a + rateOn(v), 0) / won.length;
    const avgRest = rest.length ? rest.reduce((a, v) => a + rateOn(v), 0) / rest.length : 0;
    const names = won.map((v) => jurors.find((j) => j.modelId === v.modelId)?.name ?? v.modelId);
    const providers = new Set(won.map((v) => v.modelId.split("/")[0]));
    const sameMaker = won.length > 1 && providers.size === 1;
    out.push({
      kind: "surface",
      text: `${josa(c.name, "은는")} ${names.join(", ")}에서만 1순위입니다${sameMaker ? `. ${won.length === 2 ? "두 곳" : "모두"} 같은 회사의 AI입니다` : ""}.`,
      evidence: `그곳 평균 언급률 ${pct(avgWon)}, 나머지 AI 평균 ${pct(avgRest)}`,
    });
  }

  // 3. 한 번도 말하지 않은 AI (시행은 충분한데 언급 0)
  for (const c of candidates) {
    const silent = votes.filter((v) => {
      const t = v.tallies.find((x) => x.candidateId === c.id);
      return voting.some((j) => j.modelId === v.modelId) && t && t.trials >= SMALL_SAMPLE && t.mentions === 0;
    });
    if (silent.length > 0 && silent.length < voting.length) {
      const names = silent.map((v) => jurors.find((j) => j.modelId === v.modelId)?.name ?? v.modelId);
      const t = silent[0]!.tallies.find((x) => x.candidateId === c.id)!;
      out.push({
        kind: "surface",
        text: `${names.join(", ")}: 4주 동안 ${josa(c.name, "을를")} 한 번도 말하지 않았습니다.`,
        evidence: `${names[0]} 0/${t.trials}회`,
      });
    }
  }

  // 4. 순위 흐름
  for (const e of evidence) {
    const ranked = e.trend.filter((p) => p.rank !== null);
    const first = ranked[0];
    const last = ranked.at(-1);
    if (!first || !last || first === last) continue;
    if (e.stability === "rising" || e.stability === "falling") {
      const verb = e.stability === "rising" ? "올라왔습니다" : "내려왔습니다";
      out.push({
        kind: "trend",
        text: `${josa(name(e.candidateId), "은는")} ${weekShort(first.weekStart)} ${first.rank}위에서 ${weekShort(last.weekStart)} ${last.rank}위로 ${verb}.`,
        evidence: `카테고리 순위 ${ranked.length}주 기록`,
      });
    } else if (e.stability === "volatile") {
      out.push({
        kind: "trend",
        text: `${name(e.candidateId)}의 순위는 주마다 크게 오르내립니다. 한 주의 결과만 믿기 어렵습니다.`,
        evidence: ranked.map((p) => `${p.rank}`).join(" → ") + "위",
      });
    }
  }

  // 5. 출처 쏠림 (한 유형이 인용의 40% 이상)
  for (const e of evidence) {
    const top = e.sourceMix[0];
    const total = e.sourceMix.reduce((a, s) => a + s.answers, 0);
    if (top && total >= 10 && top.share >= SOURCE_SKEW) {
      const domain = e.topDomains.find((d) => d.type === top.type)?.domain;
      out.push({
        kind: "source",
        text: `AI가 ${josa(name(e.candidateId), "을를")} 말할 때 근거로 댄 곳의 ${pct(top.share)}가 ${top.label}입니다${domain ? ` (가장 많이 인용: ${domain})` : ""}.`,
        evidence: `인용 ${total}건 중 ${top.answers}건`,
      });
    }
  }

  // 6. 표본이 작은 AI
  const thin = votes.filter((v) => voting.some((j) => j.modelId === v.modelId) && v.tallies.some((t) => t.trials > 0 && t.trials < SMALL_SAMPLE));
  if (thin.length > 0) {
    const names = thin.map((v) => jurors.find((j) => j.modelId === v.modelId)?.name ?? v.modelId);
    out.push({
      kind: "caution",
      text: `${names.join(", ")}의 표는 4주 시행 수가 적어 한두 번의 답으로도 바뀔 수 있습니다.`,
      evidence: `시행 ${SMALL_SAMPLE}회 미만`,
    });
  }

  return out;
}
