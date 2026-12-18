import Fastify, { LogController, type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import QRCode from "qrcode";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Config } from "./config.js";
import type { Store } from "./store.js";
import type { Clock, PlayerDoc, RoomDoc, RoomKind, TopEntry } from "./types.js";
import { COUNTDOWN_MS, QUESTION_MS, TOTAL_QUESTIONS, endAt, phaseAt } from "./game-clock.js";
import { checkChoices, isExactMatch, normalizeChoices, pointsFor, rankPlayers, type RankedRow } from "./scoring.js";
import { BANK_VERSION, QUESTIONS, toPublicQuestion, validateBank } from "./question-bank.server.js";
import { cleanNickname } from "./nickname.js";
import {
  HOST_SESSION_MS, ROOM_CODE_RE, hashTokenSecret, hostCookieName, newPlayerCredentials, newRoomCode,
  parseCookies, parsePlayerToken, playerCookieName, safeEqual, signHostSession, verifyHostSession,
} from "./security.js";

export interface AppDeps {
  store: Store;
  clock: Clock;
  config: Config;
  log?: boolean;
}

const ROOM_TTL_MS = 1_000;
const PLAYER_TTL_MS = 30_000;
const COUNT_TTL_MS = 2_000;
/** Son sorunun kapanışından sonra, yoldaki yazımların bitmesi için beklenen süre. */
export const SETTLE_MS = 2_000;
const LOGIN_WINDOW_MS = 60_000;
const LOGIN_MAX_FAILURES = 20;
const BODY_LIMIT = 4096;

const CSP =
  "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function loadPublicFiles(): Map<string, { body: Buffer; type: string }> {
  const root = fileURLToPath(new URL("../public", import.meta.url));
  const files = new Map<string, { body: Buffer; type: string }>();
  const walk = (dir: string, prefix: string) => {
    for (const name of readdirSync(dir)) {
      if (name.startsWith(".")) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full, `${prefix}${name}/`);
      else {
        const type = MIME[extname(name)];
        if (type) files.set(`/${prefix}${name}`, { body: readFileSync(full), type });
      }
    }
  };
  walk(root, "");
  return files;
}

class HttpError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { store, clock, config } = deps;

  const bankErrors = validateBank(QUESTIONS, TOTAL_QUESTIONS);
  if (bankErrors.length) throw new Error(`Soru bankası geçersiz: ${bankErrors.join("; ")}`);
  const PUBLIC_QUESTIONS = QUESTIONS.map(toPublicQuestion);

  const app = Fastify({
    logger: deps.log
      ? {
          level: "info",
          messageKey: "message",
          base: null,
          formatters: { level: (label) => ({ severity: label.toUpperCase() }) },
        }
      : false,
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: BODY_LIMIT,
    trustProxy: true,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false, useDefaults: false } },
  });

  // ---------- ortak başlıklar, log, hata ----------

  app.addHook("onRequest", async (req, reply) => {
    (req as FastifyRequest & { t0?: number }).t0 = performance.now();
    reply.header("X-Robots-Tag", "noindex, nofollow");
    reply.header("Content-Security-Policy", CSP);
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Cross-Origin-Opener-Policy", "same-origin");
    if (req.protocol === "https") reply.header("Strict-Transport-Security", "max-age=31536000");
  });

  // Yalnız rota kalıbı, oda kodu, durum ve gecikme loglanır; gövde, çerez, token, takma ad asla.
  const errorTimes: number[] = [];
  const errorsLast60s = () => {
    const cutoff = Date.now() - 60_000;
    while (errorTimes.length && errorTimes[0]! < cutoff) errorTimes.shift();
    return errorTimes.length;
  };

  app.addHook("onResponse", async (req, reply) => {
    if (reply.statusCode >= 500) {
      errorTimes.push(Date.now());
      if (errorTimes.length > 10_000) errorTimes.shift();
    }
    const route = req.routeOptions?.url;
    if (route === "/healthz") return;
    const code = (req.params as { code?: string } | undefined)?.code;
    const t0 = (req as FastifyRequest & { t0?: number }).t0 ?? performance.now();
    req.log.info(
      {
        event: "http",
        method: req.method,
        route: route ?? "unmatched",
        room: typeof code === "string" && ROOM_CODE_RE.test(code) ? code : undefined,
        status: reply.statusCode,
        ms: Math.round((performance.now() - t0) * 10) / 10,
      },
      "request",
    );
  });

  app.setErrorHandler((err: Error & { validation?: unknown; statusCode?: number }, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.code });
    if (err.validation) return reply.code(400).send({ error: "bad_request" });
    const status = err.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return reply.code(status).send({ error: status === 413 ? "too_large" : "bad_request" });
    }
    req.log.error({ event: "error", route: req.routeOptions?.url, name: err.name, detail: err.message }, "unhandled");
    return reply.code(500).send({ error: "internal" });
  });

  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: "not_found" }));

  // ---------- yardımcılar ----------

  const noStore = (reply: FastifyReply) => reply.header("Cache-Control", "no-store");

  /** Origin varsa bizim origin olmalı. requireOrigin: tarayıcı dışı/başlıksız POST'u da reddet. */
  function checkOrigin(req: FastifyRequest, requireOrigin: boolean) {
    const origin = req.headers.origin;
    if (origin === undefined) {
      const site = req.headers["sec-fetch-site"];
      if (site !== undefined && site !== "same-origin" && site !== "none") throw new HttpError(403, "bad_origin");
      if (requireOrigin) throw new HttpError(403, "bad_origin");
      return;
    }
    if (origin === config.publicBaseUrl || origin === `${req.protocol}://${req.host}`) return;
    throw new HttpError(403, "bad_origin");
  }

  const isHttps = (req: FastifyRequest) => req.protocol === "https";

  /** QR/join kökü: PUBLIC_BASE_URL verilmişse o; yoksa istekteki X-Forwarded-Host/Host. */
  function baseUrl(req: FastifyRequest): string {
    if (config.publicBaseUrl) return config.publicBaseUrl;
    const host = /^[A-Za-z0-9.\-:\[\]]{1,255}$/.test(req.host) ? req.host : "localhost";
    return `${req.protocol}://${host}`;
  }

  function roomCode(req: FastifyRequest): string {
    const raw = (req.params as { code?: string }).code ?? "";
    const code = raw.toUpperCase();
    if (!ROOM_CODE_RE.test(code)) throw new HttpError(404, "room_not_found");
    return code;
  }

  // Oda dokümanı: instance başına 1 sn TTL. Durum paylaşımı değil, yalnız okuma önbelleği.
  const roomCache = new Map<string, { at: number; room: RoomDoc | null }>();
  const roomInflight = new Map<string, Promise<RoomDoc | null>>();

  function primeRoom(room: RoomDoc) {
    roomCache.set(room.code, { at: clock.now(), room });
  }

  async function cachedRoom(code: string): Promise<RoomDoc | null> {
    const hit = roomCache.get(code);
    if (hit && clock.now() - hit.at < ROOM_TTL_MS) return hit.room;
    let p = roomInflight.get(code);
    if (!p) {
      p = store
        .getRoom(code)
        .then((room) => {
          if (roomCache.size > 5000) roomCache.clear();
          roomCache.set(code, { at: clock.now(), room });
          return room;
        })
        .finally(() => roomInflight.delete(code));
      roomInflight.set(code, p);
    }
    try {
      return await p;
    } catch (e) {
      // Firestore anlık hata verirse bayat kayıtla devam: startAt değişmez, faz saatten hesaplanır.
      if (hit) return hit.room;
      throw e;
    }
  }

  async function requireRoom(code: string): Promise<RoomDoc> {
    const room = await cachedRoom(code);
    if (!room) throw new HttpError(404, "room_not_found");
    return room;
  }

  const playerCache = new Map<string, { at: number; player: PlayerDoc }>();

  function playerToken(req: FastifyRequest, code: string): string[] {
    const out: string[] = [];
    const c = parseCookies(req.headers.cookie)[playerCookieName(code, isHttps(req))];
    if (c) out.push(c);
    const h = req.headers["x-player-token"];
    if (typeof h === "string" && h && h !== c) out.push(h);
    return out;
  }

  async function authPlayer(req: FastifyRequest, code: string): Promise<{ player: PlayerDoc; token: string } | null> {
    for (const token of playerToken(req, code)) {
      const parsed = parsePlayerToken(token);
      if (!parsed) continue;
      const key = `${code}/${parsed.playerId}`;
      let entry = playerCache.get(key);
      if (!entry || clock.now() - entry.at >= PLAYER_TTL_MS) {
        const player = await store.getPlayer(code, parsed.playerId);
        if (!player) continue;
        if (playerCache.size > 20_000) playerCache.clear();
        entry = { at: clock.now(), player };
        playerCache.set(key, entry);
      }
      if (safeEqual(hashTokenSecret(parsed.secret), entry.player.tokenHash)) return { player: entry.player, token };
    }
    return null;
  }

  function setPlayerCookie(req: FastifyRequest, reply: FastifyReply, code: string, token: string) {
    const https = isHttps(req);
    reply.header(
      "Set-Cookie",
      `${playerCookieName(code, https)}=${token}; Path=/; Max-Age=43200; ${https ? "Secure; " : ""}HttpOnly; SameSite=Lax`,
    );
  }

  const countCache = new Map<string, { at: number; value: number }>();
  async function cachedCount(key: string, load: () => Promise<number>): Promise<number> {
    const hit = countCache.get(key);
    if (hit && clock.now() - hit.at < COUNT_TTL_MS) return hit.value;
    try {
      const value = await load();
      if (countCache.size > 5000) countCache.clear();
      countCache.set(key, { at: clock.now(), value });
      return value;
    } catch (e) {
      if (hit) return hit.value;
      throw e;
    }
  }
  const playerCount = (code: string) => cachedCount(`${code}/p`, () => store.countPlayers(code));

  function publicState(room: RoomDoc, now: number) {
    const p = phaseAt(room, now);
    const out: Record<string, unknown> = {
      phase: p.phase,
      serverNow: now,
      startAt: room.startAt,
      questionIndex: p.questionIndex,
      total: TOTAL_QUESTIONS,
      question: p.questionIndex === null ? null : PUBLIC_QUESTIONS[p.questionIndex],
      opensAt: p.opensAt,
      closesAt: p.closesAt,
      published: room.publishedAt !== null,
    };
    if (room.publishedAt !== null) out.top10 = room.top10;
    return out;
  }

  /** Sonuçlar ancak doğal bitişten SETTLE_MS sonra hesaplanabilir; sonrasında değişmez. */
  function settled(room: RoomDoc, now: number): boolean {
    if (room.aborted || room.startAt === null) return false;
    return now >= endAt(room.startAt, room.questionMs) + SETTLE_MS;
  }

  const resultsCache = new Map<string, RankedRow[]>();
  async function computeResults(code: string): Promise<RankedRow[]> {
    const hit = resultsCache.get(code);
    if (hit) return hit;
    const [players, answers] = await Promise.all([store.listPlayers(code), store.listAnswers(code)]);
    const rows = rankPlayers(players, answers);
    if (resultsCache.size > 50) resultsCache.clear();
    resultsCache.set(code, rows);
    return rows;
  }

  const roomLinks = (req: FastifyRequest, code: string) => ({
    joinUrl: `${baseUrl(req)}/join?code=${code}`,
    screenUrl: `/screen?code=${code}`,
    qrSvgUrl: `/api/rooms/${code}/qr.svg`,
  });

  // ---------- statik dosyalar ve sayfalar ----------

  const files = loadPublicFiles();
  const sendFile = (reply: FastifyReply, path: string) => {
    const f = files.get(path);
    if (!f) return reply.code(404).send({ error: "not_found" });
    reply.header("Content-Type", f.type);
    const cache = path === "/host.html" ? "no-store" : path.startsWith("/brand/") ? "public, max-age=3600" : "no-cache";
    return reply.header("Cache-Control", cache).send(f.body);
  };

  app.get("/healthz", async (_req, reply) => noStore(reply).send({ ok: true }));
  app.get("/", async (_req, reply) => reply.redirect("/join", 302));
  app.get("/join", async (_req, reply) => sendFile(reply, "/join.html"));
  app.get("/screen", async (_req, reply) => sendFile(reply, "/screen.html"));
  app.get("/host", async (_req, reply) => sendFile(reply, "/host.html"));
  for (const path of files.keys()) {
    if (path.endsWith(".html")) continue;
    app.get(path, async (_req, reply) => sendFile(reply, path));
  }

  // ---------- public API ----------

  // En sıcak uç: yalnız 1 sn önbellekli oda dokümanı + saat. Oyuncu/yanıt sorgusu yok.
  app.get("/api/rooms/:code/state", async (req, reply) => {
    const room = await requireRoom(roomCode(req));
    return noStore(reply).send(publicState(room, clock.now()));
  });

  // Sahne lobisi için katılımcı sayısı: count() + 2 sn önbellek, state ucundan ayrı.
  app.get("/api/rooms/:code/count", async (req, reply) => {
    const code = roomCode(req);
    await requireRoom(code);
    return noStore(reply).send({ playerCount: await playerCount(code) });
  });

  const qrCache = new Map<string, string>();
  app.get("/api/rooms/:code/qr.svg", async (req, reply) => {
    const code = roomCode(req);
    await requireRoom(code);
    const joinUrl = roomLinks(req, code).joinUrl;
    let svg = qrCache.get(joinUrl);
    if (!svg) {
      svg = await QRCode.toString(joinUrl, { type: "svg", errorCorrectionLevel: "M", margin: 4 });
      if (qrCache.size > 200) qrCache.clear();
      qrCache.set(joinUrl, svg);
    }
    return reply.header("Content-Type", "image/svg+xml").header("Cache-Control", "no-cache").send(svg);
  });

  app.post(
    "/api/rooms/:code/join",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["nickname"],
          properties: { nickname: { type: "string", minLength: 1, maxLength: 64 } },
        },
      },
    },
    async (req, reply) => {
      const code = roomCode(req);
      checkOrigin(req, false);
      noStore(reply);

      // Kayıtlı oyuncu, faz ne olursa olsun kendi oturumuna geri döner.
      const existing = await authPlayer(req, code);
      if (existing) {
        setPlayerCookie(req, reply, code, existing.token);
        return reply.send({ nickname: existing.player.nickname, token: existing.token });
      }

      const room = await store.getRoom(code); // önbelleksiz: lobby kontrolü güncel olmalı
      if (!room) throw new HttpError(404, "room_not_found");
      if (room.state !== "lobby") throw new HttpError(409, "join_closed");

      const nick = cleanNickname((req.body as { nickname: string }).nickname);
      if (!nick) throw new HttpError(400, "invalid_nickname");

      const cred = newPlayerCredentials();
      const player: PlayerDoc = {
        playerId: cred.playerId,
        nickname: nick.display,
        tokenHash: cred.tokenHash,
        joinedAt: clock.now(),
      };
      if ((await store.joinPlayer(code, nick.key, player)) === "taken") throw new HttpError(409, "nickname_taken");
      playerCache.set(`${code}/${player.playerId}`, { at: clock.now(), player });
      setPlayerCookie(req, reply, code, cred.token);
      return reply.code(201).send({ nickname: player.nickname, token: cred.token });
    },
  );

  app.post(
    "/api/rooms/:code/answer",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["questionIndex", "choices"],
          properties: {
            questionIndex: { type: "integer", minimum: 0, maximum: TOTAL_QUESTIONS - 1 },
            choices: { type: "array", minItems: 1, maxItems: 4, items: { type: "string", maxLength: 2 } },
          },
        },
      },
    },
    async (req, reply) => {
      const receivedAt = clock.now(); // sunucu saati; istemcinin iddiası yok sayılır
      const code = roomCode(req);
      checkOrigin(req, false);
      noStore(reply);

      const auth = await authPlayer(req, code);
      if (!auth) throw new HttpError(401, "no_session");
      const room = await requireRoom(code);

      const { questionIndex, choices } = req.body as { questionIndex: number; choices: string[] };
      const question = QUESTIONS[questionIndex]!;
      const check = checkChoices(choices, question.options.map((o) => o.id));
      if (check !== "ok") throw new HttpError(400, "invalid_choices");

      const p = phaseAt(room, receivedAt);
      if (p.phase !== "question" || p.questionIndex !== questionIndex) {
        // Süre dışı. Daha önce kaydedilmiş yanıt varsa (kopan bağlantının tekrarı) ilk makbuz döner.
        const prior = await store.getAnswer(code, auth.player.playerId, questionIndex);
        if (prior) return reply.send({ status: "duplicate", choices: prior.choices });
        throw new HttpError(409, "question_closed");
      }

      const isCorrect = isExactMatch(choices, question.correct);
      const result = await store.createAnswer(code, {
        playerId: auth.player.playerId,
        qIndex: questionIndex,
        choices: normalizeChoices(choices),
        receivedAt,
        durationMs: receivedAt - p.opensAt!,
        isCorrect,
        points: pointsFor({ isCorrect, receivedAt, closeAt: p.closesAt!, questionMs: room.questionMs }),
      });
      // Doğruluk ve puan asla dönmez.
      return reply.send({ status: result.created ? "recorded" : "duplicate", choices: result.answer.choices });
    },
  );

  app.get("/api/rooms/:code/me", async (req, reply) => {
    const code = roomCode(req);
    noStore(reply);
    const auth = await authPlayer(req, code);
    if (!auth) throw new HttpError(401, "no_session");
    const room = await requireRoom(code);
    const now = clock.now();
    const p = phaseAt(room, now);
    let choices: string[] | null = null;
    if (p.questionIndex !== null) {
      choices = (await store.getAnswer(code, auth.player.playerId, p.questionIndex))?.choices ?? null;
    }
    return reply.send({
      nickname: auth.player.nickname,
      questionIndex: p.questionIndex,
      choices,
      feedback: await closedFeedback(room, auth.player.playerId, now),
    });
  });

  // Kişisel geri bildirim: YALNIZ kapanmış sorular için doğru/yanlış/yanıt yok ve doğru sayısı.
  // Açık sorunun doğruluğu, puan, süre ve sıra asla dönmez (yayılacak cevap kalmadığında gösterilir).
  type Verdict = "correct" | "wrong" | "none";
  const verdictCache = new Map<string, Verdict[]>();

  async function closedFeedback(room: RoomDoc, playerId: string, now: number) {
    if (room.startAt === null) return null;
    const p = phaseAt(room, now);
    let closed = 0;
    if (p.phase === "question") closed = p.questionIndex!;
    else if (p.phase === "finished") {
      // Erken bitirilen provada yalnız gerçekten kapanmış sorular sayılır.
      closed = Math.max(0, Math.min(TOTAL_QUESTIONS, Math.floor((now - room.startAt) / room.questionMs)));
    }
    if (closed === 0) return null;
    const key = `${room.code}/${playerId}`;
    const known = verdictCache.get(key) ?? [];
    const verdicts = known.slice(0, closed);
    if (verdicts.length < closed) {
      const missing = Array.from({ length: closed - verdicts.length }, (_, k) => verdicts.length + k);
      const found = await Promise.all(missing.map((i) => store.getAnswer(room.code, playerId, i)));
      let cacheable = verdicts.length;
      found.forEach((a, k) => {
        const i = missing[k]!;
        verdicts.push(a ? (a.isCorrect ? "correct" : "wrong") : "none");
        // "Yanıt yok" ancak kapanıştan SETTLE_MS sonra kesindir (yoldaki yazım bitmiş olmalı).
        const final = a !== null || now >= room.startAt! + (i + 1) * room.questionMs + SETTLE_MS;
        if (final && cacheable === i) cacheable = i + 1;
      });
      if (verdictCache.size > 20_000) verdictCache.clear();
      if (cacheable > known.length) verdictCache.set(key, verdicts.slice(0, cacheable));
    }
    return {
      lastIndex: closed - 1,
      last: verdicts[closed - 1]!,
      correctCount: verdicts.filter((v) => v === "correct").length,
      closedCount: closed,
    };
  }

  // ---------- host API (her uç sunucuda çerez + Origin doğrular) ----------

  await app.register(
    async (host) => {
      host.addHook("onRequest", async (req, reply) => {
        noStore(reply);
        checkOrigin(req, req.method !== "GET");
        if ((req.routeOptions.config as { open?: boolean }).open) return;
        const cookie = parseCookies(req.headers.cookie)[hostCookieName(isHttps(req))];
        if (!verifyHostSession(config.sessionSecret, cookie, clock.now())) throw new HttpError(401, "unauthorized");
      });

      host.post(
        "/session",
        {
          config: { open: true },
          schema: {
            body: {
              type: "object",
              additionalProperties: false,
              required: ["key"],
              properties: { key: { type: "string", minLength: 1, maxLength: 256 } },
            },
          },
        },
        async (req, reply) => {
          const now = clock.now();
          const windowId = Math.floor(now / LOGIN_WINDOW_MS);
          if ((await store.hostLoginFailures(windowId)) >= LOGIN_MAX_FAILURES) {
            req.log.warn({ event: "host_login_locked" }, "host login locked");
            throw new HttpError(429, "too_many_attempts");
          }
          if (!safeEqual((req.body as { key: string }).key, config.hostKey)) {
            await store.addHostLoginFailure(windowId);
            req.log.warn({ event: "host_login_failed" }, "host login failed");
            throw new HttpError(401, "unauthorized");
          }
          const exp = now + HOST_SESSION_MS;
          const https = isHttps(req);
          reply.header(
            "Set-Cookie",
            `${hostCookieName(https)}=${signHostSession(config.sessionSecret, exp)}; Path=/; Max-Age=${HOST_SESSION_MS / 1000}; ${https ? "Secure; " : ""}HttpOnly; SameSite=Strict`,
          );
          req.log.info({ event: "host_login" }, "host login");
          return reply.send({ ok: true, expiresAt: exp });
        },
      );

      host.post("/logout", { config: { open: true } }, async (req, reply) => {
        const https = isHttps(req);
        reply.header(
          "Set-Cookie",
          `${hostCookieName(https)}=; Path=/; Max-Age=0; ${https ? "Secure; " : ""}HttpOnly; SameSite=Strict`,
        );
        return reply.send({ ok: true });
      });

      host.post(
        "/rooms",
        {
          schema: {
            body: {
              type: "object",
              additionalProperties: false,
              required: ["kind"],
              properties: { kind: { type: "string", enum: ["live", "rehearsal"] } },
            },
          },
        },
        async (req, reply) => {
          const kind = (req.body as { kind: RoomKind }).kind;
          for (let attempt = 0; attempt < 8; attempt++) {
            const room: RoomDoc = {
              code: newRoomCode(),
              kind,
              questionMs: QUESTION_MS[kind],
              state: "lobby",
              startAt: null,
              createdAt: clock.now(),
              publishedAt: null,
              top10: null,
              bankVersion: BANK_VERSION,
              aborted: false,
            };
            if (await store.createRoom(room)) {
              primeRoom(room);
              req.log.info({ event: "room_created", room: room.code, kind }, "room created");
              return reply.code(201).send({ code: room.code, kind, ...roomLinks(req, room.code) });
            }
          }
          throw new Error("room code collision");
        },
      );

      host.get("/rooms", async (_req, reply) => {
        const now = clock.now();
        const rooms = await store.listRooms(10);
        return reply.send({
          rooms: rooms.map((r) => ({
            code: r.code,
            kind: r.kind,
            createdAt: r.createdAt,
            phase: phaseAt(r, now).phase,
            published: r.publishedAt !== null,
          })),
        });
      });

      host.get("/rooms/:code/state", async (req, reply) => {
        const code = roomCode(req);
        const room = await requireRoom(code);
        const now = clock.now();
        const p = phaseAt(room, now);
        const isSettled = settled(room, now);
        const results = isSettled
          ? (await computeResults(code)).map((r) => ({
              rank: r.rank, nickname: r.nickname, points: r.points, correctCount: r.correctCount,
            }))
          : null;
        const qi = p.questionIndex;
        return reply.send({
          code,
          kind: room.kind,
          questionMs: room.questionMs,
          phase: p.phase,
          serverNow: now,
          startAt: room.startAt,
          questionIndex: qi,
          total: TOTAL_QUESTIONS,
          opensAt: p.opensAt,
          closesAt: p.closesAt,
          playerCount: await playerCount(code),
          answerCount: qi === null ? null : await cachedCount(`${code}/a/${qi}`, () => store.countAnswers(code, qi)),
          aborted: room.aborted,
          canPublish: isSettled,
          published: room.publishedAt !== null,
          publishedAt: room.publishedAt,
          top10: room.top10,
          results,
          publicBase: baseUrl(req),
          system: {
            uptimeSec: Math.floor(process.uptime()),
            journalLines: store.stats?.().journalLines ?? null,
            errors60s: errorsLast60s(),
          },
          ...roomLinks(req, code),
        });
      });

      host.post(
        "/rooms/:code/start",
        {
          schema: {
            body: {
              type: "object",
              additionalProperties: false,
              required: ["confirm"],
              properties: { confirm: { type: "string", maxLength: 16 } },
            },
          },
        },
        async (req, reply) => {
          const code = roomCode(req);
          if ((req.body as { confirm: string }).confirm.toUpperCase() !== code) {
            throw new HttpError(400, "confirm_mismatch");
          }
          const room = await store.startRoom(code, clock.now() + COUNTDOWN_MS);
          if (!room) throw new HttpError(404, "room_not_found");
          primeRoom(room);
          if (room.state !== "running" || room.startAt === null) throw new HttpError(409, "not_in_lobby");
          req.log.info({ event: "room_started", room: code }, "room started");
          // Eşzamanlı/tekrarlı çağrılar aynı startAt'ı alır.
          return reply.send({ startAt: room.startAt, serverNow: clock.now() });
        },
      );

      host.post("/rooms/:code/end-rehearsal", async (req, reply) => {
        const code = roomCode(req);
        const current = await store.getRoom(code);
        if (!current) throw new HttpError(404, "room_not_found");
        if (current.kind !== "rehearsal") throw new HttpError(409, "not_rehearsal");
        if (phaseAt(current, clock.now()).phase === "finished") throw new HttpError(409, "already_finished");
        const room = await store.abortRoom(code);
        if (!room) throw new HttpError(404, "room_not_found");
        primeRoom(room);
        req.log.info({ event: "rehearsal_ended", room: code }, "rehearsal ended");
        return reply.send({ ok: true });
      });

      host.post("/rooms/:code/publish", async (req, reply) => {
        const code = roomCode(req);
        const now = clock.now();
        const current = await store.getRoom(code);
        if (!current) throw new HttpError(404, "room_not_found");
        primeRoom(current);
        if (current.publishedAt === null) {
          if (current.aborted) throw new HttpError(409, "no_results");
          if (phaseAt(current, now).phase !== "finished") throw new HttpError(409, "not_finished");
          if (!settled(current, now)) throw new HttpError(409, "settling");
        }
        let room: RoomDoc | null = current;
        if (current.publishedAt === null) {
          const top10: TopEntry[] = (await computeResults(code))
            .slice(0, 10)
            .map((r) => ({ rank: r.rank, nickname: r.nickname, points: r.points }));
          room = await store.publishRoom(code, now, top10);
          if (!room) throw new HttpError(404, "room_not_found");
          primeRoom(room);
          req.log.info({ event: "room_published", room: code }, "room published");
        }
        return reply.send({ publishedAt: room.publishedAt, top10: room.top10 });
      });

      host.get("/rooms/:code/export.csv", async (req, reply) => {
        const code = roomCode(req);
        const room = await requireRoom(code);
        if (!settled(room, clock.now())) throw new HttpError(409, "not_finished");
        const cell = (v: string | number) => {
          let s = String(v);
          if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // tablo programlarında formül çalışmasın
          return `"${s.replace(/"/g, '""')}"`;
        };
        const lines = ["Sıra,Takma ad,Puan"];
        for (const r of await computeResults(code)) lines.push([r.rank, cell(r.nickname), r.points].join(","));
        return reply
          .header("Content-Type", "text/csv; charset=utf-8")
          .header("Content-Disposition", `attachment; filename="sonuclar-${code}.csv"`)
          .send("﻿" + lines.join("\r\n") + "\r\n");
      });
    },
    { prefix: "/api/host" },
  );

  return app;
}
