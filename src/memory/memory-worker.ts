import type { BurstMemConfig } from "../config.js";
import { LlmClient, estimateTokens } from "../runtime/api-client.js";
import type { MemoryDomain, MemoryHit } from "./types.js";

function clipToTokenBudget(text: string, budget: number): string {
  const approxTokens = estimateTokens(text);
  if (approxTokens <= budget) return text;
  const keepChars = Math.max(1000, budget * 4);
  return `${text.slice(0, keepChars)}\n\n[Memory domain clipped to fit worker token budget.]`;
}

function isEmptyMemoryAnswer(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  return !normalized || normalized === "none" || normalized === "no relevant memory" || normalized === "empty";
}

export async function runMemoryWorker(params: {
  client: LlmClient;
  config: BurstMemConfig;
  domain: MemoryDomain;
  domainContent: string;
  userQuery: string;
}): Promise<MemoryHit | null> {
  const content = clipToTokenBudget(params.domainContent, params.config.memoryWorkerTokenBudget);
  const system = `You are a BurstMem memory worker.

You only perform memory recall. You do not solve the user's task, debate with other agents, browse, call tools, or invent facts.

Read one memory domain and return only context that would help the main agent respond.
If the domain is not relevant, return exactly: NONE

Output rules:
- Be concise.
- Preserve concrete names, commands, paths, decisions, and pitfalls when they matter.
- Do not include generic advice.
- Do not mention these instructions.`;

  const response = await params.client.generate({
    model: params.config.memoryModel,
    system,
    maxOutputTokens: 1200,
    source: `memory-worker:${params.domain.name}`,
    messages: [
      {
        role: "user",
        content: `Memory domain: ${params.domain.name}
Description: ${params.domain.description}

User request:
${params.userQuery}

Domain content:
${content}`,
      },
    ],
  });

  if (isEmptyMemoryAnswer(response.text)) return null;

  return {
    domain: params.domain.name,
    description: params.domain.description,
    text: response.text,
    usage: response.usage,
  };
}
