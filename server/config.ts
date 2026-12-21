import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ResponseCache } from "./upstream/cache.ts";
import { FixtureUpstream } from "./upstream/fixture.ts";
import { GenRankClient } from "./upstream/genrank.ts";
import type { Upstream } from "./upstream/types.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

export interface Config {
  port: number;
  apiKey: string;
  allowedOrigins: string[];
  quotaReserve: number;
  cacheDir: string;
  fixturePath: string;
  distDir: string;
}

/** .env 를 읽는다(이미 있는 환경변수가 이긴다). 따로 라이브러리를 쓰지 않는다. */
export function loadDotEnv(path: string, env: NodeJS.ProcessEnv = process.env): void {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trimStart().startsWith("#")) continue;
    const value = m[2]!.replace(/^(['"])(.*)\1$/, "$2");
    if (env[m[1]!] === undefined) env[m[1]!] = value;
  }
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT) || 8787,
    apiKey: (env.GENRANK_API_KEY ?? "").trim(),
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    quotaReserve: Number.isFinite(Number(env.QUOTA_RESERVE)) && env.QUOTA_RESERVE ? Number(env.QUOTA_RESERVE) : 15,
    cacheDir: env.CACHE_DIR ?? join(ROOT, "data", "cache"),
    fixturePath: join(ROOT, "server", "fixtures", "demo.json"),
    distDir: join(ROOT, "dist"),
  };
}

/** 키가 있으면 실제 GenRank.com, 없으면 예시 데이터. 화면은 /api/status 와 응답의 dataMode 로 어느 쪽인지 알린다. */
export function makeUpstream(cfg: Config): Upstream {
  if (cfg.apiKey) {
    return new GenRankClient({ apiKey: cfg.apiKey, cache: new ResponseCache(cfg.cacheDir), quotaReserve: cfg.quotaReserve });
  }
  return FixtureUpstream.fromFile(cfg.fixturePath);
}
