import type { AnswerDoc, PlayerDoc, RoomDoc, TopEntry } from "./types.js";

/**
 * Kalıcı durum arayüzü. Üretimde Firestore, testte/yerelde bellek içi uygulama.
 * Tüm tekillik garantileri (oda kodu, takma ad, yanıt) create() semantiğine dayanır.
 */
export interface Store {
  /** false: kod zaten var. */
  createRoom(room: RoomDoc): Promise<boolean>;
  getRoom(code: string): Promise<RoomDoc | null>;
  listRooms(limit: number): Promise<RoomDoc[]>;
  /** Transaction: lobby→running, startAt atanır. Zaten running ise aynı kayıt döner. */
  startRoom(code: string, startAt: number): Promise<RoomDoc | null>;
  /** Transaction: prova odasını sonuç üretmeden bitirir. */
  abortRoom(code: string): Promise<RoomDoc | null>;
  /** Transaction: ilk çağrı snapshot'ı yazar; sonrakiler ilk yazılanı döner. */
  publishRoom(code: string, publishedAt: number, top10: TopEntry[]): Promise<RoomDoc | null>;

  /** Takma ad + oyuncu kaydı atomik. "taken": takma ad dolu. */
  joinPlayer(code: string, nickKey: string, player: PlayerDoc): Promise<"ok" | "taken">;
  getPlayer(code: string, playerId: string): Promise<PlayerDoc | null>;
  listPlayers(code: string): Promise<PlayerDoc[]>;
  countPlayers(code: string): Promise<number>;

  /** created=false ise answer, daha önce kaydedilmiş ilk yanıttır. */
  createAnswer(code: string, answer: AnswerDoc): Promise<{ created: boolean; answer: AnswerDoc }>;
  getAnswer(code: string, playerId: string, qIndex: number): Promise<AnswerDoc | null>;
  listAnswers(code: string): Promise<AnswerDoc[]>;
  countAnswers(code: string, qIndex: number): Promise<number>;

  /** Host girişi hatalı deneme sayacı (sabit pencere). */
  hostLoginFailures(windowId: number): Promise<number>;
  addHostLoginFailure(windowId: number): Promise<void>;

  /** İsteğe bağlı: operatör "sistem" kutusu için. Journal yoksa journalLines null. */
  stats?(): { journalLines: number | null };
}

export const answerId = (playerId: string, qIndex: number) => `${playerId}_${qIndex}`;
