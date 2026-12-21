import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";

export interface CacheEntry {
  body: unknown;
  etag: string | null;
  /** 받아 온 시각(ms) */
  storedAt: number;
  /** GenRank.com 이 X-GenRank-Stale 로 알려 준, 그 답을 계산한 시각 */
  upstreamStaleAt: string | null;
}

/**
 * GenRank.com 응답 저장소. 순위는 일주일에 한 번 바뀌므로(대회 FAQ) 받은 응답을 저장해 두고 다시 쓴다.
 * 메모리에 두고, 디렉터리를 주면 디스크에도 남겨 서버를 다시 켜도 한도를 쓰지 않는다.
 */
export class ResponseCache {
  private readonly memory = new Map<string, CacheEntry>();
  private readonly dir: string | null;
  private readonly maxEntries: number;

  constructor(dir: string | null, maxEntries = 2000) {
    this.dir = dir;
    this.maxEntries = maxEntries;
    if (dir) mkdirSync(dir, { recursive: true });
  }

  private file(key: string): string | null {
    if (!this.dir) return null;
    return join(this.dir, createHash("sha256").update(key).digest("hex").slice(0, 32) + ".json");
  }

  get(key: string): CacheEntry | undefined {
    const hit = this.memory.get(key);
    if (hit) return hit;
    const file = this.file(key);
    if (!file) return undefined;
    try {
      const stored = JSON.parse(readFileSync(file, "utf8")) as { key: string; entry: CacheEntry };
      if (stored.key !== key) return undefined;
      this.remember(key, stored.entry);
      return stored.entry;
    } catch {
      return undefined;
    }
  }

  set(key: string, entry: CacheEntry): void {
    this.remember(key, entry);
    const file = this.file(key);
    if (!file) return;
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify({ key, entry }));
    renameSync(tmp, file);
  }

  get size(): number {
    return this.memory.size;
  }

  private remember(key: string, entry: CacheEntry): void {
    this.memory.delete(key);
    this.memory.set(key, entry);
    if (this.memory.size > this.maxEntries) {
      const oldest = this.memory.keys().next().value;
      if (oldest !== undefined) this.memory.delete(oldest);
    }
  }
}
