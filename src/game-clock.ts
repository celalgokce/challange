// Saf zaman/faz fonksiyonları. Durum yok, I/O yok; her istekte sunucu saatiyle çağrılır.

export const TOTAL_QUESTIONS = 20;
export const COUNTDOWN_MS = 10_000;
export const QUESTION_MS = { live: 120_000, rehearsal: 10_000 } as const;

export type Phase = "lobby" | "countdown" | "question" | "finished";

export interface ClockRoom {
  state: "lobby" | "running" | "finished";
  startAt: number | null;
  questionMs: number;
}

export interface PhaseInfo {
  phase: Phase;
  questionIndex: number | null;
  opensAt: number | null;
  closesAt: number | null;
}

export function openAt(startAt: number, index: number, questionMs: number): number {
  return startAt + index * questionMs;
}

export function closeAt(startAt: number, index: number, questionMs: number): number {
  return openAt(startAt, index, questionMs) + questionMs;
}

export function endAt(startAt: number, questionMs: number, total = TOTAL_QUESTIONS): number {
  return startAt + total * questionMs;
}

/** Açılış dahil, kapanış hariç. Son sorunun kapanış anında faz "finished". */
export function phaseAt(room: ClockRoom, now: number, total = TOTAL_QUESTIONS): PhaseInfo {
  if (room.state === "finished") {
    return { phase: "finished", questionIndex: null, opensAt: null, closesAt: null };
  }
  if (room.state === "lobby" || room.startAt === null) {
    return { phase: "lobby", questionIndex: null, opensAt: null, closesAt: null };
  }
  const { startAt, questionMs } = room;
  if (now < startAt) {
    return { phase: "countdown", questionIndex: null, opensAt: startAt, closesAt: null };
  }
  const index = Math.floor((now - startAt) / questionMs);
  if (index >= total) {
    return { phase: "finished", questionIndex: null, opensAt: null, closesAt: null };
  }
  return {
    phase: "question",
    questionIndex: index,
    opensAt: openAt(startAt, index, questionMs),
    closesAt: closeAt(startAt, index, questionMs),
  };
}

/** Yanıt, yalnız ilgili sorunun [openAt, closeAt) aralığında alındıysa kabul edilir. */
export function acceptsAnswer(
  room: ClockRoom,
  questionIndex: number,
  receivedAt: number,
  total = TOTAL_QUESTIONS,
): boolean {
  if (!Number.isInteger(questionIndex) || questionIndex < 0 || questionIndex >= total) return false;
  const p = phaseAt(room, receivedAt, total);
  return p.phase === "question" && p.questionIndex === questionIndex;
}
