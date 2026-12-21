import { readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv, { type ValidateFunction } from "ajv";

/**
 * GenRank.com OpenAPI 문서(3.1 이라 적혀 있지만 3.0 식 nullable 을 쓴다)를 JSON Schema 로 바꿔
 * 응답 하나가 문서와 같은 모양인지 검사한다. 예시 데이터와 실제 응답 검사에 같이 쓴다.
 */
type Json = Record<string, unknown>;

function convert(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(convert);
  if (!node || typeof node !== "object") return node;
  const src = node as Json;
  const out: Json = {};
  for (const [k, v] of Object.entries(src)) {
    if (k === "nullable" || k === "description" || k === "format") continue;
    if (k === "$ref" && typeof v === "string") {
      out.$ref = v.replace("#/components/schemas/", "#/definitions/");
      continue;
    }
    out[k] = convert(v);
  }
  if (src.nullable === true) {
    if (typeof out.type === "string") out.type = [out.type, "null"];
    if (Array.isArray(out.enum) && !out.enum.includes(null)) out.enum = [...out.enum, null];
  }
  return out;
}

export function loadSpec(path = join(import.meta.dirname, "..", "spec", "genrank-openapi.json")) {
  const spec = JSON.parse(readFileSync(path, "utf8")) as { components: { schemas: Json } };
  const definitions = convert(spec.components.schemas) as Json;
  const ajv = new Ajv({ strict: false, allErrors: true });
  const cache = new Map<string, ValidateFunction>();
  return (schemaName: string): ValidateFunction => {
    let v = cache.get(schemaName);
    if (!v) {
      v = ajv.compile({ definitions, $ref: `#/definitions/${schemaName}` });
      cache.set(schemaName, v);
    }
    return v;
  };
}
