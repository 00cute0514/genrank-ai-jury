import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { scan } from "../scripts/lib/secrets.ts";

const ROOT = join(import.meta.dirname, "..");
const tmp = mkdtempSync(join(tmpdir(), "ai-jury-scan-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("키 유출 검사", () => {
  it("이 저장소(소스, 문서, 있으면 dist)에는 키도, 브라우저 직접 호출도 없다", () => {
    expect(scan(ROOT, null)).toEqual([]);
  });

  it("검사기는 심어 둔 키와 직접 호출을 실제로 잡는다", () => {
    const planted = ["grk", "planted", "9f8e7d6c5b4a"].join("_");
    mkdirSync(join(tmp, "src"), { recursive: true });
    mkdirSync(join(tmp, "dist", "assets"), { recursive: true });
    writeFileSync(join(tmp, "src", "leak.ts"), `const k = "${planted}";\n`);
    writeFileSync(join(tmp, "dist", "assets", "app.js"), `fetch("https://www.genrank.com/api/v2/runs")`);
    writeFileSync(join(tmp, "notes.md"), `내 키는 SECRETVALUE1234 입니다`);
    writeFileSync(join(tmp, ".env.example"), `GENRANK_API_KEY=abc\n`);
    const rules = scan(tmp, "SECRETVALUE1234").map((f) => `${f.file}:${f.rule}`).sort();
    expect(rules).toEqual([".env.example:env-file-assignment", "dist/assets/app.js:direct-call-in-bundle", "notes.md:env-value", "src/leak.ts:key-shape"]);
    expect(JSON.stringify(scan(tmp, "SECRETVALUE1234"))).not.toContain(planted);
  });
});
