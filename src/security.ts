import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const ROOM_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
/** HTTPS'te __Host- önekli + Secure; düz http'de (LAN testi) öneksiz ve Secure'suz. */
export const hostCookieName = (https: boolean) => (https ? "__Host-host" : "host_session");
export const HOST_SESSION_MS = 12 * 60 * 60 * 1000;
export const playerCookieName = (code: string, https: boolean) => (https ? `__Host-p_${code}` : `p_${code}`);

const sha256 = (s: string) => createHash("sha256").update(s).digest();

/** Uzunluk sızdırmayan sabit zamanlı karşılaştırma (iki taraf da önce özetlenir). */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b));
}

function hostMac(secret: string, exp: number): string {
  return createHmac("sha256", secret).update(`host.v1.${exp}`).digest("base64url");
}

/** Stateless host oturumu: v1.<bitiş ms>.<HMAC>. Her instance aynı sırla doğrular. */
export function signHostSession(secret: string, exp: number): string {
  return `v1.${exp}.${hostMac(secret, exp)}`;
}

export function verifyHostSession(secret: string, value: string | undefined, now: number): boolean {
  if (!value || value.length > 200) return false;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const exp = Number(parts[1]);
  if (!Number.isSafeInteger(exp) || String(exp) !== parts[1]) return false;
  if (!safeEqual(parts[2]!, hostMac(secret, exp))) return false;
  return exp > now;
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k && !(k in out)) out[k] = part.slice(i + 1).trim();
  }
  return out;
}

export function newRoomCode(): string {
  let s = "";
  for (let i = 0; i < 6; i++) s += ROOM_ALPHABET[randomInt(ROOM_ALPHABET.length)];
  return s;
}

const TOKEN_RE = /^([a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/;

/** Oyuncu tokenı: <playerId>.<32 bayt rastgele>. Sunucuda yalnız özetin özeti saklanır. */
export function newPlayerCredentials(): { playerId: string; token: string; tokenHash: string } {
  const playerId = randomBytes(16).toString("hex");
  const secret = randomBytes(32).toString("base64url");
  return { playerId, token: `${playerId}.${secret}`, tokenHash: hashTokenSecret(secret) };
}

export function parsePlayerToken(token: string | undefined): { playerId: string; secret: string } | null {
  if (!token || token.length > 100) return null;
  const m = TOKEN_RE.exec(token);
  return m ? { playerId: m[1]!, secret: m[2]! } : null;
}

export function hashTokenSecret(secret: string): string {
  return sha256(secret).toString("hex");
}
