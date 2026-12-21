import type { Stability, VerdictKind } from "./casefile.ts";

export const STABILITY_LABEL: Record<Stability, string> = {
  steady: "꾸준함",
  rising: "오르는 중",
  falling: "내려가는 중",
  volatile: "오르내림 큼",
  new: "기록 짧음",
  unranked: "상위권 밖",
};

/** GenRank.com 출처 유형 9가지(API 2.6.0)의 한국어 이름 */
export const SOURCE_TYPE_LABEL: Record<string, string> = {
  portal: "포털",
  social: "SNS",
  community: "커뮤니티",
  directory: "리뷰와 지도",
  shopping: "쇼핑",
  media: "언론",
  reference: "백과와 자료",
  public: "공공기관",
  other: "기타",
};

export function sourceTypeLabel(type: string | null | undefined): string {
  return (type && SOURCE_TYPE_LABEL[type]) || "분류 전";
}

export const VERDICT_LABEL: Record<VerdictKind, string> = {
  unanimous: "만장일치",
  majority: "과반 평결",
  plurality: "근소한 우세",
  split: "의견 갈림",
  "no-evidence": "증거 부족",
};
