export type GameMode = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type PlayStyle = 'offline' | 'online';

export type PlayerRole = 'runner' | 'thief'; // Player 1 = runner (shield), Player 2 = thief (gun)

export type EndReason = 'caught' | 'shot' | 'escaped' | 'disconnected' | null;

export type BoostState = 'ready' | 'active' | 'recovering';

export interface GameConfig {
  readonly roadHalfWidth: number;
  readonly catchDistance: number;
  readonly startDistance: number;
  readonly onlineStartDistance: number;
  readonly maxDistance: number;
  readonly boostDuration: number;
  readonly boostRecovery: number; // Exact 30 seconds recovery timer
  readonly maxArmor: number;
  readonly shieldDrainPerSec: number;
  readonly shieldRechargePerSec: number;
  readonly shieldRebootDuration: number;
  readonly perfectBlockWindow: number;
  readonly thiefMaxAmmo: number;
  readonly thiefReloadDuration: number;
}

export const GAME_CONFIG: GameConfig = {
  roadHalfWidth: 5.2,
  catchDistance: 2.1,
  startDistance: 40.0,
  onlineStartDistance: 34.0,
  maxDistance: 72.0,
  boostDuration: 4.0,
  boostRecovery: 30.0, // Strict 30-second recovery cooldown
  maxArmor: 3,
  shieldDrainPerSec: 11.5,
  shieldRechargePerSec: 16.5,
  shieldRebootDuration: 3.2,
  perfectBlockWindow: 0.28,
  thiefMaxAmmo: 6,
  thiefReloadDuration: 1.75,
};

export interface TargetMarker {
  visible: boolean;
  x: number; // normalized 0..1 screen X
  y: number; // normalized 0..1 screen Y
  aiming: boolean;
  firing: boolean;
  dangerRatio: number; // 0..1 lock-on progress
}

export interface HudSnapshot {
  mode: GameMode;
  playStyle: PlayStyle;
  role: PlayerRole;
  roomCode: string;
  endReason: EndReason;
  winner: 'p1' | 'p2' | null;
  level: number;
  distance: number;
  maxDistance: number;
  speedKmh: number;
  elapsedTime: number;
  armor: number;
  maxArmor: number;
  score: number;

  // Booster (30s recovery)
  boostState: BoostState;
  boostTimer: number; // remaining active time OR remaining recovery time (up to 30.0)
  boostDuration: number;
  boostRecovery: number;
  boostsUsed: number;
  skateboardAvailable: boolean;
  skateboardActive: boolean;
  skateboardTimer: number;

  // Shield (Player 1)
  shieldActive: boolean;
  shieldEnergy: number; // 0..100
  shieldBroken: boolean;
  shieldRebootTimer: number;
  shotsBlocked: number;
  perfectBlocks: number;
  shotsTaken: number;

  // Thief Gun (Player 2 Online)
  thiefAmmo: number;
  thiefMaxAmmo: number;
  thiefReloading: boolean;
  thiefReloadTimer: number;
  thiefLookBack: boolean;
  thiefShotsFired: number;
  thiefAimOffset: number; // -1..1 horizontal aim lane adjustment
  runnerLaneNorm: number; // -1..1 for Thief rear radar bar

  // Events for brief HUD feedback
  eventText: string;
  eventTone: 'cyan' | 'amber' | 'red' | 'emerald';
  eventSeq: number;

  hitFlashSeq: number;
  perfectFlashSeq: number;
  muted: boolean;

  thiefAiming: boolean;
  thiefMarker: TargetMarker; // Projected opponent marker (Thief for P1, Runner for P2 when aiming back)
  bestLevel: number;
  bestTime: number | null;

  // ROAD MATE Economy
  coins: number;
  keys: number;
  reviveCost: number;
  rentalTimeRemaining: number;
  skateboardCooldown: number;
  skateboardUpgradeLevel: number;
}
