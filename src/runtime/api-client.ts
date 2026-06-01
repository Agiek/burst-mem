import type { GenerateRequest, GenerateResponse, TokenUsage } from "./types.js";

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function fallbackUsage(input: string, output: string): TokenUsage {
  return {
    inputTokens: estimateTokens(input),
    outputTokens: estimateTokens(output),
  };
}

function headersForJson(extra: Record<string, string>): Record<string, string> {
  return {
    "content-type": "application/json",
    ...extra,
  };
}

async function checkedJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`LLM request failed (${res.status}): ${text.slice(0, 1000)}`);
  }
  return text ? JSON.parse(text) : {};
}

function parseAnthropicText(json: any): string {
  const blocks = Array.isArray(json.content) ? json.content : [];
  return blocks
    .filter((block: any) => block?.type === "text" && typeof block.text === "string")
    .map((block: any) => block.text)
    .join("\n")
    .trim();
}

function parseOpenAIText(json: any): string {
  const choice = Array.isArray(json.choices) ? json.choices[0] : undefined;
  return String(choice?.message?.content ?? "").trim();
}

export class LlmClient {
  async generate(req: GenerateRequest): Promise<GenerateResponse> {
    if (!req.model.apiKey) {
      throw new Error(`Missing API key for ${req.model.provider} model ${req.model.model}`);
    }

    if (req.model.provider === "openai") {
      return this.generateOpenAI(req);
    }
    return this.generateAnthropic(req);
  }

  private async generateAnthropic(req: GenerateRequest): Promise<GenerateResponse> {
    const url = `${trimTrailingSlash(req.model.baseUrl)}/v1/messages`;
    const body = {
      model: req.model.model,
      max_tokens: req.maxOutputTokens,
      system: req.system,
      messages: req.messages,
    };

    const json = await checkedJson(
      await fetch(url, {
        method: "POST",
        headers: headersForJson({
          "x-api-key": req.model.apiKey,
          "anthropic-version": "2023-06-01",
        }),
        body: JSON.stringify(body),
      }),
    ) as any;

    const text = parseAnthropicText(json);
    return {
      text,
      usage: {
        inputTokens: Number(json.usage?.input_tokens ?? fallbackUsage(req.system + JSON.stringify(req.messages), text).inputTokens),
        outputTokens: Number(json.usage?.output_tokens ?? fallbackUsage("", text).outputTokens),
      },
      raw: json,
    };
  }

  private async generateOpenAI(req: GenerateRequest): Promise<GenerateResponse> {
    const url = `${trimTrailingSlash(req.model.baseUrl)}/chat/completions`;
    const body = {
      model: req.model.model,
      max_tokens: req.maxOutputTokens,
      messages: [
        { role: "system", content: req.system },
        ...req.messages,
      ],
    };

    const json = await checkedJson(
      await fetch(url, {
        method: "POST",
        headers: headersForJson({
          authorization: `Bearer ${req.model.apiKey}`,
        }),
        body: JSON.stringify(body),
      }),
    ) as any;

    const text = parseOpenAIText(json);
    return {
      text,
      usage: {
        inputTokens: Number(json.usage?.prompt_tokens ?? fallbackUsage(req.system + JSON.stringify(req.messages), text).inputTokens),
        outputTokens: Number(json.usage?.completion_tokens ?? fallbackUsage("", text).outputTokens),
      },
      raw: json,
    };
  }
}
