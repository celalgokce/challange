export interface Config {
  hostKey: string;
  sessionSecret: string;
  /** QR ve join linklerinin kökü (sonda / yok). null ise istekteki X-Forwarded-Host/Host kullanılır. */
  publicBaseUrl: string | null;
  port: number;
  store: "firestore" | "memory";
  /** Yalnız memory modunda: yazma günlüğü. */
  journalPath: string;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const hostKey = env.HOST_KEY ?? "";
  const sessionSecret = env.SESSION_SECRET ?? "";
  if (hostKey.length < 16) throw new Error("HOST_KEY eksik ya da 16 karakterden kısa");
  if (sessionSecret.length < 32) throw new Error("SESSION_SECRET eksik ya da 32 karakterden kısa");
  if (hostKey === sessionSecret) throw new Error("HOST_KEY ve SESSION_SECRET aynı olamaz");

  let publicBaseUrl: string | null = null;
  if (env.PUBLIC_BASE_URL) {
    try {
      publicBaseUrl = new URL(env.PUBLIC_BASE_URL).origin;
    } catch {
      throw new Error("PUBLIC_BASE_URL geçersiz");
    }
  }
  if (env.STORE !== undefined && env.STORE !== "memory" && env.STORE !== "firestore") {
    throw new Error("STORE memory ya da firestore olmalı");
  }
  return {
    hostKey,
    sessionSecret,
    publicBaseUrl,
    port: Number(env.PORT ?? 8080),
    store: env.STORE === "memory" ? "memory" : "firestore",
    journalPath: env.JOURNAL_PATH ?? "data/journal.jsonl",
  };
}
