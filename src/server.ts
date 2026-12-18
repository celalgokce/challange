import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { MemoryStore } from "./store-memory.js";
import { FirestoreStore } from "./store-firestore.js";

const config = loadConfig(process.env);

let memory: MemoryStore | null = null;
if (config.store === "memory") memory = new MemoryStore({ journalPath: config.journalPath });
const store = memory ?? new FirestoreStore();
const app = await buildApp({ store, clock: { now: () => Date.now() }, config, log: true });

for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    app.close().finally(() => process.exit(0));
  });
}

await app.listen({ port: config.port, host: "0.0.0.0" });
app.log.info({ event: "boot", store: config.store, restored: memory?.summary() }, "listening");
