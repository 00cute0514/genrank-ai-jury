// 서버가 화면에 넘기는 모양. 서버의 domain/ 이 만들고 src/ 가 그린다.

/** 응답이 어디서 왔는지. 화면의 데이터 배지가 이 값을 그대로 보여 준다. */
export type DataMode = "live" | "cache" | "stale" | "demo";

export interface WeekInfo {
  /** GenRank.com 측정 주의 시작 일요일(KST), YYYY-MM-DD */
  weekStart: string;
  /** 4주 누적 창의 첫 주 시작일 */
  windowFrom: string | null;
  methodologyVersion: string | null;
}

export interface Juror {
  modelId: string;
  name: string;
  /** GenRank.com 지수에 반영되는 비중(0~1). 참관(observed)이면 0 */
  weight: number;
  voting: boolean;
}

export interface Candidate {
  id: string;
  slug: string | null;
  name: string;
  /** 카테고리 순위. 순위권 밖이면 null */
  rank: number | null;
  /** 화면 색 번호 0~3 */
  color: number;
  genrankUrl: string;
}

export interface Tally {
  candidateId: string;
  mentions: number;
  trials: number;
  rate: number;
}

export type Ballot =
  | { kind: "pick"; candidateId: string; margin: number }
  | { kind: "tie"; candidateIds: string[] }
  | { kind: "abstain" };

export interface JurorVote {
  modelId: string;
  ballot: Ballot;
  tallies: Tally[];
}

export type VerdictKind = "unanimous" | "majority" | "plurality" | "split" | "no-evidence";

export interface Verdict {
  kind: VerdictKind;
  /** 머릿수로 가장 많은 표를 받은 후보. 동률이거나 증거가 없으면 null */
  leaderId: string | null;
  /** 지수 반영 비중으로 셌을 때의 선두 */
  weightedLeaderId: string | null;
  votes: Record<string, number>;
  weightedShare: Record<string, number>;
  votingJurors: number;
  headline: string;
}

export type FindingKind = "consensus" | "surface" | "trend" | "source" | "caution";

export interface Finding {
  kind: FindingKind;
  text: string;
  /** 판단 근거가 된 원래 숫자. 화면에 작게 붙는다. */
  evidence: string;
}

export type Stability = "steady" | "rising" | "falling" | "volatile" | "new" | "unranked";

export interface TrendPoint {
  weekStart: string;
  rank: number | null;
  /** 해당 주의 GenRank.com 방법론 버전 (예: "4.3", "7.0", "7.1") */
  methodologyVersion?: string | null;
}

export interface Exhibit {
  modelId: string;
  modelName: string;
  questionText: string;
  questionSlug: string;
  weekStart: string;
  /** 이 답변에서 몇 번째로 언급됐는지 */
  position: number;
  excerpt: string;
}

export interface SourceSlice {
  type: string;
  label: string;
  answers: number;
  share: number;
}

export interface CandidateEvidence {
  candidateId: string;
  total: Tally;
  trend: TrendPoint[];
  stability: Stability;
  /** 방법론 주 버전이 바뀐 구간을 잘랐으면 true */
  trendCut: boolean;
  sourceMix: SourceSlice[];
  topDomains: { domain: string; type: string; answers: number }[];
  exhibits: Exhibit[];
}

export interface Alternative {
  id: string;
  slug: string | null;
  name: string;
  /** 후보들과 같은 답변에 함께 나온 횟수의 합 */
  answers: number;
  withCandidates: string[];
}

export interface CaseFile {
  category: { key: string; name: string; genrankUrl: string };
  week: WeekInfo;
  dataMode: DataMode;
  /** 응답을 받아 온 시각(ISO). stale 이면 GenRank.com 이 그 답을 계산한 시각 */
  fetchedAt: string;
  jurors: Juror[];
  candidates: Candidate[];
  votes: JurorVote[];
  verdict: Verdict;
  findings: Finding[];
  evidence: CandidateEvidence[];
  alternatives: Alternative[];
  /** 이번에 읽지 못한 부분. 비어 있으면 전부 읽었다. */
  partial: string[];
  /** 요청했지만 이 카테고리에서 찾지 못한 후보 id */
  notFound: string[];
}

export interface CategoryOption {
  key: string;
  name: string;
  parentName: string | null;
  brands: number;
  questions: number;
  leaders: string[];
}

export interface CategoryList {
  week: string | null;
  dataMode: DataMode;
  categories: CategoryOption[];
}

export interface CandidateOption {
  id: string;
  slug: string | null;
  name: string;
  rank: number;
  previousRank: number | null;
}

export interface CandidateList {
  category: { key: string; name: string; genrankUrl: string };
  week: string | null;
  dataMode: DataMode;
  candidates: CandidateOption[];
}

export interface SearchHit {
  id: string;
  slug: string | null;
  name: string;
  categories: { key: string; name: string }[];
}

export interface SearchResult {
  dataMode: DataMode;
  hits: SearchHit[];
}

export interface ServiceStatus {
  mode: "live" | "demo";
  apiVersion: string;
  quota: { minuteRemaining: number | null; dayRemaining: number | null; monthRemaining: number | null };
  coolingDownUntil: string | null;
}

export interface ApiProblem {
  code: string;
  message: string;
  retryAfter?: number;
}
