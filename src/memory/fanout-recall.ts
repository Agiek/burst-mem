import type { BurstMemConfig } from "../config.js";
import { LlmClient } from "../runtime/api-client.js";
import type { TokenUsage } from "../runtime/types.js";
import { runMemoryWorker } from "./memory-worker.js";
import { MemoryStore } from "./store.js";
import type { MemoryDomain, MemoryHit, RecallResult } from "./types.js";

async function runWithLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await fn(items[index]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function usageSum(hits: MemoryHit[]): TokenUsage {
  return hits.reduce<TokenUsage>(
    (sum, hit) => ({
      inputTokens: sum.inputTokens + hit.usage.inputTokens,
      outputTokens: sum.outputTokens + hit.usage.outputTokens,
    }),
    { inputTokens: 0, outputTokens: 0 },
  );
}

function dedupeHits(hits: MemoryHit[]): MemoryHit[] {
  const seen = new Set<string>();
  const result: MemoryHit[] = [];
  for (const hit of hits) {
    const key = hit.text.toLowerCase().replace(/\s+/g, " ").slice(0, 500);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(hit);
  }
  return result;
}

function buildInjectedContext(hits: MemoryHit[]): string {
  if (hits.length === 0) {
    return "No useful memory callbacks were returned for this request.";
  }

  const sections = hits.map((hit) => `## ${hit.domain}
${hit.text}`);
  return `# BurstMem Parallel Memory Callbacks

The following context was recalled by memory subagents running in parallel. Use it as background context, not as unquestionable truth.

${sections.join("\n\n")}`;
}

function selectDomains(config: BurstMemConfig, domains: MemoryDomain[]): MemoryDomain[] {
  const enabled = domains.filter((domain) => domain.enabled);
  if (config.recallMode === "max") return enabled;
  return enabled.slice(0, config.maxMemoryWorkers);
}

export async function fanoutRecall(params: {
  config: BurstMemConfig;
  store: MemoryStore;
  client: LlmClient;
  userQuery: string;
  onHit?: (hit: MemoryHit) => void;
}): Promise<RecallResult> {
  const domains = selectDomains(params.config, params.store.listDomains());
  const rawHits = await runWithLimit(domains, params.config.maxMemoryWorkers, async (domain) => {
    const domainContent = params.store.readDomain(domain.name);
    if (!domainContent.trim()) return null;
    const hit = await runMemoryWorker({
      client: params.client,
      config: params.config,
      domain,
      domainContent,
      userQuery: params.userQuery,
    });
    if (hit) params.onHit?.(hit);
    return hit;
  });

  const hits = dedupeHits(rawHits.filter((hit): hit is MemoryHit => hit !== null));
  return {
    hits,
    injectedContext: buildInjectedContext(hits),
    usage: usageSum(hits),
  };
}
