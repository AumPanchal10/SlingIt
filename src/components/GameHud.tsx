import {
  Grid2x2,
  Maximize,
  Minimize,
  Play,
  RotateCcw,
  Star,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { BIRD_META, type GameHudSnapshot } from '../game/types';

interface GameHudProps {
  hud: GameHudSnapshot;
  isFullscreen: boolean;
  onRestart: () => void;
  onOpenLevels: () => void;
  onNextLevel: () => void;
  onTriggerAbility: () => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
}

export function GameHud({
  hud,
  isFullscreen,
  onRestart,
  onOpenLevels,
  onNextLevel,
  onTriggerAbility,
  onToggleMute,
  onToggleFullscreen,
}: GameHudProps) {
  const showOverlayModal = hud.phase === 'victory' || hud.phase === 'failed';

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      {/* Subtle golden vignette edge while slow motion triggers */}
      {hud.slowMotion && (
        <div className="pointer-events-none absolute inset-0 border-4 border-amber-300/60 animate-slowmo-edge" />
      )}

      {/* Hand aim cursor indicator (mirrored webcam coordinates) */}
      {hud.handCursor.visible && hud.phase === 'aiming' && (
        <div
          className="pointer-events-none fixed z-30 -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
          style={{
            left: `${hud.handCursor.x * 100}%`,
            top: `${hud.handCursor.y * 100}%`,
          }}
        >
          <div
            className={`flex items-center justify-center rounded-full border-2 ${
              hud.handCursor.pinching
                ? 'h-9 w-9 border-amber-300 bg-amber-300/30 scale-90'
                : 'h-11 w-11 border-white bg-sky-400/20'
            }`}
          >
            <div
              className={`h-2.5 w-2.5 rounded-full ${
                hud.handCursor.pinching ? 'bg-amber-300' : 'bg-white'
              }`}
            />
          </div>
        </div>
      )}

      {/* Floating 3D-projected score popups */}
      {hud.popups.map((p) => (
        <div
          key={p.id}
          className="animate-float-score font-display pointer-events-none fixed z-20 font-bold tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
          style={{
            left: p.x,
            top: p.y,
            color: p.color,
            fontSize: `${Math.round(22 * (p.scale ?? 1))}px`,
          }}
        >
          {p.text}
        </div>
      ))}

      {/* Top HUD Bar */}
      <div className="flex items-start justify-between gap-4 p-4 sm:p-5">
        {/* Top-left: Level · Score · Pigs */}
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-slate-950/76 px-4 py-2.5 text-white shadow-lg border border-white/15">
          <div>
            <div className="font-display text-lg font-bold leading-tight text-amber-300">
              Level {hud.levelId} · {hud.levelName}
            </div>
            <div className="flex items-center gap-3 text-xs font-medium text-slate-200 tabular-nums">
              <span>Score {hud.score.toLocaleString()}</span>
              <span aria-hidden="true" className="text-white/35">
                ·
              </span>
              <span>Best {Math.max(hud.bestScore, hud.score).toLocaleString()}</span>
              <span aria-hidden="true" className="text-white/35">
                ·
              </span>
              <span className="text-emerald-300 font-semibold">
                Pigs {hud.pigsAlive}/{hud.pigsTotal}
              </span>
            </div>
          </div>
        </div>

        {/* Top-right: Restart · Levels · Mute · Fullscreen */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onRestart}
            className="flex items-center gap-1.5 rounded-xl bg-slate-950/76 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            aria-label="Restart level"
            title="Restart (R)"
          >
            <RotateCcw className="h-4 w-4 text-amber-300" />
            <span className="hidden sm:inline">Restart</span>
          </button>

          <button
            type="button"
            onClick={onOpenLevels}
            className="flex items-center gap-1.5 rounded-xl bg-slate-950/76 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            aria-label="Level select"
          >
            <Grid2x2 className="h-4 w-4 text-sky-300" />
            <span className="hidden sm:inline">Levels</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="rounded-xl bg-slate-950/76 p-2.5 text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute (M)"
          >
            {hud.muted ? <VolumeX className="h-4 w-4 text-rose-300" /> : <Volume2 className="h-4 w-4 text-white" />}
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            className="rounded-xl bg-slate-950/76 p-2.5 text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Toggle fullscreen"
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Slow Motion indicator */}
      {hud.slowMotion && (
        <div className="pointer-events-none fixed left-1/2 top-20 -translate-x-1/2 font-display text-lg font-bold tracking-wider text-amber-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
          SLOW MOTION
        </div>
      )}

      {/* Bottom-center: Dynamic Power Gauge + Bird Queue + Mid-air Ability Trigger */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2.5">
        {/* Live Power Meter while stretching the slingshot */}
        {hud.isAiming && (
          <div className="w-64 rounded-2xl bg-slate-950/84 px-4 py-2.5 text-white shadow-xl border border-white/15">
            <div className="mb-1 flex items-center justify-between text-xs font-semibold tabular-nums">
              <span className="text-amber-300">Power {hud.powerPct}%</span>
              <span className="text-slate-300">Angle {hud.pitchDeg}°</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full transition-[width] duration-75"
                style={{
                  width: `${hud.powerPct}%`,
                  background:
                    hud.powerPct > 78
                      ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
                      : hud.powerPct > 45
                        ? 'linear-gradient(90deg, #84cc16, #f59e0b)'
                        : '#38bdf8',
                }}
              />
            </div>
          </div>
        )}

        {/* Airborne Special Ability prompt */}
        {hud.abilityReady && hud.activeBird && (
          <button
            type="button"
            onClick={onTriggerAbility}
            className="pointer-events-auto font-display flex items-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 px-5 py-2 text-sm font-bold text-slate-950 shadow-xl border-b-2 border-orange-700 cursor-pointer whitespace-nowrap"
          >
            <Zap className="h-4 w-4 fill-slate-950" />
            <span>
              Tap / Space: {BIRD_META[hud.activeBird].abilityLabel}
            </span>
          </button>
        )}

        {/* Slim bird queue readout */}
        {!showOverlayModal && hud.phase !== 'intro' && (
          <div className="flex items-center gap-2 rounded-2xl bg-slate-950/72 px-3.5 py-2 border border-white/12 shadow-lg">
            {hud.activeBird && (
              <div className="flex items-center gap-2 pr-2 border-r border-white/15">
                <span
                  className="inline-block h-4 w-4 rounded-full border border-white/70"
                  style={{ backgroundColor: BIRD_META[hud.activeBird].color }}
                />
                <span className="text-xs font-semibold text-white whitespace-nowrap">
                  {BIRD_META[hud.activeBird].name}
                </span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              {hud.birdsRemaining.length > 0 ? (
                hud.birdsRemaining.map((bt, idx) => (
                  <span
                    key={`${bt}-${idx}`}
                    title={BIRD_META[bt].name}
                    className="inline-block h-3.5 w-3.5 rounded-full border border-white/50"
                    style={{ backgroundColor: BIRD_META[bt].color }}
                  />
                ))
              ) : (
                <span className="text-[11px] font-medium text-slate-300">Last bird</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Victory / Failed Modal */}
      {showOverlayModal && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/48 p-4">
          <div className="w-full max-w-md rounded-3xl bg-slate-950/92 p-7 text-center text-white shadow-2xl border border-white/15">
            <h2
              className={`font-display text-4xl font-bold ${
                hud.phase === 'victory' ? 'text-amber-300' : 'text-rose-300'
              }`}
            >
              {hud.phase === 'victory' ? 'Level Cleared!' : 'Out of Birds'}
            </h2>
            <p className="mt-1 text-sm font-medium text-slate-300">
              Level {hud.levelId} · {hud.levelName}
            </p>

            {/* Star celebration row */}
            <div className="my-6 flex items-center justify-center gap-3">
              {[1, 2, 3].map((n) => {
                const earned = hud.phase === 'victory' && n <= hud.starsEarned;
                return (
                  <Star
                    key={n}
                    className={`h-12 w-12 ${
                      earned
                        ? 'fill-amber-400 text-amber-300 animate-star-pop drop-shadow-[0_0_12px_rgba(251,191,36,0.65)]'
                        : 'text-slate-700'
                    }`}
                    style={earned ? { animationDelay: `${(n - 1) * 140}ms` } : undefined}
                  />
                );
              })}
            </div>

            {/* Score summary */}
            <div className="mb-6 flex flex-col gap-1 text-sm tabular-nums">
              <div className="font-display text-3xl font-bold text-white">
                {hud.score.toLocaleString()}
              </div>
              {hud.phase === 'victory' && hud.bonusBirds > 0 && (
                <div className="text-xs font-medium text-emerald-300">
                  Includes +{(hud.bonusBirds * 3500).toLocaleString()} bird bonus ({hud.bonusBirds} left)
                </div>
              )}
              <div className="text-xs text-slate-400">
                Best {Math.max(hud.bestScore, hud.score).toLocaleString()}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onRestart}
                className="flex items-center gap-2 rounded-2xl bg-slate-800 px-5 py-3 text-sm font-semibold text-white border border-white/15 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Replay</span>
              </button>

              {hud.phase === 'victory' && (
                <button
                  type="button"
                  onClick={onNextLevel}
                  className="font-display flex items-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 px-7 py-3 text-base font-bold text-slate-950 border-b-4 border-orange-700 hover:brightness-105 cursor-pointer whitespace-nowrap"
                >
                  <Play className="h-5 w-5 fill-slate-950" />
                  <span>{hud.levelId < 10 ? 'Next Level' : 'Play Again'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenLevels}
                className="flex items-center gap-2 rounded-2xl bg-slate-800 px-5 py-3 text-sm font-semibold text-white border border-white/15 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Grid2x2 className="h-4 w-4 text-sky-300" />
                <span>Levels</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
