import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { MemoryDomain, MemoryRegistry } from "./types.js";

const DEFAULT_CORE_MEMORY = `# Core Memory

This file is always injected into the main agent.

Add durable project goals, user preferences, and system-level constraints here.
`;

const DEFAULT_REGISTRY: MemoryRegistry = {
  version: 1,
  domains: [],
};

export class MemoryStore {
  readonly domainsDir: string;
  readonly registryPath: string;
  readonly coreMemoryPath: string;

  constructor(readonly rootDir: string) {
    this.domainsDir = join(rootDir, "domains");
    this.registryPath = join(rootDir, "memory-domains.json");
    this.coreMemoryPath = join(rootDir, "core-memory.md");
  }

  init(): void {
    mkdirSync(this.rootDir, { recursive: true });
    mkdirSync(this.domainsDir, { recursive: true });
    if (!existsSync(this.coreMemoryPath)) {
      writeFileSync(this.coreMemoryPath, DEFAULT_CORE_MEMORY, "utf-8");
    }
    if (!existsSync(this.registryPath)) {
      this.writeRegistry(DEFAULT_REGISTRY);
    }
  }

  readCoreMemory(): string {
    this.init();
    return readFileSync(this.coreMemoryPath, "utf-8");
  }

  writeCoreMemory(content: string): void {
    this.init();
    writeFileSync(this.coreMemoryPath, content, "utf-8");
  }

  readRegistry(): MemoryRegistry {
    this.init();
    const parsed = JSON.parse(readFileSync(this.registryPath, "utf-8")) as MemoryRegistry;
    return {
      version: 1,
      domains: Array.isArray(parsed.domains) ? parsed.domains : [],
    };
  }

  writeRegistry(registry: MemoryRegistry): void {
    mkdirSync(dirname(this.registryPath), { recursive: true });
    writeFileSync(this.registryPath, `${JSON.stringify(registry, null, 2)}\n`, "utf-8");
  }

  listDomains(): MemoryDomain[] {
    return this.readRegistry().domains;
  }

  readDomain(name: string): string {
    this.assertDomainName(name);
    this.init();
    const path = this.domainPath(name);
    if (!existsSync(path)) return "";
    return readFileSync(path, "utf-8");
  }

  upsertDomain(domain: MemoryDomain, content: string): void {
    this.assertDomainName(domain.name);
    this.init();
    const registry = this.readRegistry();
    const existing = registry.domains.findIndex((item) => item.name === domain.name);
    if (existing >= 0) {
      registry.domains[existing] = domain;
    } else {
      registry.domains.push(domain);
      registry.domains.sort((a, b) => a.name.localeCompare(b.name));
    }
    this.writeRegistry(registry);
    writeFileSync(this.domainPath(domain.name), content, "utf-8");
  }

  domainPath(name: string): string {
    this.assertDomainName(name);
    return join(this.domainsDir, `${name}.md`);
  }

  private assertDomainName(name: string): void {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(name)) {
      throw new Error(`Invalid memory domain name: ${name}`);
    }
  }
}
