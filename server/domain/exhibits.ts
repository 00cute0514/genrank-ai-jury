import type { Exhibit } from "../../shared/casefile.ts";
import type { AnswerResponse, QuestionResult } from "../genrank/types.ts";

export const EXCERPT_MAX = 150;

/** 마크다운 꾸밈과 링크를 걷어 내 사람이 읽는 문장만 남긴다. */
export function plainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_`~>|]+/g, "")
    .replace(/\[\d+\]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?。])\s+|\n+/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function clip(s: string, needleAt: number, max: number): string {
  if (s.length <= max) return s;
  const half = Math.floor(max / 2);
  let from = Math.max(0, needleAt - half);
  const to = Math.min(s.length, from + max);
  from = Math.max(0, to - max);
  return (from > 0 ? "…" : "") + s.slice(from, to).trim() + (to < s.length ? "…" : "");
}

/** 답변에서 그 이름이 처음 나오는 문장을 잘라 낸다. 이름이 본문에 없으면 null. */
export function excerptAround(responseText: string, names: string[], max = EXCERPT_MAX): string | null {
  const text = plainText(responseText);
  const lowered = names.map((n) => n.toLowerCase()).filter((n) => n.length > 0);
  for (const s of sentences(text)) {
    const ls = s.toLowerCase();
    for (const n of lowered) {
      const at = ls.indexOf(n);
      if (at >= 0) return clip(s, at, max);
    }
  }
  return null;
}

interface Target {
  id: string;
  names: string[];
}

/**
 * 후보마다 실제 AI 답변 발췌를 고른다. 같은 AI 의 답은 한 번만, 앞에서 언급된 답을 먼저 쓴다.
 */
export function exhibitsFor(
  results: QuestionResult[],
  target: Target,
  modelNames: Map<string, string>,
  limit = 3,
): Exhibit[] {
  const found: (Exhibit & { order: number })[] = [];
  for (const r of results) {
    for (const resp of r.responses) {
      if (resp.status !== "ok") continue;
      const hit = resp.entities.find((e) => e.id === target.id);
      if (!hit) continue;
      const excerpt = excerptAround(resp.response_text, [...target.names, hit.name]);
      if (!excerpt) continue;
      found.push({
        modelId: resp.model_id,
        modelName: modelNames.get(resp.model_id) ?? modelName(r, resp),
        questionText: r.question.text,
        questionSlug: r.question.slug,
        weekStart: resp.week_start,
        position: hit.rank,
        excerpt,
        order: hit.rank,
      });
    }
  }
  found.sort((a, b) => a.order - b.order);
  const seen = new Set<string>();
  const picked: Exhibit[] = [];
  for (const f of found) {
    if (seen.has(f.modelId)) continue;
    seen.add(f.modelId);
    const { order: _order, ...exhibit } = f;
    picked.push(exhibit);
    if (picked.length >= limit) break;
  }
  return picked;
}

function modelName(r: QuestionResult, resp: AnswerResponse): string {
  return r.models.find((m) => m.model_id === resp.model_id)?.name ?? resp.model_id;
}
