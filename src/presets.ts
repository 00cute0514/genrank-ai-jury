import type { CategoryOption } from "../shared/casefile.ts";

export interface CasePreset {
  id: string;
  badge: string;
  title: string;
  caption: string;
  categoryKey: string;
  candidates: string[];
}

export interface CaseSelection {
  categoryKey: string;
  candidates: string[];
}

/** 예시 데이터(demo.json)에서 바로 눌러 볼 수 있는 대표 사건 4종 */
export const DEMO_PRESETS: CasePreset[] = [
  {
    id: "chicken-majority",
    badge: "4 대 2 과반",
    title: "치킨 프랜차이즈 3파전",
    caption: "글로벌/검색 AI 네 곳과 네이버 AI 두 곳의 1순위가 갈리는 사건",
    categoryKey: "demo-chicken",
    candidates: ["basakmaru", "hwanggeum-dakjip", "crunchbro"],
  },
  {
    id: "earbuds-split",
    badge: "2 대 2 대 2 동률",
    title: "무선 이어폰 팽팽한 접전",
    caption: "머릿수는 세 갈래로 나뉘고 지수 비중과 인용 출처 성격이 갈리는 사건",
    categoryKey: "demo-earbuds",
    candidates: ["sonicwave-pro", "airlyn-3", "novabuds"],
  },
  {
    id: "water-unanimous",
    badge: "6곳 만장일치",
    title: "정수기 렌탈 전원 일치",
    caption: "여섯 배심원 모두 한 후보를 첫손에 꼽고 추격 후보 순위가 내려가는 사건",
    categoryKey: "demo-water-rental",
    candidates: ["malgeunsaem-care", "aquaon", "pureline"],
  },
  {
    id: "chicken-blindspot",
    badge: "언급 사각지대",
    title: "1위 브랜드 대 동네 통닭",
    caption: "하위권 후보를 직접 지목해 4주 내내 한 번도 언급하지 않은 AI를 짚어내는 사건",
    categoryKey: "demo-chicken",
    candidates: ["basakmaru", "yetnal-tongdak"],
  },
];

/**
 * 실시간 GenRank.com API 모드일 때도 첫 화면에서 바로 눌러 볼 수 있는 대표 사건 목록을 만든다.
 * 예시 데이터 카테고리가 있으면 큐레이션된 4종을 그대로 쓰고, 없으면 질문과 브랜드가 풍부한 상위 카테고리를 고른다.
 */
export function presetsForCategories(categories: CategoryOption[]): CasePreset[] {
  const keys = new Set(categories.map((c) => c.key));
  if (DEMO_PRESETS.every((p) => keys.has(p.categoryKey))) {
    return DEMO_PRESETS;
  }
  const ranked = [...categories]
    .filter((c) => c.leaders.length >= 2)
    .sort((a, b) => b.questions - a.questions || b.brands - a.brands)
    .slice(0, 4);

  return ranked.map((cat, idx) => ({
    id: `live-${cat.key}`,
    badge: `사건 예시 ${idx + 1}`,
    title: `${cat.name} 상위 후보 대조`,
    caption: `${cat.leaders.slice(0, 3).join(", ")} (측정 질문 ${cat.questions}개)`,
    categoryKey: cat.key,
    candidates: [],
  }));
}

/** 주소창 쿼리(?category=...&c=a,b,c)에서 사건 선택값을 읽는다. */
export function parseCaseQuery(search: string): CaseSelection | null {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const categoryKey = (params.get("category") ?? "").trim();
  if (!categoryKey) return null;
  const rawC = params.get("c") ?? "";
  const seen = new Set<string>();
  const candidates: string[] = [];
  for (const part of rawC.split(",")) {
    const trimmed = part.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    candidates.push(trimmed);
  }
  return { categoryKey, candidates };
}

/** 사건 선택값을 공유 가능한 쿼리 문자열(?category=...&c=...)로 만든다. */
export function buildCaseQuery(selection: CaseSelection): string {
  const params = new URLSearchParams();
  params.set("category", selection.categoryKey);
  if (selection.candidates.length > 0) {
    params.set("c", selection.candidates.join(","));
  }
  return `?${params.toString()}`;
}
