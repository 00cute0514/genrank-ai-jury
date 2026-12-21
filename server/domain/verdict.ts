import type { Ballot, Candidate, Juror, JurorVote, Tally, Verdict, VerdictKind } from "../../shared/casefile.ts";
import type { CategoryMatrixResponse, MatrixRow } from "../genrank/types.ts";

/** 두 후보의 언급률 차이가 이보다 작으면 그 AI 는 둘 사이에서 동률로 본다. */
export const TIE_EPSILON = 0.02;

export function jurorsFrom(matrix: CategoryMatrixResponse): Juror[] {
  return matrix.surfaces.map((s) => ({
    modelId: s.model_id,
    name: s.name,
    weight: s.role === "scored" ? s.weight : 0,
    voting: s.role === "scored",
  }));
}

function tallyFor(row: MatrixRow | undefined, modelId: string, candidateId: string): Tally {
  const cell = row?.cells.find((c) => c.model_id === modelId);
  const trials = cell?.trials ?? 0;
  const mentions = cell?.mentions ?? 0;
  return { candidateId, mentions, trials, rate: trials > 0 ? mentions / trials : 0 };
}

export function ballotFrom(tallies: Tally[]): Ballot {
  const ranked = [...tallies].sort((a, b) => b.rate - a.rate);
  const top = ranked[0];
  if (!top || top.mentions === 0) return { kind: "abstain" };
  const tied = ranked.filter((t) => top.rate - t.rate < TIE_EPSILON && t.mentions > 0);
  if (tied.length > 1) return { kind: "tie", candidateIds: tied.map((t) => t.candidateId) };
  const second = ranked[1];
  return { kind: "pick", candidateId: top.candidateId, margin: top.rate - (second?.rate ?? 0) };
}

/** 각 AI(배심원)가 후보들 중 누구를 가장 자주 언급했는지. 참관 AI 도 표는 보여 주되 집계에서는 뺀다. */
export function castVotes(matrix: CategoryMatrixResponse, candidates: Candidate[], rowsById: Map<string, MatrixRow>): JurorVote[] {
  return matrix.surfaces.map((s) => {
    const tallies = candidates.map((c) => tallyFor(rowsById.get(c.id), s.model_id, c.id));
    return { modelId: s.model_id, ballot: ballotFrom(tallies), tallies };
  });
}

function leaderOf(score: Record<string, number>): string | null {
  const entries = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const first = entries[0];
  if (!first || first[1] <= 0) return null;
  const second = entries[1];
  if (second && Math.abs(second[1] - first[1]) < 1e-9) return null;
  return first[0];
}

export function decide(jurors: Juror[], votes: JurorVote[], candidates: Candidate[]): Verdict {
  const votesBy: Record<string, number> = Object.fromEntries(candidates.map((c) => [c.id, 0]));
  const weightBy: Record<string, number> = Object.fromEntries(candidates.map((c) => [c.id, 0]));
  let voting = 0;
  let totalWeight = 0;

  for (const v of votes) {
    const juror = jurors.find((j) => j.modelId === v.modelId);
    if (!juror?.voting) continue;
    totalWeight += juror.weight;
    if (v.ballot.kind === "abstain") continue;
    voting += 1;
    const ids = v.ballot.kind === "pick" ? [v.ballot.candidateId] : v.ballot.candidateIds;
    for (const id of ids) {
      votesBy[id] = (votesBy[id] ?? 0) + 1 / ids.length;
      weightBy[id] = (weightBy[id] ?? 0) + juror.weight / ids.length;
    }
  }

  const weightedShare: Record<string, number> = Object.fromEntries(
    candidates.map((c) => [c.id, totalWeight > 0 ? (weightBy[c.id] ?? 0) / totalWeight : 0]),
  );
  const leaderId = leaderOf(votesBy);
  const weightedLeaderId = leaderOf(weightedShare);
  const kind = verdictKind(voting, leaderId ? votesBy[leaderId] ?? 0 : 0, leaderId);
  const nameOf = (id: string | null) => candidates.find((c) => c.id === id)?.name ?? "";

  return {
    kind,
    leaderId,
    weightedLeaderId,
    votes: votesBy,
    weightedShare,
    votingJurors: voting,
    headline: headline(kind, nameOf(leaderId), votesBy, leaderId, voting, nameOf(weightedLeaderId)),
  };
}

function verdictKind(voting: number, leaderVotes: number, leaderId: string | null): VerdictKind {
  if (voting === 0) return "no-evidence";
  if (!leaderId) return "split";
  if (leaderVotes === voting && voting >= 3) return "unanimous";
  if (leaderVotes > voting / 2) return "majority";
  return "plurality";
}

function fmtVotes(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function headline(
  kind: VerdictKind,
  leader: string,
  votes: Record<string, number>,
  leaderId: string | null,
  voting: number,
  weightedLeader: string,
): string {
  switch (kind) {
    case "no-evidence":
      return "이 후보들은 4주 동안 AI 답변에 거의 나오지 않았습니다";
    case "split":
      return weightedLeader
        ? `머릿수는 갈렸고, 지수 반영 비중으로는 ${weightedLeader} 쪽입니다`
        : "AI들의 의견이 팽팽하게 갈렸습니다";
    case "unanimous":
      return `${voting}곳 모두 ${leader} 쪽입니다`;
    case "majority":
    case "plurality": {
      const lead = leaderId ? votes[leaderId] ?? 0 : 0;
      const rest = voting - lead;
      const tail = kind === "majority" ? "기울었습니다" : "조금 앞섭니다";
      return `${fmtVotes(lead)} 대 ${fmtVotes(rest)}, ${leader} 쪽으로 ${tail}`;
    }
  }
}
