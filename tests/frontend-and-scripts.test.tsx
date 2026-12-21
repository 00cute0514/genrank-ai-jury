import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { scanText } from "../scripts/scan-secrets.ts";
import { warmCache } from "../scripts/warm-cache.ts";
import { buildCase, listCategories } from "../server/domain/case.ts";
import { FixtureUpstream } from "../server/upstream/fixture.ts";
import type { Query, Upstream, UpstreamResult } from "../server/upstream/types.ts";
import { CaseHeader } from "../src/components/CaseHeader.tsx";
import { ExhibitsSection } from "../src/components/ExhibitsSection.tsx";
import { FairnessFooter } from "../src/components/FairnessFooter.tsx";
import { JurorRollCall } from "../src/components/JurorRollCall.tsx";
import { SourcesSection } from "../src/components/SourcesSection.tsx";
import { TrendChart } from "../src/components/TrendChart.tsx";
import { VerdictSection } from "../src/components/VerdictSection.tsx";
import { buildCaseQuery, parseCaseQuery, presetsForCategories } from "../src/presets.ts";

const demo = FixtureUpstream.fromFile(join(import.meta.dirname, "..", "server", "fixtures", "demo.json"));

describe("프론트엔드 URL 쿼리 및 대표 사건 프리셋", () => {
  it("쿼리 문자열 파싱과 직렬화가 중복 후보를 걷어내고 왕복한다", () => {
    const parsed = parseCaseQuery("?category=demo-chicken&c=basakmaru,crunchbro,basakmaru,");
    expect(parsed).toEqual({
      categoryKey: "demo-chicken",
      candidates: ["basakmaru", "crunchbro"],
    });
    expect(buildCaseQuery(parsed!)).toBe("?category=demo-chicken&c=basakmaru%2Ccrunchbro");
    expect(parseCaseQuery("")).toBeNull();
  });

  it("데모 환경에서는 큐레이션된 4종 프리셋을, 라이브 환경에서는 상위 분야 프리셋을 만든다", async () => {
    const demoCats = await listCategories(demo);
    expect(presetsForCategories(demoCats.categories)).toHaveLength(4);

    const livePresets = presetsForCategories([
      { key: "services-dental", name: "치과", parentName: "의료", brands: 18, questions: 12, leaders: ["서울치과", "바른치과"] },
      { key: "tech-cloud", name: "클라우드", parentName: "IT", brands: 10, questions: 20, leaders: ["클라우드A", "클라우드B"] },
    ]);
    expect(livePresets[0]?.categoryKey).toBe("tech-cloud");
    expect(livePresets).toHaveLength(2);
  });
});

describe("평결문 UI 컴포넌트 렌더링 검증", () => {
  it("사건 기록 5개 장과 측정 주, 출처: GenRank.com, 방법론 경계, 증거 원문 하이라이트를 모두 그린다", async () => {
    const caseFile = await buildCase(demo, "demo-chicken", []);
    const html = renderToStaticMarkup(
      <div>
        <CaseHeader
          week={caseFile.week}
          fallbackWeek={null}
          dataMode={caseFile.dataMode}
          status={null}
          categoryUrl={caseFile.category.genrankUrl}
        />
        <VerdictSection caseFile={caseFile} />
        <JurorRollCall jurors={caseFile.jurors} votes={caseFile.votes} candidates={caseFile.candidates} />
        <TrendChart candidates={caseFile.candidates} evidence={caseFile.evidence} partial={false} />
        <SourcesSection candidates={caseFile.candidates} evidence={caseFile.evidence} partial={false} />
        <ExhibitsSection
          candidates={caseFile.candidates}
          evidence={caseFile.evidence}
          alternatives={caseFile.alternatives}
          partial={false}
          onAddAlternative={() => {}}
        />
        <FairnessFooter dataMode={caseFile.dataMode} fetchedAt={caseFile.fetchedAt} />
      </div>,
    );

    expect(html).toContain("2026-12-13 측정 주");
    expect(html).toContain("출처: GenRank.com");
    expect(html).toContain("4 대 2, 바삭마루 쪽으로 기울었습니다");
    expect(html).toContain("ChatGPT");
    expect(html).toContain("네이버 AI 브리핑");
    expect(html).toContain("방법론 v4.3");
    expect(html).toContain("방법론 v7.0");
    expect(html).toContain("방법론 v7.1");
    expect(html).toContain('<mark class="exhibit-highlight">바삭마루</mark>');
    expect(html).toContain("실제 품질, 판매량");
  });

  it("보조 데이터가 부분 실패(partial)한 사건에서도 깨지지 않고 안내 문구를 그린다", async () => {
    const caseFile = await buildCase(demo, "demo-earbuds", []);
    const html = renderToStaticMarkup(
      <div>
        <TrendChart candidates={caseFile.candidates} evidence={[]} partial={true} />
        <SourcesSection candidates={caseFile.candidates} evidence={[]} partial={true} />
        <ExhibitsSection
          candidates={caseFile.candidates}
          evidence={[]}
          alternatives={[]}
          partial={true}
          onAddAlternative={() => {}}
        />
      </div>,
    );
    expect(html).toContain("주차별 순위 기록을 불러오지 못했습니다");
    expect(html).toContain("인용 출처 그래프를 불러오지 못했습니다");
    expect(html).toContain("AI 답변 원문을 불러오지 못했습니다");
  });
});

describe("보안 스캐너 및 캐시 예열 스크립트", () => {
  it("scanText 는 API 키, 개인 이메일, 휴대전화 번호를 잡아내고 공식 문의 메일은 허용한다", () => {
    const sampleKey = ["grk", "secretKey123456"].join("_");
    const samplePhone = ["010", "1234", "5678"].join("-");
    const sampleEmail = ["tester01", "gmail.com"].join("@");

    const dirty = [
      `key = "${sampleKey}"`,
      `contact = "${sampleEmail}"`,
      `phone = "${samplePhone}"`,
    ].join("\n");

    const findings = scanText(dirty, "sample.ts");
    expect(findings.map((f) => f.rule)).toEqual(["genrank-api-key", "personal-email", "kr-mobile-phone"]);

    const clean = [
      "GENRANK_API_KEY=",
      "문의: hello@genrank.com",
      "예시: https://basakmaru.example",
    ].join("\n");
    expect(scanText(clean, ".env.example")).toEqual([]);
  });

  it("warmCache 는 한도 여유분 이하일 때 즉시 예열을 멈춘다", async () => {
    const lowQuotaUpstream: Upstream = {
      mode: "live",
      quota: () => ({ minuteRemaining: 8, dayRemaining: 10, monthRemaining: 500, coolingDownUntil: null }),
      get<T>(path: string, query: Query): Promise<UpstreamResult<T>> {
        return demo.get<T>(path, query);
      },
    };
    const res = await warmCache(lowQuotaUpstream, { maxCategories: 3, quotaReserve: 15 });
    expect(res.stoppedForQuota).toBe(true);
    expect(res.warmed).toHaveLength(0);
  });
});
