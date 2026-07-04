import { useEffect, useRef, useState } from "react";
import {
  FaCog,
  FaCopy,
  FaFlag,
  FaHistory,
  FaHome,
  FaPlay,
  FaRobot,
  FaShareAlt,
  FaSignOutAlt,
  FaStopwatch,
  FaSyncAlt,
  FaTrophy,
  FaUndoAlt,
  FaUserFriends,
} from "react-icons/fa";
import { AI_DIFFICULTY_LABELS, chooseAiColumn, type AIDifficulty } from "./aiLogic";
import { Board } from "./components/Board";
import {
  PLAYER_A,
  PLAYER_B,
  applyMove,
  createInitialGameState,
  dropDisc,
  getOpponent,
  resetGame,
  surrenderGame,
  undoGameMove,
  type GameState,
  type Move,
  type Player,
} from "./gameLogic";
import {
  createMatchRecord,
  displayName,
  loadMatchRecords,
  loadPlayerNames,
  prependRecord,
  saveMatchRecords,
  savePlayerNames,
  type MatchRecord,
  type MatchMode,
  type MatchResult,
} from "./storage";

const DISC_FALL_MS = 700;
const AI_DELAY_MS = 550;
const HUMAN_PLAYER = PLAYER_A;
const AI_PLAYER = PLAYER_B;

type AppEnv = {
  VITE_SOCKET_URL?: string;
};

type Screen = "home" | "game" | "records" | "localSetup" | "aiSetup" | "online";
type ConfirmAction = "undo" | "surrender" | "reset";
type GameMode = "local" | "ai" | "online";

type OnlinePlayerInfo = {
  name: string;
  player: Player;
};

type OnlineUndoRequest = {
  requesterPlayer: Player;
  requesterName: string;
};

type OnlineRoomState = {
  roomCode: string;
  players: OnlinePlayerInfo[];
  hostPlayer: Player | null;
  pendingUndo: OnlineUndoRequest | null;
  game: GameState;
};

type OnlineJoinedPayload = {
  roomCode: string;
  player: Player;
};

type OnlineEventPayloads = {
  connect: undefined;
  disconnect: undefined;
  connect_error: undefined;
  "online:joined": OnlineJoinedPayload;
  "online:room-state": OnlineRoomState;
  "online:error": string;
  "online:peer-left": { name?: string };
};

type OnlineEventName = keyof OnlineEventPayloads;

type OnlineSocket = {
  on<EventName extends OnlineEventName>(
    event: EventName,
    handler: (payload: OnlineEventPayloads[EventName]) => void,
  ): void;
  emit(event: string, payload?: unknown): void;
  disconnect(): void;
};

type OnlineSocketMessage = {
  event: string;
  payload?: unknown;
};

type PlayerProfile = {
  side: "A" | "B";
  fallbackName: string;
  label: "紅色" | "黃色";
  token: "red" | "yellow";
  avatar: string;
};

type PendingDrop = {
  id: string;
  move: Move;
};

function animatedMoveFromSync(previousGame: GameState, nextGame: GameState): Move | null {
  if (nextGame.history.length !== previousGame.history.length + 1) return null;

  const move = nextGame.history[nextGame.history.length - 1];
  const preview = dropDisc(previousGame.board, move.column, move.player);
  if (!preview) return null;

  return preview.move.row === move.row && preview.move.column === move.column && preview.move.player === move.player
    ? move
    : null;
}

function assetUrl(path: string): string {
  const base =
    import.meta.env.BASE_URL !== "/"
      ? import.meta.env.BASE_URL
      : window.location.pathname.startsWith("/connect4")
        ? "/connect4/"
        : "/";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  return `${normalizedBase}${path.replace(/^\/+/, "")}`;
}

const PLAYERS: Record<Player, PlayerProfile> = {
  [PLAYER_A]: {
    side: "A",
    fallbackName: "玩家 A",
    label: "紅色",
    token: "red",
    avatar: assetUrl("assets/avatar-a.png"),
  },
  [PLAYER_B]: {
    side: "B",
    fallbackName: "玩家 B",
    label: "黃色",
    token: "yellow",
    avatar: assetUrl("assets/avatar-b.png"),
  },
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("zh-Hant", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function onlineServerUrl(): string {
  return (
    (import.meta.env as AppEnv).VITE_SOCKET_URL ??
    `${window.location.protocol}//${window.location.hostname}:3001`
  );
}

function onlineSocketUrl(options: { name: string; roomCode?: string }): string {
  const url = new URL(onlineServerUrl());
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws";
  url.search = "";
  url.searchParams.set("name", options.name);
  if (options.roomCode) url.searchParams.set("roomCode", options.roomCode);
  return url.toString();
}

const ONLINE_SERVER_UNAVAILABLE_MESSAGE =
  "線上對戰伺服器尚未上線，暫時不能建立房間。單人遊戲和雙人對戰可正常使用。";

class BrowserOnlineSocket implements OnlineSocket {
  private readonly ws: WebSocket;
  private readonly handlers: Partial<Record<OnlineEventName, Set<(payload: unknown) => void>>> = {};
  private readonly queuedMessages: OnlineSocketMessage[] = [];
  private closedByClient = false;

  constructor(url: string) {
    this.ws = new WebSocket(url);

    this.ws.addEventListener("open", () => {
      this.emitLocal("connect", undefined);
      while (this.queuedMessages.length > 0 && this.ws.readyState === WebSocket.OPEN) {
        const message = this.queuedMessages.shift();
        if (message) this.ws.send(JSON.stringify(message));
      }
    });

    this.ws.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;

      try {
        const message = JSON.parse(event.data) as OnlineSocketMessage;
        if (typeof message.event === "string") {
          this.emitLocal(message.event as OnlineEventName, message.payload);
        }
      } catch {
        this.emitLocal("online:error", "收到無法讀取的線上對戰訊息。");
      }
    });

    this.ws.addEventListener("close", () => {
      this.emitLocal("disconnect", undefined);
    });

    this.ws.addEventListener("error", () => {
      if (!this.closedByClient) this.emitLocal("connect_error", undefined);
    });
  }

  on<EventName extends OnlineEventName>(
    event: EventName,
    handler: (payload: OnlineEventPayloads[EventName]) => void,
  ): void {
    this.handlers[event] ??= new Set();
    this.handlers[event]?.add(handler as (payload: unknown) => void);
  }

  emit(event: string, payload?: unknown): void {
    const message = { event, payload };

    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
      return;
    }

    if (this.ws.readyState === WebSocket.CONNECTING) {
      this.queuedMessages.push(message);
    }
  }

  disconnect(): void {
    this.closedByClient = true;
    this.queuedMessages.length = 0;
    if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
      this.ws.close(1000, "client left room");
    }
  }

  private emitLocal(event: OnlineEventName, payload: unknown): void {
    this.handlers[event]?.forEach((handler) => handler(payload));
  }
}

function normalizeRoomCodeInput(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

function onlineInviteUrl(roomCode: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set("room", roomCode);
  url.hash = "";
  return url.toString();
}

async function copyText(text: string): Promise<boolean> {
  if (!navigator.clipboard) return false;

  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function Logo() {
  return (
    <div className="logo-wrap">
      <img src={assetUrl("assets/game-logo.png")} alt="四子棋 Connect Four Online" />
    </div>
  );
}

function PlayerBadge({
  player,
  displayName: name,
  active,
}: {
  player: Player;
  displayName: string;
  active: boolean;
}) {
  const info = PLAYERS[player];

  return (
    <div className={`player-badge ${info.token} ${active ? "is-active" : ""}`}>
      <img src={info.avatar} alt={`${info.fallbackName} avatar`} />
      <div>
        <strong>{name}</strong>
        <span>
          <i />
          {info.label}
        </span>
      </div>
    </div>
  );
}

function recordResultLabel(record: MatchRecord): string {
  if (record.result === "平手") return "平手";
  if (record.result === "投降") return `${record.winner} 因投降勝出`;
  return `${record.winner} 勝出`;
}

export function App() {
  const storedNames = loadPlayerNames();
  const [screen, setScreen] = useState<Screen>("home");
  const [playerAInput, setPlayerAInput] = useState(storedNames.playerA);
  const [playerBInput, setPlayerBInput] = useState(storedNames.playerB);
  const [game, setGame] = useState<GameState>(() => createInitialGameState());
  const [gameMode, setGameMode] = useState<GameMode>("local");
  const [localStartingPlayer, setLocalStartingPlayer] = useState<Player>(PLAYER_A);
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>("easy");
  const [isAiThinking, setIsAiThinking] = useState(false);
  const [onlineRoomCodeInput, setOnlineRoomCodeInput] = useState("");
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomState | null>(null);
  const [onlinePlayer, setOnlinePlayer] = useState<Player | null>(null);
  const [onlineConnected, setOnlineConnected] = useState(false);
  const [onlineError, setOnlineError] = useState("");
  const [onlineInfo, setOnlineInfo] = useState("");
  const [hoverColumn, setHoverColumn] = useState<number | null>(null);
  const [pendingDrop, setPendingDrop] = useState<PendingDrop | null>(null);
  const [records, setRecords] = useState<MatchRecord[]>(() => loadMatchRecords());
  const [notice, setNotice] = useState("請選擇你要放置棋子的欄。");
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [difficultyPickerOpen, setDifficultyPickerOpen] = useState(false);
  const [gameStartedAt, setGameStartedAt] = useState(Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const dropTimerRef = useRef<number | null>(null);
  const aiTimerRef = useRef<number | null>(null);
  const socketRef = useRef<OnlineSocket | null>(null);
  const onlineReconnectRef = useRef<{ roomCode: string; name: string } | null>(null);
  const completedGameKeyRef = useRef<string | null>(null);
  const gameRef = useRef(game);
  const pendingDropRef = useRef<PendingDrop | null>(pendingDrop);

  const playerAName = displayName(playerAInput, "玩家 A");
  const playerBName = displayName(playerBInput, "玩家 B");
  const aiName = `AI（${AI_DIFFICULTY_LABELS[aiDifficulty]}）`;
  const onlinePlayerAName = onlineRoom?.players.find((player) => player.player === PLAYER_A)?.name ?? "玩家 A";
  const onlinePlayerBName = onlineRoom?.players.find((player) => player.player === PLAYER_B)?.name ?? "玩家 B";
  const playerADisplayName = gameMode === "online" ? onlinePlayerAName : playerAName;
  const playerBDisplayName = gameMode === "online" ? onlinePlayerBName : gameMode === "ai" ? aiName : playerBName;
  const matchMode: MatchMode = gameMode === "online" ? "線上對戰" : gameMode === "ai" ? "單人遊戲" : "雙人對戰";
  const isOnlineHost = onlineRoom?.hostPlayer === onlinePlayer;
  const canSwapFirstPlayer =
    game.status === "playing" &&
    game.history.length === 0 &&
    pendingDrop === null &&
    (gameMode === "local" || (gameMode === "online" && isOnlineHost));
  const canChangeDifficulty =
    gameMode === "ai" && game.status === "playing" && game.history.length === 0 && pendingDrop === null;
  const onlineUndoRequest = onlineRoom?.pendingUndo ?? null;
  const shouldAnswerOnlineUndo =
    gameMode === "online" &&
    onlineRoom !== null &&
    onlinePlayer !== null &&
    onlineUndoRequest !== null &&
    onlineUndoRequest.requesterPlayer !== onlinePlayer;
  const isAiTurn = gameMode === "ai" && game.currentPlayer === AI_PLAYER && game.status === "playing";
  const isOnlineTurn =
    gameMode === "online" &&
    onlineRoom !== null &&
    onlineRoom.players.length === 2 &&
    onlinePlayer === game.currentPlayer &&
    game.status === "playing";
  const isInputLocked =
    game.status !== "playing" ||
    pendingDrop !== null ||
    isAiTurn ||
    isAiThinking ||
    (gameMode === "online" && !isOnlineTurn);

  useEffect(() => {
    savePlayerNames(playerAInput, playerBInput);
  }, [playerAInput, playerBInput]);

  useEffect(() => {
    saveMatchRecords(records);
  }, [records]);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  useEffect(() => {
    pendingDropRef.current = pendingDrop;
  }, [pendingDrop]);

  useEffect(() => {
    return () => {
      if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);
      if (aiTimerRef.current !== null) window.clearTimeout(aiTimerRef.current);
      socketRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    const invitedRoomCode = normalizeRoomCodeInput(new URLSearchParams(window.location.search).get("room") ?? "");
    if (!invitedRoomCode) return;

    setOnlineRoomCodeInput(invitedRoomCode);
    setOnlineInfo("已填入邀請房間碼，可修改暱稱後加入。");
    setNotice("已填入邀請房間碼，可修改暱稱後加入。");
    setScreen("online");
  }, []);

  useEffect(() => {
    if (game.status !== "playing") return undefined;

    const id = window.setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - gameStartedAt) / 1000)));
    }, 1000);

    return () => window.clearInterval(id);
  }, [game.status, gameStartedAt]);

  useEffect(() => {
    if (gameMode !== "ai" || game.status !== "playing" || game.currentPlayer !== AI_PLAYER || pendingDrop !== null) {
      return undefined;
    }

    setIsAiThinking(true);
    setNotice(`${aiName} 思考中，請稍等。`);

    const timerId = window.setTimeout(() => {
      aiTimerRef.current = null;
      const column = chooseAiColumn(game.board, AI_PLAYER, aiDifficulty);
      setIsAiThinking(false);

      if (column !== null) {
        playColumn(column);
      }
    }, AI_DELAY_MS);

    aiTimerRef.current = timerId;

    return () => {
      if (aiTimerRef.current === timerId) {
        window.clearTimeout(timerId);
        aiTimerRef.current = null;
        setIsAiThinking(false);
      }
    };
  }, [aiDifficulty, aiName, game.board, game.currentPlayer, game.status, gameMode, pendingDrop]);

  useEffect(() => {
    if (game.status === "playing") {
      completedGameKeyRef.current = null;
      return;
    }

    const completedGameKey = [
      gameStartedAt,
      gameMode,
      game.status,
      game.history.length,
      game.winner ?? "none",
      game.surrenderedBy ?? "none",
    ].join(":");

    if (completedGameKeyRef.current === completedGameKey) return;
    completedGameKeyRef.current = completedGameKey;

    const durationSeconds = Math.max(1, Math.round((Date.now() - gameStartedAt) / 1000));
    const result: MatchResult = game.status;
    const record = createMatchRecord({
      playerA: playerADisplayName,
      playerB: playerBDisplayName,
      mode: matchMode,
      winner: game.winner,
      result,
      moveCount: game.history.length,
      durationSeconds,
    });

    setElapsedSeconds(durationSeconds);
    setRecords((current) => prependRecord(current, record));
  }, [game, gameMode, gameStartedAt, matchMode, playerADisplayName, playerBDisplayName]);

  function playerName(player: Player): string {
    return player === PLAYER_A ? playerADisplayName : playerBDisplayName;
  }

  function resultNotice(finalGame: GameState): string {
    if (finalGame.status === "draw") return "棋盤已滿，本局平手。";
    if (finalGame.status === "surrendered" && finalGame.surrenderedBy) {
      return `${playerName(finalGame.surrenderedBy)} 投降，${playerName(finalGame.winner ?? PLAYER_A)} 勝出。`;
    }
    if (finalGame.status === "won" && finalGame.winner) {
      return `${playerName(finalGame.winner)} 完成四連線，勝出！`;
    }
    return `輪到 ${playerName(finalGame.currentPlayer)}。`;
  }

  function resultTitle(finalGame: GameState): string {
    if (finalGame.status === "draw") return "本局平手";
    if (finalGame.winner) return `${playerName(finalGame.winner)} 勝利！`;
    return "本局結束";
  }

  function resultDetail(finalGame: GameState): string {
    if (finalGame.status === "draw") return "棋盤已滿，雙方都沒有完成四連線。";
    if (finalGame.status === "surrendered" && finalGame.surrenderedBy && finalGame.winner) {
      return `${playerName(finalGame.surrenderedBy)} 投降，${playerName(finalGame.winner)} 勝出。`;
    }
    if (finalGame.status === "won" && finalGame.winner) {
      return `${playerName(finalGame.winner)} 先完成 4 子連線。`;
    }
    return "本局已完成判定勝負。";
  }

  function onlineRoomPlayerName(room: OnlineRoomState, player: Player): string {
    return room.players.find((item) => item.player === player)?.name ?? playerName(player);
  }

  function onlineResultNotice(room: OnlineRoomState, finalGame: GameState): string {
    if (finalGame.status === "draw") return "棋盤已滿，本局平手。";
    if (finalGame.status === "surrendered" && finalGame.surrenderedBy) {
      return `${onlineRoomPlayerName(room, finalGame.surrenderedBy)} 投降，${onlineRoomPlayerName(
        room,
        finalGame.winner ?? PLAYER_A,
      )} 勝出。`;
    }
    if (finalGame.status === "won" && finalGame.winner) {
      return `${onlineRoomPlayerName(room, finalGame.winner)} 完成四連線，勝出！`;
    }
    return `輪到 ${onlineRoomPlayerName(room, finalGame.currentPlayer)}。`;
  }

  function applyOnlineRoomState(room: OnlineRoomState) {
    setOnlineRoom(room);
    setGameMode("online");

    if (room.players.length < 2) {
      if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);
      dropTimerRef.current = null;
      pendingDropRef.current = null;
      gameRef.current = room.game;
      setPendingDrop(null);
      setGame(room.game);
      setNotice("房間已建立，等待第二位玩家加入。");
      setScreen("online");
      return;
    }

    const animatedMove = pendingDropRef.current ? null : animatedMoveFromSync(gameRef.current, room.game);
    if (animatedMove) {
      if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);

      const nextPendingDrop = {
        id: `online-${room.roomCode}-${room.game.history.length}-${animatedMove.column}-${animatedMove.player}`,
        move: animatedMove,
      };
      setPendingDrop(nextPendingDrop);
      pendingDropRef.current = nextPendingDrop;
      setHoverColumn(null);
      setNotice(`${onlineRoomPlayerName(room, animatedMove.player)} 放在第 ${animatedMove.column + 1} 欄。`);
      setScreen("game");

      dropTimerRef.current = window.setTimeout(() => {
        dropTimerRef.current = null;
        pendingDropRef.current = null;
        gameRef.current = room.game;
        setPendingDrop(null);
        setGame(room.game);
        setNotice(room.pendingUndo ? `${room.pendingUndo.requesterName} 提出悔棋，等待對方回覆。` : onlineResultNotice(room, room.game));
      }, DISC_FALL_MS);
      return;
    }

    if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);
    dropTimerRef.current = null;
    pendingDropRef.current = null;
    gameRef.current = room.game;
    setPendingDrop(null);
    setGame(room.game);
    setNotice(
      room.pendingUndo
        ? `${room.pendingUndo.requesterName} 提出悔棋，等待對方回覆。`
        : onlineResultNotice(room, room.game),
    );
    setScreen("game");
  }

  function connectOnlineSocket(options: { name: string; roomCode?: string }): OnlineSocket {
    if (socketRef.current) return socketRef.current;

    const socket = new BrowserOnlineSocket(onlineSocketUrl(options));
    socketRef.current = socket;

    socket.on("connect", () => {
      setOnlineConnected(true);
      setOnlineError("");
      setOnlineInfo((current) => (current.includes("連線暫時中斷") ? "已重新連線。" : current));
    });

    socket.on("disconnect", () => {
      setOnlineConnected(false);
      if (onlineReconnectRef.current) {
        setOnlineInfo("連線暫時中斷，正在嘗試重新連線。");
      }
    });

    socket.on("connect_error", () => {
      setOnlineConnected(false);
      setOnlineInfo("");
      setOnlineError(ONLINE_SERVER_UNAVAILABLE_MESSAGE);
      setNotice(ONLINE_SERVER_UNAVAILABLE_MESSAGE);
    });

    socket.on("online:joined", (payload: OnlineJoinedPayload) => {
      setOnlinePlayer(payload.player);
      setOnlineRoomCodeInput(payload.roomCode);
      onlineReconnectRef.current = { roomCode: payload.roomCode, name: playerAName };
      setOnlineError("");
      setOnlineInfo("");
    });

    socket.on("online:room-state", (room: OnlineRoomState) => {
      applyOnlineRoomState(room);
    });

    socket.on("online:error", (message: string) => {
      setOnlineError(message);
      setNotice(message);
    });

    socket.on("online:peer-left", (payload: { name?: string }) => {
      const name = displayName(payload.name ?? "", "對方");
      const message = `${name} 已離開房間，等待另一位玩家加入。`;
      setOnlineInfo(message);
      setNotice(message);
    });

    return socket;
  }

  function prepareOnlineSession() {
    clearGameTimers();
    socketRef.current?.disconnect();
    socketRef.current = null;
    onlineReconnectRef.current = null;
    setGameMode("online");
    setGame(resetGame());
    setPendingDrop(null);
    setHoverColumn(null);
    setIsAiThinking(false);
    setOnlineError("");
    setOnlineInfo("");
    setOnlineRoom(null);
    setOnlinePlayer(null);
    setOnlineConnected(false);
    completedGameKeyRef.current = null;
    setGameStartedAt(Date.now());
    setElapsedSeconds(0);
  }

  function createOnlineRoom() {
    prepareOnlineSession();
    connectOnlineSocket({ name: playerAName });
    setOnlineInfo("正在建立線上房間。");
    setNotice("正在建立線上房間。");
    setScreen("online");
  }

  function joinOnlineRoom() {
    const roomCode = normalizeRoomCodeInput(onlineRoomCodeInput);
    if (roomCode.length === 0) {
      setOnlineError("請輸入房間碼。");
      return;
    }

    prepareOnlineSession();
    setOnlineRoomCodeInput(roomCode);
    connectOnlineSocket({ roomCode, name: playerAName });
    setOnlineInfo("正在加入線上房間。");
    setNotice("正在加入線上房間。");
    setScreen("online");
  }

  function leaveOnlineRoom(nextScreen: Screen = "home") {
    onlineReconnectRef.current = null;
    socketRef.current?.emit("online:leave-room");
    socketRef.current?.disconnect();
    socketRef.current = null;
    setOnlineConnected(false);
    setOnlineRoom(null);
    setOnlinePlayer(null);
    setOnlineError("");
    setOnlineInfo("");
    setGameMode("local");
    setGame(resetGame());
    setPendingDrop(null);
    setHoverColumn(null);
    setNotice("已離開線上房間。");
    setScreen(nextScreen);
  }

  function submitOnlineMove(column: number) {
    if (!onlineRoom || onlinePlayer !== game.currentPlayer || game.status !== "playing") return;
    socketRef.current?.emit("online:drop-disc", { roomCode: onlineRoom.roomCode, column });
    setHoverColumn(null);
  }

  function swapFirstPlayer() {
    if (!canSwapFirstPlayer) return;

    if (gameMode === "online") {
      if (!onlineRoom) return;
      socketRef.current?.emit("online:swap-first-player", { roomCode: onlineRoom.roomCode });
      return;
    }

    const nextPlayer = getOpponent(game.currentPlayer);
    setLocalStartingPlayer(nextPlayer);
    setGame((current) =>
      current.status === "playing" && current.history.length === 0
        ? {
            ...current,
            currentPlayer: nextPlayer,
          }
        : current,
    );
  }

  function canUndo(): boolean {
    if (game.status !== "playing" || pendingDrop !== null || isAiThinking) return false;
    if (gameMode === "online") {
      return onlineRoom !== null && onlineRoom.pendingUndo === null && game.history.length > 0;
    }
    if (gameMode === "ai") return game.currentPlayer === HUMAN_PLAYER && game.history.length >= 2;
    return game.history.length > 0;
  }

  function confirmationCopy(action: ConfirmAction): {
    title: string;
    message: string;
    confirmLabel: string;
    tone: "red" | "yellow" | "teal";
  } {
    if (action === "undo") {
      return {
        title: "確認悔棋？",
        message:
          gameMode === "online"
            ? "會向對方提出悔棋請求；對方同意後才退回最近一手。"
            : gameMode === "ai"
            ? "會退回你上一手和 AI 上一手，並回到你的回合。"
            : "會退回最近一手，並回到該玩家的回合。",
        confirmLabel: gameMode === "online" ? "提出悔棋" : "確認悔棋",
        tone: "red",
      };
    }

    if (action === "surrender") {
      const surrenderingPlayer = gameMode === "online" && onlinePlayer !== null ? onlinePlayer : game.currentPlayer;

      return {
        title: "確認投降？",
        message:
          gameMode === "ai"
            ? `${playerAName} 投降後，${aiName} 會勝出。`
            : `${playerName(surrenderingPlayer)} 投降後，${playerName(getOpponent(surrenderingPlayer))} 會勝出。`,
        confirmLabel: "確認投降",
        tone: "yellow",
      };
    }

    return {
      title: "確認再來一局？",
      message:
        gameMode === "online"
          ? "目前線上棋局會重新開始，雙方畫面會同步重置。"
          : "目前棋局會被重置，並沿用本局先手。",
      confirmLabel: "再來一局",
      tone: "teal",
    };
  }

  function requestConfirmation(action: ConfirmAction) {
    if (pendingDrop) return;

    if (action === "undo" && !canUndo()) {
      handleUndo();
      return;
    }

    if (action === "surrender" && gameMode !== "online" && isInputLocked) return;
    if (action === "surrender" && gameMode === "online" && game.status !== "playing") return;
    if (action === "reset" && isAiThinking) return;

    setConfirmAction(action);
  }

  function confirmCurrentAction() {
    const action = confirmAction;
    setConfirmAction(null);

    if (action === "undo") handleUndo();
    if (action === "surrender") handleSurrender();
    if (action === "reset") startNewGame();
  }

  function clearGameTimers() {
    if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);
    if (aiTimerRef.current !== null) window.clearTimeout(aiTimerRef.current);
    dropTimerRef.current = null;
    aiTimerRef.current = null;
  }

  function openDifficultyPicker() {
    if (!canChangeDifficulty) return;
    setDifficultyPickerOpen(true);
  }

  function selectGameDifficulty(difficulty: AIDifficulty) {
    if (!canChangeDifficulty) return;
    setAiDifficulty(difficulty);
    setDifficultyPickerOpen(false);
  }

  function beginGame(mode: GameMode, difficulty: AIDifficulty = aiDifficulty) {
    clearGameTimers();
    setGameMode(mode);
    setAiDifficulty(difficulty);
    setGame(resetGame(mode === "local" ? localStartingPlayer : PLAYER_A));
    setPendingDrop(null);
    setHoverColumn(null);
    setIsAiThinking(false);
    setDifficultyPickerOpen(false);
    completedGameKeyRef.current = null;
    setGameStartedAt(Date.now());
    setElapsedSeconds(0);
    setNotice(
      mode === "ai"
        ? `單人遊戲（${AI_DIFFICULTY_LABELS[difficulty]}）開始，請選擇你要放置棋子的欄。`
        : "新一局開始，請選擇你要放置棋子的欄。",
    );
    setScreen("game");
  }

  function startNewGame() {
    if (gameMode === "online") {
      if (onlineRoom) {
        socketRef.current?.emit("online:restart-game", { roomCode: onlineRoom.roomCode });
      }
      return;
    }

    beginGame(gameMode, aiDifficulty);
  }

  function respondOnlineUndo(accepted: boolean) {
    if (!onlineRoom) return;
    socketRef.current?.emit("online:respond-undo", { roomCode: onlineRoom.roomCode, accepted });
    setNotice(accepted ? "已同意悔棋，正在同步棋盤。" : "已拒絕悔棋。");
  }

  async function copyOnlineRoomCode() {
    if (!onlineRoom) return;

    const copied = await copyText(onlineRoom.roomCode);
    const message = copied ? "已複製房間碼。" : `房間碼：${onlineRoom.roomCode}`;
    setOnlineInfo(message);
    setNotice(message);
  }

  async function shareOnlineRoom() {
    if (!onlineRoom) return;

    const inviteUrl = onlineInviteUrl(onlineRoom.roomCode);
    const shareData: ShareData = {
      title: "四子棋 Connect Four Online",
      text: `加入我的四子棋房間：${onlineRoom.roomCode}`,
      url: inviteUrl,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        setOnlineInfo("已開啟分享選單。");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    const copied = await copyText(inviteUrl);
    const message = copied ? "已複製邀請連結。" : `邀請連結：${inviteUrl}`;
    setOnlineInfo(message);
    setNotice(message);
  }

  function startLocalGame() {
    beginGame("local");
  }

  function startAiGame() {
    beginGame("ai", aiDifficulty);
  }

  function playColumn(column: number): boolean {
    if (game.status !== "playing" || pendingDrop !== null) return false;
    const preview = dropDisc(game.board, column, game.currentPlayer);
    if (!preview) {
      setNotice("這一欄已滿，請選擇其他欄。");
      return false;
    }

    const nextGame = applyMove(game, column);
    const player = game.currentPlayer;
    setPendingDrop({
      id: `${Date.now()}-${column}-${player}`,
      move: preview.move,
    });
    setNotice(`${playerName(player)} 放在第 ${column + 1} 欄。`);
    setHoverColumn(null);

    if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);
    dropTimerRef.current = window.setTimeout(() => {
      setPendingDrop(null);
      setGame(nextGame);
      setNotice(resultNotice(nextGame));
    }, DISC_FALL_MS);

    return true;
  }

  function handleColumnSelect(column: number) {
    if (isInputLocked) return;
    if (gameMode === "online") {
      submitOnlineMove(column);
      return;
    }
    playColumn(column);
  }

  function handleUndo() {
    if (pendingDrop) return;
    if (game.status !== "playing") {
      setNotice("本局已結束，暫時不可悔棋。");
      return;
    }
    if (game.history.length === 0) {
      setNotice("目前沒有棋步可以悔棋。");
      return;
    }

    if (gameMode === "online") {
      if (!onlineRoom) return;
      if (onlineRoom.pendingUndo) {
        setNotice("已經有悔棋請求等待回覆。");
        return;
      }

      socketRef.current?.emit("online:request-undo", { roomCode: onlineRoom.roomCode });
      setNotice("已向對方提出悔棋請求。");
      return;
    }

    if (gameMode === "ai") {
      if (game.currentPlayer !== HUMAN_PLAYER || game.history.length < 2) {
        setNotice("AI 完成回合後才可以悔棋。");
        return;
      }

      const afterAiMove = undoGameMove(game);
      const nextGame = undoGameMove(afterAiMove);
      setGame(nextGame);
      setHoverColumn(null);
      setNotice(`已退回你和 ${aiName} 的上一手，輪到 ${playerAName}。`);
      return;
    }

    const last = game.history[game.history.length - 1];
    const nextGame = undoGameMove(game);
    setGame(nextGame);
    setHoverColumn(null);
    setNotice(`${playerName(last.player)} 收回上一手，輪到 ${playerName(last.player)}。`);
  }

  function handleSurrender() {
    if (gameMode === "online") {
      if (!onlineRoom || game.status !== "playing") return;
      socketRef.current?.emit("online:surrender", { roomCode: onlineRoom.roomCode });
      setHoverColumn(null);
      return;
    }

    if (isInputLocked) return;

    const nextGame = surrenderGame(game);
    setGame(nextGame);
    setHoverColumn(null);
    setNotice(resultNotice(nextGame));
  }

  function handleUnavailableFeature(feature: string) {
    setNotice(`${feature} 會在雙人對戰與單人遊戲穩定後再加入。`);
    setScreen("game");
  }

  function renderTopNav() {
    return (
      <div className="top-nav">
        <button type="button" onClick={() => setScreen("home")}>
          <FaHome /> 首頁
        </button>
        <button type="button" onClick={() => setScreen("game")}>
          <FaPlay /> 遊戲
        </button>
        <button type="button" onClick={() => setScreen("records")}>
          <FaHistory /> 紀錄
        </button>
      </div>
    );
  }

  function renderGame() {
    const activePlayer = game.status === "playing" ? game.currentPlayer : game.winner ?? PLAYER_A;
    const activeProfile = PLAYERS[activePlayer];
    const hasEnded = game.status !== "playing";
    const resultDurationSeconds = hasEnded
      ? Math.max(elapsedSeconds, Math.round((Date.now() - gameStartedAt) / 1000))
      : elapsedSeconds;
    const lastMoveText = game.lastMove
      ? `最後一步：${playerName(game.lastMove.player)} 放在第 ${game.lastMove.column + 1} 欄`
      : "先連成 4 子者勝出。";

    return (
      <>
        <Logo />
        <section className="score-row" aria-label="玩家資訊">
          <PlayerBadge
            player={PLAYER_A}
            displayName={playerADisplayName}
            active={game.currentPlayer === PLAYER_A && game.status === "playing"}
          />
          <div className="timer-badge">
            <FaStopwatch />
            <strong>{elapsedSeconds}</strong>
            <span>秒</span>
          </div>
          <PlayerBadge
            player={PLAYER_B}
            displayName={playerBDisplayName}
            active={game.currentPlayer === PLAYER_B && game.status === "playing"}
          />
        </section>

        <section className="turn-banner">
          <span className={`disc-mini ${activeProfile.token}`} />
          <div>
            <strong>
              {game.status !== "playing"
                ? resultNotice(game)
                : isAiThinking
                  ? `${aiName} 思考中`
                  : gameMode === "online" && onlinePlayer !== game.currentPlayer
                    ? `等待 ${playerName(game.currentPlayer)} 落子`
                  : `輪到 ${playerName(game.currentPlayer)}（${PLAYERS[game.currentPlayer].label}）`}
            </strong>
            <p>
              {game.status !== "playing"
                ? "本局已完成判定勝負。"
                : isAiThinking
                  ? "AI 正在選擇落子欄。"
                  : gameMode === "online" && onlinePlayer !== game.currentPlayer
                    ? "對手回合中，棋盤會即時同步。"
                  : "請選擇你要放置棋子的欄。"}
            </p>
          </div>
        </section>

        <Board
          board={game.board}
          currentPlayer={game.currentPlayer}
          playerVisuals={PLAYERS}
          winningCells={game.winningCells}
          lastMove={game.lastMove}
          disabled={isInputLocked}
          hoverColumn={hoverColumn}
          onHoverColumn={setHoverColumn}
          onColumn={handleColumnSelect}
          pendingDrop={pendingDrop}
        />

        {!hasEnded && (
          <section className="status-card">
            <div className="status-icon">
              <FaTrophy />
            </div>
            <div>
              <strong>
                {isAiThinking
                  ? "AI 思考中"
                  : onlineUndoRequest
                    ? "等待悔棋回覆"
                    : gameMode === "online"
                      ? "線上對戰中"
                      : "對戰中"}
              </strong>
              <p>
                {isAiThinking
                  ? "請稍等對手落子。"
                  : onlineUndoRequest
                    ? `${onlineUndoRequest.requesterName} 提出悔棋請求。`
                  : gameMode === "online" && onlineRoom
                    ? `房間 ${onlineRoom.roomCode} · ${lastMoveText}`
                    : lastMoveText}
              </p>
            </div>
          </section>
        )}

        {hasEnded && (
          <section className="result-panel" aria-live="polite">
            <div className="result-icon">
              <FaTrophy />
            </div>
            <div className="result-copy">
              <strong>{resultTitle(game)}</strong>
              <p>{resultDetail(game)}</p>
              <small>
                本局已儲存到對戰紀錄 · 共 {game.history.length} 步 · 用時 {formatDuration(resultDurationSeconds)}
              </small>
            </div>
            <div className="result-actions">
              <button type="button" className="teal-action" onClick={startNewGame}>
                <FaSyncAlt /> 再來一局
              </button>
              <button type="button" className="yellow-action" onClick={() => setScreen("records")}>
                <FaHistory /> 查看紀錄
              </button>
              <button type="button" className="red-action" onClick={() => setScreen("home")}>
                <FaHome /> 返回首頁
              </button>
            </div>
          </section>
        )}

        {!hasEnded && gameMode === "online" && (
          <section className="action-row">
            {canSwapFirstPlayer ? (
              <button type="button" className="action-button teal-action" onClick={swapFirstPlayer}>
                <FaSyncAlt /> 交換先手
              </button>
            ) : (
              <button
                type="button"
                className="action-button red-action"
                onClick={() => requestConfirmation("undo")}
                disabled={!canUndo()}
              >
                <FaUndoAlt /> {onlineRoom?.pendingUndo ? "悔棋中" : "悔棋"}
              </button>
            )}
            <button
              type="button"
              className="action-button yellow-action"
              onClick={() => requestConfirmation("surrender")}
              disabled={pendingDrop !== null}
            >
              <FaFlag /> 投降
            </button>
            <button
              type="button"
              className="action-button teal-action"
              onClick={() => requestConfirmation("reset")}
              disabled={pendingDrop !== null}
            >
              <FaSyncAlt /> 再來一局
            </button>
          </section>
        )}

        {!hasEnded && gameMode !== "online" && (
          <section className="action-row">
            {gameMode === "local" && canSwapFirstPlayer ? (
              <button type="button" className="action-button teal-action" onClick={swapFirstPlayer}>
                <FaSyncAlt /> 交換先手
              </button>
            ) : canChangeDifficulty ? (
              <button
                type="button"
                className="action-button red-action"
                onClick={openDifficultyPicker}
              >
                <FaRobot /> 難度：{AI_DIFFICULTY_LABELS[aiDifficulty]}
              </button>
            ) : (
              <button
                type="button"
                className="action-button red-action"
                onClick={() => requestConfirmation("undo")}
                disabled={!canUndo()}
              >
                <FaUndoAlt /> 悔棋
              </button>
            )}
            <button
              type="button"
              className="action-button yellow-action"
              onClick={() => requestConfirmation("surrender")}
              disabled={isInputLocked}
            >
              <FaFlag /> 投降
            </button>
            <button
              type="button"
              className="action-button teal-action"
              onClick={() => requestConfirmation("reset")}
              disabled={pendingDrop !== null || isAiThinking}
            >
              <FaSyncAlt /> 再來一局
            </button>
          </section>
        )}

        {difficultyPickerOpen && (
          <section className="confirm-layer" aria-label="選擇遊戲難度">
            <button
              type="button"
              className="confirm-backdrop"
              aria-label="取消選擇"
              onClick={() => setDifficultyPickerOpen(false)}
            />
            <div className="confirm-sheet difficulty-sheet" role="dialog" aria-modal="true">
              <strong>遊戲難度</strong>
              <div>
                {(Object.keys(AI_DIFFICULTY_LABELS) as AIDifficulty[]).map((difficulty) => (
                  <button
                    key={difficulty}
                    type="button"
                    className={aiDifficulty === difficulty ? "is-selected" : ""}
                    onClick={() => selectGameDifficulty(difficulty)}
                  >
                    {AI_DIFFICULTY_LABELS[difficulty]}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {shouldAnswerOnlineUndo && onlineUndoRequest && (
          <section className="confirm-layer" aria-label="悔棋請求">
            <button
              type="button"
              className="confirm-backdrop"
              aria-label="不同意悔棋"
              onClick={() => respondOnlineUndo(false)}
            />
            <div className="confirm-sheet red" role="dialog" aria-modal="true">
              <strong>同意悔棋？</strong>
              <p>{onlineUndoRequest.requesterName} 想退回最近一手，同意後棋盤會即時同步。</p>
              <div>
                <button type="button" className="confirm-cancel" onClick={() => respondOnlineUndo(false)}>
                  不同意
                </button>
                <button type="button" className="confirm-accept" onClick={() => respondOnlineUndo(true)}>
                  同意
                </button>
              </div>
            </div>
          </section>
        )}

        {confirmAction && (
          <section className="confirm-layer" aria-label="確認操作">
            <button type="button" className="confirm-backdrop" aria-label="取消確認" onClick={() => setConfirmAction(null)} />
            <div className={`confirm-sheet ${confirmationCopy(confirmAction).tone}`} role="dialog" aria-modal="true">
              <strong>{confirmationCopy(confirmAction).title}</strong>
              <p>{confirmationCopy(confirmAction).message}</p>
              <div>
                <button type="button" className="confirm-cancel" onClick={() => setConfirmAction(null)}>
                  取消
                </button>
                <button type="button" className="confirm-accept" onClick={confirmCurrentAction}>
                  {confirmationCopy(confirmAction).confirmLabel}
                </button>
              </div>
            </div>
          </section>
        )}
      </>
    );
  }

  function renderHome() {
    const previewDiscs = new Map<number, "red" | "yellow">([
      [35, "yellow"],
      [36, "red"],
      [37, "yellow"],
      [38, "red"],
      [39, "yellow"],
      [40, "red"],
      [41, "yellow"],
      [28, "red"],
      [30, "red"],
      [31, "yellow"],
      [32, "red"],
      [33, "yellow"],
      [24, "yellow"],
      [25, "red"],
      [18, "yellow"],
    ]);

    return (
      <>
        <Logo />

        <section className="home-showcase" aria-label="遊戲預覽">
          <div className="home-disc-drop red" aria-hidden="true" />
          <div className="preview-board home-preview-board" aria-label="棋盤預覽">
            {Array.from({ length: 42 }, (_, index) => (
              <span key={index} className={previewDiscs.get(index) ?? ""} />
            ))}
          </div>
          <div className="home-player-chips" aria-label="玩家顏色提示">
            <span className="red">紅色先手</span>
            <span className="yellow">黃色應戰</span>
          </div>
        </section>

        <section className="mode-stack">
          <button type="button" className="mode-button red-action" onClick={() => setScreen("aiSetup")}>
            <FaRobot /> 單人遊戲
          </button>
          <button type="button" className="mode-button yellow-action" onClick={() => setScreen("localSetup")}>
            <FaUserFriends /> 雙人對戰
          </button>
          <button type="button" className="mode-button teal-action" onClick={() => setScreen("online")}>
            <FaShareAlt /> 線上對戰
          </button>
        </section>

        <section className={`quick-links ${game.history.length === 0 ? "is-single" : ""}`}>
          <button type="button" onClick={() => setScreen("records")}>
            <FaHistory /> 對戰紀錄
          </button>
          {game.history.length > 0 && (
            <button type="button" onClick={() => setScreen("game")}>
              <FaCog /> 繼續遊戲
            </button>
          )}
        </section>
      </>
    );
  }

  function renderLocalSetup() {
    return (
      <>
        <Logo />
        {renderTopNav()}
        <section className="settings-panel">
          <h1>雙人對戰</h1>
          <div className="field-group">
            <label htmlFor="local-player-a-name">玩家 A 名稱</label>
            <input
              id="local-player-a-name"
              value={playerAInput}
              maxLength={12}
              onChange={(event) => setPlayerAInput(event.target.value)}
              placeholder="玩家 A"
            />
          </div>
          <div className="field-group">
            <label htmlFor="local-player-b-name">玩家 B 名稱</label>
            <input
              id="local-player-b-name"
              value={playerBInput}
              maxLength={12}
              onChange={(event) => setPlayerBInput(event.target.value)}
              placeholder="玩家 B"
            />
          </div>
          <button type="button" className="primary-wide yellow-action" onClick={startLocalGame}>
            <FaUserFriends /> 開始雙人對戰
          </button>
        </section>
      </>
    );
  }

  function renderAiSetup() {
    return (
      <>
        <Logo />
        {renderTopNav()}
        <section className="settings-panel">
          <h1>單人遊戲</h1>
          <div className="field-group">
            <label htmlFor="ai-player-name">你的名稱</label>
            <input
              id="ai-player-name"
              value={playerAInput}
              maxLength={12}
              onChange={(event) => setPlayerAInput(event.target.value)}
              placeholder="玩家 A"
            />
          </div>
          <div className="field-group">
            <span>遊戲難度</span>
            <div className="segmented" role="group" aria-label="遊戲難度">
              {(Object.keys(AI_DIFFICULTY_LABELS) as AIDifficulty[]).map((difficulty) => (
                <button
                  key={difficulty}
                  type="button"
                  className={aiDifficulty === difficulty ? "is-selected" : ""}
                  onClick={() => setAiDifficulty(difficulty)}
                >
                  {AI_DIFFICULTY_LABELS[difficulty]}
                </button>
              ))}
            </div>
          </div>
          <p className="note">玩家 A 使用紅色先手，AI 使用黃色。悔棋會退回你和 AI 的上一手。</p>
          <button type="button" className="primary-wide red-action" onClick={startAiGame}>
            <FaRobot /> 開始單人遊戲
          </button>
        </section>
      </>
    );
  }

  function renderOnline() {
    const waitingPlayers = onlineRoom?.players ?? [];

    return (
      <>
        <Logo />
        {renderTopNav()}
        <section className="online-panel">
          <h1>線上對戰</h1>
          {!onlineRoom ? (
            <>
              <div className="field-group">
                <label htmlFor="online-player-name">你的暱稱</label>
                <input
                  id="online-player-name"
                  value={playerAInput}
                  maxLength={12}
                  onChange={(event) => setPlayerAInput(event.target.value)}
                  placeholder="玩家名稱"
                />
              </div>
              <button type="button" className="primary-wide teal-action" onClick={createOnlineRoom}>
                <FaShareAlt /> 建立房間
              </button>
              <div className="join-row">
                <input
                  value={onlineRoomCodeInput}
                  maxLength={6}
                  onChange={(event) => setOnlineRoomCodeInput(normalizeRoomCodeInput(event.target.value))}
                  placeholder="輸入房間碼"
                  aria-label="輸入房間碼"
                />
                <button type="button" onClick={joinOnlineRoom}>
                  加入
                </button>
              </div>
              {onlineInfo && <p className="online-info">{onlineInfo}</p>}
              {onlineError && <p className="online-error">{onlineError}</p>}
            </>
          ) : (
            <>
              <div className="room-code">
                <span>房間碼</span>
                <strong>{onlineRoom.roomCode}</strong>
              </div>
              <div className="room-share-row">
                <button type="button" onClick={copyOnlineRoomCode}>
                  <FaCopy /> 複製房間碼
                </button>
                <button type="button" onClick={shareOnlineRoom}>
                  <FaShareAlt /> 分享連結
                </button>
              </div>
              <p className="note">第二位玩家加入後會自動開始。</p>
              <div className="player-list">
                {waitingPlayers.map((player) => (
                  <div key={player.player} className="waiting-slot">
                    {player.player === PLAYER_A ? "紅色" : "黃色"}
                    {player.player === onlineRoom.game.currentPlayer ? "先手" : "後手"} · {player.name}
                  </div>
                ))}
                {waitingPlayers.length < 2 && <div className="waiting-slot">等待第二位玩家加入</div>}
              </div>
              <button type="button" className="primary-wide red-action" onClick={() => leaveOnlineRoom("home")}>
                <FaSignOutAlt /> 離開房間
              </button>
              {onlineInfo && <p className="online-info">{onlineInfo}</p>}
              {onlineError && <p className="online-error">{onlineError}</p>}
              <p className={onlineConnected ? "note" : "online-error"}>
                {onlineConnected ? "已連線到對戰伺服器。" : "連線暫時中斷，正在嘗試重新連線。"}
              </p>
            </>
          )}
        </section>
      </>
    );
  }

  function renderRecords() {
    return (
      <>
        <Logo />
        {renderTopNav()}
        <section className="records-panel">
          <h1>最近 20 場</h1>
          {records.length === 0 ? (
            <div className="empty-state">
              <FaTrophy />
              <strong>還沒有對戰紀錄</strong>
              <p>完成一局雙人對戰或單人遊戲後，紀錄會保存在這裏。</p>
            </div>
          ) : (
            <div className="records-list">
              {records.map((record) => (
                <article key={record.id}>
                  <div>
                    <strong>{recordResultLabel(record)}</strong>
                    <span>{record.mode}</span>
                  </div>
                  <p>
                    {record.playerA} vs {record.playerB}
                  </p>
                  <small>
                    {formatDate(record.date)} · {record.moveCount} 步 · {formatDuration(record.durationSeconds)}
                  </small>
                </article>
              ))}
            </div>
          )}
        </section>
      </>
    );
  }

  return (
    <main className="app-shell">
      {screen === "home" && renderHome()}
      {screen === "localSetup" && renderLocalSetup()}
      {screen === "aiSetup" && renderAiSetup()}
      {screen === "online" && renderOnline()}
      {screen === "game" && renderGame()}
      {screen === "records" && renderRecords()}

      {screen === "game" && (
        <button
          type="button"
          className="leave-button"
          onClick={() => (gameMode === "online" ? leaveOnlineRoom("home") : setScreen("home"))}
        >
          <FaSignOutAlt /> 首頁
        </button>
      )}
    </main>
  );
}
