// Saf puanlama ve sıralama. Sunucu saatinden türetilen değerlerle çağrılır.

export const BASE_POINTS = 1000;
export const MAX_SPEED_BONUS = 300;

export type ChoiceCheck = "ok" | "empty" | "duplicate" | "unknown";

/** Girdi doğrulaması: tekrar eden ya da tanımsız şık geçersiz girdidir (400). */
export function checkChoices(choices: readonly string[], optionIds: readonly string[]): ChoiceCheck {
  if (choices.length === 0) return "empty";
  if (new Set(choices).size !== choices.length) return "duplicate";
  for (const c of choices) if (!optionIds.includes(c)) return "unknown";
  return "ok";
}

export function normalizeChoices(choices: readonly string[]): string[] {
  return [...choices].sort();
}

/** Küme eşitliği: sıra önemsiz; eksik ya da fazla seçim yanlıştır. */
export function isExactMatch(choices: readonly string[], correct: readonly string[]): boolean {
  const a = new Set(choices);
  const b = new Set(correct);
  if (a.size !== choices.length) return false;
  if (a.size !== b.size) return false;
  for (const c of a) if (!b.has(c)) return false;
  return true;
}

export function pointsFor(input: {
  isCorrect: boolean;
  receivedAt: number;
  closeAt: number;
  questionMs: number;
}): number {
  if (!input.isCorrect) return 0;
  const raw = Math.floor((MAX_SPEED_BONUS * (input.closeAt - input.receivedAt)) / input.questionMs);
  const bonus = Math.min(MAX_SPEED_BONUS, Math.max(0, raw));
  return BASE_POINTS + bonus;
}

export interface RankPlayer {
  playerId: string;
  nickname: string;
  joinedAt: number;
}

export interface RankAnswer {
  playerId: string;
  isCorrect: boolean;
  points: number;
  durationMs: number;
}

export interface RankedRow {
  rank: number;
  playerId: string;
  nickname: string;
  points: number;
  correctCount: number;
  correctDurationMs: number;
}

/**
 * Sıra: toplam ↓, tam doğru adedi ↓, tam doğruların süre toplamı ↑.
 * Üçü de eşitse aynı derece (1, 1, 3 …). Teknik sıra: joinedAt ↑, sonra playerId.
 */
export function rankPlayers(players: readonly RankPlayer[], answers: readonly RankAnswer[]): RankedRow[] {
  const agg = new Map<string, { points: number; correctCount: number; correctDurationMs: number }>();
  for (const p of players) agg.set(p.playerId, { points: 0, correctCount: 0, correctDurationMs: 0 });
  for (const a of answers) {
    const row = agg.get(a.playerId);
    if (!row) continue;
    row.points += a.points;
    if (a.isCorrect) {
      row.correctCount += 1;
      row.correctDurationMs += a.durationMs;
    }
  }
  const rows = players.map((p) => ({ ...p, ...agg.get(p.playerId)! }));
  rows.sort(
    (x, y) =>
      y.points - x.points ||
      y.correctCount - x.correctCount ||
      x.correctDurationMs - y.correctDurationMs ||
      x.joinedAt - y.joinedAt ||
      (x.playerId < y.playerId ? -1 : x.playerId > y.playerId ? 1 : 0),
  );
  const out: RankedRow[] = [];
  rows.forEach((r, i) => {
    const prev = out[i - 1];
    const tied =
      prev !== undefined &&
      prev.points === r.points &&
      prev.correctCount === r.correctCount &&
      prev.correctDurationMs === r.correctDurationMs;
    out.push({
      rank: tied ? prev.rank : i + 1,
      playerId: r.playerId,
      nickname: r.nickname,
      points: r.points,
      correctCount: r.correctCount,
      correctDurationMs: r.correctDurationMs,
    });
  });
  return out;
}
