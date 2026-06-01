# Debugging Memory

- If no memory domains are enabled, the main agent still runs with core memory only.
- If API keys are missing, `/api/health` reports the model as not configured and message calls fail with a clear error.
- Token usage is appended to `.burstmem/token-audit.jsonl`.
