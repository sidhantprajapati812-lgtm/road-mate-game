import Peer, { type DataConnection } from 'peerjs';
import type { BoostState, EndReason } from './types';

export const PEER_PREFIX = 'road-mate-v1-';

export type NetRole = 'host' | 'guest'; // host = Player 1 (Man / Shield), guest = Player 2 (Thief / Gun)

export type NetStatus =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'joining'
  | 'connected'
  | 'disconnected'
  | 'error';

export type NetMessage =
  | {
      type: 'start';
      seed: number;
      startGap: number;
    }
  | {
      type: 'p1_state';
      x: number;
      y: number;
      z: number;
      vx: number;
      speed: number;
      shieldActive: boolean;
      shieldEnergy: number;
      skateboardAvailable?: boolean;
      shieldBroken: boolean;
      boostState: BoostState;
      boostTimer: number;
      armor: number;
      elapsedTime: number;
      score: number;
      shotsBlocked: number;
      perfectBlocks: number;
      shotsTaken: number;
      boostsUsed: number;
      stridePhase: number;
      stumbleTimer: number;
      invulnTimer: number;
    }
  | {
      type: 'p2_state';
      x: number;
      y: number;
      z: number;
      vx: number;
      speed: number;
      aiming: boolean;
      aimOffset: number;
      gunAmmo: number;
      reloading: boolean;
      stridePhase: number;
      stumbleTimer: number;
    }
  | {
      type: 'bullet_fire';
      id: number;
      startX: number;
      startY: number;
      startZ: number;
      dirX: number;
      dirY: number;
      dirZ: number;
      speed: number;
    }
  | {
      type: 'bullet_event';
      id: number;
      outcome: 'ricochet' | 'perfect' | 'hit' | 'car';
      x: number;
      y: number;
      z: number;
      sideKick?: number;
      armor?: number;
      shieldEnergy?: number;
    }
  | {
      type: 'pickup_collect';
      chunkIdx: number;
      pickupIdx: number;
      armor: number;
      shieldEnergy: number;
      skateboardAvailable?: boolean;
      keys?: number;
    }
  | {
      type: 'match_event';
      text: string;
      tone: 'cyan' | 'amber' | 'red' | 'emerald';
    }
  | {
      type: 'match_end';
      reason: EndReason;
      winner: 'p1' | 'p2';
      elapsedTime: number;
      score: number;
      shotsBlocked: number;
      perfectBlocks: number;
      boostsUsed: number;
      shotsTaken: number;
    }
  | {
      type: 'rematch';
    }
  | {
      type: 'leave';
    };

export interface NetCallbacks {
  onStatus: (status: NetStatus, detail?: string) => void;
  onMessage: (msg: NetMessage) => void;
}

export function generateRoomCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export class PeerNetwork {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private role: NetRole | null = null;
  private roomCode = '';
  private callbacks: NetCallbacks;
  private destroyed = false;

  constructor(callbacks: NetCallbacks) {
    this.callbacks = callbacks;
  }

  public getRole(): NetRole | null {
    return this.role;
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  public isConnected(): boolean {
    return !!this.conn && this.conn.open;
  }

  private createPeerInstance(id?: string): Peer {
    return new Peer(id as string, {
      debug: 0,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:global.stun.twilio.com:3478' },
        ],
      },
    });
  }

  public createRoom(attempt = 0): void {
    this.disconnect(false);
    this.destroyed = false;
    this.role = 'host';
    const code = generateRoomCode();
    this.roomCode = code;
    this.callbacks.onStatus('creating', code);

    const peer = this.createPeerInstance(`${PEER_PREFIX}${code}`);
    this.peer = peer;

    peer.on('open', () => {
      if (this.destroyed) return;
      this.callbacks.onStatus('waiting', code);
    });

    peer.on('connection', (conn) => {
      if (this.destroyed) {
        conn.close();
        return;
      }
      // Reject extra peers if already connected
      if (this.conn && this.conn.open) {
        conn.close();
        return;
      }
      this.attachConnection(conn);
    });

    peer.on('error', (err) => {
      if (this.destroyed) return;
      if (err.type === 'unavailable-id' && attempt < 4) {
        this.disconnect(false);
        this.createRoom(attempt + 1);
        return;
      }
      this.callbacks.onStatus('error', err.message || 'Could not create room. Please retry.');
    });

    peer.on('disconnected', () => {
      if (!this.destroyed && this.peer && !this.peer.destroyed) {
        try {
          this.peer.reconnect();
        } catch {
          // ignore
        }
      }
    });
  }

  public joinRoom(rawCode: string): void {
    const clean = rawCode.replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) {
      this.callbacks.onStatus('error', 'Enter a valid 4-digit room code.');
      return;
    }

    this.disconnect(false);
    this.destroyed = false;
    this.role = 'guest';
    this.roomCode = clean;
    this.callbacks.onStatus('joining', clean);

    const peer = this.createPeerInstance();
    this.peer = peer;

    const connectTimer = window.setTimeout(() => {
      if (!this.destroyed && (!this.conn || !this.conn.open)) {
        this.callbacks.onStatus('error', `Room ${clean} not found or unreachable.`);
        this.disconnect(false);
      }
    }, 10000);

    peer.on('open', () => {
      if (this.destroyed) {
        window.clearTimeout(connectTimer);
        return;
      }
      const conn = peer.connect(`${PEER_PREFIX}${clean}`, { reliable: true });
      conn.on('open', () => {
        window.clearTimeout(connectTimer);
      });
      conn.on('error', () => {
        window.clearTimeout(connectTimer);
      });
      this.attachConnection(conn);
    });

    peer.on('error', (err) => {
      window.clearTimeout(connectTimer);
      if (this.destroyed) return;
      if (err.type === 'peer-unavailable') {
        this.callbacks.onStatus('error', `Room ${clean} does not exist.`);
      } else {
        this.callbacks.onStatus('error', err.message || 'Connection failed. Check code.');
      }
    });
  }

  private attachConnection(conn: DataConnection): void {
    this.conn = conn;

    conn.on('open', () => {
      if (this.destroyed) return;
      this.callbacks.onStatus('connected', this.roomCode);
    });

    conn.on('data', (data) => {
      if (this.destroyed) return;
      if (data && typeof data === 'object' && 'type' in data) {
        this.callbacks.onMessage(data as NetMessage);
      }
    });

    conn.on('close', () => {
      if (this.destroyed) return;
      this.conn = null;
      this.callbacks.onStatus('disconnected', 'Friend disconnected.');
    });

    conn.on('error', (err) => {
      if (this.destroyed) return;
      this.callbacks.onStatus('error', err?.message || 'Peer link error.');
    });
  }

  public send(msg: NetMessage): void {
    if (this.conn && this.conn.open) {
      try {
        this.conn.send(msg);
      } catch {
        // ignore transient send errors
      }
    }
  }

  public disconnect(notifyPeer = true): void {
    if (notifyPeer && this.conn && this.conn.open) {
      this.send({ type: 'leave' });
    }
    this.destroyed = true;
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.conn = null;
    this.peer = null;
    this.role = null;
    this.roomCode = '';
  }
}
