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
import { LEVELS } from '../game/levels';
import { BIRD_META, type BirdType, type GameHudSnapshot } from '../game/types';
import { BirdPortrait, PigPortrait } from './CharacterPortraits';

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

const CONFETTI_PIECES = [
  { left: 4, color: '#facc15', dur: 2.4, delay: 0.04 },
  { left: 9, color: '#38bdf8', dur: 2.7, delay: 0.18 },
  { left: 14, color: '#4ade80', dur: 2.2, delay: 0.09 },
  { left: 19, color: '#fb7185', dur: 2.5, delay: 0.31 },
  { left: 24, color: '#fb923c', dur: 2.3, delay: 0.14 },
  { left: 30, color: '#a78bfa', dur: 2.8, delay: 0.25 },
  { left: 36, color: '#facc15', dur: 2.1, delay: 0.07 },
  { left: 42, color: '#38bdf8', dur: 2.5, delay: 0.22 },
  { left: 48, color: '#4ade80', dur: 2.6, delay: 0.11 },
  { left: 53, color: '#fb7185', dur: 2.3, delay: 0.34 },
  { left: 58, color: '#fb923c', dur: 2.4, delay: 0.17 },
  { left: 64, color: '#facc15', dur: 2.1, delay: 0.03 },
  { left: 70, color: '#a78bfa', dur: 2.6, delay: 0.27 },
  { left: 75, color: '#38bdf8', dur: 2.3, delay: 0.15 },
  { left: 81, color: '#4ade80', dur: 2.5, delay: 0.29 },
  { left: 86, color: '#fb7185', dur: 2.2, delay: 0.08 },
  { left: 91, color: '#facc15', dur: 2.4, delay: 0.21 },
  { left: 96, color: '#fb923c', dur: 2.6, delay: 0.12 },
];

const ABILITY_BUTTON_STYLES: Record<BirdType, string> = {
  ruby: 'from-rose-400 to-red-600 text-white border-red-800',
  zephyr: 'from-sky-300 to-sky-500 text-slate-950 border-sky-700',
  boomer: 'from-orange-400 to-rose-600 text-white border-rose-800',
  boulder: 'from-amber-300 to-amber-500 text-slate-950 border-amber-700',
};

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
  const currentLevel = LEVELS.find((l) => l.id === hud.levelId);
  const firstStarTarget = currentLevel?.starThresholds[0] ?? 0;
  const bonusScore = hud.phase === 'victory' ? hud.bonusBirds * 3500 : 0;
  const fortScore = Math.max(0, hud.score - bonusScore);
  const bestDisplayed = Math.max(hud.bestScore, hud.score);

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
          <div className="relative flex items-center justify-center">
            <div
              className={`flex items-center justify-center rounded-full border-2 transition-all duration-75 ${
                hud.handCursor.pinching
                  ? 'h-10 w-10 border-amber-300 bg-amber-300/30 scale-90 shadow-[0_0_16px_rgba(252,211,77,0.55)]'
                  : 'h-12 w-12 border-white bg-sky-400/20 shadow-[0_0_12px_rgba(56,189,248,0.4)]'
              }`}
            >
              <div
                className={`h-2.5 w-2.5 rounded-full ${
                  hud.handCursor.pinching ? 'bg-amber-300' : 'bg-white'
                }`}
              />
            </div>
            {hud.aimSource === 'hand' && hud.isAiming && (
              <span className="absolute -top-7 rounded-md bg-slate-950/88 px-1.5 py-0.5 text-[11px] font-bold text-amber-300 tabular-nums border border-amber-300/40 whitespace-nowrap">
                {hud.powerPct}% · {hud.pitchDeg}°
              </span>
            )}
          </div>
        </div>
      )}

      {/* Floating world-projected score popups */}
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

      {/* Top HUD Bar — compact on mobile to stay well within 15% viewport height */}
      <div className="flex items-start justify-between gap-2 sm:gap-4 p-2.5 sm:p-5">
        {/* Top-left: Stage · Score · Pigs */}
        <div className="min-w-0 rounded-2xl bg-slate-950/80 px-3 py-1.5 sm:px-4 sm:py-2.5 text-white shadow-lg border border-white/15 backdrop-blur-sm">
          <div className="truncate font-display text-sm sm:text-lg font-bold leading-tight text-amber-300">
            <span className="tabular-nums">Lv {hud.levelId}</span>
            <span aria-hidden="true" className="mx-1.5 text-amber-300/45">
              ·
            </span>
            <span>{hud.levelName}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] sm:text-xs font-semibold text-slate-200 tabular-nums">
            <span>
              <span className="text-slate-400 font-medium mr-1">Score</span>
              {hud.score.toLocaleString()}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-white/30">
              ·
            </span>
            <span className="hidden sm:inline">
              <span className="text-slate-400 font-medium mr-1">Best</span>
              {bestDisplayed.toLocaleString()}
            </span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <PigPortrait type="scout" className="h-4 w-4 sm:h-4.5 sm:w-4.5 shrink-0" />
              <span>
                {hud.pigsAlive}/{hud.pigsTotal}
              </span>
            </span>
          </div>
        </div>

        {/* Top-right: Restart · Levels · Mute · Fullscreen (>= 44px touch targets on mobile) */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onRestart}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-950/80 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            aria-label="Restart level"
            title="Restart (R)"
          >
            <RotateCcw className="h-4 w-4 text-amber-300" />
            <span className="hidden sm:inline">Restart</span>
          </button>

          <button
            type="button"
            onClick={onOpenLevels}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-950/80 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            aria-label="Level select"
          >
            <Grid2x2 className="h-4 w-4 text-sky-300" />
            <span className="hidden sm:inline">Levels</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-950/80 text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute (M)"
          >
            {hud.muted ? (
              <VolumeX className="h-4 w-4 text-rose-300" />
            ) : (
              <Volume2 className="h-4 w-4 text-white" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleFullscreen}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-950/80 text-white shadow-lg border border-white/15 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Slow Motion indicator */}
      {hud.slowMotion && (
        <div className="pointer-events-none fixed left-1/2 top-20 -translate-x-1/2 font-display text-lg font-bold tracking-wider text-amber-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] whitespace-nowrap">
          SLOW MOTION
        </div>
      )}

      {/* Bottom-center: Toast + Power Gauge + Ability CTA + Flock Dock */}
      <div className="pointer-events-none fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:bottom-4 left-1/2 -translate-x-1/2 flex max-w-[calc(100vw-1.5rem)] flex-col items-center gap-2 sm:gap-2.5">
        {hud.progressHint && !showOverlayModal && (
          <div
            key={hud.progressHint}
            className="animate-hint-toast rounded-xl bg-slate-950/88 px-3.5 py-1.5 text-xs font-semibold text-sky-200 shadow-lg border border-sky-300/30 whitespace-nowrap"
          >
            {hud.progressHint}
          </div>
        )}

        {/* Live Power Meter while stretching the slingshot */}
        {hud.isAiming && (
          <div className="w-60 sm:w-64 rounded-2xl bg-slate-950/86 px-4 py-2.5 text-white shadow-xl border border-white/15 backdrop-blur-sm">
            <div className="mb-1 flex items-center justify-between text-xs font-semibold tabular-nums">
              <span className="text-amber-300">
                {hud.aimSource === 'hand' ? 'Hand Power' : 'Power'} {hud.powerPct}%
              </span>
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

        {/* Airborne Special Ability CTA styled to active bird */}
        {hud.abilityReady && hud.activeBird && (
          <button
            type="button"
            onClick={onTriggerAbility}
            className={`pointer-events-auto font-display flex min-h-[48px] items-center gap-2 rounded-2xl bg-gradient-to-b px-5 py-2.5 text-sm sm:text-base font-bold shadow-xl border-b-4 hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer whitespace-nowrap ${ABILITY_BUTTON_STYLES[hud.activeBird]}`}
          >
            <Zap className="h-4 w-4 shrink-0 fill-current" />
            <span>
              <span className="hidden sm:inline">Tap / Space: </span>
              {BIRD_META[hud.activeBird].abilityLabel}
            </span>
          </button>
        )}

        {/* Flock dock with character portraits */}
        {!showOverlayModal && hud.phase !== 'intro' && (
          <div className="flex items-center gap-2.5 rounded-2xl bg-slate-950/78 px-3 py-1.5 sm:px-4 sm:py-2 border border-white/15 shadow-lg backdrop-blur-sm">
            {hud.activeBird && (
              <div className="flex items-center gap-2 pr-2.5 border-r border-white/15">
                <BirdPortrait
                  type={hud.activeBird}
                  className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 drop-shadow"
                  title={BIRD_META[hud.activeBird].name}
                />
                <div className="flex flex-col leading-tight">
                  <span className="font-display text-xs sm:text-sm font-bold text-white whitespace-nowrap">
                    {BIRD_META[hud.activeBird].name}
                  </span>
                  <span className="hidden sm:inline text-[11px] font-medium text-slate-300 whitespace-nowrap">
                    {BIRD_META[hud.activeBird].abilityLabel}
                  </span>
                </div>
              </div>
            )}
            <div className="flex items-center gap-1 sm:gap-1.5">
              {hud.birdsRemaining.length > 0 ? (
                hud.birdsRemaining.map((bt, idx) => (
                  <BirdPortrait
                    key={`${bt}-${idx}`}
                    type={bt}
                    className="h-6 w-6 sm:h-7 sm:w-7 opacity-90 drop-shadow-sm"
                    title={BIRD_META[bt].name}
                  />
                ))
              ) : (
                <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
                  Last bird
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Full-screen Victory Celebration / Failure Overlay */}
      {showOverlayModal && (
        <div
          className={`pointer-events-auto animate-backdrop-in fixed inset-0 z-30 flex items-center justify-center overflow-hidden p-4 pb-[max(1rem,env(safe-area-inset-bottom))] ${
            hud.phase === 'victory' ? 'bg-slate-950/64 backdrop-blur-xs' : 'bg-rose-950/62 backdrop-blur-xs'
          }`}
        >
          {/* Warm radial spotlight behind victory card */}
          {hud.phase === 'victory' && (
            <div
              className="pointer-events-none absolute inset-0 animate-spotlight-glow"
              style={{
                background:
                  hud.starsEarned >= 1
                    ? 'radial-gradient(circle at 50% 44%, rgba(251,191,36,0.28) 0%, rgba(245,158,11,0.08) 32%, transparent 62%)'
                    : 'radial-gradient(circle at 50% 44%, rgba(56,189,248,0.18) 0%, transparent 56%)',
              }}
            />
          )}

          {/* Subtle crimson vignette on failure */}
          {hud.phase === 'failed' && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(circle at 50% 46%, rgba(244,63,94,0.16) 0%, rgba(15,23,42,0.28) 58%, rgba(15,23,42,0.52) 100%)',
              }}
            />
          )}

          {/* Celebratory confetti burst on victory with >= 1 star */}
          {hud.phase === 'victory' && hud.starsEarned >= 1 && (
            <div className="pointer-events-none fixed inset-0 overflow-hidden">
              {CONFETTI_PIECES.map((c, idx) => (
                <span
                  key={idx}
                  className="animate-confetti absolute top-0 h-3.5 w-2 rounded-[2px]"
                  style={{
                    left: `${c.left}%`,
                    backgroundColor: c.color,
                    ['--dur' as string]: `${c.dur}s`,
                    ['--delay' as string]: `${c.delay}s`,
                  }}
                />
              ))}
            </div>
          )}

          <div
            className={`animate-modal-in relative w-full max-w-md rounded-3xl bg-slate-950/92 p-6 sm:p-8 text-center text-white shadow-2xl border ${
              hud.phase === 'victory' ? 'border-amber-300/40' : 'border-rose-400/35'
            }`}
          >
            <div className="text-xs font-semibold tracking-wide text-slate-300 tabular-nums">
              Level {hud.levelId} · {hud.levelName}
            </div>

            <h2
              className={`mt-1 font-display text-3xl sm:text-4xl font-bold ${
                hud.phase === 'victory'
                  ? 'text-amber-300'
                  : 'text-rose-300 animate-fail-shake'
              }`}
            >
              {hud.phase === 'victory' ? 'Level Cleared!' : 'Out of Birds'}
            </h2>

            {hud.phase === 'victory' && hud.isNewBest && (
              <div className="mt-1 text-xs font-bold tracking-wide text-emerald-300">
                New Best Score!
              </div>
            )}

            {/* Star celebration row (Victory) or surviving pigs row (Failed) */}
            {hud.phase === 'victory' ? (
              <div className="my-5 sm:my-6 flex items-center justify-center gap-3 sm:gap-4">
                {[1, 2, 3].map((n) => {
                  const earned = n <= hud.starsEarned;
                  return (
                    <Star
                      key={n}
                      className={`${
                        n === 2 ? 'h-14 w-14 sm:h-16 sm:w-16 -mt-3' : 'h-11 w-11 sm:h-13 sm:w-13'
                      } ${
                        earned
                          ? 'fill-amber-400 text-amber-300 animate-star-pop drop-shadow-[0_0_16px_rgba(251,191,36,0.72)]'
                          : 'text-slate-700'
                      }`}
                      style={earned ? { animationDelay: `${(n - 1) * 140}ms` } : undefined}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="my-5 flex flex-col items-center gap-2">
                <div className="flex items-center justify-center gap-2">
                  {Array.from({ length: Math.min(hud.pigsAlive, 5) }).map((_, i) => (
                    <PigPortrait key={i} type="scout" className="h-9 w-9 sm:h-10 sm:w-10" />
                  ))}
                </div>
                <p className="text-sm font-medium text-slate-300 tabular-nums">
                  {hud.pigsAlive} {hud.pigsAlive === 1 ? 'pig' : 'pigs'} left standing
                </p>
              </div>
            )}

            {hud.phase === 'victory' && hud.starsEarned === 0 && (
              <p className="-mt-2 mb-4 text-xs font-medium text-slate-300 tabular-nums">
                Next level unlocked! Reach {firstStarTarget.toLocaleString()} points to earn your first star.
              </p>
            )}

            {/* Score breakdown (clean unboxed rows) */}
            <div className="mb-6 border-y border-white/10 py-3.5 text-sm tabular-nums">
              {hud.phase === 'victory' ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-slate-300">
                    <span>Fort Score</span>
                    <span className="font-semibold text-white">
                      {fortScore.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="flex items-center gap-2">
                      <span>Bird Bonus</span>
                      {hud.bonusBirds > 0 && (
                        <span className="inline-flex items-center -space-x-1">
                          {Array.from({ length: Math.min(hud.bonusBirds, 4) }).map((_, idx) => (
                            <BirdPortrait
                              key={idx}
                              type={hud.birdsRemaining[idx] ?? hud.activeBird ?? 'ruby'}
                              className="h-4.5 w-4.5"
                            />
                          ))}
                        </span>
                      )}
                    </span>
                    <span className="font-semibold text-emerald-300">
                      +{bonusScore.toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between border-t border-white/10 pt-2">
                    <span className="text-xs font-semibold text-slate-300">
                      Total Score
                    </span>
                    <span className="font-display text-3xl font-bold text-white">
                      {hud.score.toLocaleString()}
                    </span>
                  </div>
                  <div className="text-right text-xs text-slate-400">
                    Best {bestDisplayed.toLocaleString()}
                  </div>
                </div>
              ) : (
                <div className="flex items-baseline justify-between px-1">
                  <div className="text-left">
                    <div className="text-[11px] font-medium text-slate-400">Score</div>
                    <div className="font-display text-2xl font-bold text-white">
                      {hud.score.toLocaleString()}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] font-medium text-slate-400">Best</div>
                    <div className="font-display text-2xl font-bold text-slate-200">
                      {bestDisplayed.toLocaleString()}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Responsive action buttons: stacked full-width on phone, horizontal row on sm+ */}
            <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-3">
              {hud.phase === 'victory' ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenLevels}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white border border-white/15 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Grid2x2 className="h-4 w-4 text-sky-300" />
                    <span>Levels</span>
                  </button>

                  <button
                    type="button"
                    onClick={onRestart}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white border border-white/15 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Replay</span>
                  </button>

                  <button
                    type="button"
                    onClick={onNextLevel}
                    className="font-display flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 px-7 py-2.5 text-base font-bold text-slate-950 border-b-4 border-orange-700 hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Play className="h-5 w-5 fill-slate-950" />
                    <span>{hud.levelId < 10 ? 'Next Level' : 'Play Again'}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onOpenLevels}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white border border-white/15 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Grid2x2 className="h-4 w-4 text-sky-300" />
                    <span>Levels</span>
                  </button>

                  <button
                    type="button"
                    onClick={onRestart}
                    className="font-display flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 px-7 py-2.5 text-base font-bold text-slate-950 border-b-4 border-orange-700 hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="h-5 w-5" />
                    <span>Retry Level</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
