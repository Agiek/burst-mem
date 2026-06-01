import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import type { BurstMemConfig } from "../config.js";
import { mainAgentSystemPrompt } from "../agents/prompts.js";
import { TokenAudit } from "../audit/token-audit.js";
import { MemoryStore } from "../memory/store.js";
import { fanoutRecall } from "../memory/fanout-recall.js";
import { LlmClient } from "../runtime/api-client.js";
import type { ChatMessage, SessionEvent } from "../runtime/types.js";

export interface BurstSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export class SessionManager {
  private readonly sessions = new Map<string, BurstSession>();
  private readonly emitters = new Map<string, EventEmitter>();

  constructor(
    private readonly config: BurstMemConfig,
    private readonly store: MemoryStore,
    private readonly client: LlmClient,
    private readonly audit: TokenAudit,
  ) {}

  createSession(title = "New BurstMem session"): BurstSession {
    const session: BurstSession = {
      id: randomUUID(),
      title,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    this.sessions.set(session.id, session);
    this.emitters.set(session.id, new EventEmitter());
    this.emit(session.id, { type: "session_created", sessionId: session.id, title: session.title });
    return session;
  }

  listSessions(): BurstSession[] {
    return [...this.sessions.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getSession(id: string): BurstSession | undefined {
    return this.sessions.get(id);
  }

  on(id: string, listener: (event: SessionEvent) => void): () => void {
    const emitter = this.emitterFor(id);
    emitter.on("event", listener);
    return () => emitter.off("event", listener);
  }

  async sendMessage(id: string, text: string): Promise<string> {
    const session = this.sessions.get(id);
    if (!session) throw new Error(`Unknown session: ${id}`);

    session.messages.push({ role: "user", content: text });
    session.updatedAt = new Date().toISOString();
    this.emit(id, { type: "user_message", sessionId: id, text });

    const domains = this.store.listDomains().filter((domain) => domain.enabled);
    this.emit(id, {
      type: "recall_start",
      sessionId: id,
      domains: domains.map((domain) => domain.name),
      maxWorkers: this.config.maxMemoryWorkers,
    });

    try {
      const recall = await fanoutRecall({
        config: this.config,
        store: this.store,
        client: this.client,
        userQuery: text,
        onHit: (hit) => {
          this.audit.recordUsage({
            sessionId: id,
            source: "memory",
            model: this.config.memoryModel.model,
            usage: hit.usage,
            domain: hit.domain,
          });
          this.emit(id, { type: "recall_hit", sessionId: id, domain: hit.domain, text: hit.text });
        },
      });

      this.emit(id, {
        type: "recall_end",
        sessionId: id,
        hitCount: recall.hits.length,
        inputTokens: recall.usage.inputTokens,
        outputTokens: recall.usage.outputTokens,
      });

      const coreMemory = this.store.readCoreMemory();
      const response = await this.client.generate({
        model: this.config.mainModel,
        system: mainAgentSystemPrompt(coreMemory, recall.injectedContext),
        messages: session.messages,
        maxOutputTokens: this.config.mainMaxOutputTokens,
        source: "main-agent",
      });

      this.audit.recordUsage({
        sessionId: id,
        source: "main",
        model: this.config.mainModel.model,
        usage: response.usage,
      });

      session.messages.push({ role: "assistant", content: response.text });
      session.updatedAt = new Date().toISOString();
      this.emit(id, {
        type: "assistant_message",
        sessionId: id,
        text: response.text,
        inputTokens: response.usage.inputTokens,
        outputTokens: response.usage.outputTokens,
      });
      return response.text;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.emit(id, { type: "error", sessionId: id, error: message });
      throw error;
    }
  }

  private emit(id: string, event: SessionEvent): void {
    this.emitterFor(id).emit("event", event);
  }

  private emitterFor(id: string): EventEmitter {
    let emitter = this.emitters.get(id);
    if (!emitter) {
      emitter = new EventEmitter();
      this.emitters.set(id, emitter);
    }
    return emitter;
  }
}
