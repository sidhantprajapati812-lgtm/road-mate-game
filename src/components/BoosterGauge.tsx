import { Zap, RotateCcw } from 'lucide-react';
import type { BoostState } from '../game/types';

interface BoosterGaugeProps {
  state: BoostState;
  timer: number;
  duration: number;
  recovery: number;
  onActivate: () => void;
}

export function BoosterGauge({ state, timer, duration, recovery, onActivate }: BoosterGaugeProps) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;

  // Radial fill fraction (1.0 = full)
  let progress = 1;
  let strokeColor = '#fbbf24'; // amber ready
  let glowColor = 'rgba(251, 191, 36, 0.45)';

  if (state === 'active') {
    progress = Math.max(0, Math.min(1, timer / duration));
    strokeColor = '#fff29c';
    glowColor = 'rgba(255, 196, 56, 0.85)';
  } else if (state === 'recovering') {
    progress = Math.max(0, Math.min(1, 1 - timer / recovery));
    strokeColor = '#f59e0b';
    glowColor = 'rgba(245, 158, 11, 0.18)';
  }

  const dashOffset = circumference * (1 - progress);
  const ready = state === 'ready';
  const active = state === 'active';

  return (
    <button
      type="button"
      onClick={onActivate}
      className={`group relative flex flex-col items-center justify-center rounded-full transition-transform active:scale-95 ${
        ready ? 'cursor-pointer hover:scale-105' : 'cursor-default'
      }`}
      style={{
        width: 76,
        height: 76,
        filter: ready || active ? `drop-shadow(0 0 18px ${glowColor})` : undefined,
      }}
      title={ready ? 'Fast Booster Ready (Shift / E)' : `Recovering: ${timer.toFixed(1)}s`}
    >
      {/* Translucent backing circle */}
      <div
        className={`absolute inset-1 rounded-full border transition-colors ${
          active
            ? 'bg-amber-500/35 border-amber-200/80'
            : ready
            ? 'bg-slate-950/75 border-amber-400/75'
            : 'bg-slate-950/75 border-white/15'
        }`}
        style={{ backdropFilter: 'blur(12px)' }}
      />

      {/* SVG radial gauge */}
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 88 88" style={{ width: 76, height: 76 }}>
        <circle
          cx="44"
          cy="44"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="6"
        />
        <circle
          cx="44"
          cy="44"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-75 ease-linear"
        />
      </svg>

      {/* Center readout */}
      <div className="relative z-10 flex flex-col items-center leading-none">
        {ready && (
          <>
            <Zap className="w-6 h-6 text-amber-300 fill-amber-300 mb-0.5 animate-pulse" />
            <span className="text-[11px] font-bold tracking-[0.14em] text-amber-200 uppercase">BOOST</span>
            <span className="mt-1 rounded px-1.5 py-0.5 text-[9px] font-bold bg-amber-400/20 text-amber-100 border border-amber-300/30">
              SHIFT
            </span>
          </>
        )}

        {active && (
          <>
            <Zap className="w-5 h-5 text-white fill-amber-200 mb-0.5" />
            <span className="font-mono-num text-lg font-extrabold text-white">
              {timer.toFixed(1)}s
            </span>
            <span className="text-[9px] font-bold tracking-[0.12em] text-amber-200 uppercase">
              SURGE
            </span>
          </>
        )}

        {state === 'recovering' && (
          <>
            <RotateCcw className="w-3.5 h-3.5 text-amber-400/90 mb-0.5" />
            <span className="font-mono-num text-lg font-extrabold text-amber-300">
              {Math.ceil(timer)}s
            </span>
            <span className="text-[8.5px] font-bold tracking-[0.09em] text-slate-300/85 uppercase mt-0.5">
              30s REC
            </span>
          </>
        )}
      </div>
    </button>
  );
}
