// 이름 뒤에 붙는 조사(을/를, 이/가, 은/는, 과/와, 으로/로)를 받침에 맞춰 고른다.
// 한글은 받침으로 정확히, 숫자는 한국어 읽기로, 영문은 끝소리를 어림해서 고른다.

const DIGIT_HAS_FINAL = [true, true, false, true, false, false, true, true, true, false]; // 영 일 이 삼 사 오 육 칠 팔 구
const LATIN_FINAL = new Set(["b", "c", "d", "g", "k", "l", "m", "n", "p", "t"]);

/** 받침이 있으면 true, 없으면 false. 'ㄹ' 받침이면 "rieul" */
function finalOf(word: string): boolean | "rieul" {
  const trimmed = word.replace(/[\s)\]"'’.!?]+$/u, "");
  const ch = trimmed.at(-1);
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const jong = (code - 0xac00) % 28;
    if (jong === 0) return false;
    return jong === 8 ? "rieul" : true;
  }
  if (/[0-9]/.test(ch)) {
    if (ch === "1" || ch === "7" || ch === "8") return "rieul";
    return DIGIT_HAS_FINAL[Number(ch)] ?? false;
  }
  const lower = trimmed.toLowerCase();
  if (lower.endsWith("ng")) return true;
  const last = lower.at(-1) ?? "";
  if (last === "l") return "rieul";
  return LATIN_FINAL.has(last);
}

type Pair = "을를" | "이가" | "은는" | "과와" | "으로로";

export function josa(word: string, pair: Pair): string {
  const f = finalOf(word);
  switch (pair) {
    case "을를":
      return word + (f ? "을" : "를");
    case "이가":
      return word + (f ? "이" : "가");
    case "은는":
      return word + (f ? "은" : "는");
    case "과와":
      return word + (f ? "과" : "와");
    case "으로로":
      return word + (f === true ? "으로" : "로");
  }
}
