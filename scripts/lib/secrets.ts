import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** GenRank.com 키 모양(grk_ 뒤에 영문, 숫자 12자 이상) */
export const KEY_PATTERN = /grk_[A-Za-z0-9_-]{12,}/g;
/** 브라우저 번들에서 GenRank.com API 를 직접 부르는 흔적 */
export const DIRECT_CALL_PATTERN = /genrank\.com\/api\/v2|Bearer\s+grk_/g;

const SKIP_DIRS = new Set(["node_modules", ".git", "cache", "coverage"]);
const SKIP_FILES = new Set([".env"]);
const TEXT_EXT = /\.(ts|tsx|js|mjs|cjs|json|md|html|css|txt|yml|yaml|example|toml)$|^Dockerfile$|^\.env\.example$|^\.gitignore$/;

export interface Finding {
  file: string;
  line: number;
  rule: "key-shape" | "env-value" | "direct-call-in-bundle" | "env-file-assignment";
  sample: string;
}

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const s = statSync(full);
    if (s.isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(full, out);
    } else if (!SKIP_FILES.has(name) && TEXT_EXT.test(name)) out.push(full);
  }
}

const mask = (s: string) => (s.length <= 8 ? "****" : `${s.slice(0, 6)}…(${s.length}자)`);

/**
 * 저장소와 빌드 결과에서 키가 새는 곳을 찾는다.
 * - 키 모양 문자열
 * - .env 에 실제로 넣은 키 값 그대로
 * - dist/ 에서 GenRank.com API 를 직접 부르는 코드
 * - .env.example 에 값이 채워진 GENRANK_API_KEY
 */
export function scan(root: string, envKey: string | null): Finding[] {
  const files: string[] = [];
  walk(root, files);
  const findings: Finding[] = [];
  const dist = join(root, "dist") + sep;
  for (const file of files) {
    const rel = relative(root, file).split(sep).join("/");
    const text = readFileSync(file, "utf8");
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      for (const m of line.matchAll(KEY_PATTERN)) findings.push({ file: rel, line: i + 1, rule: "key-shape", sample: mask(m[0]) });
      if (envKey && envKey.length >= 8 && line.includes(envKey)) findings.push({ file: rel, line: i + 1, rule: "env-value", sample: mask(envKey) });
      if (file.startsWith(dist)) for (const m of line.matchAll(DIRECT_CALL_PATTERN)) findings.push({ file: rel, line: i + 1, rule: "direct-call-in-bundle", sample: m[0] });
      if (rel === ".env.example" && /^\s*GENRANK_API_KEY\s*=\s*\S+/.test(line)) findings.push({ file: rel, line: i + 1, rule: "env-file-assignment", sample: "GENRANK_API_KEY=…" });
    });
  }
  return findings;
}
