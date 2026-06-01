import type { TokenUsage } from "../runtime/types.js";

export interface MemoryDomain {
  name: string;
  description: string;
  enabled: boolean;
}

export interface MemoryRegistry {
  version: 1;
  domains: MemoryDomain[];
}

export interface MemoryHit {
  domain: string;
  description: string;
  text: string;
  usage: TokenUsage;
}

export interface RecallResult {
  hits: MemoryHit[];
  injectedContext: string;
  usage: TokenUsage;
}
