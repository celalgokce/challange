export type RoomKind = "live" | "rehearsal";
export type RoomState = "lobby" | "running" | "finished";

export interface TopEntry {
  rank: number;
  nickname: string;
  points: number;
}

export interface RoomDoc {
  code: string;
  kind: RoomKind;
  questionMs: number;
  state: RoomState;
  startAt: number | null;
  createdAt: number;
  publishedAt: number | null;
  top10: TopEntry[] | null;
  bankVersion: string;
  /** Prova odası operatör tarafından erken bitirildi; sonuç üretilmez. */
  aborted: boolean;
}

export interface PlayerDoc {
  playerId: string;
  nickname: string;
  tokenHash: string;
  joinedAt: number;
}

export interface AnswerDoc {
  playerId: string;
  qIndex: number;
  choices: string[];
  receivedAt: number;
  durationMs: number;
  isCorrect: boolean;
  points: number;
}

export interface Clock {
  now(): number;
}
