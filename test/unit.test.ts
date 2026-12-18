import test from "node:test";
import assert from "node:assert/strict";
import { phaseAt, acceptsAnswer, openAt, closeAt, endAt, TOTAL_QUESTIONS, QUESTION_MS } from "../src/game-clock.js";
import { pointsFor, isExactMatch, checkChoices, rankPlayers } from "../src/scoring.js";
import { existsSync, readFileSync } from "node:fs";
import { BANK_VERSION, QUESTIONS, toPublicQuestion, validateBank } from "../src/question-bank.server.js";
import { cleanNickname } from "../src/nickname.js";

const START = 1_800_000_000_000;
const live = { state: "running" as const, startAt: START, questionMs: QUESTION_MS.live };

test("Q01 açılışı ile Q20 kapanışı arası 2.400.000 ms", () => {
  assert.equal(closeAt(START, 19, 120_000) - openAt(START, 0, 120_000), 2_400_000);
  assert.equal(endAt(START, 120_000) - START, 2_400_000);
});

test("fazlar: lobi, geri sayım, soru, bitiş", () => {
  assert.equal(phaseAt({ state: "lobby", startAt: null, questionMs: 120_000 }, START).phase, "lobby");
  assert.equal(phaseAt(live, START - 1).phase, "countdown");
  assert.deepEqual(phaseAt(live, START), {
    phase: "question", questionIndex: 0, opensAt: START, closesAt: START + 120_000,
  });
  assert.equal(phaseAt(live, START + 119_999).questionIndex, 0);
  assert.equal(phaseAt(live, START + 120_000).questionIndex, 1);
  assert.equal(phaseAt(live, START + 2_399_999).questionIndex, 19);
  assert.equal(phaseAt(live, START + 2_400_000).phase, "finished");
  assert.equal(phaseAt({ ...live, state: "finished" }, START + 5).phase, "finished");
});

test("ilk ms kabul, tam 120.000 ms ret", () => {
  assert.equal(acceptsAnswer(live, 0, START), true);
  assert.equal(acceptsAnswer(live, 0, START + 119_999), true);
  assert.equal(acceptsAnswer(live, 0, START + 120_000), false);
  assert.equal(acceptsAnswer(live, 0, START - 1), false);
  assert.equal(acceptsAnswer(live, 1, START + 120_000), true);
  assert.equal(acceptsAnswer(live, 19, START + 2_400_000), false);
  assert.equal(acceptsAnswer(live, 20, START + 2_400_000), false);
  assert.equal(acceptsAnswer(live, -1, START), false);
  assert.equal(acceptsAnswer(live, 0.5, START), false);
});

test("puan tablosu 0/30/60/90/119.999 sn → 1300/1225/1150/1075/1000", () => {
  const close = START + 120_000;
  const pts = (elapsed: number) =>
    pointsFor({ isCorrect: true, receivedAt: START + elapsed, closeAt: close, questionMs: 120_000 });
  assert.equal(pts(0), 1300);
  assert.equal(pts(30_000), 1225);
  assert.equal(pts(60_000), 1150);
  assert.equal(pts(90_000), 1075);
  assert.equal(pts(119_999), 1000);
  // Sınır dışı değerler kırpılır.
  assert.equal(pts(-5_000), 1300);
  assert.equal(pts(130_000), 1000);
  assert.equal(pointsFor({ isCorrect: false, receivedAt: START, closeAt: close, questionMs: 120_000 }), 0);
  // Prova süresi (10 sn) aynı formülü kullanır.
  assert.equal(pointsFor({ isCorrect: true, receivedAt: 5_000, closeAt: 10_000, questionMs: 10_000 }), 1150);
});

test("çoklu seçim küme karşılaştırması: A+C ≡ C+A; eksik, fazla, tekrar 0 ya da ret", () => {
  assert.equal(isExactMatch(["A", "C"], ["C", "A"]), true);
  assert.equal(isExactMatch(["C", "A"], ["A", "C"]), true);
  assert.equal(isExactMatch(["A"], ["A", "C"]), false);
  assert.equal(isExactMatch(["A", "B", "C"], ["A", "C"]), false);
  assert.equal(isExactMatch(["A", "B"], ["A", "C"]), false);
  assert.equal(isExactMatch(["A", "A"], ["A"]), false);
  assert.equal(isExactMatch(["A", "C", "C"], ["A", "C"]), false);
  const ids = ["A", "B", "C", "D"];
  assert.equal(checkChoices(["A", "C"], ids), "ok");
  assert.equal(checkChoices(["A", "A"], ids), "duplicate");
  assert.equal(checkChoices([], ids), "empty");
  assert.equal(checkChoices(["E"], ids), "unknown");
});

test("sıralama: toplam ↓, doğru adedi ↓, süre ↑; eşitlik deterministik", () => {
  const players = [
    { playerId: "p3", nickname: "c", joinedAt: 30 },
    { playerId: "p1", nickname: "a", joinedAt: 10 },
    { playerId: "p2", nickname: "b", joinedAt: 20 },
    { playerId: "p5", nickname: "e", joinedAt: 5 },
    { playerId: "p4", nickname: "d", joinedAt: 5 },
    { playerId: "p6", nickname: "f", joinedAt: 1 },
  ];
  const ans = (playerId: string, points: number, durationMs: number) => ({
    playerId, points, durationMs, isCorrect: points > 0,
  });
  const answers = [
    // p1: 2300, 2 doğru, 300 ms
    ans("p1", 1150, 100), ans("p1", 1150, 200),
    // p2: 2300, 2 doğru, 250 ms → süre daha kısa, p1'in önünde
    ans("p2", 1150, 150), ans("p2", 1150, 100),
    // p3: 2300 ama tek... mümkün değil; 2300 = 2 doğru, süre 300 → p1 ile tam eşit
    ans("p3", 1150, 150), ans("p3", 1150, 150),
    // p4 ve p5: 1300, tek doğru, aynı süre, aynı joinedAt → playerId belirler
    ans("p4", 1300, 0), ans("p5", 1300, 0),
    // p6: yanlış cevap, 0 puan
    ans("p6", 0, 50),
  ];
  const expected = [
    ["p2", 1], ["p1", 2], ["p3", 2], ["p4", 4], ["p5", 4], ["p6", 6],
  ];
  const run = (pl: typeof players, an: typeof answers) =>
    rankPlayers(pl, an).map((r) => [r.playerId, r.rank]);
  assert.deepEqual(run(players, answers), expected);
  // Girdi sırası sonucu değiştirmez.
  assert.deepEqual(run([...players].reverse(), [...answers].reverse()), expected);
  const row = rankPlayers(players, answers)[0]!;
  assert.deepEqual(
    { points: row.points, correctCount: row.correctCount, correctDurationMs: row.correctDurationMs },
    { points: 2300, correctCount: 2, correctDurationMs: 250 },
  );
});

test("doğru adedi, eşit toplamda süreden önce gelir", () => {
  const players = [
    { playerId: "x", nickname: "x", joinedAt: 1 },
    { playerId: "y", nickname: "y", joinedAt: 2 },
  ];
  const rows = rankPlayers(players, [
    { playerId: "x", points: 2000, durationMs: 1, isCorrect: true },
    { playerId: "y", points: 1000, durationMs: 500, isCorrect: true },
    { playerId: "y", points: 1000, durationMs: 500, isCorrect: true },
  ]);
  assert.deepEqual(rows.map((r) => r.playerId), ["y", "x"]);
});

test("takma ad normalizasyonu", () => {
  assert.deepEqual(cleanNickname("  Işıl   DENİZ "), { display: "Işıl DENİZ", key: "ışıl deniz" });
  assert.equal(cleanNickname("IŞIK")!.key, cleanNickname("ışık")!.key);
  assert.equal(cleanNickname("ＡＢ")!.display, "AB"); // NFKC
  assert.equal(cleanNickname("a"), null);
  assert.equal(cleanNickname("a".repeat(25)), null);
  assert.equal(cleanNickname("<b>x</b>"), null);
  assert.equal(cleanNickname("--"), null);
  assert.equal(cleanNickname("ali_veli-42")!.key, "ali_veli-42");
});

test("banka: 20 soru, hepsi A–D, tam 15 tekli + 5 çoklu {4,8,10,14,18}, anahtar bölüm 9 ile birebir", () => {
  assert.deepEqual(validateBank(QUESTIONS, TOTAL_QUESTIONS), []);
  assert.equal(QUESTIONS.length, 20);
  assert.equal(BANK_VERSION, "2026-12-18-v1");
  for (const q of QUESTIONS) assert.deepEqual(q.options.map((o) => o.id), ["A", "B", "C", "D"]);
  assert.deepEqual(QUESTIONS.map((q) => q.id), Array.from({ length: 20 }, (_, i) => `S${String(i + 1).padStart(2, "0")}`));
  const pub = QUESTIONS.map(toPublicQuestion);
  const multi = pub.flatMap((q, i) => (q.selectCount > 1 ? [i + 1] : []));
  assert.deepEqual(multi, [4, 8, 10, 14, 18]);
  assert.equal(pub.filter((q) => q.selectCount === 1).length, 15);
  assert.equal(pub.filter((q) => q.selectCount === 2).length, 5);
  for (const n of multi) assert.equal(QUESTIONS[n - 1]!.correct.length, 2, `S${n} anahtarı 2 şık`);
  const key = QUESTIONS.map((q, i) => `${i + 1} ${[...q.correct].sort().join("+")}`).join(" · ");
  assert.equal(
    key,
    "1 B · 2 D · 3 A · 4 A+B · 5 B · 6 A · 7 C · 8 B+C · 9 A · 10 A+C · 11 B · 12 D · 13 A · 14 B+D · 15 B · 16 D · 17 A · 18 B+C · 19 D · 20 B",
  );
  // "İki şık seç." ifadesi yalnız ve tam olarak çoklu sorularda geçer.
  const says = QUESTIONS.flatMap((q, i) => (flat(q).includes("İki şık seç.") ? [i + 1] : []));
  assert.deepEqual(says, multi);
  assert.deepEqual(QUESTIONS.flatMap((q, i) => (q.evidence ? [i + 1] : [])), [4, 8, 10, 13, 14, 18]);
  // Monospace yalnız komut/log/config satırlarında.
  assert.deepEqual(QUESTIONS.flatMap((q, i) => (q.evidence?.some((l) => l.some((s) => s.code)) ? [i + 1] : [])), [4, 13, 14]);
  // Zorluk etiketleri ve bölüm başlıkları oyuncu metninde yok.
  for (const q of pub) assert.ok(!/Kolay|Orta|Zor|Tek seçim|Çoklu \(/.test(JSON.stringify(q)));
  assert.ok(flat(QUESTIONS[17]!).startsWith("Olayı kapatır mısın?. İki şık seç."), "S18 yazımı olduğu gibi");
});

/** Kanıt + soru, okunuş sırasıyla tek metin. */
function flat(q: { text: string; evidence: { text: string }[][] | null }): string {
  return [...(q.evidence ?? []).map((l) => l.map((s) => s.text).join("")), q.text].join("\n");
}

test("banka docs/BRIEF.md bölüm 8 ile harfi harfine aynı (dosya varsa)", (t) => {
  if (!existsSync("docs/BRIEF.md")) return t.skip("docs/BRIEF.md repoda yok");
  const brief = readFileSync("docs/BRIEF.md", "utf8").replace(/[*_`\\]/g, "");
  const squash = (x: string) => x.replace(/[*_`\\]/g, "").replace(/\s+/g, " ").trim();
  const hay = squash(brief);
  QUESTIONS.forEach((q, i) => {
    for (const part of flat(q).split("\n")) assert.ok(hay.includes(squash(part)), `S${i + 1} metni: ${part}`);
    for (const o of q.options) assert.ok(hay.includes(squash(`${o.id}) ${o.text}`)), `S${i + 1} şık ${o.id}`);
  });
});

test("her soruda boş olmayan, tekil story; soru metnine karışmaz", () => {
  const stories = QUESTIONS.map((q) => q.story);
  for (const s of stories) assert.ok(typeof s === "string" && s.trim().length > 10);
  assert.equal(new Set(stories).size, 20);
  assert.ok(stories[0]!.startsWith("09:00 · v2 yayında."));
  assert.ok(stories[9]!.startsWith("Yan vaka · "));
  assert.ok(stories[19]!.startsWith("Ertesi gün · "));
  QUESTIONS.forEach((q) => assert.ok(!flat(q).includes(q.story)));
  assert.deepEqual(QUESTIONS.map(toPublicQuestion).map((q) => q.story), stories);
});
