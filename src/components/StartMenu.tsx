import { ArrowLeft, Camera, Grid2x2, Lock, Maximize, Minimize, MousePointerClick, Play, Star } from 'lucide-react';
import { LEVELS, isLevelUnlocked } from '../game/levels';
import type { LevelProgress } from '../game/types';

interface StartMenuProps {
  mode: 'menu' | 'level_select';
  progress: Record<number, LevelProgress>;
  isFullscreen: boolean;
  onStart: () => void;
  onSelectLevel: (levelId: number) => void;
  onOpenLevelSelect: () => void;
  onBackToMenu: () => void;
  onToggleFullscreen: () => void;
}

export function StartMenu({
  mode,
  progress,
  isFullscreen,
  onStart,
  onSelectLevel,
  onOpenLevelSelect,
  onBackToMenu,
  onToggleFullscreen,
}: StartMenuProps) {
  const totalStars = LEVELS.reduce((acc, lvl) => acc + (progress[lvl.id]?.stars ?? 0), 0);

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-6 md:p-10">
      {/* Subtle scrim so title stays razor-legible over sunlit 3D sky & hills */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/38 via-slate-950/12 to-slate-950/52" />

      {/* Top row: subtle fullscreen button only */}
      <div className="relative z-10 flex items-center justify-between">
        {mode === 'level_select' ? (
          <button
            type="button"
            onClick={onBackToMenu}
            className="pointer-events-auto flex items-center gap-2 rounded-xl bg-slate-950/75 px-4 py-2.5 text-sm font-semibold text-white border border-white/15 hover:bg-slate-900 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
        ) : (
          <div className="text-sm font-semibold text-white/95 drop-shadow">
            {totalStars > 0 ? `${totalStars} / ${LEVELS.length * 3} Stars earned` : '10 Destructible 2D Levels'}
          </div>
        )}

        <button
          type="button"
          onClick={onToggleFullscreen}
          className="pointer-events-auto flex items-center gap-2 rounded-xl bg-slate-950/75 px-3.5 py-2.5 text-sm font-semibold text-white border border-white/15 hover:bg-slate-900 transition-colors whitespace-nowrap"
          aria-label="Toggle fullscreen"
        >
          {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          <span className="hidden sm:inline">{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}</span>
        </button>
      </div>

      {mode === 'menu' ? (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center text-center gap-7">
          <div className="max-w-2xl">
            <h1
              className="font-display text-5xl sm:text-7xl font-bold tracking-tight text-white"
              style={{ textShadow: '0 6px 24px rgba(15,23,42,0.55), 0 2px 0 rgba(180,83,9,0.85)' }}
            >
              FeatherFling <span className="text-amber-300">2D</span>
            </h1>
            <p className="mt-3 text-base sm:text-lg font-medium text-white/95 drop-shadow">
              Pinch, pull back, and topple colorful 2D fortresses with your hand gestures or mouse.
            </p>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={onStart}
              className="font-display flex items-center gap-2.5 rounded-2xl bg-gradient-to-b from-amber-300 to-orange-500 px-9 py-4 text-xl font-bold text-slate-950 shadow-xl border-b-4 border-orange-700 hover:brightness-105 active:translate-y-0.5 transition-transform cursor-pointer whitespace-nowrap"
            >
              <Play className="h-6 w-6 fill-slate-950" />
              <span>Start Game</span>
            </button>

            <button
              type="button"
              onClick={onOpenLevelSelect}
              className="font-display flex items-center gap-2 rounded-2xl bg-slate-950/78 px-7 py-4 text-lg font-semibold text-white shadow-lg border border-white/20 hover:bg-slate-900/90 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Grid2x2 className="h-5 w-5 text-sky-300" />
              <span>Levels</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex flex-1 flex-col items-center justify-center py-4">
          <div className="pointer-events-auto w-full max-w-4xl rounded-3xl bg-slate-950/86 p-6 sm:p-8 shadow-2xl border border-white/15">
            <div className="mb-5 flex items-baseline justify-between gap-4">
              <h2 className="font-display text-3xl font-bold text-white">Select Level</h2>
              <span className="text-sm font-medium text-slate-300 tabular-nums">
                {totalStars} / {LEVELS.length * 3} Stars
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {LEVELS.map((lvl) => {
                const unlocked = isLevelUnlocked(lvl.id, progress);
                const info = progress[lvl.id];
                const stars = info?.stars ?? 0;

                return (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => onSelectLevel(lvl.id)}
                    className={`flex flex-col items-start justify-between rounded-2xl p-3.5 text-left transition-transform border ${
                      unlocked
                        ? 'bg-slate-800/85 border-white/15 text-white hover:bg-slate-700/90 hover:-translate-y-0.5 cursor-pointer'
                        : 'bg-slate-900/60 border-white/5 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="font-display text-2xl font-bold tabular-nums">
                        {lvl.id}
                      </span>
                      {!unlocked && <Lock className="h-4 w-4 text-slate-500" />}
                    </div>

                    <div className="mt-1 w-full truncate text-xs font-semibold text-slate-200">
                      {lvl.name}
                    </div>

                    <div className="mt-2 flex items-center gap-0.5">
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={`h-3.5 w-3.5 ${
                            n <= stars
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-600'
                          }`}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Bottom quiet control strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs sm:text-sm font-medium text-white/95 drop-shadow">
        <span className="flex items-center gap-1.5">
          <Camera className="h-4 w-4 text-amber-300" />
          <span>Point to aim · Pinch to grab · Pull & release to launch · Open palm resets</span>
        </span>
        <span aria-hidden="true" className="hidden md:inline text-white/40">
          |
        </span>
        <span className="flex items-center gap-1.5">
          <MousePointerClick className="h-4 w-4 text-sky-300" />
          <span>Mouse drag backup · Click or Space for bird ability</span>
        </span>
      </div>
    </div>
  );
}
