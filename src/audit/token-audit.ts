import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { TokenUsage } from "../runtime/types.js";

export interface TokenAuditEntry {
  timestamp: string;
  sessionId: string;
  source: "memory" | "main";
  model: string;
  inputTokens: number;
  outputTokens: number;
  domain?: string;
}

export interface TokenAuditSummary {
  entries: number;
  inputTokens: number;
  outputTokens: number;
  memoryInputTokens: number;
  memoryOutputTokens: number;
  mainInputTokens: number;
  mainOutputTokens: number;
}

export class TokenAudit {
  readonly path: string;

  constructor(rootDir: string) {
    this.path = join(rootDir, "token-audit.jsonl");
  }

  record(entry: Omit<TokenAuditEntry, "timestamp">): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const line = JSON.stringify({ timestamp: new Date().toISOString(), ...entry });
    appendFileSync(this.path, `${line}\n`, "utf-8");
  }

  recordUsage(params: {
    sessionId: string;
    source: "memory" | "main";
    model: string;
    usage: TokenUsage;
    domain?: string;
  }): void {
    this.record({
      sessionId: params.sessionId,
      source: params.source,
      model: params.model,
      inputTokens: params.usage.inputTokens,
      outputTokens: params.usage.outputTokens,
      domain: params.domain,
    });
  }

  summary(): TokenAuditSummary {
    const summary: TokenAuditSummary = {
      entries: 0,
      inputTokens: 0,
      outputTokens: 0,
      memoryInputTokens: 0,
      memoryOutputTokens: 0,
      mainInputTokens: 0,
      mainOutputTokens: 0,
    };

    if (!existsSync(this.path)) return summary;
    const lines = readFileSync(this.path, "utf-8").split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      const entry = JSON.parse(line) as TokenAuditEntry;
      summary.entries += 1;
      summary.inputTokens += entry.inputTokens;
      summary.outputTokens += entry.outputTokens;
      if (entry.source === "memory") {
        summary.memoryInputTokens += entry.inputTokens;
        summary.memoryOutputTokens += entry.outputTokens;
      } else {
        summary.mainInputTokens += entry.inputTokens;
        summary.mainOutputTokens += entry.outputTokens;
      }
    }
    return summary;
  }
}
