import type { GameStatus, Player } from "./gameLogic";

export type MatchMode = "雙人對戰" | "單人遊戲" | "線上對戰";
type StoredMatchMode = MatchMode | "雙人同機" | "單人 VS AI" | "人機對戰";

export type PlayerNames = {
  playerA: string;
  playerB: string;
  hasStoredNames: boolean;
};

export type MatchResult = Extract<GameStatus, "won" | "draw" | "surrendered">;

export type MatchRecord = {
  id: string;
  date: string;
  mode: MatchMode;
  playerA: string;
  playerB: string;
  winner: string;
  result: "勝利" | "平手" | "投降";
  moveCount: number;
  durationSeconds: number;
};

const STORAGE_KEYS = {
  legacyName: "connect-four:nickname",
  playerA: "connect-four:player-a",
  playerB: "connect-four:player-b",
  records: "connect-four:records",
} as const;

const MAX_RECORDS = 20;

type StoredMatchRecord = Omit<MatchRecord, "mode"> & {
  mode: StoredMatchMode;
};

function normalizeMatchMode(mode: StoredMatchMode): MatchMode {
  if (mode === "雙人同機") return "雙人對戰";
  if (mode === "單人 VS AI" || mode === "人機對戰") return "單人遊戲";
  return mode;
}

function isRecord(value: unknown): value is StoredMatchRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;

  return (
    typeof record.id === "string" &&
    typeof record.date === "string" &&
    (record.mode === "雙人對戰" ||
      record.mode === "單人遊戲" ||
      record.mode === "人機對戰" ||
      record.mode === "線上對戰" ||
      record.mode === "雙人同機" ||
      record.mode === "單人 VS AI") &&
    typeof record.playerA === "string" &&
    typeof record.playerB === "string" &&
    typeof record.winner === "string" &&
    (record.result === "勝利" || record.result === "平手" || record.result === "投降") &&
    typeof record.moveCount === "number" &&
    typeof record.durationSeconds === "number"
  );
}

function normalizeRecord(record: StoredMatchRecord): MatchRecord {
  return {
    ...record,
    mode: normalizeMatchMode(record.mode),
  };
}

export function displayName(value: string, fallback: string): string {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

export function loadPlayerNames(): PlayerNames {
  const legacyName = localStorage.getItem(STORAGE_KEYS.legacyName) ?? "";
  const storedA = localStorage.getItem(STORAGE_KEYS.playerA);
  const storedB = localStorage.getItem(STORAGE_KEYS.playerB);

  return {
    playerA: storedA ?? legacyName,
    playerB: storedB ?? "",
    hasStoredNames: storedA !== null || storedB !== null || legacyName.trim().length > 0,
  };
}

export function savePlayerNames(playerA: string, playerB: string): void {
  localStorage.setItem(STORAGE_KEYS.playerA, playerA);
  localStorage.setItem(STORAGE_KEYS.playerB, playerB);
}

export function loadMatchRecords(): MatchRecord[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEYS.records) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRecord).map(normalizeRecord).slice(0, MAX_RECORDS);
  } catch {
    return [];
  }
}

export function saveMatchRecords(records: MatchRecord[]): void {
  localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(records.slice(0, MAX_RECORDS)));
}

export function createMatchRecord({
  playerA,
  playerB,
  mode = "雙人對戰",
  winner,
  result,
  moveCount,
  durationSeconds,
}: {
  playerA: string;
  playerB: string;
  mode?: MatchMode;
  winner: Player | null;
  result: MatchResult;
  moveCount: number;
  durationSeconds: number;
}): MatchRecord {
  const winnerName =
    winner === 1 ? displayName(playerA, "玩家 A") : winner === 2 ? displayName(playerB, "玩家 B") : "平手";

  return {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    date: new Date().toISOString(),
    mode,
    playerA: displayName(playerA, "玩家 A"),
    playerB: displayName(playerB, "玩家 B"),
    winner: winnerName,
    result: result === "draw" ? "平手" : result === "surrendered" ? "投降" : "勝利",
    moveCount,
    durationSeconds,
  };
}

export function prependRecord(records: MatchRecord[], record: MatchRecord): MatchRecord[] {
  return [record, ...records].slice(0, MAX_RECORDS);
}
