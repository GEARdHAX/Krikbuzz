import type { Ball, ChatMessage } from "../types";
import type { WinProbability } from "../components/winprob/WinProbabilityCard";
import type { InningsSummary } from "../components/summary/InningsSummaryCard";

export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "offline";

interface WsHandlers {
  onBall: (ball: Ball) => void;
  onStatusChange: (status: ConnectionStatus) => void;
  onChat?: (message: ChatMessage) => void;
  onLeaderboard?: () => void;
  onWinProb?: (estimate: WinProbability) => void;
  onInningsSummary?: (summary: InningsSummary) => void;
}

// Frames the server sends on the match socket.
interface WsFrame {
  type?: string;
  seq?: number;
  ball?: Ball;
  message?: ChatMessage;
  [key: string]: unknown;
}

export class MatchWebSocketClient {
  private socket: WebSocket | null = null;
  private lastSeq = 0;
  private reconnectTimer: number | null = null;
  private manuallyClosed = false;
  private readonly matchId: string;
  private readonly handlers: WsHandlers;

  constructor(matchId: string, initialSeq: number, handlers: WsHandlers) {
    this.matchId = matchId;
    this.lastSeq = initialSeq;
    this.handlers = handlers;
  }

  public connect(): void {
    this.manuallyClosed = false;
    this.handlers.onStatusChange(this.lastSeq > 0 ? "reconnecting" : "connecting");

    // VITE_API_URL points at a different host in production (for example Render). Otherwise use the page host.
    const wsOrigin = import.meta.env.VITE_API_URL
      ? String(import.meta.env.VITE_API_URL).replace(/^http/, "ws")
      : `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}`;
    const wsUrl = `${wsOrigin}/ws?matchId=${encodeURIComponent(this.matchId)}&since=${this.lastSeq}`;

    const socket = new WebSocket(wsUrl);
    this.socket = socket;

    socket.onopen = () => {
      this.handlers.onStatusChange("connected");
    };

    socket.onmessage = (event) => {
      try {
        this.handleFrame(JSON.parse(String(event.data)) as WsFrame);
      } catch {
        // Ignore malformed frames.
      }
    };

    socket.onclose = () => {
      if (this.manuallyClosed) {
        return;
      }
      // Show "offline" only when the browser itself has no network. Otherwise we are retrying.
      this.handlers.onStatusChange(navigator.onLine ? "reconnecting" : "offline");
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      socket.close();
    };
  }

  public close(): void {
    this.manuallyClosed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
  }

  private handleFrame(frame: WsFrame): void {
    if (frame.type === "ball" && frame.ball && typeof frame.seq === "number") {
      // Balls carry a sequence number; skip anything we already have.
      if (frame.seq <= this.lastSeq) {
        return;
      }
      this.lastSeq = frame.seq;
      this.handlers.onBall(frame.ball);
      return;
    }

    if (frame.type === "chat" && frame.message) {
      this.handlers.onChat?.(frame.message);
      return;
    }

    if (frame.type === "leaderboard") {
      this.handlers.onLeaderboard?.();
      return;
    }

    if (frame.type === "innings_summary") {
      // The frame is the summary itself, with `type` added.
      const { type: _type, ...summary } = frame;
      this.handlers.onInningsSummary?.(summary as unknown as InningsSummary);
      return;
    }

    if (frame.type === "winprob") {
      // The frame is the estimate itself, with `type` added.
      const { type: _type, ...estimate } = frame;
      this.handlers.onWinProb?.(estimate as unknown as WinProbability);
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) {
      return;
    }
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2000);
  }
}
