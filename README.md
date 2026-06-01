# BurstMem

A token-maxing memory experiment for AI agents: run memory subagents in parallel only to recall useful context.

BurstMem explores a constrained multi-agent pattern. It does not let agents debate, vote, or freely collaborate. Instead, each user request fans out to many lightweight memory workers. Each worker reads a memory domain, recalls only relevant context, and sends that context back to the main agent before it answers.

## Why

Most agent memory systems try to compress history into sparse retrieval. BurstMem tries the opposite assumption:

> When cheap long-context or flash models are available, extra parallel tokens can be used as context bandwidth.

The main agent stays focused. The memory subagents only perform memory recall.

## How It Works

```text
user request
  -> main agent receives the task
  -> BurstMem fans out memory workers across domains
  -> each worker reads one domain and returns useful context or NONE
  -> recalled context is deduplicated and injected into the main agent
  -> main agent answers with richer context
```

## Features

- Parallel memory workers with a configurable fanout limit
- Domain-sharded Markdown memory under `.burstmem/domains/`
- Core memory injected every turn from `.burstmem/core-memory.md`
- Anthropic and OpenAI-compatible API modes
- Token audit log for main-agent and memory-worker calls
- Minimal HTTP API and SSE session events

## Quick Start

```bash
npm install
cp .env.example .env
npm run dev
```

Then create memory domains:

```bash
curl -X PUT http://localhost:8380/api/memory/domains/project \
  -H 'content-type: application/json' \
  -d '{
    "description": "Project-level facts, architecture, and decisions",
    "enabled": true,
    "content": "BurstMem is an agent server focused on parallel memory callbacks."
  }'
```

Create a session and send a message:

```bash
curl -X POST http://localhost:8380/api/sessions \
  -H 'content-type: application/json' \
  -d '{"title":"demo"}'

curl -X POST http://localhost:8380/api/sessions/<session-id>/message \
  -H 'content-type: application/json' \
  -d '{"text":"What should I remember about this project?"}'
```

## Configuration

```env
ANTHROPIC_AUTH_TOKEN=
ANTHROPIC_BASE_URL=https://api.anthropic.com
ANTHROPIC_MODEL=claude-sonnet-4-5
BURSTMEM_MEMORY_MODEL=claude-haiku-4-5

PORT=8380
BURSTMEM_DIR=.burstmem
BURSTMEM_MAX_MEMORY_WORKERS=32
BURSTMEM_MEMORY_WORKER_TOKEN_BUDGET=12000
BURSTMEM_MAIN_MAX_OUTPUT_TOKENS=4096
BURSTMEM_RECALL_MODE=max
```

OpenAI-compatible mode:

```env
MODEL_PROVIDER=openai
OPENAI_API_KEY=
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4.1
BURSTMEM_MEMORY_MODEL=gpt-4.1-mini
```

## API

- `GET /api/health`
- `GET /api/audit/summary`
- `GET /api/memory/core`
- `PUT /api/memory/core`
- `GET /api/memory/domains`
- `GET /api/memory/domains/:name`
- `PUT /api/memory/domains/:name`
- `POST /api/sessions`
- `GET /api/sessions`
- `GET /api/sessions/:id`
- `GET /api/sessions/:id/events`
- `POST /api/sessions/:id/message`

## Project Status

BurstMem is an experimental public extraction, not a polished agent platform. The first version intentionally keeps the surface area small: no multi-project directory system, no chat-app integration, no autonomous task board, and no general-purpose multi-agent collaboration.

The point is to test one idea clearly:

> many memory subagents, in parallel, only for recall.
