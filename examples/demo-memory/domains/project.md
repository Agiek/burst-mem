# Project Memory

- BurstMem fans out lightweight memory workers across domain-sharded Markdown files.
- Memory workers return relevant context or `NONE`.
- The main agent receives recalled context before generating its answer.
- The experiment deliberately spends more parallel tokens to improve context quality.
