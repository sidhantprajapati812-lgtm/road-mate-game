import { useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Check,
  Shield,
  Crosshair,
  Loader2,
  Users,
  Wifi,
  AlertCircle,
  Zap,
} from 'lucide-react';
import type { NetStatus } from '../game/network';

interface OnlineLobbyProps {
  status: NetStatus;
  roomCode: string;
  detail: string;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onBack: () => void;
  onCancel: () => void;
}

export function OnlineLobby({
  status,
  roomCode,
  detail,
  onCreateRoom,
  onJoinRoom,
  onBack,
  onCancel,
}: OnlineLobbyProps) {
  const [joinInput, setJoinInput] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const isHostWaiting = status === 'creating' || status === 'waiting';
  const isJoining = status === 'joining';
  const isConnected = status === 'connected';

  return (
    <div className="pointer-events-auto hud-glass rounded-3xl p-6 md:p-8 max-w-2xl w-full border border-white/20 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <button
          type="button"
          onClick={isHostWaiting || isJoining ? onCancel : onBack}
          className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 px-3 py-1.5 text-xs font-bold tracking-wider text-slate-200 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          {isHostWaiting || isJoining ? 'CANCEL' : 'BACK'}
        </button>

        <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-950/60 px-3 py-1 text-[11px] font-bold tracking-[0.16em] text-cyan-200">
          <Wifi className="w-3.5 h-3.5" />
          ONLINE P2P ROOM
        </div>
      </div>

      {/* Title */}
      <div className="text-center mb-6">
        <h2 className="text-3xl md:text-4xl font-bold italic tracking-tight text-white">
          PLAY WITH <span className="text-amber-400">FRIEND</span>
        </h2>
        <p className="mt-1 text-sm text-slate-300">
          1v1 Real-Time Chase · Share a 4-digit room code like Ludo King
        </p>
      </div>

      {/* Error Banner */}
      {status === 'error' && detail && (
        <div className="mb-5 flex items-center gap-2.5 rounded-2xl border border-rose-400/50 bg-rose-950/70 px-4 py-3 text-sm text-rose-100">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
          <span>{detail}</span>
        </div>
      )}

      {/* Connected state flash */}
      {isConnected && (
        <div className="py-10 text-center flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center shadow-[0_0_28px_rgba(52,211,153,0.45)]">
            <Users className="w-8 h-8 text-emerald-300" />
          </div>
          <div className="text-2xl font-bold tracking-wider text-emerald-200">FRIEND CONNECTED!</div>
          <div className="text-sm text-slate-300">Launching 3D Chase Arena…</div>
        </div>
      )}

      {/* Host Waiting Room */}
      {isHostWaiting && (
        <div className="rounded-2xl bg-slate-950/65 border border-cyan-400/40 p-6 text-center">
          <div className="inline-flex items-center gap-2 rounded-full bg-cyan-500/20 border border-cyan-300/40 px-3 py-1 text-xs font-bold tracking-wider text-cyan-200 mb-3">
            <Shield className="w-3.5 h-3.5" />
            YOU: PLAYER 1 (MAN + SHIELD + BOOST)
          </div>

          <div className="text-xs font-bold tracking-[0.2em] text-slate-400 uppercase mt-2">
            Room Code
          </div>

          {status === 'creating' ? (
            <div className="flex items-center justify-center gap-2.5 py-5 text-cyan-200">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span className="font-bold tracking-wider">GENERATING CODE…</span>
            </div>
          ) : (
            <>
              <div className="mt-2 flex items-center justify-center gap-3">
                {roomCode.split('').map((digit, idx) => (
                  <div
                    key={idx}
                    className="w-14 h-16 md:w-16 md:h-20 rounded-2xl bg-gradient-to-b from-slate-800 to-slate-950 border-2 border-amber-400/80 shadow-[0_8px_24px_rgba(251,191,36,0.2)] flex items-center justify-center font-mono-num text-3xl md:text-4xl font-extrabold text-amber-300"
                  >
                    {digit}
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleCopy}
                className="cursor-pointer mt-4 inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-4 py-2 text-xs font-bold tracking-wider text-white transition"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-300" />
                    COPIED!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-amber-300" />
                    COPY CODE
                  </>
                )}
              </button>

              <div className="mt-6 flex items-center justify-center gap-2.5 text-sm text-cyan-200/90">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                <span>Waiting for your friend (Player 2 · Thief) to join…</span>
              </div>
            </>
          )}
        </div>
      )}

      {/* Joining Spinner */}
      {isJoining && (
        <div className="rounded-2xl bg-slate-950/65 border border-rose-400/40 p-8 text-center">
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-500/20 border border-rose-300/40 px-3 py-1 text-xs font-bold tracking-wider text-rose-200 mb-4">
            <Crosshair className="w-3.5 h-3.5" />
            YOU: PLAYER 2 (THIEF + GUN)
          </div>
          <div className="flex items-center justify-center gap-3 text-xl font-bold text-white">
            <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
            CONNECTING TO ROOM <span className="font-mono-num text-amber-300">{detail}</span>…
          </div>
        </div>
      )}

      {/* Default Dual Choice: Create Room | Join Room */}
      {!isHostWaiting && !isJoining && !isConnected && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Create Room (Player 1 - Man with Shield) */}
          <div className="rounded-2xl bg-slate-950/60 border border-cyan-400/35 hover:border-cyan-300/70 p-5 flex flex-col justify-between transition">
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="w-11 h-11 rounded-xl bg-cyan-500/20 border border-cyan-300/40 flex items-center justify-center">
                  <Shield className="w-6 h-6 text-cyan-300" />
                </div>
                <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-cyan-200">
                  PLAYER 1 · HOST
                </span>
              </div>
              <h3 className="text-xl font-bold text-white">CREATE ROOM</h3>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                Play as the <strong className="text-cyan-200">Man</strong> with the{' '}
                <strong className="text-cyan-200">Shield</strong> &amp;{' '}
                <strong className="text-amber-300 inline-flex items-center gap-0.5">
                  <Zap className="w-3 h-3" />30s Fast Boost
                </strong>
                . Get a 4-digit code to share.
              </p>
            </div>

            <button
              type="button"
              onClick={onCreateRoom}
              className="cursor-pointer mt-5 w-full rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 py-3 text-sm font-bold tracking-[0.12em] text-slate-950 shadow-lg transition active:scale-[0.98]"
            >
              CREATE ROOM
            </button>
          </div>

          {/* Join Room (Player 2 - Thief with Gun) */}
          <div className="rounded-2xl bg-slate-950/60 border border-rose-400/35 hover:border-rose-300/70 p-5 flex flex-col justify-between transition">
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="w-11 h-11 rounded-xl bg-rose-500/20 border border-rose-300/40 flex items-center justify-center">
                  <Crosshair className="w-6 h-6 text-rose-300" />
                </div>
                <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-rose-200">
                  PLAYER 2 · GUEST
                </span>
              </div>
              <h3 className="text-xl font-bold text-white">JOIN ROOM</h3>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                Play as the <strong className="text-rose-200">Thief</strong> with the{' '}
                <strong className="text-amber-300">Gun</strong>. Enter your friend&apos;s 4-digit room code.
              </p>

              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && joinInput.length === 4) {
                    onJoinRoom(joinInput);
                  }
                }}
                placeholder="0000"
                className="mt-3 w-full rounded-xl bg-slate-900/90 border border-white/20 focus:border-amber-400 focus:outline-none px-4 py-2.5 text-center font-mono-num text-2xl font-extrabold tracking-[0.38em] text-amber-300 placeholder:text-slate-600"
              />
            </div>

            <button
              type="button"
              disabled={joinInput.length !== 4}
              onClick={() => onJoinRoom(joinInput)}
              className={`mt-3 w-full rounded-xl py-3 text-sm font-bold tracking-[0.12em] shadow-lg transition ${
                joinInput.length === 4
                  ? 'cursor-pointer bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-400 hover:to-rose-400 text-slate-950 active:scale-[0.98]'
                  : 'cursor-not-allowed bg-slate-800/80 text-slate-500 border border-white/10'
              }`}
            >
              JOIN ROOM
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
