import { describe, expect, it } from "vitest";
import type { Candidate, Juror, JurorVote } from "../shared/casefile.ts";
import { ballotFrom, decide, TIE_EPSILON } from "../server/domain/verdict.ts";
import { classify, comparableEra, trendFor } from "../server/domain/trend.ts";
import { excerptAround, exhibitsFor, plainText } from "../server/domain/exhibits.ts";
import { josa } from "../shared/josa.ts";
import { nextSundayKst, weekLabel, windowLabel } from "../shared/week.ts";
import type { CategoryHistoryResponse, QuestionResult } from "../server/genrank/types.ts";

const t = (candidateId: string, mentions: number, trials: number) => ({ candidateId, mentions, trials, rate: trials ? mentions / trials : 0 });
const cand = (id: string, name = id): Candidate => ({ id, slug: id, name, rank: 1, color: 0, genrankUrl: "" });
const juror = (modelId: string, weight: number, voting = true): Juror => ({ modelId, name: modelId, weight, voting });

describe("배심원 한 명의 표 (ballotFrom)", () => {
  it("가장 자주 말한 후보에게 표를 준다", () => {
    expect(ballotFrom([t("a", 10, 40), t("b", 20, 40)])).toEqual({ kind: "pick", candidateId: "b", margin: 0.25 });
  });
  it("차이가 기준보다 작으면 동률", () => {
    const b = ballotFrom([t("a", 100, 1000), t("b", 100 + TIE_EPSILON * 1000 - 1, 1000)]);
    expect(b.kind).toBe("tie");
  });
  it("아무도 말하지 않았으면 기권", () => {
    expect(ballotFrom([t("a", 0, 40), t("b", 0, 40)])).toEqual({ kind: "abstain" });
  });
});

describe("평결 (decide)", () => {
  const cands = [cand("a", "가나"), cand("b", "다라")];
  const vote = (modelId: string, ballot: JurorVote["ballot"]): JurorVote => ({ modelId, ballot, tallies: [] });

  it("참관(observed) AI 의 표는 세지 않는다", () => {
    const v = decide([juror("m1", 0.5), juror("m2", 0.5), juror("obs", 0, false)], [
      vote("m1", { kind: "pick", candidateId: "a", margin: 0.1 }),
      vote("m2", { kind: "pick", candidateId: "a", margin: 0.1 }),
      vote("obs", { kind: "pick", candidateId: "b", margin: 0.1 }),
    ], cands);
    expect(v.votes).toEqual({ a: 2, b: 0 });
    expect(v.votingJurors).toBe(2);
    expect(v.kind).toBe("majority"); // 2명뿐이면 만장일치라 부르지 않는다
  });

  it("동률 표는 반씩 나눈다", () => {
    const v = decide([juror("m1", 0.6), juror("m2", 0.4)], [
      vote("m1", { kind: "tie", candidateIds: ["a", "b"] }),
      vote("m2", { kind: "pick", candidateId: "b", margin: 0.2 }),
    ], cands);
    expect(v.votes).toEqual({ a: 0.5, b: 1.5 });
    expect(v.weightedShare.b).toBeCloseTo(0.7);
    expect(v.headline).toBe("1.5 대 0.5, 다라 쪽으로 기울었습니다");
  });

  it("머릿수 선두와 비중 선두가 다를 수 있다", () => {
    const v = decide([juror("big", 0.6), juror("s1", 0.2), juror("s2", 0.2)], [
      vote("big", { kind: "pick", candidateId: "a", margin: 0.1 }),
      vote("s1", { kind: "pick", candidateId: "b", margin: 0.1 }),
      vote("s2", { kind: "pick", candidateId: "b", margin: 0.1 }),
    ], cands);
    expect(v.leaderId).toBe("b");
    expect(v.weightedLeaderId).toBe("a");
  });

  it("모두 기권이면 증거 부족", () => {
    const v = decide([juror("m1", 1)], [vote("m1", { kind: "abstain" })], cands);
    expect(v.kind).toBe("no-evidence");
    expect(v.leaderId).toBeNull();
  });
});

describe("순위 흐름", () => {
  const p = (...ranks: (number | null)[]) => ranks.map((rank, i) => ({ weekStart: `w${i}`, rank }));
  it("오름, 내림, 오르내림, 꾸준함, 짧은 기록, 순위권 밖", () => {
    expect(classify(p(8, 6, 5, 3))).toBe("rising");
    expect(classify(p(2, 3, 4, 5))).toBe("falling");
    expect(classify(p(1, 4, 1, 4, 2))).toBe("volatile");
    expect(classify(p(2, 2, 3, 2))).toBe("steady");
    expect(classify(p(null, null, 4, 3))).toBe("new");
    expect(classify(p(null, null))).toBe("unranked");
  });

  it("방법론 구간: 4.x~7.x 는 이어지고, 3.x 는 끊긴다 (API 2.9.4)", () => {
    expect(comparableEra("4.3")).toBe(comparableEra("7.1"));
    expect(comparableEra("3.9")).not.toBe(comparableEra("4.0"));
    expect(comparableEra("8.0")).not.toBe(comparableEra("7.1"));
  });

  it("비교할 수 없는 앞 구간은 잘라 낸다", () => {
    const h = {
      weeks: [
        { week_start: "2026-01-04", methodology_version: "3.2" },
        { week_start: "2026-01-11", methodology_version: "4.0" },
        { week_start: "2026-01-18", methodology_version: "7.1" },
      ],
      points: [
        { week_start: "2026-01-04", entity_id: "x", rank: 9, score: 1 },
        { week_start: "2026-01-11", entity_id: "x", rank: 3, score: 1 },
        { week_start: "2026-01-18", entity_id: "x", rank: 2, score: 1 },
      ],
    } as unknown as CategoryHistoryResponse;
    const r = trendFor(h, "x");
    expect(r.cut).toBe(true);
    expect(r.trend.map((x) => x.rank)).toEqual([3, 2]);
  });
});

describe("증거물 발췌", () => {
  it("마크다운과 링크를 걷어 낸다", () => {
    expect(plainText("1. **바삭마루**: [후기](https://x.y) 좋음 [1]")).toBe("바삭마루: 후기 좋음");
  });
  it("이름이 나온 문장만 자르고 길면 줄임표", () => {
    expect(excerptAround("첫 문장입니다. 둘째로 바삭마루가 좋습니다. 셋째.", ["바삭마루"])).toBe("둘째로 바삭마루가 좋습니다.");
    const long = "가".repeat(200) + " 바삭마루 " + "나".repeat(200);
    const ex = excerptAround(long, ["바삭마루"], 60)!;
    expect(ex.startsWith("…") && ex.endsWith("…")).toBe(true);
    expect(ex).toContain("바삭마루");
    expect(excerptAround("아무 말", ["바삭마루"])).toBeNull();
  });
  it("앞에서 언급된 답부터, AI 마다 하나씩", () => {
    const resp = (model_id: string, rank: number, text: string) => ({
      model_id, measured_at: "", week_start: "2026-12-13", route: "direct", search_location: null, response_text: text,
      entities: [{ id: "x", slug: "x", name: "엑스", rank, role: "answer" }], citations: [], status: "ok",
    });
    const r = {
      question: { slug: "q", text: "질문" }, models: [],
      responses: [resp("m1", 3, "셋째 엑스."), resp("m2", 1, "엑스 최고."), resp("m1", 1, "엑스 첫째.")],
    } as unknown as QuestionResult;
    const ex = exhibitsFor([r], { id: "x", names: ["엑스"] }, new Map([["m1", "AI 하나"]]));
    expect(ex.map((e) => [e.modelId, e.position])).toEqual([["m2", 1], ["m1", 1]]);
    expect(ex[1]!.modelName).toBe("AI 하나");
  });
});

describe("조사와 주 표기", () => {
  it("받침에 맞는 조사", () => {
    expect(josa("바삭마루", "을를")).toBe("바삭마루를");
    expect(josa("황금닭집", "은는")).toBe("황금닭집은");
    expect(josa("Tinder", "이가")).toBe("Tinder가");
    expect(josa("Melon", "을를")).toBe("Melon을");
    expect(josa("소닉웨이브 Pro", "은는")).toBe("소닉웨이브 Pro는");
    expect(josa("에어린 3", "을를")).toBe("에어린 3을");
    expect(josa("서울", "으로로")).toBe("서울로");
  });
  it("측정 주 표기", () => {
    expect(weekLabel("2026-12-13")).toBe("2026년 12월 13일 주 (12.13~12.19)");
    expect(windowLabel("2026-11-22", "2026-12-13")).toBe("11.22~12.19");
  });
  it("다음 갱신 일요일(KST)", () => {
    expect(nextSundayKst(new Date("2026-12-18T18:00:00Z"))).toBe("2026-12-20"); // KST 12/19(토) 03시
    expect(nextSundayKst(new Date("2026-12-19T16:00:00Z"))).toBe("2026-12-27"); // KST 12/20(일) 01시
  });
});
