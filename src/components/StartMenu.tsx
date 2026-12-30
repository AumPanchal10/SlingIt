import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CalendarDays,
  Camera,
  Check,
  Flame,
  Grid2x2,
  Infinity as InfinityIcon,
  Lock,
  Map as MapIcon,
  Maximize,
  Minimize,
  MousePointerClick,
  Play,
  Settings,
  Star,
  Trophy,
} from 'lucide-react';
import { ACHIEVEMENTS } from '../game/achievements';
import { LEVELS, isLevelUnlocked } from '../game/levels';
import type { BossProgressRecord } from '../game/persistence';
import {
  BIRD_META,
  type DifficultyTier,
  type LevelProgress,
  type LevelRank,
  type ThemeId,
} from '../game/types';
import { CampaignMap } from './CampaignMap';
import { BirdPortrait } from './CharacterPortraits';
import { LevelPreviewSvg } from './LevelPreviewSvg';

type ThemeFilter = 'all' | ThemeId;
type DifficultyFilter = 'all' | DifficultyTier;

const THEME_LABELS: Record<ThemeFilter, string> = {
  all: 'All',
  meadow: 'Meadow',
  canyon: 'Canyon',
  alpine: 'Alpine',
};

const THEME_FILTERS: ThemeFilter[] = ['all', 'meadow', 'canyon', 'alpine'];

const DIFFICULTY_LABELS: Record<DifficultyFilter, string> = {
  all: 'All Tiers',
  easy: 'Easy',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

const DIFFICULTY_FILTERS: DifficultyFilter[] = ['all', 'easy', 'intermediate', 'advanced'];

const DIFFICULTY_TEXT: Record<DifficultyTier, string> = {
  easy: 'text-emerald-300',
  intermediate: 'text-amber-300',
  advanced: 'text-rose-300',
};

const THEME_ACCENT_TEXT: Record<ThemeId, string> = {
  meadow: 'text-emerald-300',
  canyon: 'text-amber-300',
  alpine: 'text-sky-300',
};

const RANK_BADGE_STYLES: Record<LevelRank, string> = {
  S: 'bg-amber-400 text-slate-950 border-amber-200',
  A: 'bg-emerald-400 text-slate-950 border-emerald-200',
  B: 'bg-sky-400 text-slate-950 border-sky-200',
  C: 'bg-slate-700 text-slate-100 border-slate-500',
};

interface StartMenuProps {
  mode: 'menu' | 'level_select';
  progress: Record<number, LevelProgress>;
  isFullscreen: boolean;
  onStart: () => void;
  onSelectLevel: (levelId: number) => void;
  onOpenLevelSelect: () => void;
  onOpenCharacterSelect?: (levelId: number) => void;
  onCustomizeLevel?: (levelId: number) => void;
  onBackToMenu: () => void;
  onToggleFullscreen: () => void;
  onOpenSettings?: () => void;
  onOpenGuide?: () => void;
  onOpenProgress?: () => void;
  unlockedAchievementCount?: number;
  onStartDaily?: () => void;
  onStartWeekly?: () => void;
  onStartEndless?: () => void;
  dailyCompletedToday?: boolean;
  dailyStreak?: number;
  dailyMutatorName?: string;
  weeklyCompleted?: boolean;
  weeklyMutatorName?: string;
  endlessBestWave?: number;
  endlessBestScore?: number;
  bosses?: Partial<Record<ThemeId, BossProgressRecord>>;
  onStartBoss?: (theme: ThemeId) => void;
}

export function StartMenu({
  mode,
  progress,
  isFullscreen,
  onStart,
  onSelectLevel,
  onOpenLevelSelect,
  onOpenCharacterSelect,
  onCustomizeLevel,
  onBackToMenu,
  onToggleFullscreen,
  onOpenSettings,
  onOpenGuide,
  onOpenProgress,
  unlockedAchievementCount = 0,
  onStartDaily,
  onStartWeekly,
  onStartEndless,
  dailyCompletedToday = false,
  dailyStreak = 0,
  dailyMutatorName,
  weeklyCompleted = false,
  weeklyMutatorName,
  endlessBestWave = 0,
  endlessBestScore = 0,
  bosses,
  onStartBoss,
}: StartMenuProps) {
  const [themeFilter, setThemeFilter] = useState<ThemeFilter>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [viewMode, setViewMode] = useState<'map' | 'grid'>('map');

  const {
    totalStars,
    unlockedCount,
    sRankCount,
    bonusCount,
    challengeCount,
    continueLevelId,
    hasProgress,
  } = useMemo(() => {
      let stars = 0;
      let unlocked = 0;
      let sRanks = 0;
      let bonuses = 0;
      let challenges = 0;
      let completedAny = false;
      let nextIncompleteUnlocked: number | null = null;
      let highestUnlocked = 1;

      for (const lvl of LEVELS) {
        const entry = progress[lvl.id];
        stars += entry?.stars ?? 0;
        if (entry?.rank === 'S') sRanks++;
        if (entry?.bonusComplete) bonuses++;
        if (entry?.challengeComplete) challenges++;
        const isOpen = isLevelUnlocked(lvl.id, progress);
        if (isOpen) {
          unlocked++;
          highestUnlocked = lvl.id;
        }
        const isCompleted = Boolean(entry?.completed) || (entry?.stars ?? 0) >= 1;
        if (isCompleted) completedAny = true;
        if (isOpen && !isCompleted && nextIncompleteUnlocked === null) {
          nextIncompleteUnlocked = lvl.id;
        }
      }

      return {
        totalStars: stars,
        unlockedCount: unlocked,
        sRankCount: sRanks,
        bonusCount: bonuses,
        challengeCount: challenges,
        continueLevelId: nextIncompleteUnlocked ?? highestUnlocked,
        hasProgress: completedAny,
      };
    }, [progress]);

  const filteredLevels = useMemo(
    () =>
      LEVELS.filter(
        (l) =>
          (themeFilter === 'all' || l.theme === themeFilter) &&
          (difficultyFilter === 'all' || l.difficulty === difficultyFilter),
      ),
    [themeFilter, difficultyFilter],
  );

  const handlePrimaryPlay = () => {
    if (hasProgress) {
      onSelectLevel(continueLevelId);
    } else {
      onStart();
    }
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 md:p-9">
      {/* Gentle atmospheric scrim so menu stays crisp over the live animated canvas */}
      <div
        className={`pointer-events-none absolute inset-0 transition-colors duration-300 ${
          mode === 'level_select'
            ? 'bg-gradient-to-b from-slate-950/60 via-slate-950/45 to-slate-950/72'
            : 'bg-gradient-to-b from-slate-950/42 via-slate-950/15 to-slate-950/58'
        }`}
      />

      {/* Top navigation row */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        {mode === 'level_select' ? (
          <button
            type="button"
            onClick={onBackToMenu}
            className="pointer-events-auto flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-950/80 px-4 py-2 text-sm font-semibold text-white border border-white/15 hover:bg-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-white drop-shadow-[0_1px_6px_rgba(15,23,42,0.85)] tabular-nums">
            <Star className="h-4 w-4 fill-amber-400 text-amber-300 shrink-0" />
            <span>
              {totalStars} / {LEVELS.length * 3}
            </span>
            <span aria-hidden="true" className="text-white/45">
              ·
            </span>
            <span>{LEVELS.length} Levels</span>
            <span aria-hidden="true" className="hidden sm:inline text-white/45">
              ·
            </span>
            <span className="hidden sm:inline">{unlockedCount} Unlocked</span>
          </div>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {onOpenProgress && (
            <button
              type="button"
              onClick={onOpenProgress}
              className="pointer-events-auto flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl bg-slate-950/80 px-3 sm:px-3.5 py-2 text-sm font-semibold text-white border border-white/15 hover:bg-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
              aria-label="Open campaign progress and achievements"
            >
              <Trophy className="h-4 w-4 text-amber-300" />
              <span className="hidden sm:inline">
                Progress ({unlockedAchievementCount}/{ACHIEVEMENTS.length})
              </span>
            </button>
          )}
          {onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              className="pointer-events-auto flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl bg-slate-950/80 px-3 sm:px-3.5 py-2 text-sm font-semibold text-white border border-white/15 hover:bg-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Open bird ability guide"
            >
              <BookOpen className="h-4 w-4 text-sky-300" />
              <span className="hidden sm:inline">Guide</span>
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="pointer-events-auto flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl bg-slate-950/80 px-3 sm:px-3.5 py-2 text-sm font-semibold text-white border border-white/15 hover:bg-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Open settings"
            >
              <Settings className="h-4 w-4 text-amber-300" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleFullscreen}
            className="pointer-events-auto flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-xl bg-slate-950/80 px-3 sm:px-3.5 py-2 text-sm font-semibold text-white border border-white/15 hover:bg-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            <span className="hidden sm:inline">
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </span>
          </button>
        </div>
      </div>

      {mode === 'menu' ? (
        <div className="pointer-events-auto relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto text-center gap-4 sm:gap-8 py-2 sm:py-4">
          {/* Crafted hero emblem + perched character flock */}
          <div className="flex flex-col items-center">
            <div className="mb-1 sm:mb-2 flex items-end justify-center gap-1 sm:gap-2 drop-shadow-[0_10px_18px_rgba(15,23,42,0.45)]">
              <div
                className="animate-flock-bob -mb-1"
                style={
                  {
                    '--tilt': '-10deg',
                    '--bob-dur': '2.9s',
                    '--bob-delay': '0.2s',
                  } as React.CSSProperties
                }
              >
                <BirdPortrait type="blues" className="h-10 w-10 sm:h-13 sm:w-13" />
              </div>
              <div
                className="animate-flock-bob -mb-0.5"
                style={
                  {
                    '--tilt': '-6deg',
                    '--bob-dur': '2.65s',
                    '--bob-delay': '0.1s',
                  } as React.CSSProperties
                }
              >
                <BirdPortrait type="chuck" className="h-11 w-11 sm:h-14 sm:w-14" />
              </div>
              <div
                className="animate-flock-bob"
                style={
                  {
                    '--tilt': '-2deg',
                    '--bob-dur': '2.5s',
                    '--bob-delay': '0s',
                  } as React.CSSProperties
                }
              >
                <BirdPortrait type="red" className="h-14 w-14 sm:h-20 sm:w-20" />
              </div>
              <div
                className="animate-flock-bob -mb-0.5"
                style={
                  {
                    '--tilt': '5deg',
                    '--bob-dur': '3.1s',
                    '--bob-delay': '0.35s',
                  } as React.CSSProperties
                }
              >
                <BirdPortrait type="bomb" className="h-12 w-12 sm:h-16 sm:w-16" />
              </div>
              <div
                className="animate-flock-bob -mb-1.5"
                style={
                  {
                    '--tilt': '9deg',
                    '--bob-dur': '2.7s',
                    '--bob-delay': '0.15s',
                  } as React.CSSProperties
                }
              >
                <BirdPortrait type="stella" className="h-10 w-10 sm:h-13 sm:w-13" />
              </div>
            </div>

            <div className="relative inline-flex items-start justify-center">
              <h1
                className="font-display text-5xl sm:text-7xl md:text-8xl font-bold tracking-tight text-white leading-none"
                style={{
                  textShadow:
                    '0 8px 28px rgba(15,23,42,0.6), 0 4px 0 rgba(146,64,14,0.95)',
                }}
              >
                Feather<span className="text-amber-300">Fling</span>
              </h1>
              <span
                className="font-display ml-1.5 mt-1 sm:mt-2 text-lg sm:text-2xl font-bold tracking-wide text-sky-200"
                style={{
                  textShadow: '0 3px 10px rgba(15,23,42,0.75)',
                }}
              >
                2D
              </span>
            </div>

            <p className="mt-3 max-w-md sm:max-w-lg text-sm sm:text-lg font-medium text-white/95 drop-shadow-[0_2px_8px_rgba(15,23,42,0.85)] px-2">
              Pull back, launch the flock, and topple timber, glass, and stone fortresses with hand gestures, mouse, or touch.
            </p>
          </div>

          {/* Primary CTAs */}
          <div className="pointer-events-auto flex w-full max-w-sm sm:max-w-none flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-4 px-2">
            <button
              type="button"
              onClick={handlePrimaryPlay}
              className="font-display flex min-h-[56px] items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 px-8 sm:px-10 py-3.5 text-lg sm:text-xl font-bold text-slate-950 shadow-[0_12px_28px_rgba(245,158,11,0.38)] border-b-4 border-orange-700 hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="h-5 w-5 sm:h-6 sm:w-6 fill-slate-950" />
              <span>{hasProgress ? `Continue · Lv ${continueLevelId}` : 'Start Game'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenLevelSelect}
              className="font-display flex min-h-[56px] items-center justify-center gap-2 rounded-2xl bg-slate-950/82 px-7 py-3.5 text-base sm:text-lg font-semibold text-white shadow-xl border border-white/20 hover:bg-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Grid2x2 className="h-5 w-5 text-sky-300" />
              <span>Levels</span>
            </button>

            {onOpenCharacterSelect && (
              <button
                type="button"
                onClick={() => onOpenCharacterSelect(hasProgress ? continueLevelId : 1)}
                className="font-display flex min-h-[56px] items-center justify-center gap-2 rounded-2xl bg-slate-950/82 px-7 py-3.5 text-base sm:text-lg font-semibold text-white shadow-xl border border-white/20 hover:bg-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span className="flex items-center -space-x-2" aria-hidden="true">
                  <BirdPortrait type="red" className="h-6 w-6" />
                  <BirdPortrait type="bomb" className="h-6 w-6" />
                </span>
                <span>Flock</span>
              </button>
            )}
          </div>

          {(onStartDaily || onStartWeekly || onStartEndless) && (
            <div className="pointer-events-auto flex w-full max-w-sm sm:max-w-2xl flex-col sm:flex-row items-stretch justify-center gap-2.5 px-2">
              {onStartDaily && (
                <button
                  type="button"
                  onClick={onStartDaily}
                  className="flex min-h-[48px] flex-1 items-center justify-between gap-3 rounded-2xl bg-slate-950/80 px-4 py-2.5 text-left text-white border border-amber-300/30 hover:border-amber-300/65 hover:bg-slate-900/90 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CalendarDays className="h-5 w-5 shrink-0 text-amber-300" />
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold leading-tight text-amber-200 flex items-center gap-1.5">
                        <span>Daily</span>
                        {dailyCompletedToday && (
                          <Check className="h-3.5 w-3.5 text-emerald-300 shrink-0" aria-label="Completed today" />
                        )}
                      </div>
                      <div className="truncate text-[11px] font-medium text-slate-300 tabular-nums">
                        {dailyMutatorName ? `${dailyMutatorName} · ` : ''}
                        {dailyStreak > 0 ? `${dailyStreak}d streak` : 'New siege today'}
                      </div>
                    </div>
                  </div>
                </button>
              )}

              {onStartWeekly && (
                <button
                  type="button"
                  onClick={onStartWeekly}
                  className="flex min-h-[48px] flex-1 items-center justify-between gap-3 rounded-2xl bg-slate-950/80 px-4 py-2.5 text-left text-white border border-purple-300/35 hover:border-purple-300/70 hover:bg-slate-900/90 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Trophy className="h-5 w-5 shrink-0 text-purple-300" />
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold leading-tight text-purple-200 flex items-center gap-1.5">
                        <span>Weekly</span>
                        {weeklyCompleted && (
                          <Check className="h-3.5 w-3.5 text-emerald-300 shrink-0" aria-label="Completed this week" />
                        )}
                      </div>
                      <div className="truncate text-[11px] font-medium text-slate-300">
                        {weeklyMutatorName ? `${weeklyMutatorName} · High reward` : 'Rotating weekly gauntlet'}
                      </div>
                    </div>
                  </div>
                </button>
              )}

              {onStartEndless && (
                <button
                  type="button"
                  onClick={onStartEndless}
                  className="flex min-h-[48px] flex-1 items-center justify-between gap-3 rounded-2xl bg-slate-950/80 px-4 py-2.5 text-left text-white border border-sky-300/30 hover:border-sky-300/65 hover:bg-slate-900/90 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <InfinityIcon className="h-5 w-5 shrink-0 text-sky-300" />
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold leading-tight text-sky-200">
                        Endless Siege
                      </div>
                      <div className="truncate text-[11px] font-medium text-slate-300 tabular-nums">
                        {endlessBestWave > 0
                          ? `Best Wave ${endlessBestWave} · ${endlessBestScore.toLocaleString()}`
                          : 'Escalating waves & mutators'}
                      </div>
                    </div>
                  </div>
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center py-3 sm:py-4">
          <div className="pointer-events-auto flex max-h-full w-full max-w-5xl flex-col rounded-3xl bg-slate-950/88 p-4 sm:p-6 shadow-2xl border border-white/15 backdrop-blur-md">
            {/* Level select header + interactive theme filter tabs */}
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  {viewMode === 'map' ? 'Campaign Map' : 'Select Level'}
                </h2>
                <span className="text-xs sm:text-sm font-medium text-slate-300 tabular-nums">
                  {totalStars} / {LEVELS.length * 3} Stars
                  {sRankCount > 0 && ` · ${sRankCount} S-Rank`}
                  {bonusCount > 0 && ` · ${bonusCount}/${LEVELS.length} Bonus`}
                  {challengeCount > 0 && ` · ${challengeCount}/${LEVELS.length} Challenge`}
                </span>
              </div>

              <div className="flex flex-col gap-2 sm:items-end">
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <div
                    role="group"
                    aria-label="Campaign layout view"
                    className="flex items-center rounded-xl border border-white/10 bg-slate-900/90 p-0.5 text-xs font-semibold"
                  >
                    <button
                      type="button"
                      onClick={() => setViewMode('map')}
                      aria-pressed={viewMode === 'map'}
                      className={`flex min-h-[36px] sm:min-h-[32px] items-center gap-1 rounded-lg px-2.5 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                        viewMode === 'map'
                          ? 'bg-emerald-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <MapIcon className="h-3.5 w-3.5" />
                      <span>Map</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      aria-pressed={viewMode === 'grid'}
                      className={`flex min-h-[36px] sm:min-h-[32px] items-center gap-1 rounded-lg px-2.5 py-1 transition-colors cursor-pointer whitespace-nowrap ${
                        viewMode === 'grid'
                          ? 'bg-emerald-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Grid2x2 className="h-3.5 w-3.5" />
                      <span>Grid</span>
                    </button>
                  </div>
                </div>
                <div
                  role="tablist"
                  aria-label="Filter levels by biome"
                  className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0"
                >
                  {THEME_FILTERS.map((filter) => {
                    const active = themeFilter === filter;
                    return (
                      <button
                        key={filter}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setThemeFilter(filter)}
                        className={`min-h-[40px] sm:min-h-[34px] rounded-xl px-3 py-1 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-amber-400 text-slate-950 shadow-sm'
                            : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700/80 border border-white/10'
                        }`}
                      >
                        {THEME_LABELS[filter]}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="tablist"
                  aria-label="Filter levels by difficulty"
                  className="flex items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0"
                >
                  {DIFFICULTY_FILTERS.map((filter) => {
                    const active = difficultyFilter === filter;
                    return (
                      <button
                        key={filter}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setDifficultyFilter(filter)}
                        className={`min-h-[32px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-sky-400 text-slate-950 shadow-sm'
                            : 'bg-slate-900/75 text-slate-300 hover:bg-slate-800 border border-white/10'
                        }`}
                      >
                        {DIFFICULTY_LABELS[filter]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Scrollable Campaign Map or Grid */}
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {viewMode === 'map' ? (
                <CampaignMap
                  progress={progress}
                  bosses={bosses}
                  themeFilter={themeFilter}
                  difficultyFilter={difficultyFilter}
                  onSelectLevel={(id) =>
                    onCustomizeLevel ? onCustomizeLevel(id) : onSelectLevel(id)
                  }
                  onSelectBoss={onStartBoss}
                />
              ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {filteredLevels.map((lvl) => {
                  const unlocked = isLevelUnlocked(lvl.id, progress);
                  const info = progress[lvl.id];
                  const stars = info?.stars ?? 0;
                  const bestScore = info?.bestScore ?? 0;

                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() =>
                        onCustomizeLevel ? onCustomizeLevel(lvl.id) : onSelectLevel(lvl.id)
                      }
                      className={`group flex flex-col overflow-hidden rounded-2xl text-left border transition-all ${
                        unlocked
                          ? 'bg-slate-900/92 border-white/15 text-white hover:border-amber-300/60 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(15,23,42,0.55)] cursor-pointer'
                          : 'bg-slate-900/55 border-white/8 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {/* Miniature live-geometry level diorama */}
                      <div className="relative w-full overflow-hidden border-b border-white/10 bg-slate-800">
                        <LevelPreviewSvg
                          level={lvl}
                          locked={!unlocked}
                          className={`h-20 sm:h-24 w-full object-cover transition-transform duration-300 ${
                            unlocked ? 'group-hover:scale-105' : ''
                          }`}
                        />
                        {lvl.isChallenge && unlocked && (
                          <div className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded-md bg-rose-950/90 px-1.5 py-0.5 text-[10px] font-bold text-rose-200 border border-rose-400/40">
                            <Flame className="h-3 w-3 text-rose-300" />
                            <span>
                              {lvl.abilityLimit !== undefined && lvl.birds.length <= 3
                                ? `${lvl.birds.length}B/${lvl.abilityLimit}A`
                                : lvl.abilityLimit !== undefined
                                  ? `${lvl.abilityLimit} Abil`
                                  : `${lvl.birds.length} Birds`}
                            </span>
                          </div>
                        )}
                        <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                          {info?.rank && unlocked && (
                            <span
                              className={`font-display flex h-5 w-5 items-center justify-center rounded-md border text-[10px] font-bold ${RANK_BADGE_STYLES[info.rank]}`}
                              title={`Best rank: ${info.rank}`}
                            >
                              {info.rank}
                            </span>
                          )}
                          {info?.bonusComplete && unlocked && (
                            <div
                              className="flex items-center justify-center rounded-md bg-emerald-950/90 p-0.5 text-emerald-300 border border-emerald-400/40"
                              title="Bonus objective complete"
                            >
                              <Award className="h-3.5 w-3.5" />
                            </div>
                          )}
                          {info?.challengeComplete && unlocked && (
                            <div
                              className="flex items-center justify-center rounded-md bg-rose-950/90 p-0.5 text-rose-300 border border-rose-400/45"
                              title="Challenge variant cleared"
                            >
                              <Flame className="h-3.5 w-3.5" />
                            </div>
                          )}
                        </div>
                        {!unlocked && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-950/50">
                            <Lock className="h-5 w-5 text-slate-200" />
                            <span className="text-[11px] font-semibold text-slate-200">
                              Locked
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Card metadata (unboxed, clean hierarchy) */}
                      <div className="flex flex-1 flex-col justify-between gap-2 p-2.5 sm:p-3">
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] font-semibold">
                            <span className="tabular-nums text-white/90">
                              Lv {lvl.id}
                              <span className="mx-1 text-white/30">·</span>
                              <span className={unlocked ? DIFFICULTY_TEXT[lvl.difficulty] : 'text-slate-500'}>
                                {DIFFICULTY_LABELS[lvl.difficulty]}
                              </span>
                            </span>
                            <span
                              className={
                                unlocked ? THEME_ACCENT_TEXT[lvl.theme] : 'text-slate-500'
                              }
                            >
                              {THEME_LABELS[lvl.theme]}
                            </span>
                          </div>
                          <div
                            className={`mt-0.5 truncate font-display text-sm sm:text-[15px] font-bold ${
                              unlocked ? 'text-white' : 'text-slate-400'
                            }`}
                          >
                            {lvl.name}
                          </div>
                          <div className="mt-0.5 truncate text-[10px] font-medium text-slate-400">
                            {lvl.mechanicTag}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3].map((n) => (
                              <Star
                                key={n}
                                className={`h-3.5 w-3.5 ${
                                  n <= stars
                                    ? 'fill-amber-400 text-amber-300'
                                    : 'text-slate-700'
                                }`}
                              />
                            ))}
                          </div>
                          {unlocked && bestScore > 0 ? (
                            <span className="text-[11px] font-semibold text-slate-300 tabular-nums">
                              {info?.bestDestructionPct !== undefined
                                ? `${info.bestDestructionPct}% · `
                                : ''}
                              {bestScore.toLocaleString()}
                            </span>
                          ) : unlocked ? (
                            <div className="flex items-center -space-x-1.5">
                              {lvl.birds.slice(0, 4).map((bType, idx) => (
                                <BirdPortrait
                                  key={`${lvl.id}-b-${idx}`}
                                  type={bType}
                                  className="h-4.5 w-4.5"
                                  title={BIRD_META[bType].name}
                                />
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                })}
                {filteredLevels.length === 0 && (
                  <div className="col-span-full py-10 text-center text-sm font-medium text-slate-400">
                    No levels match this biome and difficulty filter.
                  </div>
                )}
              </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quiet bottom control strip (desktop & mobile tailored) */}
      <div className="relative z-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[11px] sm:text-sm font-medium text-white/95 drop-shadow-[0_1px_6px_rgba(15,23,42,0.9)]">
        <span className="hidden md:flex items-center gap-1.5">
          <Camera className="h-4 w-4 text-amber-300 shrink-0" />
          <span>Point to aim · Pinch to grab · Pull &amp; release · Open palm resets</span>
        </span>
        <span aria-hidden="true" className="hidden md:inline text-white/40">
          |
        </span>
        <span className="hidden md:flex items-center gap-1.5">
          <MousePointerClick className="h-4 w-4 text-sky-300 shrink-0" />
          <span>Drag with mouse · Click or Space for bird ability</span>
        </span>
        <span className="md:hidden text-center">
          Touch &amp; drag slingshot to aim · Tap mid-air for bird ability
        </span>
      </div>
    </div>
  );
}
