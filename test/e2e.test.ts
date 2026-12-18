// Uçtan uca testler. FIRESTORE_EMULATOR_HOST tanımlıysa gerçek Firestore istemcisiyle emulator'a,
// değilse aynı Store arayüzünü uygulayan bellek içi depoya karşı koşar. Saat sahtedir.
import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { buildApp, SETTLE_MS } from "../src/app.js";
import { MemoryStore } from "../src/store-memory.js";
import { FirestoreStore } from "../src/store-firestore.js";
import type { Store } from "../src/store.js";
import type { Config } from "../src/config.js";
import { QUESTIONS } from "../src/question-bank.server.js";

const ORIGIN = "https://quiz.example.test";
const HOST_KEY = "test-host-key-0123456789";
const config: Config = {
  hostKey: HOST_KEY,
  sessionSecret: "test-session-secret-0123456789-abcdefghijklmnop",
  publicBaseUrl: ORIGIN,
  port: 0,
  store: "memory",
  journalPath: "",
};

const useEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;
console.log(`# depo: ${useEmulator ? "Firestore emulator" : "bellek içi (emulator yok)"}`);

class FakeClock {
  t = 1_800_000_000_000;
  now() { return this.t; }
  advance(ms: number) { this.t += ms; }
}

interface Ctx { app: FastifyInstance; clock: FakeClock; store: Store; hostCookie: string }

/** Testler varsayılan olarak tünel/Cloud Run arkasındaki gibi HTTPS görür. */
function forceHttps(app: FastifyInstance) {
  const orig = app.inject.bind(app) as (o: unknown) => unknown;
  (app as unknown as { inject: unknown }).inject = (o: string | { headers?: object }) =>
    orig(
      typeof o === "string"
        ? { url: o, headers: { "x-forwarded-proto": "https", host: "quiz.example.test" } }
        : { ...o, headers: { "x-forwarded-proto": "https", host: "quiz.example.test", ...o.headers } },
    );
}

async function setup(cfg: Config = config, givenStore?: Store): Promise<Ctx> {
  const store: Store = givenStore ?? (useEmulator
    ? new FirestoreStore({ projectId: `demo-yd-${randomBytes(6).toString("hex")}` })
    : new MemoryStore());
  const clock = new FakeClock();
  const app = await buildApp({ store, clock, config: cfg });
  forceHttps(app);
  const res = await app.inject({
    method: "POST", url: "/api/host/session", headers: { origin: ORIGIN }, payload: { key: HOST_KEY },
  });
  assert.equal(res.statusCode, 200);
  const setCookie = String(res.headers["set-cookie"]);
  assert.match(setCookie, /^__Host-host=v1\.\d+\.[\w-]+; Path=\/; Max-Age=43200; Secure; HttpOnly; SameSite=Strict$/);
  return { app, clock, store, hostCookie: setCookie.split(";")[0]! };
}

const hostPost = (c: Ctx, url: string, payload: object = {}) =>
  c.app.inject({ method: "POST", url, headers: { origin: ORIGIN, cookie: c.hostCookie }, payload });
const hostGet = (c: Ctx, url: string) => c.app.inject({ method: "GET", url, headers: { cookie: c.hostCookie } });

async function createRoom(c: Ctx, kind = "rehearsal"): Promise<string> {
  const res = await hostPost(c, "/api/host/rooms", { kind });
  assert.equal(res.statusCode, 201, res.body);
  return res.json().code;
}

async function joinRoom(c: Ctx, code: string, nickname: string): Promise<string> {
  const res = await c.app.inject({
    method: "POST", url: `/api/rooms/${code}/join`, headers: { origin: ORIGIN }, payload: { nickname },
  });
  assert.equal(res.statusCode, 201, res.body);
  return res.json().token;
}

const answer = (c: Ctx, code: string, token: string, questionIndex: number, choices: string[]) =>
  c.app.inject({
    method: "POST", url: `/api/rooms/${code}/answer`,
    headers: { origin: ORIGIN, "x-player-token": token }, payload: { questionIndex, choices },
  });

const publicState = async (c: Ctx, code: string) => (await c.app.inject(`/api/rooms/${code}/state`)).json();

async function start(c: Ctx, code: string): Promise<number> {
  const res = await hostPost(c, `/api/host/rooms/${code}/start`, { confirm: code });
  assert.equal(res.statusCode, 200, res.body);
  return res.json().startAt;
}

/** Hiçbir public yanıtta cevap anahtarı alanı olmamalı; soru yalnız beş alan taşır. */
function assertNoKey(value: unknown) {
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === "object") {
      for (const [k, child] of Object.entries(v)) {
        assert.ok(!/correct|answerkey|points|score|duration/i.test(k), `yasak alan: ${k}`);
        walk(child);
      }
    }
  };
  walk(value);
}

test("tam oyun: sahte saatle 20 soru, puanlama, bitiş, yayın, CSV", async () => {
  const c = await setup();
  const code = await createRoom(c);
  const QMS = 10_000;

  let s = await publicState(c, code);
  assert.equal(s.phase, "lobby");
  assert.equal(s.question, null);

  const ada = await joinRoom(c, code, "Ada");
  const bora = await joinRoom(c, code, "Bora");
  const cem = await joinRoom(c, code, "Cem");

  const startAt = await start(c, code);
  assert.equal(startAt, c.clock.now() + 10_000);

  // Başladıktan sonra yeni katılım yok, kayıtlı oyuncu geri dönebilir.
  const late = await c.app.inject({
    method: "POST", url: `/api/rooms/${code}/join`, headers: { origin: ORIGIN }, payload: { nickname: "Gec Kalan" },
  });
  assert.equal(late.statusCode, 409);
  const back = await c.app.inject({
    method: "POST", url: `/api/rooms/${code}/join`,
    headers: { origin: ORIGIN, "x-player-token": ada }, payload: { nickname: "Baska Ad" },
  });
  assert.equal(back.statusCode, 200);
  assert.equal(back.json().nickname, "Ada");

  s = await publicState(c, code);
  assert.equal(s.phase, "countdown");
  assert.equal(s.question, null, "geri sayımda soru gönderilmez");
  assert.equal(s.opensAt, startAt);

  // Geri sayımda yanıt kabul edilmez.
  assert.equal((await answer(c, code, ada, 0, QUESTIONS[0]!.correct)).statusCode, 409);

  c.clock.t = startAt;
  const seen: string[] = [];
  for (let i = 0; i < 20; i++) {
    c.clock.t = startAt + i * QMS; // açılışın ilk milisaniyesi
    s = await publicState(c, code);
    assert.equal(s.phase, "question");
    assert.equal(s.questionIndex, i);
    assert.equal(s.total, 20);
    assert.deepEqual(Object.keys(s.question).sort(), ["evidence", "id", "options", "selectCount", "story", "text"]);
    assert.equal(s.question.id, QUESTIONS[i]!.id);
    assert.equal(s.question.story, QUESTIONS[i]!.story);
    assert.ok(s.question.story.trim().length > 0);
    assert.equal(s.question.selectCount, QUESTIONS[i]!.correct.length);
    assert.equal(s.closesAt - s.opensAt, QMS);
    assert.equal(s.published, false);
    assert.ok(!("top10" in s));
    assertNoKey(s);
    seen.push(s.question.id);

    const correct = QUESTIONS[i]!.correct;
    const wrong = QUESTIONS[i]!.options.map((o) => o.id).filter((o) => !correct.includes(o)).slice(0, correct.length);

    // Ada: ilk ms'de doğru (çokluda ters sırayla) → 1300.
    const r1 = await answer(c, code, ada, i, [...correct].reverse());
    assert.equal(r1.statusCode, 200, r1.body);
    assert.deepEqual(r1.json(), { status: "recorded", choices: [...correct].sort() });

    // Sıradaki soruya erken yanıt verilemez.
    if (i < 19) assert.equal((await answer(c, code, bora, i + 1, QUESTIONS[i + 1]!.correct)).statusCode, 409);

    // Bora: sürenin yarısında doğru → 1150.
    c.clock.t = startAt + i * QMS + QMS / 2;
    assert.equal((await answer(c, code, bora, i, correct)).json().status, "recorded");

    // Cem: yanlış; çokluda bir de eksik seçim dener → hep 0.
    const cemChoices = correct.length > 1 && i % 2 === 0 ? [correct[0]!] : wrong;
    const r3 = await answer(c, code, cem, i, cemChoices);
    assert.deepEqual(Object.keys(r3.json()).sort(), ["choices", "status"]);

    c.clock.t = startAt + (i + 1) * QMS;
    const closed = await answer(c, code, cem, i, cemChoices);
    assert.equal(closed.json().status, "duplicate", "kapanış sonrası tekrar, ilk makbuzu döner");
  }
  assert.deepEqual(seen, QUESTIONS.map((q) => q.id));

  // Q20 kapanışı = gizli bitiş.
  c.clock.t = startAt + 20 * QMS;
  s = await publicState(c, code);
  assert.equal(s.phase, "finished");
  assert.equal(s.question, null);
  assert.equal(s.published, false);
  assert.ok(!("top10" in s), "yayından önce sıralama yok");
  assert.equal((await answer(c, code, ada, 19, QUESTIONS[19]!.correct)).json().status, "duplicate");

  // /me yayın öncesi doğruluk/puan içermez.
  const me = await c.app.inject({ url: `/api/rooms/${code}/me`, headers: { "x-player-token": ada } });
  assert.deepEqual(me.json(), {
    nickname: "Ada", questionIndex: null, choices: null,
    feedback: { lastIndex: 19, last: "correct", correctCount: 20, closedCount: 20 },
  });
  const meCem = await c.app.inject({ url: `/api/rooms/${code}/me`, headers: { "x-player-token": cem } });
  assert.deepEqual(meCem.json().feedback, { lastIndex: 19, last: "wrong", correctCount: 0, closedCount: 20 });

  // Bitişten hemen sonra (yazımlar yerleşmeden) yayın yok.
  assert.equal((await hostPost(c, `/api/host/rooms/${code}/publish`)).statusCode, 409);
  c.clock.advance(SETTLE_MS);

  const hs = (await hostGet(c, `/api/host/rooms/${code}/state`)).json();
  assert.equal(hs.phase, "finished");
  assert.equal(hs.playerCount, 3);
  assert.deepEqual(hs.results, [
    { rank: 1, nickname: "Ada", points: 26_000, correctCount: 20 },
    { rank: 2, nickname: "Bora", points: 23_000, correctCount: 20 },
    { rank: 3, nickname: "Cem", points: 0, correctCount: 0 },
  ]);

  const pub1 = await hostPost(c, `/api/host/rooms/${code}/publish`);
  assert.equal(pub1.statusCode, 200, pub1.body);
  c.clock.advance(60_000);
  const pub2 = await hostPost(c, `/api/host/rooms/${code}/publish`);
  assert.deepEqual(pub2.json(), pub1.json(), "yayın idempotent: aynı snapshot");
  assert.deepEqual(pub1.json().top10, [
    { rank: 1, nickname: "Ada", points: 26_000 },
    { rank: 2, nickname: "Bora", points: 23_000 },
    { rank: 3, nickname: "Cem", points: 0 },
  ]);

  s = await publicState(c, code);
  assert.equal(s.published, true);
  assert.deepEqual(s.top10, pub1.json().top10);

  const csv = await hostGet(c, `/api/host/rooms/${code}/export.csv`);
  assert.equal(csv.statusCode, 200);
  assert.equal(csv.body, '﻿Sıra,Takma ad,Puan\r\n1,"Ada",26000\r\n2,"Bora",23000\r\n3,"Cem",0\r\n');
  await c.app.close();
});

test("zaman sınırları: son ms kabul, kapanış ms'i ret; host sayaçları", async () => {
  const c = await setup();
  const code = await createRoom(c);
  const a = await joinRoom(c, code, "Sinir A");
  const b = await joinRoom(c, code, "Sinir B");
  const startAt = await start(c, code);

  c.clock.t = startAt + 9_999;
  assert.equal((await answer(c, code, a, 0, QUESTIONS[0]!.correct)).json().status, "recorded");
  c.clock.t = startAt + 10_000;
  const late = await answer(c, code, b, 0, QUESTIONS[0]!.correct);
  assert.equal(late.statusCode, 409);
  assert.equal(late.json().error, "question_closed");

  const hs = (await hostGet(c, `/api/host/rooms/${code}/state`)).json();
  assert.equal(hs.questionIndex, 1);
  assert.equal(hs.answerCount, 0);
  assert.equal(hs.results, null, "yarışma sırasında sıralama yok");
  assert.ok(!("distribution" in hs));

  c.clock.t = startAt + 200_000 + SETTLE_MS;
  const res = (await hostGet(c, `/api/host/rooms/${code}/state`)).json().results;
  assert.deepEqual(res.map((r: { nickname: string; points: number }) => [r.nickname, r.points]), [
    ["Sinir A", 1000], ["Sinir B", 0],
  ]);
  await c.app.close();
});

test("eşzamanlı iki aynı POST tek kayıt bırakır; ikinci istek ilk makbuzu alır", async () => {
  const c = await setup();
  const code = await createRoom(c);
  const tok = await joinRoom(c, code, "Cift Tik");
  const startAt = await start(c, code);
  c.clock.t = startAt + 100;

  const [r1, r2] = await Promise.all([answer(c, code, tok, 0, ["A"]), answer(c, code, tok, 0, ["A"])]);
  assert.deepEqual([r1.json().status, r2.json().status].sort(), ["duplicate", "recorded"]);
  assert.deepEqual(r1.json().choices, ["A"]);
  assert.deepEqual(r2.json().choices, ["A"]);

  // Farklı seçimle tekrar: ilk kayıt değişmez, ilk makbuz döner.
  c.clock.advance(500);
  const r3 = await answer(c, code, tok, 0, ["B"]);
  assert.deepEqual(r3.json(), { status: "duplicate", choices: ["A"] });

  const answers = await c.store.listAnswers(code);
  assert.equal(answers.length, 1);
  assert.equal(answers[0]!.receivedAt, startAt + 100);

  // Yeniden bağlanan istemci kayıtlı seçimini /me ile geri alır.
  const me = await c.app.inject({ url: `/api/rooms/${code}/me`, headers: { "x-player-token": tok } });
  assert.deepEqual(me.json(), { nickname: "Cift Tik", questionIndex: 0, choices: ["A"], feedback: null });
  await c.app.close();
});

test("geçersiz girdi: tekrar eden şık 400; tanımsız şık, eksik alan, büyük gövde ret", async () => {
  const c = await setup();
  const code = await createRoom(c);
  const tok = await joinRoom(c, code, "Girdi");
  const startAt = await start(c, code);
  c.clock.t = startAt;
  assert.equal((await answer(c, code, tok, 3, ["A", "A"])).statusCode, 400);
  c.clock.t = startAt + 30_000; // 4. soru (çoklu)
  assert.equal((await answer(c, code, tok, 3, ["A", "A"])).statusCode, 400);
  assert.equal((await answer(c, code, tok, 3, ["E"])).statusCode, 400);
  assert.equal((await answer(c, code, tok, 3, [])).statusCode, 400);
  assert.equal((await answer(c, code, tok, 20, ["A"])).statusCode, 400);
  const extra = await c.app.inject({
    method: "POST", url: `/api/rooms/${code}/answer`, headers: { origin: ORIGIN, "x-player-token": tok },
    payload: { questionIndex: 3, choices: ["A"], points: 9999 },
  });
  assert.equal(extra.statusCode, 400, "istemcinin puan iddiası şemada reddedilir");
  const big = await c.app.inject({
    method: "POST", url: `/api/rooms/${code}/join`, headers: { origin: ORIGIN },
    payload: { nickname: "x".repeat(5000) },
  });
  assert.equal(big.statusCode, 413);
  assert.equal((await c.store.listAnswers(code)).length, 0);
  // Fazla seçim kaydedilir ama 0 puandır.
  const over = await answer(c, code, tok, 3, ["A", "B", "C"]);
  assert.equal(over.json().status, "recorded");
  assert.equal((await c.store.listAnswers(code))[0]!.points, 0);
  await c.app.close();
});

test("başka odanın ya da oturumun tokenıyla cevap verilemez", async () => {
  const c = await setup();
  const roomA = await createRoom(c);
  const roomB = await createRoom(c);
  const tokA = await joinRoom(c, roomA, "Ayni Ad");
  const tokB = await joinRoom(c, roomB, "Ayni Ad");
  await start(c, roomA);
  const startB = await start(c, roomB);
  c.clock.t = startB + 1;

  assert.equal((await answer(c, roomB, tokA, 0, ["A"])).statusCode, 401, "A odasının tokenı B'de geçmez");
  const [id] = tokA.split(".");
  const [, secretB] = tokB.split(".");
  assert.equal((await answer(c, roomA, `${id}.${secretB}`, 0, ["A"])).statusCode, 401, "başka oturumun sırrı");
  assert.equal((await answer(c, roomA, `${id}.${"A".repeat(43)}`, 0, ["A"])).statusCode, 401);
  assert.equal((await answer(c, roomA, "bozuk", 0, ["A"])).statusCode, 401);
  const none = await c.app.inject({
    method: "POST", url: `/api/rooms/${roomA}/answer`, headers: { origin: ORIGIN },
    payload: { questionIndex: 0, choices: ["A"] },
  });
  assert.equal(none.statusCode, 401);
  // Çerez yolu: B odasının çerez adıyla A odasına gidilemez.
  const viaCookie = await c.app.inject({
    method: "POST", url: `/api/rooms/${roomA}/answer`,
    headers: { origin: ORIGIN, cookie: `__Host-p_${roomB}=${tokB}` }, payload: { questionIndex: 0, choices: ["A"] },
  });
  assert.equal(viaCookie.statusCode, 401);
  const okCookie = await c.app.inject({
    method: "POST", url: `/api/rooms/${roomA}/answer`,
    headers: { origin: ORIGIN, cookie: `__Host-p_${roomA}=${tokA}` }, payload: { questionIndex: 0, choices: ["A"] },
  });
  assert.equal(okCookie.json().status, "recorded");
  assert.equal((await c.store.listAnswers(roomA)).length, 1);
  assert.equal((await c.store.listAnswers(roomB)).length, 0);
  await c.app.close();
});

test("katılım: takma ad tekilliği (Türkçe normalize), devralma yok, çerez nitelikleri", async () => {
  const c = await setup();
  const code = await createRoom(c);
  const res = await c.app.inject({
    method: "POST", url: `/api/rooms/${code}/join`, headers: { origin: ORIGIN }, payload: { nickname: "  IŞIK  Hız " },
  });
  assert.equal(res.statusCode, 201);
  assert.equal(res.json().nickname, "IŞIK Hız");
  assert.match(
    String(res.headers["set-cookie"]),
    new RegExp(`^__Host-p_${code}=[a-f0-9]{32}\\.[\\w-]{43}; Path=/; Max-Age=43200; Secure; HttpOnly; SameSite=Lax$`),
  );
  for (const dup of ["ışık hız", "IŞIK HIZ", "ışık   hız"]) {
    const r = await c.app.inject({
      method: "POST", url: `/api/rooms/${code}/join`, headers: { origin: ORIGIN }, payload: { nickname: dup },
    });
    assert.equal(r.statusCode, 409, dup);
    assert.equal(r.json().error, "nickname_taken");
  }
  for (const bad of ["a", "<script>", "x".repeat(25), "emoji😀"]) {
    const r = await c.app.inject({
      method: "POST", url: `/api/rooms/${code}/join`, headers: { origin: ORIGIN }, payload: { nickname: bad },
    });
    assert.equal(r.statusCode, 400, bad);
  }
  // Eşzamanlı aynı ad: yalnız biri kazanır.
  const race = await Promise.all(
    [1, 2, 3, 4].map(() =>
      c.app.inject({
        method: "POST", url: `/api/rooms/${code}/join`, headers: { origin: ORIGIN }, payload: { nickname: "Yaris" },
      }),
    ),
  );
  assert.deepEqual(race.map((r) => r.statusCode).sort(), [201, 409, 409, 409]);
  assert.equal((await c.app.inject(`/api/rooms/${code}/count`)).json().playerCount, 2);
  assert.equal((await c.app.inject("/api/rooms/ZZZZZZ/state")).statusCode, 404);
  assert.equal((await c.app.inject("/api/rooms/abc/state")).statusCode, 404);
  // Yabancı origin'den POST reddedilir.
  const evil = await c.app.inject({
    method: "POST", url: `/api/rooms/${code}/join`, headers: { origin: "https://evil.example" }, payload: { nickname: "Kotu" },
  });
  assert.equal(evil.statusCode, 403);
  await c.app.close();
});

test("yetki: misafir host uçlarını kullanamaz; yetkili bitişten önce yayınlayamaz", async () => {
  const c = await setup();
  const code = await createRoom(c);
  const tok = await joinRoom(c, code, "Misafir");

  const guestCalls: [string, string, object?][] = [
    ["POST", "/api/host/rooms", { kind: "rehearsal" }],
    ["GET", "/api/host/rooms"],
    ["GET", `/api/host/rooms/${code}/state`],
    ["POST", `/api/host/rooms/${code}/start`, { confirm: code }],
    ["POST", `/api/host/rooms/${code}/publish`, {}],
    ["POST", `/api/host/rooms/${code}/end-rehearsal`, {}],
    ["GET", `/api/host/rooms/${code}/export.csv`],
  ];
  const forged = [
    undefined,
    `__Host-host=v1.${c.clock.now() + 999_999}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`,
    `__Host-host=${tok}`,
    `__Host-p_${code}=${tok}`,
  ];
  for (const [method, url, payload] of guestCalls) {
    for (const cookie of forged) {
      const res = await c.app.inject({
        method: method as "GET", url,
        headers: { ...(method === "POST" ? { origin: ORIGIN } : {}), ...(cookie ? { cookie } : {}), "x-player-token": tok },
        ...(payload ? { payload } : {}),
      });
      assert.equal(res.statusCode, 401, `${method} ${url} ${cookie}`);
    }
  }
  assert.equal((await publicState(c, code)).phase, "lobby", "misafir başlatamadı");

  // Geçerli çerez ama yabancı/eksik Origin.
  for (const origin of ["https://evil.example", undefined]) {
    const res = await c.app.inject({
      method: "POST", url: `/api/host/rooms/${code}/start`,
      headers: { ...(origin ? { origin } : {}), cookie: c.hostCookie }, payload: { confirm: code },
    });
    assert.equal(res.statusCode, 403);
  }
  // Onay kodu yanlışsa başlamaz.
  assert.equal((await hostPost(c, `/api/host/rooms/${code}/start`, { confirm: "AAAAAA" })).statusCode, 400);
  assert.equal((await hostPost(c, `/api/host/rooms/${code}/start`, {})).statusCode, 400);

  // Yetkili: lobide, geri sayımda, oyun ortasında ve son ms'de yayınlayamaz.
  assert.equal((await hostPost(c, `/api/host/rooms/${code}/publish`)).statusCode, 409);
  assert.equal((await hostGet(c, `/api/host/rooms/${code}/export.csv`)).statusCode, 409);
  const startAt = await start(c, code);
  assert.equal((await hostPost(c, `/api/host/rooms/${code}/publish`)).statusCode, 409);
  c.clock.t = startAt + 95_000;
  assert.equal((await hostPost(c, `/api/host/rooms/${code}/publish`)).statusCode, 409);
  c.clock.t = startAt + 199_999;
  const early = await hostPost(c, `/api/host/rooms/${code}/publish`);
  assert.equal(early.statusCode, 409);
  assert.equal(early.json().error, "not_finished");
  assert.equal((await publicState(c, code)).published, false);

  // Süresi dolmuş host çerezi geçersiz.
  c.clock.advance(13 * 60 * 60 * 1000);
  assert.equal((await hostGet(c, "/api/host/rooms")).statusCode, 401);
  await c.app.close();
});

test("başlat: eşzamanlı tekrarlar aynı startAt'ı döner", async () => {
  const c = await setup();
  const code = await createRoom(c);
  const first = await Promise.all([1, 2, 3].map(() => hostPost(c, `/api/host/rooms/${code}/start`, { confirm: code })));
  c.clock.advance(3_000);
  const again = await hostPost(c, `/api/host/rooms/${code}/start`, { confirm: code });
  const starts = [...first, again].map((r) => r.json().startAt);
  assert.deepEqual(new Set(starts).size, 1);
  assert.equal(starts[0], c.clock.now() - 3_000 + 10_000);
  await c.app.close();
});

test("prova: erken bitirme sonuç üretmez; canlı oda için kullanılamaz", async () => {
  const c = await setup();
  const code = await createRoom(c);
  const tok = await joinRoom(c, code, "Prova");
  const startAt = await start(c, code);
  c.clock.t = startAt + 1;
  await answer(c, code, tok, 0, QUESTIONS[0]!.correct);
  assert.equal((await hostPost(c, `/api/host/rooms/${code}/end-rehearsal`)).statusCode, 200);
  assert.equal((await publicState(c, code)).phase, "finished");
  c.clock.advance(1_000_000);
  const hs = (await hostGet(c, `/api/host/rooms/${code}/state`)).json();
  assert.equal(hs.results, null);
  assert.equal(hs.canPublish, false);
  assert.equal((await hostPost(c, `/api/host/rooms/${code}/publish`)).statusCode, 409);
  assert.equal((await hostGet(c, `/api/host/rooms/${code}/export.csv`)).statusCode, 409);
  assert.equal((await publicState(c, code)).published, false);

  // Canlı oda end-rehearsal kabul etmez (depoya doğrudan yazılmış canlı oda ile).
  await c.store.createRoom({
    code: "TVE234", kind: "live", questionMs: 120_000, state: "lobby", startAt: null, createdAt: c.clock.now(),
    publishedAt: null, top10: null, bankVersion: "t", aborted: false,
  });
  const res = await hostPost(c, "/api/host/rooms/TVE234/end-rehearsal");
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().error, "not_rehearsal");
  // Canlı odada soru süresi 120 sn.
  const startLive = await start(c, "TVE234");
  c.clock.t = startLive + 119_999;
  let s = await publicState(c, "TVE234");
  assert.equal(s.questionIndex, 0);
  assert.equal(s.closesAt - s.opensAt, 120_000);
  c.clock.t = startLive + 2_399_999;
  assert.equal((await publicState(c, "TVE234")).questionIndex, 19);
  c.clock.t = startLive + 2_400_000;
  s = await publicState(c, "TVE234");
  assert.equal(s.phase, "finished");
  await c.app.close();
});

test("host girişi: yanlış anahtar 401, deneme sınırı 429, pencere geçince açılır", async () => {
  const c = await setup();
  const login = (key: string) =>
    c.app.inject({ method: "POST", url: "/api/host/session", headers: { origin: ORIGIN }, payload: { key } });
  for (let i = 0; i < 20; i++) assert.equal((await login(`yanlis-${i}`)).statusCode, 401);
  assert.equal((await login("yanlis")).statusCode, 429);
  assert.equal((await login(HOST_KEY)).statusCode, 429, "kilit sırasında doğru anahtar da değerlendirilmez");
  c.clock.advance(61_000);
  const ok = await login(HOST_KEY);
  assert.equal(ok.statusCode, 200);
  assert.ok(!ok.body.includes(HOST_KEY));
  const noOrigin = await c.app.inject({ method: "POST", url: "/api/host/session", payload: { key: HOST_KEY } });
  assert.equal(noOrigin.statusCode, 403);
  await c.app.close();
});

test("sızıntı: public/ ve public yanıtlar cevap anahtarı içermez; /host hiçbir public sayfada yok", async () => {
  const c = await setup();
  const code = await createRoom(c);
  const tok = await joinRoom(c, code, "Sizinti");
  const startAt = await start(c, code);

  const bodies: string[] = [];
  for (let i = 0; i < 20; i++) {
    c.clock.t = startAt + i * 10_000 + 5;
    const st = await c.app.inject(`/api/rooms/${code}/state`);
    const ans = await answer(c, code, tok, i, QUESTIONS[i]!.correct);
    const me = await c.app.inject({ url: `/api/rooms/${code}/me`, headers: { "x-player-token": tok } });
    for (const r of [st, ans]) {
      assertNoKey(r.json());
      bodies.push(r.body);
    }
    // /me: açık sorunun doğruluğu yok; geri bildirim yalnız kapanmış i soruyu kapsar. Puan/süre/sıra hiç yok.
    const fb = me.json().feedback;
    if (i === 0) assert.equal(fb, null);
    else assert.deepEqual(fb, { lastIndex: i - 1, last: "correct", correctCount: i, closedCount: i });
    assert.ok(!/points|durationMs|rank|isCorrect/i.test(me.body));
    // Yalnız açık olan soru gönderilir; sıradaki soru hiçbir yanıtta yok.
    const next = QUESTIONS[i + 1];
    if (next) assert.ok(!st.body.includes(next.id), `Q${i + 2} önceden sızdı`);
    // Yalnız açık sorunun story'si: diğer 19 sorunun story metni yanıtta yok.
    const state = st.json();
    assert.equal(state.question.story, QUESTIONS[i]!.story);
    QUESTIONS.forEach((q, k) => { if (k !== i) assert.ok(!JSON.stringify(state).includes(JSON.stringify(q.story).slice(1, -1)), `S${k + 1} story sızdı`); });
    assert.deepEqual(Object.keys(me.json()).sort(), ["choices", "feedback", "nickname", "questionIndex"]);
  }
  c.clock.t = startAt + 200_000 + SETTLE_MS;
  await hostPost(c, `/api/host/rooms/${code}/publish`);
  const fin = await c.app.inject(`/api/rooms/${code}/state`);
  assert.deepEqual(Object.keys(fin.json().top10[0]).sort(), ["nickname", "points", "rank"]);
  assert.ok(!/[a-f0-9]{32}/.test(fin.body), "public yanıtta oyuncu kimliği yok");
  for (const b of bodies) assert.ok(!/correct|isCorrect|points|durationMs/i.test(b));

  // public/ altındaki dosyalar: banka metni, anahtar ya da sunucu modülü referansı yok.
  const texts: [string, string][] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const full = join(dir, n);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(html|js|css|svg|json|txt|map)$/.test(n)) texts.push([full, readFileSync(full, "utf8")]);
    }
  };
  walk("public");
  assert.ok(texts.length >= 6);
  for (const [name, text] of texts) {
    assert.ok(!/question-bank|BANK_VERSION|\bcorrect\s*:/.test(text), `${name}: banka referansı`);
    for (const q of QUESTIONS) {
      assert.ok(!text.includes(q.text), `${name}: soru metni`);
      for (const o of q.options) if (o.text.length > 12) assert.ok(!text.includes(o.text), `${name}: şık metni`);
    }
    assert.ok(!text.includes(HOST_KEY));
    // Yönetici ekranı yalnız kendi dosyalarından bilinir.
    if (!/host\.(html|js)$/.test(name)) assert.ok(!/\/host|host\.(js|html)/i.test(text), `${name}: host referansı`);
  }

  // Sayfalar ve güvenlik başlıkları.
  for (const url of ["/join", "/screen", "/host", `/api/rooms/${code}/state`, `/api/rooms/${code}/qr.svg`, "/healthz"]) {
    const r = await c.app.inject(url);
    assert.equal(r.statusCode, 200, url);
    assert.match(String(r.headers["x-robots-tag"]), /noindex/);
    assert.match(String(r.headers["content-security-policy"]), /default-src 'self'/);
    assert.equal(r.headers["referrer-policy"], "no-referrer");
    if (url !== "/host") assert.ok(!/\/host|api\/host/.test(r.body), `${url}: host linki`);
  }
  // Sayfalarda satır içi script/stil yok (CSP ile uyumlu).
  for (const url of ["/join", "/screen", "/host"]) {
    const html = (await c.app.inject(url)).body;
    assert.ok(!/<script(?![^>]*\bsrc=)/i.test(html), `${url}: satır içi script`);
    assert.ok(!/<style|\sstyle=|\son\w+=/i.test(html), `${url}: satır içi stil/olay`);
  }
  const qr = await c.app.inject(`/api/rooms/${code}/qr.svg`);
  assert.match(String(qr.headers["content-type"]), /image\/svg\+xml/);
  assert.match(qr.body, /^<svg/);
  // Kişisel ve host yanıtları no-store.
  const me = await c.app.inject({ url: `/api/rooms/${code}/me`, headers: { "x-player-token": tok } });
  assert.equal(me.headers["cache-control"], "no-store");
  assert.equal((await hostGet(c, `/api/host/rooms/${code}/state`)).headers["cache-control"], "no-store");
  assert.equal((await hostGet(c, "/api/host/rooms")).json().rooms[0].code, code);
  await c.app.close();
});

test("QR yalnız join adresini kodlar", async () => {
  const QRCode = (await import("qrcode")).default;
  const c = await setup();
  const code = await createRoom(c);
  const created = (await hostGet(c, `/api/host/rooms/${code}/state`)).json();
  assert.equal(created.joinUrl, `${ORIGIN}/join?code=${code}`);
  const expected = await QRCode.toString(created.joinUrl, { type: "svg", errorCorrectionLevel: "M", margin: 4 });
  assert.equal((await c.app.inject(`/api/rooms/${code}/qr.svg`)).body, expected);
  await c.app.close();
});

test("düz http (LAN testi): çerezler öneksiz ve Secure'suz; HTTPS'te öneksiz çerez geçmez", async () => {
  const c = await setup();
  const H = { "x-forwarded-proto": "http", host: "192.168.1.20:8080" };
  const O = "http://192.168.1.20:8080";
  const login = await c.app.inject({
    method: "POST", url: "/api/host/session", headers: { ...H, origin: O }, payload: { key: HOST_KEY },
  });
  assert.equal(login.statusCode, 200);
  const hostSet = String(login.headers["set-cookie"]);
  assert.match(hostSet, /^host_session=v1\.\d+\.[\w-]+; Path=\/; Max-Age=43200; HttpOnly; SameSite=Strict$/);
  assert.ok(!/Secure|__Host-/.test(hostSet));
  assert.equal(login.headers["strict-transport-security"], undefined);
  const hostCookie = hostSet.split(";")[0]!;

  const created = await c.app.inject({
    method: "POST", url: "/api/host/rooms", headers: { ...H, origin: O, cookie: hostCookie }, payload: { kind: "rehearsal" },
  });
  assert.equal(created.statusCode, 201);
  const code = created.json().code;
  const join = await c.app.inject({
    method: "POST", url: `/api/rooms/${code}/join`, headers: { ...H, origin: O }, payload: { nickname: "Lan Oyuncu" },
  });
  const playerSet = String(join.headers["set-cookie"]);
  assert.match(playerSet, new RegExp(`^p_${code}=[a-f0-9]{32}\\.[\\w-]{43}; Path=/; Max-Age=43200; HttpOnly; SameSite=Lax$`));
  const me = await c.app.inject({ url: `/api/rooms/${code}/me`, headers: { ...H, cookie: playerSet.split(";")[0]! } });
  assert.equal(me.json().nickname, "Lan Oyuncu");

  // Aynı çerezler HTTPS isteğinde kabul edilmez (yalnız __Host- önekliler geçer).
  assert.equal((await c.app.inject({ url: "/api/host/rooms", headers: { cookie: hostCookie } })).statusCode, 401);
  assert.equal(
    (await c.app.inject({ url: `/api/rooms/${code}/me`, headers: { cookie: playerSet.split(";")[0]! } })).statusCode,
    401,
  );
  // HTTPS çerezi de düz http'de geçmez.
  assert.equal((await c.app.inject({ url: "/api/host/rooms", headers: { ...H, cookie: c.hostCookie } })).statusCode, 401);
  await c.app.close();
});

test("PUBLIC_BASE_URL yoksa QR ve join linki X-Forwarded-Host/Host ile üretilir", async () => {
  const QRCode = (await import("qrcode")).default;
  const c = await setup({ ...config, publicBaseUrl: null });
  const T = "ornek-tunel-adi.trycloudflare.com";
  const viaTunnel = { "x-forwarded-proto": "https", "x-forwarded-host": T, host: "localhost:8080" };
  const login = await c.app.inject({
    method: "POST", url: "/api/host/session", headers: { ...viaTunnel, origin: `https://${T}` }, payload: { key: HOST_KEY },
  });
  assert.equal(login.statusCode, 200);
  const cookie = String(login.headers["set-cookie"]).split(";")[0]!;
  const created = await c.app.inject({
    method: "POST", url: "/api/host/rooms", headers: { ...viaTunnel, origin: `https://${T}`, cookie }, payload: { kind: "rehearsal" },
  });
  const { code, joinUrl } = created.json();
  assert.equal(joinUrl, `https://${T}/join?code=${code}`);
  const st = (await c.app.inject({ url: `/api/host/rooms/${code}/state`, headers: { ...viaTunnel, cookie } })).json();
  assert.equal(st.publicBase, `https://${T}`);
  assert.deepEqual(Object.keys(st.system).sort(), ["errors60s", "journalLines", "uptimeSec"]);
  const qr = await c.app.inject({ url: `/api/rooms/${code}/qr.svg`, headers: viaTunnel });
  assert.equal(qr.body, await QRCode.toString(joinUrl, { type: "svg", errorCorrectionLevel: "M", margin: 4 }));
  // Doğrudan (tünelsiz) Host başlığı: adres ondan türetilir.
  const direct = await c.app.inject({ url: `/api/rooms/${code}/qr.svg`, headers: { host: "quiz.example.test" } });
  assert.equal(
    direct.body,
    await QRCode.toString(`https://quiz.example.test/join?code=${code}`, { type: "svg", errorCorrectionLevel: "M", margin: 4 }),
  );
  // Yabancı origin yine reddedilir.
  const evil = await c.app.inject({
    method: "POST", url: "/api/host/rooms", headers: { ...viaTunnel, origin: "https://evil.example", cookie }, payload: { kind: "rehearsal" },
  });
  assert.equal(evil.statusCode, 403);
  await c.app.close();
});

test("journal: süreç ölüp yeniden açılınca oda, süre, oturum ve seçimler kaldığı yerden devam eder", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yd-journal-"));
  const path = join(dir, "data", "journal.jsonl");
  const s1 = new MemoryStore({ journalPath: path });
  const c1 = await setup(config, s1);
  const code = await createRoom(c1);
  const ada = await joinRoom(c1, code, "Ada");
  const bora = await joinRoom(c1, code, "Bora");
  const startAt = await start(c1, code);
  c1.clock.t = startAt + 500;
  await answer(c1, code, ada, 0, QUESTIONS[0]!.correct);
  c1.clock.t = startAt + 30_000 + 4_000; // 4. soru
  await answer(c1, code, ada, 3, ["B", "A"]);
  assert.equal(s1.stats().journalLines, 6); // oda, 2 katılım, başlat, 2 yanıt
  const before = { room: await s1.getRoom(code), answers: await s1.listAnswers(code), players: await s1.listPlayers(code) };
  const crashAt = c1.clock.t;
  await c1.app.close(); // s1.close() YOK: süreç aniden ölmüş gibi

  // Çökme anında yarım kalmış bir satır da olsun.
  appendFileSync(path, '{"op":"answer","code":"' + code + '","answer":{"playerId":"yar');

  const s2 = new MemoryStore({ journalPath: path });
  assert.deepEqual(s2.summary(), { rooms: 1, players: 2, answers: 2, journalLines: 6, skipped: 0 });
  assert.deepEqual(
    { room: await s2.getRoom(code), answers: await s2.listAnswers(code), players: await s2.listPlayers(code) },
    before,
  );
  const c2 = await setup(config, s2);
  c2.clock.t = crashAt + 3_000;
  const st = await publicState(c2, code);
  assert.equal(st.startAt, startAt, "başlangıç anı aynı: süre uzamaz");
  assert.equal(st.questionIndex, 3);
  assert.equal(st.closesAt, startAt + 40_000);
  // Eski oturum tokenları geçerli; kayıtlı seçim geri gelir; ikinci gönderim ilk makbuzu alır.
  const me = await c2.app.inject({ url: `/api/rooms/${code}/me`, headers: { "x-player-token": ada } });
  assert.deepEqual(me.json(), {
    nickname: "Ada", questionIndex: 3, choices: ["A", "B"],
    feedback: { lastIndex: 2, last: "none", correctCount: 1, closedCount: 3 },
  });
  assert.deepEqual((await answer(c2, code, ada, 3, ["C", "D"])).json(), { status: "duplicate", choices: ["A", "B"] });
  assert.equal((await answer(c2, code, bora, 3, ["A", "B"])).json().status, "recorded");
  // Takma ad tekilliği de geri yüklenir; eski host çerezi (stateless) geçerli kalır.
  assert.equal((await hostGet({ ...c2, hostCookie: c1.hostCookie }, `/api/host/rooms/${code}/state`)).statusCode, 200);
  assert.equal((await hostGet(c2, `/api/host/rooms/${code}/state`)).json().system.journalLines, 7);
  // Yarım satır kesilmiş; yeni kayıt temiz bir satıra yazılmış olmalı.
  const lines = readFileSync(path, "utf8").split("\n").filter(Boolean);
  assert.equal(lines.length, 7);
  for (const l of lines) JSON.parse(l);
  await c2.app.close();
  s2.close();

  // Üçüncü açılış: bitişe kadar git, sonuçlar journal'daki yanıtlardan hesaplanır.
  const s3 = new MemoryStore({ journalPath: path });
  const c3 = await setup(config, s3);
  c3.clock.t = startAt + 200_000 + SETTLE_MS;
  const pub = await hostPost(c3, `/api/host/rooms/${code}/publish`);
  assert.deepEqual(pub.json().top10.map((r: { nickname: string; points: number }) => [r.nickname, r.points]), [
    ["Ada", 1285 + 1180], ["Bora", 1090],
  ]);
  await c3.app.close();
  s3.close();
  const s4 = new MemoryStore({ journalPath: path });
  assert.equal((await s4.getRoom(code))!.publishedAt, c3.clock.t);
  assert.deepEqual((await s4.getRoom(code))!.top10, pub.json().top10);
  s4.close();
  rmSync(dir, { recursive: true });
});

test("kişisel geri bildirim: yalnız kapanmış sorular; açık sorunun doğruluğu sızmaz", async () => {
  const c = await setup();
  const code = await createRoom(c);
  const dogru = await joinRoom(c, code, "Dogru");
  const yanlis = await joinRoom(c, code, "Yanlis");
  const sessiz = await joinRoom(c, code, "Sessiz");
  const me = async (tok: string) =>
    (await c.app.inject({ url: `/api/rooms/${code}/me`, headers: { "x-player-token": tok } })).json();
  assert.equal((await me(dogru)).feedback, null, "lobide geri bildirim yok");
  const startAt = await start(c, code);
  assert.equal((await me(dogru)).feedback, null, "geri sayımda yok");

  c.clock.t = startAt + 1_000;
  await answer(c, code, dogru, 0, QUESTIONS[0]!.correct);
  await answer(c, code, yanlis, 0, ["A"]); // S01 anahtarı B
  // Soru açıkken doğru ve yanlış yanıtlayanın /me yanıtı (seçim dışında) ayırt edilemez.
  c.clock.t = startAt + 9_999;
  for (const tok of [dogru, yanlis, sessiz]) assert.equal((await me(tok)).feedback, null, "açık soru sızmaz");

  // Kapanış anında (tam 10.000 ms) sonuç görünür.
  c.clock.t = startAt + 10_000;
  assert.deepEqual((await me(dogru)).feedback, { lastIndex: 0, last: "correct", correctCount: 1, closedCount: 1 });
  assert.deepEqual((await me(yanlis)).feedback, { lastIndex: 0, last: "wrong", correctCount: 0, closedCount: 1 });
  assert.deepEqual((await me(sessiz)).feedback, { lastIndex: 0, last: "none", correctCount: 0, closedCount: 1 });

  // S02 açıkken verilen yanıt, S02 kapanana dek sayıya yansımaz.
  await answer(c, code, yanlis, 1, QUESTIONS[1]!.correct);
  await answer(c, code, sessiz, 1, QUESTIONS[1]!.correct);
  c.clock.t = startAt + 19_999;
  assert.deepEqual((await me(yanlis)).feedback, { lastIndex: 0, last: "wrong", correctCount: 0, closedCount: 1 });
  c.clock.t = startAt + 20_000;
  assert.deepEqual((await me(yanlis)).feedback, { lastIndex: 1, last: "correct", correctCount: 1, closedCount: 2 });
  assert.deepEqual((await me(dogru)).feedback, { lastIndex: 1, last: "none", correctCount: 1, closedCount: 2 });
  // Kapanıştan hemen sonra "yanıt yok" görmüş oyuncu (önbelleğe alınmamış olmalı) sonradan doğru sonucu alır.
  assert.deepEqual((await me(sessiz)).feedback, { lastIndex: 1, last: "correct", correctCount: 1, closedCount: 2 });

  // Çoklu soruda eksik seçim yanlış sayılır (S04, anahtar A+B).
  c.clock.t = startAt + 31_000;
  await answer(c, code, dogru, 3, ["B", "A"]);
  await answer(c, code, yanlis, 3, ["A"]);
  c.clock.t = startAt + 40_000;
  assert.deepEqual((await me(dogru)).feedback, { lastIndex: 3, last: "correct", correctCount: 2, closedCount: 4 });
  assert.deepEqual((await me(yanlis)).feedback, { lastIndex: 3, last: "wrong", correctCount: 1, closedCount: 4 });

  // Bitişte toplam; puan, süre ve sıra hiçbir zaman yok. Public state'e hiçbir şey eklenmedi.
  c.clock.t = startAt + 200_000;
  const fin = await c.app.inject({ url: `/api/rooms/${code}/me`, headers: { "x-player-token": dogru } });
  assert.deepEqual(fin.json().feedback, { lastIndex: 19, last: "none", correctCount: 2, closedCount: 20 });
  assert.ok(!/points|durationMs|rank|isCorrect|top10/i.test(fin.body));
  const st = await publicState(c, code);
  assert.ok(!("feedback" in st) && !("top10" in st));
  // Başkasının sonucu görülemez: oturumsuz istek 401.
  assert.equal((await c.app.inject(`/api/rooms/${code}/me`)).statusCode, 401);

  // Erken bitirilen provada yalnız gerçekten kapanmış sorular sayılır.
  const code2 = await createRoom(c);
  const t2 = await joinRoom(c, code2, "Erken");
  const s2 = await start(c, code2);
  c.clock.t = s2 + 12_000;
  await hostPost(c, `/api/host/rooms/${code2}/end-rehearsal`);
  c.clock.advance(1_000);
  const early = (await c.app.inject({ url: `/api/rooms/${code2}/me`, headers: { "x-player-token": t2 } })).json();
  assert.deepEqual(early.feedback, { lastIndex: 0, last: "none", correctCount: 0, closedCount: 1 });
  await c.app.close();
});
