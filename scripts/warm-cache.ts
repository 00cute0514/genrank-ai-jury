// 자주 여는 카테고리의 사건 파일을 미리 읽어 디스크 캐시(data/cache)를 데워 둔다.
// 순위는 주 1회 갱신되므로 서버 시작 전이나 일요일 측정 완료 직후 한 번 실행하면 호출 한도를 아낄 수 있다.
// 실행: npm run warm [카테고리키...]

import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadDotEnv, makeUpstream, readConfig, ROOT } from "../server/config.ts";
import { buildCase, listCandidates, listCategories } from "../server/domain/case.ts";
import type { Upstream } from "../server/upstream/types.ts";

export interface WarmSummary {
  mode: "live" | "demo";
  warmed: { key: string; name: string; headline: string }[];
  stoppedForQuota: boolean;
}

export async function warmCache(
  upstream: Upstream,
  options: { keys?: string[]; maxCategories?: number; quotaReserve?: number } = {},
): Promise<WarmSummary> {
  const maxCategories = options.maxCategories ?? 5;
  const reserve = options.quotaReserve ?? 15;
  const catalog = await listCategories(upstream);

  const requestedKeys = (options.keys ?? []).map((k) => k.trim()).filter(Boolean);
  const targetKeys =
    requestedKeys.length > 0
      ? requestedKeys
      : [...catalog.categories]
          .sort((a, b) => b.questions - a.questions || b.brands - a.brands)
          .slice(0, maxCategories)
          .map((c) => c.key);

  const warmed: WarmSummary["warmed"] = [];
  let stoppedForQuota = false;

  for (const key of targetKeys) {
    const q = upstream.quota();
    if ((q.dayRemaining !== null && q.dayRemaining <= reserve) || (q.monthRemaining !== null && q.monthRemaining <= reserve)) {
      stoppedForQuota = true;
      break;
    }
    await listCandidates(upstream, key);
    const caseFile = await buildCase(upstream, key, []);
    warmed.push({
      key: caseFile.category.key,
      name: caseFile.category.name,
      headline: caseFile.verdict.headline,
    });
  }

  return { mode: upstream.mode, warmed, stoppedForQuota };
}

async function main(): Promise<void> {
  loadDotEnv(join(ROOT, ".env"));
  const cfg = readConfig();
  const upstream = makeUpstream(cfg);
  const keys = process.argv.slice(2).filter((a) => !a.startsWith("-"));

  const summary = await warmCache(upstream, {
    keys,
    maxCategories: 5,
    quotaReserve: cfg.quotaReserve,
  });

  const modeNote =
    summary.mode === "live"
      ? `실시간 API 캐시 예열 (${cfg.cacheDir})`
      : "예시 데이터 검증 모드 (GENRANK_API_KEY 미설정)";
  console.log(`[warm] ${modeNote} — ${summary.warmed.length}개 사건 준비 완료`);
  for (const item of summary.warmed) {
    console.log(`  - ${item.name} (${item.key}): ${item.headline}`);
  }
  if (summary.stoppedForQuota) {
    console.log(`[warm] 하루/월간 호출 여유분(${cfg.quotaReserve}건) 보호를 위해 예열을 일찍 마쳤습니다.`);
  }
  const q = upstream.quota();
  if (q.dayRemaining !== null || q.monthRemaining !== null) {
    console.log(`[warm] 남은 한도: 일간 ${q.dayRemaining ?? "-"}건 / 월간 ${q.monthRemaining ?? "-"}건`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err: unknown) => {
    console.error("[warm] 실패:", err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
