import type { ModelSettings } from "../config.js";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface GenerateRequest {
  model: ModelSettings;
  system: string;
  messages: ChatMessage[];
  maxOutputTokens: number;
  source: string;
}

export interface GenerateResponse {
  text: string;
  usage: TokenUsage;
  raw: unknown;
}

export type SessionEvent =
  | { type: "session_created"; sessionId: string; title: string }
  | { type: "user_message"; sessionId: string; text: string }
  | { type: "recall_start"; sessionId: string; domains: string[]; maxWorkers: number }
  | { type: "recall_hit"; sessionId: string; domain: string; text: string }
  | { type: "recall_end"; sessionId: string; hitCount: number; inputTokens: number; outputTokens: number }
  | { type: "assistant_message"; sessionId: string; text: string; inputTokens: number; outputTokens: number }
  | { type: "error"; sessionId: string; error: string };
