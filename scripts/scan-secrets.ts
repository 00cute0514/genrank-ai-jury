// 저장소 안에 API 키, 인증 토큰, 개인 이메일, 전화번호, 주민등록번호가 남지 않았는지 검사한다.
// 실행: npm run scan:secrets

import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT } from "../server/config.ts";

export interface SecretFinding {
  file: string;
  line: number;
  rule: string;
  preview: string;
}

const SKIP_DIRS = new Set(["node_modules", "dist", ".git", "coverage", "cache"]);
const BINARY_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".woff", ".woff2", ".ttf", ".otf", ".pdf", ".zip"]);

/** 공식 문서에 공개된 문의 주소와 예시 도메인만 예외로 둔다. */
const ALLOWED_EMAILS = new Set(["hello@genrank.com"]);
const ALLOWED_EMAIL_DOMAINS = ["example.com", "example.org", "example.net"];

interface Rule {
  name: string;
  pattern: RegExp;
  allow?: (match: string, lineText: string, relPath: string) => boolean;
}

const RULES: Rule[] = [
  {
    name: "genrank-api-key",
    pattern: /\bgrk_[A-Za-z0-9_-]{8,}\b/g,
  },
  {
    name: "ai-or-cloud-token",
    pattern: /\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/g,
  },
  {
    name: "bearer-secret",
    pattern: /Authorization:\s*["'`]?Bearer\s+([A-Za-z0-9._-]{16,})/gi,
    allow: (match) => match.includes("GENRANK_API_KEY"),
  },
  {
    name: "populated-env-key",
    pattern: /^\s*GENRANK_API_KEY\s*=\s*([^\s#]+)/gm,
    allow: (_match, lineText) => {
      const value = lineText.split("=")[1]?.trim() ?? "";
      return value === "" || value === "your_key_here" || value === "<your_key>";
    },
  },
  {
    name: "personal-email",
    pattern: /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g,
    allow: (match) => {
      const lower = match.toLowerCase();
      if (ALLOWED_EMAILS.has(lower)) return true;
      const domain = lower.split("@")[1] ?? "";
      return ALLOWED_EMAIL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
    },
  },
  {
    name: "kr-mobile-phone",
    pattern: /(?<![0-9A-Za-z-])01[016789](?:[-.\s]?\d{3,4}[-.\s]?\d{4})(?![0-9A-Za-z-])/g,
  },
  {
    name: "kr-resident-id",
    pattern: /(?<![0-9A-Za-z-])\d{6}-[1-4]\d{6}(?![0-9A-Za-z-])/g,
  },
];

function maskValue(raw: string): string {
  if (raw.length <= 6) return "***";
  return `${raw.slice(0, 3)}***${raw.slice(-2)}`;
}

export function scanText(content: string, relPath = "<memory>"): SecretFinding[] {
  const findings: SecretFinding[] = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i] ?? "";
    for (const rule of RULES) {
      const re = new RegExp(rule.pattern.source, rule.pattern.flags.replace("m", ""));
      let m: RegExpExecArray | null;
      while ((m = re.exec(lineText)) !== null) {
        const matched = m[0];
        if (rule.allow?.(matched, lineText, relPath)) continue;
        findings.push({
          file: relPath,
          line: i + 1,
          rule: rule.name,
          preview: maskValue(matched),
        });
      }
    }
  }
  return findings;
}

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "data" && statSync(full).isDirectory()) {
        // data/cache 아래 런타임 캐시는 건너뛰고 다른 파일만 본다
        for (const sub of readdirSync(full, { withFileTypes: true })) {
          if (sub.name === "cache") continue;
          const subFull = join(full, sub.name);
          if (sub.isDirectory()) walkFiles(subFull, out);
          else out.push(subFull);
        }
        continue;
      }
      walkFiles(full, out);
    } else if (entry.isFile()) {
      if (BINARY_EXTS.has(extname(entry.name).toLowerCase())) continue;
      if (entry.name === "package-lock.json") continue;
      out.push(full);
    }
  }
  return out;
}

export function scanDirectory(targetDir: string): { scannedFiles: number; findings: SecretFinding[] } {
  const files = walkFiles(targetDir);
  const findings: SecretFinding[] = [];
  for (const file of files) {
    const rel = relative(targetDir, file).replace(/\\/g, "/");
    const content = readFileSync(file, "utf8");
    findings.push(...scanText(content, rel));
  }
  return { scannedFiles: files.length, findings };
}

function main(): void {
  const extraDirs = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
  const targets = [ROOT, ...extraDirs];
  let totalFiles = 0;
  const allFindings: SecretFinding[] = [];

  for (const dir of targets) {
    const { scannedFiles, findings } = scanDirectory(dir);
    totalFiles += scannedFiles;
    allFindings.push(...findings);
  }

  if (allFindings.length > 0) {
    console.error(`[scan:secrets] 실패: 민감 정보 의심 항목 ${allFindings.length}건 발견`);
    for (const f of allFindings) {
      console.error(`  - ${f.file}:${f.line} [${f.rule}] ${f.preview}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(`[scan:secrets] 통과: ${totalFiles}개 파일 검사 완료, 노출된 키나 개인정보 0건`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
