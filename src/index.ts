#!/usr/bin/env node
import { loadConfig } from "./config.js";
import { createServer } from "./server.js";

const config = loadConfig();
const app = createServer(config);

app.listen(config.port, "0.0.0.0", () => {
  console.log(`[burst-mem] Server running at http://0.0.0.0:${config.port}`);
  console.log(`[burst-mem] Memory dir: ${config.burstMemDir}`);
});
