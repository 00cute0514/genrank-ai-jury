import type { Alternative, SourceSlice } from "../../shared/casefile.ts";
import { sourceTypeLabel } from "../../shared/labels.ts";
import type { EntityGraphResponse } from "../genrank/types.ts";

/**
 * 후보를 언급한 답변들이 인용한 출처를 유형별로 묶는다.
 * 한 답변이 여러 곳을 인용하면 각각 센다(인용 횟수 기준). 화면에도 그렇게 적는다.
 */
export function sourceMix(graph: EntityGraphResponse): SourceSlice[] {
  const byType = new Map<string, number>();
  for (const s of graph.sources) {
    const type = s.type ?? "unclassified";
    byType.set(type, (byType.get(type) ?? 0) + s.answers);
  }
  const total = [...byType.values()].reduce((a, b) => a + b, 0);
  return [...byType.entries()]
    .map(([type, answers]) => ({ type, label: sourceTypeLabel(type), answers, share: total > 0 ? answers / total : 0 }))
    .sort((a, b) => b.answers - a.answers);
}

export function topDomains(graph: EntityGraphResponse, limit = 5): { domain: string; type: string; answers: number }[] {
  return [...graph.sources]
    .sort((a, b) => b.answers - a.answers)
    .slice(0, limit)
    .map((s) => ({ domain: s.domain, type: s.type ?? "unclassified", answers: s.answers }));
}

/** 후보들과 같은 답변에 자주 함께 나왔지만 후보 목록에는 없는 이름. "혹시 이것도?" */
export function alternativesFrom(graphs: Map<string, EntityGraphResponse>, candidateIds: Set<string>, limit = 4): Alternative[] {
  const acc = new Map<string, Alternative>();
  for (const [candidateId, g] of graphs) {
    for (const c of g.co_mentions) {
      if (candidateIds.has(c.id)) continue;
      const cur = acc.get(c.id) ?? { id: c.id, slug: c.slug, name: c.name, answers: 0, withCandidates: [] };
      cur.answers += c.answers;
      if (!cur.withCandidates.includes(candidateId)) cur.withCandidates.push(candidateId);
      acc.set(c.id, cur);
    }
  }
  return [...acc.values()]
    .sort((a, b) => b.withCandidates.length - a.withCandidates.length || b.answers - a.answers)
    .slice(0, limit);
}
