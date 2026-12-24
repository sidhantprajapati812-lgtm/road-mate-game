import { useEffect, useRef, useState } from 'react';
import {
  Shield,
  ShieldAlert,
  ShieldOff,
  Zap,
  Volume2,
  VolumeX,
  Pause,
  Crosshair,
  Ban,
  RotateCcw,
  Trophy,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Heart,
  Cpu,
  Users,
  Eye,
  Footprints,
  Home,
  Wifi,
  Coins,
  KeyRound,
  Crown,
  Gamepad2,
  Gift,
} from 'lucide-react';
import { ChaseGameEngine } from './game/engine';
import { PeerNetwork, type NetStatus } from './game/network';
import { GAME_CONFIG, type HudSnapshot } from './game/types';
import { BoosterGauge } from './components/BoosterGauge';
import { OnlineLobby } from './components/OnlineLobby';

const INITIAL_SNAP: HudSnapshot = {
  mode: 'title',
  playStyle: 'offline',
  role: 'runner',
  roomCode: '',
  endReason: null,
  winner: null,
  level: 1,
  distance: GAME_CONFIG.startDistance,
  maxDistance: GAME_CONFIG.maxDistance,
  speedKmh: 46,
  elapsedTime: 0,
  armor: GAME_CONFIG.maxArmor,
  maxArmor: GAME_CONFIG.maxArmor,
  score: 0,
  boostState: 'ready',
  boostTimer: 0,
  boostDuration: GAME_CONFIG.boostDuration,
  boostRecovery: GAME_CONFIG.boostRecovery,
  boostsUsed: 0,
  skateboardAvailable: false,
  skateboardActive: false,
  skateboardTimer: 0,
  shieldActive: false,
  shieldEnergy: 100,
  shieldBroken: false,
  shieldRebootTimer: 0,
  shotsBlocked: 0,
  perfectBlocks: 0,
  shotsTaken: 0,
  thiefAmmo: GAME_CONFIG.thiefMaxAmmo,
  thiefMaxAmmo: GAME_CONFIG.thiefMaxAmmo,
  thiefReloading: false,
  thiefReloadTimer: 0,
  thiefLookBack: false,
  thiefShotsFired: 0,
  thiefAimOffset: 0,
  runnerLaneNorm: 0,
  eventText: '',
  eventTone: 'cyan',
  eventSeq: 0,
  hitFlashSeq: 0,
  perfectFlashSeq: 0,
  muted: false,
  thiefAiming: false,
  thiefMarker: { visible: false, x: 0.5, y: 0.35, aiming: false, firing: false, dangerRatio: 0 },
  bestLevel: 1,
  bestTime: null,
  coins: 0,
  keys: 0,
  reviveCost: 1,
  rentalTimeRemaining: 0,
  skateboardCooldown: 0,
  skateboardUpgradeLevel: 0,
};

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const tenths = Math.floor((sec % 1) * 10);
  return `${m}:${s.toString().padStart(2, '0')}.${tenths}`;
}

export function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ChaseGameEngine | null>(null);
  const netRef = useRef<PeerNetwork | null>(null);

  const [snap, setSnap] = useState<HudSnapshot>(INITIAL_SNAP);
  const [showToast, setShowToast] = useState(false);
  const [activePage, setActivePage] = useState<'home' | 'wallet' | 'vip' | 'play'>('home');
  const [isStarting, setIsStarting] = useState(false);
  // Ludo King-style Lobby view state
  const [showOnlineLobby, setShowOnlineLobby] = useState(false);
  const [netStatus, setNetStatus] = useState<NetStatus>('idle');
  const [netRoomCode, setNetRoomCode] = useState('');
  const [netDetail, setNetDetail] = useState('');

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new ChaseGameEngine(mountRef.current, (next) => setSnap(next));
    engineRef.current = engine;

    const net = new PeerNetwork({
      onStatus: (status, detail) => {
        setNetStatus(status);
        setNetDetail(detail || '');
        if (status === 'waiting' || status === 'creating' || status === 'joining' || status === 'connected') {
          if (detail) setNetRoomCode(detail);
        }
        if (status === 'connected') {
          // Slight dramatic beat before Host triggers start packet
          if (net.getRole() === 'host') {
            window.setTimeout(() => {
              if (net.isConnected()) {
                setShowOnlineLobby(false);
                engine.startOnlineMatch('runner');
              }
            }, 650);
          } else {
            setShowOnlineLobby(false);
          }
        }
        if (status === 'disconnected') {
          engine.handlePeerDisconnected();
        }
      },
      onMessage: (msg) => {
        engine.handleNetMessage(msg);
      },
    });
    netRef.current = net;
    engine.attachNetwork(net);

    return () => {
      net.disconnect(true);
      netRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!snap.eventSeq) return;
    setShowToast(true);
    const id = window.setTimeout(() => setShowToast(false), 1650);
    return () => window.clearTimeout(id);
  }, [snap.eventSeq]);
 const handleStartSolo = () => {
  if (isStarting) return;

  setIsStarting(true);

  window.setTimeout(() => {
    engineRef.current?.startGame(1);
    setIsStarting(false);
  }, 3000);
};
  const handleGoMainMenu = () => {
    netRef.current?.disconnect(true);
    setNetStatus('idle');
    setNetDetail('');
    setNetRoomCode('');
    setShowOnlineLobby(false);
    engineRef.current?.returnToTitle();
  };

  const handleCreateRoom = () => {
    setNetDetail('');
    netRef.current?.createRoom();
  };

  const handleJoinRoom = (code: string) => {
    setNetDetail('');
    netRef.current?.joinRoom(code);
  };

  const handleCancelLobby = () => {
    netRef.current?.disconnect(false);
    setNetStatus('idle');
    setNetDetail('');
    setNetRoomCode('');
  };

  const isThiefOnline = snap.playStyle === 'online' && snap.role === 'thief';
  const gapProgress = Math.max(0, Math.min(100, (1 - snap.distance / snap.maxDistance) * 100));

  const toastColor =
    snap.eventTone === 'amber'
      ? 'text-amber-200 border-amber-400/50 bg-amber-950/75'
      : snap.eventTone === 'red'
      ? 'text-rose-200 border-rose-400/55 bg-rose-950/80'
      : snap.eventTone === 'emerald'
      ? 'text-emerald-200 border-emerald-400/55 bg-emerald-950/80'
      : 'text-cyan-100 border-cyan-400/55 bg-cyan-950/80';

  const endIsVictory =
    snap.playStyle === 'online'
      ? (snap.role === 'runner' && snap.winner === 'p1') || (snap.role === 'thief' && snap.winner === 'p2')
      : snap.mode === 'victory';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#121929]">

    {isStarting && (
      <div
        role="status"
        aria-live="polite"
        className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/95 backdrop-blur-xl"
      >
        <h1 className="brand-title text-5xl md:text-7xl italic text-white">
          ROAD <span className="brand-accent">MATE</span>
        </h1>

        <p className="mt-5 text-sm font-bold tracking-[0.35em] text-amber-300 animate-pulse">
          PREPARING CHASE...
        </p>

        <div className="mt-8 h-2 w-64 overflow-hidden rounded-full bg-slate-800">
          <div className="roadmate-loading-bar h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500" />
        </div>

        <p className="mt-3 text-xs tracking-widest text-slate-400">
          GET READY
        </p>
      </div>
    )}

    {/* Live 3D WebGL Canvas */}
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />
      {/* Active Speed Lines when Runner Fast Booster is surging */}
      {snap.mode === 'playing' && !isThiefOnline && snap.boostState === 'active' && (
        <div className="pointer-events-none absolute inset-0 speed-lines" />
      )}

      {/* Subtle cyan shield vignette when blocking (Runner) */}
      {snap.mode === 'playing' && !isThiefOnline && snap.shieldActive && (
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-150"
          style={{
            boxShadow: 'inset 0 0 110px rgba(34, 211, 238, 0.35)',
          }}
        />
      )}

      {/* Thief Look-Back Aim Crosshair & Scope Vignette */}
      {snap.mode === 'playing' && isThiefOnline && snap.thiefLookBack && (
        <>
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              boxShadow: 'inset 0 0 130px rgba(244, 63, 94, 0.34)',
            }}
          />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative flex items-center justify-center">
              <div className="w-12 h-12 rounded-full border-2 border-rose-400/80 shadow-[0_0_16px_rgba(244,63,94,0.65)]" />
              <div className="w-1.5 h-1.5 rounded-full bg-rose-300 absolute" />
              <div className="w-4 h-0.5 bg-rose-400/80 absolute -left-3" />
              <div className="w-4 h-0.5 bg-rose-400/80 absolute -right-3" />
              <div className="h-4 w-0.5 bg-rose-400/80 absolute -top-3" />
              <div className="h-4 w-0.5 bg-rose-400/80 absolute -bottom-3" />
            </div>
          </div>
        </>
      )}

      {/* Hit damage screen flash */}
      {snap.hitFlashSeq > 0 && (
        <div
          key={`hit-${snap.hitFlashSeq}`}
          className="pointer-events-none absolute inset-0 hit-flash"
          style={{
            boxShadow: 'inset 0 0 160px rgba(244, 63, 94, 0.78)',
            background: 'rgba(225, 29, 72, 0.16)',
          }}
        />
      )}

      {/* Perfect Block cyan flash (or direct hit confirmation for Thief!) */}
      {snap.perfectFlashSeq > 0 && (
        <div
          key={`perf-${snap.perfectFlashSeq}`}
          className="pointer-events-none absolute inset-0 perfect-flash"
          style={{
            boxShadow: isThiefOnline
              ? 'inset 0 0 140px rgba(52, 211, 153, 0.65)'
              : 'inset 0 0 140px rgba(56, 232, 255, 0.65)',
          }}
        />
      )}

      {/* 3D Projected Opponent Distance Reticle */}
      {snap.mode === 'playing' && snap.thiefMarker.visible && (
        <div
          className={`pointer-events-none absolute z-10 flex flex-col items-center ${
            !isThiefOnline && (snap.thiefMarker.aiming || snap.thiefMarker.firing)
              ? 'warn-pulse'
              : '-translate-x-1/2 -translate-y-full'
          }`}
          style={{
            left: `${snap.thiefMarker.x * 100}%`,
            top: `${snap.thiefMarker.y * 100}%`,
          }}
        >
          {!isThiefOnline && (snap.thiefMarker.aiming || snap.thiefMarker.firing) && (
            <div className="mb-1 flex items-center gap-1 rounded-full bg-rose-600/90 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white shadow-lg border border-rose-300/60">
              <Crosshair className="w-3 h-3 animate-spin" style={{ animationDuration: '2.2s' }} />
              {snap.thiefMarker.firing ? 'FIRING!' : 'RAISE SHIELD'}
            </div>
          )}
          {isThiefOnline && snap.thiefMarker.aiming && (
            <div className="mb-1 flex items-center gap-1 rounded-full bg-cyan-600/90 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white shadow-lg border border-cyan-300/60">
              <Shield className="w-3 h-3" />
              SHIELD UP
            </div>
          )}
          <div
            className={`flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-mono-num font-bold shadow-lg border ${
              isThiefOnline
                ? 'bg-cyan-950/90 border-cyan-400 text-cyan-200'
                : snap.thiefMarker.aiming || snap.thiefMarker.firing
                ? 'bg-rose-950/90 border-rose-400 text-rose-200'
                : 'bg-slate-950/75 border-amber-400/70 text-amber-200'
            }`}
          >
            <span>{isThiefOnline ? 'MAN' : 'THIEF'}</span>
            <span>{snap.distance.toFixed(0)}m</span>
          </div>
          <div
            className={`mt-0.5 w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent ${
              isThiefOnline
                ? 'border-t-cyan-400'
                : snap.thiefMarker.aiming || snap.thiefMarker.firing
                ? 'border-t-rose-400'
                : 'border-t-amber-400'
            }`}
          />
        </div>
      )}

      {/* ==================== ROAD MATE MAIN NAVIGATION ==================== */}
      {snap.mode === 'title' && (
        <div className="absolute inset-0 z-20 flex flex-col p-3 sm:p-5 pointer-events-none">
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/80 via-slate-950/40 to-slate-950/95 -z-10" />
          <div className="roadmate-ambient" />

          <header className="pointer-events-auto flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold tracking-[0.25em] text-amber-300">3D ROAD MATE</div>
              <h1 className="text-3xl sm:text-4xl font-black italic text-white">
                ROAD <span className="brand-accent">MATE</span>
              </h1>
            </div>
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              className="hud-glass rounded-full p-3 text-white"
              aria-label="Toggle Sound"
            >
              {snap.muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </header>

          <main className="pointer-events-auto my-3 flex-1 min-h-0 overflow-y-auto">
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center gap-4 py-3">

              {activePage === 'home' && (
                <>
                  <div className="rounded-3xl border border-amber-400/30 bg-gradient-to-br from-slate-900/95 to-black/90 p-5 sm:p-7">
                    <div className="text-xs font-bold tracking-[0.2em] text-amber-300">WELCOME TO</div>
                    <h2 className="mt-2 text-4xl sm:text-5xl font-black italic text-white">THE CHASE.</h2>
                    <p className="mt-2 text-sm text-slate-300">One road. Two rivals. One epic chase.</p>
                    <button
                      type="button"
                      onClick={() => setActivePage('play')}
                      className="mt-5 rounded-xl bg-amber-400 px-5 py-3 text-sm font-black tracking-wider text-slate-950"
                    >
                      ENTER THE GAME <ChevronRight className="ml-1 inline h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="hud-glass rounded-2xl p-4">
                      <Trophy className="h-6 w-6 text-amber-300" />
                      <div className="mt-2 text-xs text-slate-400">BEST LEVEL</div>
                      <div className="text-2xl font-black text-white">{snap.bestLevel}</div>
                    </div>
                    <div className="hud-glass rounded-2xl p-4">
                      <Coins className="h-6 w-6 text-amber-300" />
                      <div className="mt-2 text-xs text-slate-400">YOUR COINS</div>
                      <div className="text-2xl font-black text-white">{snap.coins}</div>
                    </div>
                  </div>

                  <div className="hud-glass rounded-2xl p-4">
                    <div className="flex items-center gap-2 text-amber-200 font-bold">
                      <Gift className="h-5 w-5" /> GAME HIGHLIGHTS
                    </div>
                    <p className="mt-2 text-sm text-slate-300">
                      Earn coins, upgrade your skateboard, and challenge a friend online.
                    </p>
                    {snap.bestTime !== null && (
                      <p className="mt-2 text-xs text-amber-200">
                        SOLO BEST CATCH: {formatTime(snap.bestTime)} · LVL {snap.bestLevel}
                      </p>
                    )}
                  </div>
                </>
              )}

              {activePage === 'wallet' && (
                <>
                  <div>
                    <div className="text-xs font-bold tracking-[0.2em] text-amber-300">YOUR INVENTORY</div>
                    <h2 className="mt-1 text-3xl font-black text-white">WALLET</h2>
                  </div>
                  <div className="rounded-3xl border border-amber-400/40 bg-gradient-to-br from-amber-500/15 to-slate-950/95 p-6">
                    <Coins className="h-9 w-9 text-amber-300" />
                    <div className="mt-4 text-sm text-slate-300">AVAILABLE COINS</div>
                    <div className="text-5xl font-black text-white">{snap.coins}</div>
                    <p className="mt-3 text-xs text-slate-400">Coins are saved on this device.</p>
                  </div>
                  <div className="hud-glass rounded-2xl p-5">
                    <div className="flex items-center gap-3">
                      <KeyRound className="h-7 w-7 text-cyan-300" />
                      <div>
                        <div className="font-bold text-white">KEYS</div>
                        <div className="text-2xl font-black text-white">{snap.keys} KEYS</div>
                        <div className="text-xs text-slate-400">Saved on this device · Use for future revives</div>
                      </div>
                    </div>
                  </div>
                  <p className="text-center text-xs text-slate-400">Play matches and collect rewards to build your wallet.</p>
                </>
              )}

              {activePage === 'vip' && (
                <>
                  <div>
                    <div className="text-xs font-bold tracking-[0.2em] text-amber-300">EXCLUSIVE MEMBERSHIP</div>
                    <h2 className="mt-1 text-3xl font-black text-white">VIP MEMBERSHIP</h2>
                    <p className="mt-2 text-sm text-slate-300">Unlock more ways to experience Road Mate.</p>
                  </div>
                  <div className="rounded-3xl border border-amber-400/40 bg-gradient-to-br from-amber-500/15 to-slate-950/95 p-5">
                    <Crown className="h-9 w-9 text-amber-300" />
                    <h3 className="mt-3 text-2xl font-black text-white">VIP BENEFITS</h3>
                    <ul className="mt-3 space-y-2 text-sm text-slate-200">
                      <li>✦ Exclusive character skins</li>
                      <li>✦ Special profile badge</li>
                      <li>✦ Daily rewards and missions</li>
                      <li>✦ Exclusive road themes</li>
                      <li>✦ Ad-free experience</li>
                    </ul>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="hud-glass rounded-2xl p-4">
                      <div className="font-bold text-white">MONTHLY</div>
                      <div className="mt-2 text-xs text-amber-200">Coming Soon</div>
                    </div>
                    <div className="hud-glass rounded-2xl p-4">
                      <div className="font-bold text-white">YEARLY</div>
                      <div className="mt-2 text-xs text-amber-200">Coming Soon</div>
                    </div>
                  </div>
                  <p className="text-center text-xs text-slate-400">Membership payments are not active yet.</p>
                </>
              )}

              {activePage === 'play' && (
                <>
                  {showOnlineLobby ? (
                    <div className="flex justify-center">
                      <OnlineLobby
                        status={netStatus}
                        roomCode={netRoomCode}
                        detail={netDetail}
                        onCreateRoom={handleCreateRoom}
                        onJoinRoom={handleJoinRoom}
                        onBack={() => {
                          handleCancelLobby();
                          setShowOnlineLobby(false);
                        }}
                        onCancel={handleCancelLobby}
                      />
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="text-xs font-bold tracking-[0.2em] text-amber-300">CHOOSE YOUR MODE</div>
                        <h2 className="mt-1 text-3xl font-black text-white">LET'S PLAY</h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleStartSolo()}
                        className="premium-card rounded-3xl border border-amber-400/50 bg-gradient-to-br from-slate-900 to-black p-5 text-left"
                      >
                        <div className="flex items-center justify-between">
                          <Cpu className="h-9 w-9 text-amber-300" />
                          <span className="text-xs font-bold text-amber-200">OFFLINE</span>
                        </div>
                        <div className="mt-4 text-2xl font-black text-white">Play vs Computer</div>
                        <p className="mt-1 text-xs text-slate-300">Solo chase against AI Thief</p>
                        <div className="mt-4 font-bold text-amber-300">START SOLO →</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNetStatus('idle');
                          setNetDetail('');
                          setShowOnlineLobby(true);
                        }}
                        className="premium-card rounded-3xl border border-cyan-400/50 bg-gradient-to-br from-slate-900 to-black p-5 text-left"
                      >
                        <div className="flex items-center justify-between">
                          <Users className="h-9 w-9 text-cyan-300" />
                          <span className="text-xs font-bold text-cyan-200">ONLINE 1v1</span>
                        </div>
                        <div className="mt-4 text-2xl font-black text-white">Play with Friend</div>
                        <p className="mt-1 text-xs text-slate-300">Create or join a room with a friend</p>
                        <div className="mt-4 font-bold text-cyan-300">CREATE / JOIN →</div>
                      </button>
                      {snap.bestTime !== null && (
                        <div className="text-center text-xs text-amber-200">
                          <Trophy className="mr-1 inline h-4 w-4" />
                          SOLO BEST: {formatTime(snap.bestTime)} · LVL {snap.bestLevel}
                        </div>
                      )}
                      <div className="hud-glass rounded-xl p-3 text-center text-[11px] text-slate-300">
                        A / D: STEER · W: JUMP · SPACE: SHIELD / FIRE · SHIFT: BOOST / AIM
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          </main>

          <nav className="pointer-events-auto mx-auto grid w-full max-w-3xl grid-cols-4 gap-2 rounded-2xl border border-white/10 bg-slate-950/95 p-2 shadow-2xl">
            {([
              { id: 'home', label: 'HOME', Icon: Home },
              { id: 'wallet', label: 'WALLET', Icon: Coins },
              { id: 'vip', label: 'VIP', Icon: Crown },
              { id: 'play', label: 'PLAY', Icon: Gamepad2 },
            ] as const).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (showOnlineLobby) {
                    handleCancelLobby();
                    setShowOnlineLobby(false);
                  }
                  setActivePage(id);
                }}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[10px] font-black tracking-wider transition ${
                  activePage === id
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-5 w-5" />
                {label}
              </button>
            ))}
          </nav>
        </div>
      )}

      {/* ==================== ACTIVE GAMEPLAY HUD ==================== */}
      {snap.mode === 'playing' && (
        <div className="pointer-events-none absolute inset-0 z-20 p-2 sm:p-4 md:p-5 flex flex-col justify-between">
          {/* TOP BAR */}
          <div className="grid grid-cols-2 items-start gap-2 sm:flex sm:justify-between sm:gap-3">
            {/* Top Left: Armor pips + Timer/Room */}
            <div className="hud-glass rounded-2xl px-2 sm:px-3.5 py-2 sm:py-2.5 flex items-center gap-2 sm:gap-4">
              <div>
                <div className="text-[10px] font-bold tracking-[0.16em] text-slate-300/80 uppercase">
                  {isThiefOnline ? 'Target HP' : 'Armor'}
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  {Array.from({ length: snap.maxArmor }).map((_, i) => (
                    <Heart
                      key={i}
                      className={`w-4.5 h-4.5 transition-all ${
                        i < snap.armor
                          ? isThiefOnline
                            ? 'text-rose-400 fill-rose-400 drop-shadow-[0_0_8px_rgba(244,63,94,0.65)]'
                            : 'text-cyan-300 fill-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.65)]'
                          : 'text-slate-600/80 fill-transparent'
                      }`}
                    />
                  ))}
                </div>
                {!isThiefOnline && (
                  <div className="mt-2 flex justify-center pointer-events-auto">
                    <BoosterGauge
                      state={snap.boostState}
                      timer={snap.boostTimer}
                      duration={snap.boostDuration}
                      recovery={snap.boostRecovery}
                      onActivate={() => engineRef.current?.activateBooster()}
                    />
                  </div>
                )}
              </div>

              <div className="h-8 w-px bg-white/15" />

              <div>
                <div className="text-[10px] font-bold tracking-[0.16em] text-slate-300/80 uppercase">
                  {snap.playStyle === 'online' ? `1v1 · ${snap.roomCode}` : `Stage ${snap.level}`}
                </div>
                <div className="font-mono-num text-sm font-bold text-white leading-tight">
                  {formatTime(snap.elapsedTime)}
                </div>
              </div>

              <div className="hidden sm:block h-8 w-px bg-white/15" />

              <div className="hidden sm:block">
                <div className="text-[10px] font-bold tracking-[0.16em] text-slate-300/80 uppercase">
                  {isThiefOnline ? 'Fired' : 'Blocked'}
                </div>
                <div
                  className={`font-mono-num text-sm font-bold leading-tight ${
                    isThiefOnline ? 'text-amber-300' : 'text-cyan-300'
                  }`}
                >
                  {isThiefOnline ? snap.thiefShotsFired : snap.shotsBlocked}
                </div>
              </div>
            </div>
                     {/* ROAD MATE ECONOMY SHOP */}
            {!isThiefOnline && (
              <div className="pointer-events-auto col-span-2 sm:col-span-1 hud-glass rounded-xl p-2 flex flex-wrap items-center gap-2">
                <div className="text-amber-300 text-xs font-extrabold">
                  🪙 {snap.coins}
                </div>

                <div className="text-[10px] text-cyan-200">
                  RENTAL: {Math.floor(snap.rentalTimeRemaining / 60)}m
                </div>

                <button
                  type="button"
                  onClick={() => engineRef.current?.purchaseSkateboardRental()}
                  className="rounded-lg bg-amber-500/20 border border-amber-400/50 px-2 py-1 text-[10px] font-bold text-amber-200"
                >
                  RENT · 500
                </button>

                <button
                  type="button"
                  onClick={() => engineRef.current?.purchaseSkateboardUpgrade()}
                  disabled={snap.rentalTimeRemaining <= 0 || snap.skateboardUpgradeLevel >= 3}
                  className="rounded-lg bg-cyan-500/20 border border-cyan-400/50 px-2 py-1 text-[10px] font-bold text-cyan-200 disabled:opacity-40"
                >
                  {snap.skateboardUpgradeLevel >= 3
                    ? 'MAX LEVEL'
                    : `UPGRADE · ${[200, 400, 600][snap.skateboardUpgradeLevel]}`}
                </button>
              </div>
            )}
            {/* Top Center: Distance Gap Bar */}
            <div className="hud-glass rounded-2xl px-2 sm:px-4 py-2 sm:py-2.5 col-span-2 row-start-2 min-w-0 w-full sm:col-auto sm:row-auto sm:w-auto sm:min-w-[200px] md:min-w-[290px] flex flex-col items-center">
              <div className="w-full flex items-center justify-between text-[11px] font-bold tracking-[0.14em]">
                <span className="text-cyan-300 flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5" /> {isThiefOnline ? 'MAN' : 'YOU'}
                </span>
                <span
                  className={`font-mono-num text-base font-extrabold ${
                    snap.distance < 12 ? 'text-emerald-300' : snap.distance > 55 ? 'text-rose-400' : 'text-amber-300'
                  }`}
                >
                  {snap.distance.toFixed(1)} m
                </span>
                <span className="text-rose-300 flex items-center gap-1">
                  {isThiefOnline ? 'YOU' : 'THIEF'} <Crosshair className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="mt-1.5 relative w-full h-2.5 rounded-full bg-slate-900/90 overflow-hidden border border-white/10">
                <div
                  className="h-full rounded-full transition-all duration-100"
                  style={{
                    width: `${gapProgress}%`,
                    background:
                      snap.distance < 12
                        ? 'linear-gradient(90deg,#22d3ee,#34d399)'
                        : snap.distance > 55
                        ? 'linear-gradient(90deg,#f59e0b,#f43f5e)'
                        : 'linear-gradient(90deg,#22d3ee,#fbbf24)',
                  }}
                />
              </div>
            </div>

            {/* Top Right: Shield Charge (P1) OR Pistol Magazine (P2 Online) + Utility */}
            <div className="col-start-2 row-start-1 flex items-start gap-2">
              {isThiefOnline ? (
                <div className="hud-glass rounded-2xl px-2 sm:px-3.5 py-2 sm:py-2.5 min-w-0 sm:min-w-[146px] border-rose-400/35">
                  <div className="flex items-center justify-between text-[10px] font-bold tracking-[0.14em]">
                    <span className="flex items-center gap-1 text-rose-300">
                      <Crosshair className="w-3.5 h-3.5" />
                      {snap.thiefReloading ? 'RELOAD' : 'PISTOL'}
                    </span>
                    <span className="font-mono-num text-white">
                      {snap.thiefReloading
                        ? `${snap.thiefReloadTimer.toFixed(1)}s`
                        : `${snap.thiefAmmo}/${snap.thiefMaxAmmo}`}
                    </span>
                  </div>
                  <div className="mt-1.5 flex gap-1">
                    {Array.from({ length: snap.thiefMaxAmmo }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`h-2.5 flex-1 rounded-sm transition-all ${
                          snap.thiefReloading
                            ? 'bg-rose-500/40 animate-pulse'
                            : idx < snap.thiefAmmo
                            ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.6)]'
                            : 'bg-slate-800'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[9px] font-bold tracking-wider">
                    <span className="text-rose-200/90">PLAYER 2 · THIEF</span>
                    <span className="font-mono-num text-slate-300">{snap.speedKmh} km/h</span>
                  </div>
                </div>
              ) : (
                <div className="hud-glass rounded-2xl px-2 sm:px-3.5 py-2 sm:py-2.5 min-w-0 sm:min-w-[146px]">
                  <div className="flex items-center justify-between text-[10px] font-bold tracking-[0.14em]">
                    <span
                      className={`flex items-center gap-1 ${
                        snap.shieldBroken ? 'text-rose-400' : snap.shieldActive ? 'text-cyan-200' : 'text-cyan-300/85'
                      }`}
                    >
                      {snap.shieldBroken ? (
                        <ShieldOff className="w-3.5 h-3.5" />
                      ) : snap.shieldActive ? (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      ) : (
                        <Shield className="w-3.5 h-3.5" />
                      )}
                      {snap.shieldBroken ? 'REBOOT' : snap.shieldActive ? 'ACTIVE' : 'SHIELD'}
                    </span>
                    <span className="font-mono-num text-white">
                      {snap.shieldBroken ? `${snap.shieldRebootTimer.toFixed(1)}s` : `${Math.round(snap.shieldEnergy)}%`}
                    </span>
                  </div>
                  <div className="mt-1.5 w-full h-2 rounded-full bg-slate-900/90 overflow-hidden border border-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-75 ${
                        snap.shieldBroken
                          ? 'bg-rose-500 animate-pulse'
                          : snap.shieldEnergy < 25
                          ? 'bg-amber-400'
                          : 'bg-cyan-400'
                      }`}
                      style={{
                        width: `${
                          snap.shieldBroken
                            ? (1 - snap.shieldRebootTimer / GAME_CONFIG.shieldRebootDuration) * 100
                            : snap.shieldEnergy
                        }%`,
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[9px] font-bold tracking-wider">
                    <span className="text-rose-300/90 flex items-center gap-1">
                      <Ban className="w-2.5 h-2.5" /> NO GUN
                    </span>
                    <span className="font-mono-num text-slate-300">{snap.speedKmh} km/h</span>
                  </div>
                </div>
              )}

              <div className="pointer-events-auto flex flex-col gap-1.5">
                {snap.playStyle === 'offline' ? (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.togglePause()}
                    className="hud-glass rounded-xl p-2 text-white hover:border-white/35 transition cursor-pointer"
                    aria-label="Pause"
                  >
                    <Pause className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleGoMainMenu}
                    className="hud-glass rounded-xl p-2 text-white hover:border-rose-400/50 transition cursor-pointer"
                    aria-label="Leave Match"
                    title="Leave Match"
                  >
                    <Home className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleMute()}
                  className="hud-glass rounded-xl p-2 text-white hover:border-white/35 transition cursor-pointer"
                  aria-label="Mute"
                >
                  {snap.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* Floating center-top combat toast */}
          <div className="flex flex-col items-center pointer-events-none -mt-auto mb-auto pt-3">
            {showToast && snap.eventText && (
              <div
                key={`toast-${snap.eventSeq}`}
                className={`rounded-full border px-4 py-1 text-xs font-bold tracking-[0.14em] shadow-lg backdrop-blur-md uppercase ${toastColor}`}
              >
                {snap.eventText}
              </div>
            )}
          </div>

          {/* Rear Threat Radar for Thief (when looking forward) */}
          {isThiefOnline && !snap.thiefLookBack && (
            <div className="mx-auto mb-2 hud-glass rounded-full px-4 py-1.5 flex items-center gap-3 border-cyan-400/35">
              <span className="text-[10px] font-bold tracking-[0.14em] text-cyan-200 uppercase">
                BEHIND YOU
              </span>
              <div className="relative w-28 h-2.5 rounded-full bg-slate-900 border border-white/15">
                <div
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full border-2 border-white transition-all duration-75 ${
                    snap.boostState === 'active'
                      ? 'bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.9)]'
                      : snap.shieldActive
                      ? 'bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.9)]'
                      : 'bg-cyan-500'
                  }`}
                  style={{ left: `${50 + snap.runnerLaneNorm * 42}%` }}
                />
              </div>
              <span className="font-mono-num text-xs font-bold text-white">
                {snap.distance.toFixed(0)}m
              </span>
            </div>
          )}

          {/* BOTTOM CONTROLS */}
          <div className="flex items-end justify-between gap-4">
            {/* Left Deck */}
            <div className="pointer-events-auto flex items-center gap-2.5">
              {isThiefOnline ? (
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.setTouchAim(true)}
                  onPointerUp={() => engineRef.current?.setTouchAim(false)}
                  onPointerLeave={() => engineRef.current?.setTouchAim(false)}
                  onPointerCancel={() => engineRef.current?.setTouchAim(false)}
                  className={`hud-glass rounded-2xl px-4 py-3.5 flex items-center gap-2.5 transition cursor-pointer active:scale-95 ${
                    snap.thiefLookBack
                      ? 'border-rose-300 bg-rose-500/40 shadow-[0_0_24px_rgba(244,63,94,0.5)]'
                      : 'border-rose-400/40 hover:border-rose-300/80'
                  }`}
                >
                  <Eye className="w-6 h-6 text-rose-200" />
                  <div className="text-left leading-none">
                    <div className="text-xs font-bold tracking-[0.12em] text-rose-100">AIM BACK</div>
                    <div className="text-[9px] text-rose-200/75 mt-1 font-semibold">HOLD [SHIFT / RMB]</div>
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.setTouchShield(true)}
                  onPointerUp={() => engineRef.current?.setTouchShield(false)}
                  onPointerLeave={() => engineRef.current?.setTouchShield(false)}
                  onPointerCancel={() => engineRef.current?.setTouchShield(false)}
                  className={`hud-glass rounded-2xl px-4 py-3.5 flex items-center gap-2.5 transition cursor-pointer active:scale-95 ${
                    snap.shieldActive
                      ? 'border-cyan-300 bg-cyan-500/35 shadow-[0_0_24px_rgba(34,211,238,0.5)]'
                      : 'border-cyan-400/40 hover:border-cyan-300/80'
                  }`}
                >
                  <Shield className={`w-6 h-6 ${snap.shieldActive ? 'text-white fill-cyan-300/40' : 'text-cyan-300'}`} />
                  <div className="text-left leading-none">
                    <div className="text-xs font-bold tracking-[0.12em] text-cyan-100">SHIELD</div>
                    <div className="text-[9px] text-cyan-200/75 mt-1 font-semibold">HOLD [SPACE]</div>
                  </div>
                </button>
              )}

              {/* Touch directional buttons */}
              <div className="flex md:hidden items-center gap-1.5">
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.setTouchMove(-1)}
                  onPointerUp={() => engineRef.current?.setTouchMove(0)}
                  onPointerLeave={() => engineRef.current?.setTouchMove(0)}
                  className="hud-glass rounded-xl p-3 active:bg-white/20"
                  aria-label="Move Left"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.triggerJump()}
                  className="hud-glass rounded-xl p-3 active:bg-white/20"
                  aria-label="Jump"
                >
                  <ArrowUp className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.setTouchMove(1)}
                  onPointerUp={() => engineRef.current?.setTouchMove(0)}
                  onPointerLeave={() => engineRef.current?.setTouchMove(0)}
                  className="hud-glass rounded-xl p-3 active:bg-white/20"
                  aria-label="Move Right"
                >
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Separate Skateboard Button */}
            {!isThiefOnline && (
              <button
                type="button"
                onClick={() => engineRef.current?.activateSkateboard()}
                disabled={
                 snap.rentalTimeRemaining <= 0 ||
                 snap.skateboardActive ||
                  snap.skateboardCooldown > 0
}
                className={`pointer-events-auto absolute right-3 bottom-32 z-30 flex h-[68px] w-[68px] flex-col items-center justify-center rounded-full border-2 transition active:scale-90 ${
                  snap.rentalTimeRemaining > 0 && snap.skateboardCooldown <= 0
                    ? 'border-amber-300 bg-slate-950/90 text-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.4)]'
                    : 'border-slate-500/40 bg-slate-950/70 text-slate-500'
                }`}
              >
                <Footprints className="h-6 w-6" />
                <span className="mt-1 text-[10px] font-extrabold">
  {snap.skateboardActive
    ? `${snap.skateboardTimer.toFixed(0)}s`
    : snap.rentalTimeRemaining <= 0
    ? 'RENT'
    : snap.skateboardCooldown > 0
    ? `WAIT ${Math.ceil(snap.skateboardCooldown)}s`
    : 'SKATE'}
</span>
              </button>
            )}

            {/* Right Action Gauge: Fast Booster (P1) OR Circular Pistol Fire Trigger (P2 Online) */}
            <div className="pointer-events-auto">
              {isThiefOnline ? (
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.triggerThiefShoot()}
                  className={`relative flex flex-col items-center justify-center rounded-full border-4 transition-transform active:scale-90 cursor-pointer ${
                    snap.thiefReloading
                      ? 'bg-slate-900/80 border-rose-500/50'
                      : 'bg-gradient-to-br from-rose-500/90 to-orange-600/90 border-amber-300 shadow-[0_0_28px_rgba(244,63,94,0.55)] hover:scale-105'
                  }`}
                  style={{ width: 112, height: 112 }}
                >
                  <Crosshair className={`w-7 h-7 ${snap.thiefReloading ? 'text-rose-300 animate-spin' : 'text-white'}`} />
                  <span className="mt-1 text-xs font-extrabold tracking-[0.14em] text-white">
                    {snap.thiefReloading ? `${snap.thiefReloadTimer.toFixed(1)}s` : 'FIRE'}
                  </span>
                  <span className="text-[9px] font-bold text-amber-100/90">
                    {snap.thiefReloading ? 'RELOAD' : '[SPACE]'}
                  </span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* ==================== PAUSE MODAL (OFFLINE ONLY) ==================== */}
      {snap.mode === 'paused' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="hud-glass rounded-3xl p-8 max-w-sm w-full text-center">
            <h2 className="text-3xl font-bold italic tracking-wide text-white">PAUSED</h2>
            <p className="mt-1 text-sm text-slate-300">Stage {snap.level} · Gap {snap.distance.toFixed(1)}m</p>
            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="cursor-pointer w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-3 tracking-widest transition"
              >
                RESUME
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startGame(snap.level)}
                className="cursor-pointer w-full rounded-xl border border-white/20 hover:bg-white/10 text-white font-bold py-3 tracking-widest transition"
              >
                RESTART
              </button>
              <button
                type="button"
                onClick={handleGoMainMenu}
                className="cursor-pointer w-full rounded-xl border border-white/10 hover:bg-white/10 text-slate-300 font-bold py-3 tracking-widest transition"
              >
                MAIN MENU
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== VICTORY / GAMEOVER OVERLAY ==================== */}
      {(snap.mode === 'victory' || snap.mode === 'gameover') && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4">
          <div className="premium-card hud-glass rounded-3xl p-7 md:p-8 max-w-md w-full border border-amber-400/30 bg-gradient-to-br from-slate-900/95 via-slate-950/95 to-black shadow-[0_20px_70px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
            <div className="text-center">
              <div
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-bold tracking-[0.18em] ${
                  endIsVictory
                    ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                    : 'bg-rose-500/20 border border-rose-400/50 text-rose-200'
                }`}
              >
                {snap.endReason === 'disconnected' ? (
                  <>
                    <Wifi className="w-3.5 h-3.5" /> CONNECTION LOST
                  </>
                ) : endIsVictory ? (
                  <>
                    <Trophy className="w-3.5 h-3.5" />
                    {snap.playStyle === 'online'
                      ? snap.role === 'thief'
                        ? 'ESCAPE SUCCESSFUL'
                        : 'FRIEND CAUGHT!'
                      : 'THIEF APPREHENDED'}
                  </>
                ) : snap.endReason === 'shot' ? (
                  <>
                    <Crosshair className="w-3.5 h-3.5" /> DOWNED BY GUNFIRE
                  </>
                ) : snap.endReason === 'caught' ? (
                  <>
                    <Shield className="w-3.5 h-3.5" /> CAUGHT BY RUNNER
                  </>
                ) : (
                  <>
                    <ShieldOff className="w-3.5 h-3.5" /> THIEF ESCAPED
                  </>
                )}
              </div>

              <h2 className="mt-3 text-4xl font-bold italic tracking-tight text-white">
                {snap.endReason === 'disconnected'
                  ? 'FRIEND LEFT'
                  : endIsVictory
                  ? 'VICTORY!'
                  : 'DEFEAT'}
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                {snap.endReason === 'disconnected'
                  ? 'Your friend disconnected from the room.'
                  : snap.playStyle === 'online'
                  ? snap.role === 'thief'
                    ? endIsVictory
                      ? snap.endReason === 'shot'
                        ? 'You took down the shield runner!'
                        : 'You outran your friend past 72m!'
                      : 'Your friend caught you with the shield!'
                    : endIsVictory
                    ? 'You caught your friend without firing a single shot!'
                    : snap.endReason === 'shot'
                    ? 'Your friend downed you with gunfire!'
                    : 'Your friend escaped beyond 72m!'
                  : endIsVictory
                  ? `Stage ${snap.level} cleared in ${formatTime(snap.elapsedTime)} without firing a single shot.`
                  : snap.endReason === 'shot'
                  ? 'Raise the kinetic shield [SPACE] when the laser lock warns you.'
                  : 'Weave cleanly and trigger your Fast Booster [SHIFT] to close the gap.'}
              </p>
            </div>

            {/* Telemetry Stats Grid */}
            <div className="mt-6 grid grid-cols-2 gap-3 text-center">
              <div className="premium-card rounded-xl bg-gradient-to-br from-slate-800/80 to-slate-950/90 border border-cyan-400/20 p-3 shadow-[0_5px_18px_rgba(34,211,238,0.08)]">
                <div className="text-[10px] font-bold tracking-[0.14em] text-slate-400 uppercase">Score</div>
                <div className="font-mono-num text-xl font-extrabold text-amber-300">{snap.score}</div>
              </div>
              <div className="premium-card rounded-xl bg-gradient-to-br from-slate-800/80 to-slate-950/90 border border-cyan-400/20 p-3 shadow-[0_5px_18px_rgba(34,211,238,0.08)]">
                <div className="text-[10px] font-bold tracking-[0.14em] text-slate-400 uppercase">Time</div>
                <div className="font-mono-num text-xl font-extrabold text-white">{formatTime(snap.elapsedTime)}</div>
              </div>
              <div className="premium-card rounded-xl bg-gradient-to-br from-slate-800/80 to-slate-950/90 border border-cyan-400/20 p-3 shadow-[0_5px_18px_rgba(34,211,238,0.08)]">
                <div className="text-[10px] font-bold tracking-[0.14em] text-slate-400 uppercase">
                  {isThiefOnline ? 'Shots Fired' : 'Shots Blocked'}
                </div>
                <div className="font-mono-num text-xl font-extrabold text-cyan-300">
                  {isThiefOnline ? snap.thiefShotsFired : snap.shotsBlocked}
                  {!isThiefOnline && snap.perfectBlocks > 0 && (
                    <span className="text-xs text-emerald-300 ml-1">({snap.perfectBlocks}★)</span>
                  )}
                </div>
              </div>
              <div className="premium-card rounded-xl bg-gradient-to-br from-slate-800/80 to-slate-950/90 border border-cyan-400/20 p-3 shadow-[0_5px_18px_rgba(34,211,238,0.08)]">
                <div className="text-[10px] font-bold tracking-[0.14em] text-slate-400 uppercase">Boosts Used</div>
                <div className="font-mono-num text-xl font-extrabold text-amber-200 flex items-center justify-center gap-1">
                  <Zap className="w-4 h-4 text-amber-400" />
                  {snap.boostsUsed}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              {snap.playStyle === 'online' && snap.endReason !== 'disconnected' ? (
                <button
                  type="button"
                  onClick={() => engineRef.current?.requestRematch()}
                  className="cursor-pointer w-full rounded-xl bg-gradient-to-r from-amber-400/90 to-orange-500/90 hover:from-amber-300 hover:to-orange-400 text-slate-950 border border-amber-200/30 font-bold py-3.5 tracking-widest text-sm shadow-lg transition flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  {snap.role === 'runner' ? 'REMATCH NOW' : 'REQUEST REMATCH'}
                </button>
              ) : snap.mode === 'victory' && snap.playStyle === 'offline' ? (
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.startGame(snap.level)}
                    className="cursor-pointer flex-1 rounded-xl border border-cyan-400/30 bg-cyan-400/5 hover:bg-cyan-400/15 text-cyan-100 font-bold py-3.5 tracking-wider text-sm transition flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" /> REPLAY
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.nextLevel()}
                    className="cursor-pointer flex-[1.5] rounded-xl bg-gradient-to-r from-amber-400/90 to-orange-500/90 hover:from-amber-300 hover:to-orange-400 text-slate-950 border border-amber-200/30 font-bold py-3.5 tracking-wider text-sm shadow-lg transition flex items-center justify-center gap-1.5"
                  >
                    NEXT SUSPECT <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : snap.playStyle === 'offline' ? (
                <>
                  {snap.mode === 'gameover' && (
                    <button
                      type="button"
                      disabled={snap.keys < snap.reviveCost}
                      onClick={() => engineRef.current?.reviveWithKey()}
                      className="cursor-pointer w-full rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold py-3.5 tracking-widest text-sm shadow-lg transition"
                    >
                      ✦ REVIVE · {snap.reviveCost} KEYS ({snap.keys} AVAILABLE)
                    </button>
                  )}
                  <button
                  type="button"
                  onClick={() => engineRef.current?.startGame(snap.level)}
                  className="cursor-pointer w-full rounded-xl bg-gradient-to-r from-amber-400/90 to-orange-500/90 hover:from-amber-300 hover:to-orange-400 text-slate-950 border border-amber-200/30 font-bold py-3.5 tracking-widest text-sm shadow-lg transition flex items-center justify-center gap-2"
                >
                    <RotateCcw className="w-4 h-4" /> CHASE AGAIN
                  </button>
                </>
              ) : null}

              <button
                type="button"
                onClick={handleGoMainMenu}
                className="cursor-pointer w-full rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 font-bold py-2.5 tracking-widest text-xs transition flex items-center justify-center gap-1.5"
              >
                <Home className="w-3.5 h-3.5" /> MAIN MENU
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
