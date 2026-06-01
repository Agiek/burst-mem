import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export type ModelProvider = "anthropic" | "openai";
export type RecallMode = "max" | "balanced";

export interface ModelSettings {
  provider: ModelProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface BurstMemConfig {
  port: number;
  cwd: string;
  burstMemDir: string;
  mainModel: ModelSettings;
  memoryModel: ModelSettings;
  maxMemoryWorkers: number;
  memoryWorkerTokenBudget: number;
  mainMaxOutputTokens: number;
  recallMode: RecallMode;
}

function loadDotEnv(cwd: string): void {
  const envPath = resolve(cwd, ".env");
  if (!existsSync(envPath)) return;

  const lines = readFileSync(envPath, "utf-8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const rawValue = trimmed.slice(eq + 1).trim();
    const value = rawValue.replace(/^['"]|['"]$/g, "");
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function intEnv(name: string, fallback: number): number {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function modelSettingsFromEnv(provider: ModelProvider, purpose: "main" | "memory"): ModelSettings {
  if (provider === "openai") {
    return {
      provider,
      baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      apiKey: process.env.OPENAI_API_KEY || "",
      model:
        purpose === "memory"
          ? process.env.BURSTMEM_MEMORY_MODEL || process.env.OPENAI_MODEL || "gpt-4.1-mini"
          : process.env.OPENAI_MODEL || "gpt-4.1",
    };
  }

  return {
    provider,
    baseUrl: process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com",
    apiKey: process.env.ANTHROPIC_AUTH_TOKEN || "",
    model:
      purpose === "memory"
        ? process.env.BURSTMEM_MEMORY_MODEL || process.env.ANTHROPIC_MODEL || "claude-haiku-4-5"
        : process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5",
  };
}

export function loadConfig(cwd = process.cwd()): BurstMemConfig {
  loadDotEnv(cwd);

  const provider = (process.env.MODEL_PROVIDER === "openai" ? "openai" : "anthropic") as ModelProvider;
  const recallMode = process.env.BURSTMEM_RECALL_MODE === "balanced" ? "balanced" : "max";

  return {
    port: intEnv("PORT", 8380),
    cwd,
    burstMemDir: resolve(cwd, process.env.BURSTMEM_DIR || ".burstmem"),
    mainModel: modelSettingsFromEnv(provider, "main"),
    memoryModel: modelSettingsFromEnv(provider, "memory"),
    maxMemoryWorkers: intEnv("BURSTMEM_MAX_MEMORY_WORKERS", 32),
    memoryWorkerTokenBudget: intEnv("BURSTMEM_MEMORY_WORKER_TOKEN_BUDGET", 12000),
    mainMaxOutputTokens: intEnv("BURSTMEM_MAIN_MAX_OUTPUT_TOKENS", 4096),
    recallMode,
  };
}
