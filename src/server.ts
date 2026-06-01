import express, { type NextFunction, type Request, type Response } from "express";
import type { BurstMemConfig } from "./config.js";
import { TokenAudit } from "./audit/token-audit.js";
import { MemoryStore } from "./memory/store.js";
import { LlmClient } from "./runtime/api-client.js";
import { SessionManager } from "./sessions/session-manager.js";
import type { SessionEvent } from "./runtime/types.js";

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

function writeSse(res: Response, event: SessionEvent): void {
  res.write(`event: ${event.type}\n`);
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

export function createServer(config: BurstMemConfig): express.Express {
  const app = express();
  const store = new MemoryStore(config.burstMemDir);
  store.init();

  const client = new LlmClient();
  const audit = new TokenAudit(config.burstMemDir);
  const sessions = new SessionManager(config, store, client, audit);

  app.use(express.json({ limit: "20mb" }));

  app.get("/", (_req, res) => {
    res.type("text/plain").send(
      "BurstMem\n\nParallel memory callbacks for AI agents.\n\nSee /api/health, /api/sessions, and /api/memory/domains.\n",
    );
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      name: "BurstMem",
      memoryDir: config.burstMemDir,
      mainModel: {
        provider: config.mainModel.provider,
        model: config.mainModel.model,
        configured: Boolean(config.mainModel.apiKey),
      },
      memoryModel: {
        provider: config.memoryModel.provider,
        model: config.memoryModel.model,
        configured: Boolean(config.memoryModel.apiKey),
      },
      maxMemoryWorkers: config.maxMemoryWorkers,
      recallMode: config.recallMode,
    });
  });

  app.get("/api/audit/summary", (_req, res) => {
    res.json(audit.summary());
  });

  app.get("/api/memory/core", (_req, res) => {
    res.json({ content: store.readCoreMemory() });
  });

  app.put("/api/memory/core", (req, res) => {
    const content = String(req.body?.content ?? "");
    store.writeCoreMemory(content);
    res.json({ ok: true });
  });

  app.get("/api/memory/domains", (_req, res) => {
    res.json({ domains: store.listDomains() });
  });

  app.get("/api/memory/domains/:name", (req, res) => {
    const name = String(req.params.name);
    const domain = store.listDomains().find((item) => item.name === name);
    if (!domain) {
      res.status(404).json({ error: "domain_not_found" });
      return;
    }
    res.json({ domain, content: store.readDomain(domain.name) });
  });

  app.put("/api/memory/domains/:name", (req, res) => {
    const name = String(req.params.name);
    const description = String(req.body?.description ?? "");
    const enabled = req.body?.enabled === undefined ? true : Boolean(req.body.enabled);
    const content = String(req.body?.content ?? "");
    store.upsertDomain({ name, description, enabled }, content);
    res.json({ ok: true, domain: { name, description, enabled } });
  });

  app.post("/api/sessions", (req, res) => {
    const title = typeof req.body?.title === "string" ? req.body.title : undefined;
    res.json({ session: sessions.createSession(title) });
  });

  app.get("/api/sessions", (_req, res) => {
    res.json({ sessions: sessions.listSessions() });
  });

  app.get("/api/sessions/:id", (req, res) => {
    const sessionId = String(req.params.id);
    const session = sessions.getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: "session_not_found" });
      return;
    }
    res.json({ session });
  });

  app.get("/api/sessions/:id/events", (req, res) => {
    const sessionId = String(req.params.id);
    const session = sessions.getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: "session_not_found" });
      return;
    }

    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });

    const unsubscribe = sessions.on(sessionId, (event) => writeSse(res, event));
    req.on("close", unsubscribe);
  });

  app.post("/api/sessions/:id/message", asyncHandler(async (req, res) => {
    const text = String(req.body?.text ?? "");
    if (!text.trim()) {
      res.status(400).json({ error: "empty_message" });
      return;
    }
    const response = await sessions.sendMessage(String(req.params.id), text);
    res.json({ text: response });
  }));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  });

  return app;
}
