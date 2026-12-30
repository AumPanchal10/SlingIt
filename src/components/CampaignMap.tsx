import { Award, CheckCircle2, Crown, Flame, Lock, Mountain, Sparkles, Star, Trees, Snowflake } from 'lucide-react';
import { getBossByTheme } from '../game/bosses';
import { CAMPAIGN_CHAPTERS, getChapterProgress, type CampaignChapter } from '../game/campaign';
import { LEVELS, isLevelUnlocked } from '../game/levels';
import type { BossProgressRecord } from '../game/persistence';
import {
  BIRD_META,
  type DifficultyTier,
  type LevelProgress,
  type LevelRank,
  type ThemeId,
} from '../game/types';
import { BirdPortrait } from './CharacterPortraits';
import { LevelPreviewSvg } from './LevelPreviewSvg';

type ThemeFilter = 'all' | ThemeId;
type DifficultyFilter = 'all' | DifficultyTier;

const CHAPTER_STYLES: Record<
  ThemeId,
  {
    surface: string;
    border: string;
    bar: string;
    accent: string;
    pathStroke: string;
    icon: typeof Trees;
  }
> = {
  meadow: {
    surface: 'from-emerald-950/65 via-slate-900/90 to-slate-950/92',
    border: 'border-emerald-400/25',
    bar: 'from-emerald-400 to-lime-300',
    accent: 'text-emerald-300',
    pathStroke: '#34d399',
    icon: Trees,
  },
  canyon: {
    surface: 'from-amber-950/65 via-slate-900/90 to-slate-950/92',
    border: 'border-amber-400/25',
    bar: 'from-amber-400 to-orange-400',
    accent: 'text-amber-300',
    pathStroke: '#fb923c',
    icon: Mountain,
  },
  alpine: {
    surface: 'from-sky-950/70 via-slate-900/90 to-slate-950/92',
    border: 'border-sky-400/25',
    bar: 'from-sky-400 to-cyan-200',
    accent: 'text-sky-300',
    pathStroke: '#38bdf8',
    icon: Snowflake,
  },
};

const RANK_BADGE_STYLES: Record<LevelRank, string> = {
  S: 'bg-amber-400 text-slate-950 border-amber-200',
  A: 'bg-emerald-400 text-slate-950 border-emerald-200',
  B: 'bg-sky-400 text-slate-950 border-sky-200',
  C: 'bg-slate-700 text-slate-100 border-slate-500',
};

const DIFFICULTY_LABELS: Record<DifficultyTier, string> = {
  easy: 'Easy',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

const DIFFICULTY_TEXT: Record<DifficultyTier, string> = {
  easy: 'text-emerald-300',
  intermediate: 'text-amber-300',
  advanced: 'text-rose-300',
};

interface CampaignMapProps {
  progress: Record<number, LevelProgress>;
  bosses?: Partial<Record<ThemeId, BossProgressRecord>>;
  themeFilter: ThemeFilter;
  difficultyFilter: DifficultyFilter;
  onSelectLevel: (levelId: number) => void;
  onSelectBoss?: (theme: ThemeId) => void;
}

function ChapterPathSvg({
  count,
  stroke,
  completedFlags,
}: {
  count: number;
  stroke: string;
  completedFlags: boolean[];
}) {
  if (count < 2) return null;
  const width = 1000;
  const step = width / count;
  const points = Array.from({ length: count }, (_, i) => ({
    x: step * i + step / 2,
    y: i % 2 === 0 ? 18 : 34,
  }));

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1000 48"
      preserveAspectRatio="none"
      className="pointer-events-none hidden sm:block h-8 w-full -mb-3 opacity-80"
    >
      {points.slice(0, -1).map((pt, i) => {
        const next = points[i + 1];
        const midX = (pt.x + next.x) / 2;
        const active = completedFlags[i];
        return (
          <path
            key={i}
            d={`M ${pt.x} ${pt.y} Q ${midX} ${i % 2 === 0 ? 44 : 6} ${next.x} ${next.y}`}
            fill="none"
            stroke={active ? stroke : '#475569'}
            strokeWidth={active ? 4 : 3}
            strokeDasharray={active ? undefined : '8 7'}
            strokeLinecap="round"
          />
        );
      })}
      {points.map((pt, i) => (
        <circle
          key={`n-${i}`}
          cx={pt.x}
          cy={pt.y}
          r={5}
          fill={completedFlags[i] ? stroke : '#334155'}
          stroke="#0f172a"
          strokeWidth={2}
        />
      ))}
    </svg>
  );
}

function renderChapterSection(
  chapter: CampaignChapter,
  progress: Record<number, LevelProgress>,
  difficultyFilter: DifficultyFilter,
  onSelectLevel: (levelId: number) => void,
  bosses?: Partial<Record<ThemeId, BossProgressRecord>>,
  onSelectBoss?: (theme: ThemeId) => void,
) {
  const chapterLevels = chapter.levelIds
    .map((id) => LEVELS.find((l) => l.id === id))
    .filter((l): l is NonNullable<typeof l> => Boolean(l))
    .filter((l) => difficultyFilter === 'all' || l.difficulty === difficultyFilter);

  if (chapterLevels.length === 0) return null;

  const cp = getChapterProgress(chapter, progress);
  const style = CHAPTER_STYLES[chapter.theme];
  const Icon = style.icon;
  const completedFlags = chapterLevels.map(
    (lvl) => Boolean(progress[lvl.id]?.completed) || (progress[lvl.id]?.stars ?? 0) >= 1,
  );

  return (
    <section
      key={chapter.id}
      aria-label={`Chapter ${chapter.number}: ${chapter.title}`}
      className={`rounded-2xl border bg-gradient-to-br p-3.5 sm:p-4 ${style.surface} ${style.border}`}
    >
      {/* Chapter header */}
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${style.accent}`}>
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>Chapter {chapter.number}</span>
            </span>
            {cp.isComplete ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Complete</span>
              </span>
            ) : !cp.isUnlocked ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400">
                <Lock className="h-3 w-3" />
                <span>Locked</span>
              </span>
            ) : null}
          </div>
          <h3 className="font-display text-lg sm:text-xl font-bold text-white leading-tight">
            {chapter.title}
          </h3>
          <p className="mt-0.5 text-xs text-slate-300">{chapter.subtitle}</p>
        </div>

        <div className="flex flex-col gap-1 sm:min-w-[190px] sm:items-end">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 tabular-nums">
            <span>
              {cp.completedLevels}/{cp.totalLevels} Cleared
            </span>
            <span aria-hidden="true" className="text-white/30">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-300" />
              {cp.starsEarned}/{cp.maxStars}
            </span>
          </div>
          <div className="h-2 w-full max-w-[200px] overflow-hidden rounded-full bg-slate-950/80 border border-white/10">
            <div
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-300 ${style.bar}`}
              style={{ width: `${cp.completionPct}%` }}
            />
          </div>
          <div className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300">
            <Sparkles className={`h-3 w-3 shrink-0 ${style.accent}`} />
            <span>Reward: {chapter.rewardLabel}</span>
          </div>
        </div>
      </div>

      {/* Curved progression path connecting chapter levels */}
      <ChapterPathSvg
        count={chapterLevels.length}
        stroke={style.pathStroke}
        completedFlags={completedFlags}
      />

      {/* Responsive level nodes */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          chapterLevels.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
        } gap-2.5 sm:gap-3`}
      >
        {chapterLevels.map((lvl) => {
          const unlocked = isLevelUnlocked(lvl.id, progress);
          const info = progress[lvl.id];
          const stars = info?.stars ?? 0;
          const bestScore = info?.bestScore ?? 0;
          const challengeClears = info?.challenges
            ? Object.values(info.challenges).filter((c) => c?.completed).length
            : info?.challengeComplete
              ? 1
              : 0;

          return (
            <button
              key={lvl.id}
              type="button"
              disabled={!unlocked}
              onClick={() => onSelectLevel(lvl.id)}
              className={`group flex flex-col overflow-hidden rounded-2xl text-left border transition-all min-h-[44px] ${
                unlocked
                  ? 'bg-slate-900/92 border-white/15 text-white hover:border-amber-300/65 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(15,23,42,0.55)] cursor-pointer'
                  : 'bg-slate-900/55 border-white/8 text-slate-400 cursor-not-allowed'
              }`}
            >
              <div className="relative w-full overflow-hidden border-b border-white/10 bg-slate-800">
                <LevelPreviewSvg
                  level={lvl}
                  locked={!unlocked}
                  className={`h-20 w-full object-cover transition-transform duration-300 ${
                    unlocked ? 'group-hover:scale-105' : ''
                  }`}
                />
                <div className="absolute top-1.5 left-1.5 rounded-md bg-slate-950/85 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums border border-white/15">
                  Lv {lvl.id}
                </div>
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
                  {challengeClears > 0 && unlocked && (
                    <div
                      className="flex items-center gap-0.5 rounded-md bg-rose-950/90 px-1 py-0.5 text-[10px] font-bold text-rose-200 border border-rose-400/45 tabular-nums"
                      title={`${challengeClears} challenge${challengeClears === 1 ? '' : 's'} cleared`}
                    >
                      <Flame className="h-3 w-3 text-rose-300" />
                      <span>{challengeClears}</span>
                    </div>
                  )}
                </div>
                {!unlocked && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 bg-slate-950/55">
                    <Lock className="h-4 w-4 text-slate-200" />
                    <span className="text-[10px] font-semibold text-slate-200">
                      Clear Lv {lvl.id - 1}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between gap-1.5 p-2.5">
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-1 text-[10px] font-semibold">
                    <span className={unlocked ? DIFFICULTY_TEXT[lvl.difficulty] : 'text-slate-500'}>
                      {DIFFICULTY_LABELS[lvl.difficulty]}
                    </span>
                    <span className="truncate text-slate-400">{lvl.mechanicTag}</span>
                  </div>
                  <div
                    className={`mt-0.5 truncate font-display text-sm font-bold ${
                      unlocked ? 'text-white' : 'text-slate-400'
                    }`}
                  >
                    {lvl.name}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3].map((n) => (
                      <Star
                        key={n}
                        className={`h-3.5 w-3.5 ${
                          n <= stars ? 'fill-amber-400 text-amber-300' : 'text-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  {unlocked && bestScore > 0 ? (
                    <span className="text-[11px] font-semibold text-slate-300 tabular-nums">
                      {bestScore.toLocaleString()}
                    </span>
                  ) : unlocked ? (
                    <div className="flex items-center -space-x-1.5">
                      {lvl.birds.slice(0, 4).map((bType, idx) => (
                        <BirdPortrait
                          key={`${lvl.id}-m-${idx}`}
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
      </div>

      {/* Biome Boss Encounter Footer */}
      {onSelectBoss && (() => {
        const boss = getBossByTheme(chapter.theme);
        const rec = bosses?.[chapter.theme];
        const unlocked = cp.isUnlocked;
        return (
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-rose-400/35 bg-gradient-to-r from-rose-950/65 via-slate-950/85 to-slate-900/85 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-400/45 bg-rose-500/20 text-rose-300">
                <Crown className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold text-white truncate">
                    Boss · {boss.name}
                  </span>
                  {rec?.defeated && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Defeated
                    </span>
                  )}
                </div>
                <div className="truncate text-[11px] font-medium text-slate-300">
                  Weak Point: {boss.weakPoint.label} · {boss.attackLabel}
                  {rec?.bestScore ? ` · Best ${rec.bestScore.toLocaleString()}` : ''}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={!unlocked}
              onClick={() => onSelectBoss(chapter.theme)}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors shrink-0 ${
                unlocked
                  ? 'bg-rose-500 text-white hover:bg-rose-400 cursor-pointer shadow'
                  : 'bg-slate-800 text-slate-400 border border-white/10 cursor-not-allowed'
              }`}
            >
              {unlocked ? (
                <>
                  <Crown className="h-3.5 w-3.5" />
                  <span>{rec?.defeated ? 'Rematch Boss' : 'Fight Boss'}</span>
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  <span>Locked</span>
                </>
              )}
            </button>
          </div>
        );
      })()}
    </section>
  );
}

export function CampaignMap({
  progress,
  bosses,
  themeFilter,
  difficultyFilter,
  onSelectLevel,
  onSelectBoss,
}: CampaignMapProps) {
  const chapters = CAMPAIGN_CHAPTERS.filter(
    (ch) => themeFilter === 'all' || ch.theme === themeFilter,
  );
  const rendered = chapters
    .map((ch) =>
      renderChapterSection(ch, progress, difficultyFilter, onSelectLevel, bosses, onSelectBoss),
    )
    .filter(Boolean);

  if (rendered.length === 0) {
    return (
      <div className="py-10 text-center text-sm font-medium text-slate-400">
        No levels match this biome and difficulty filter.
      </div>
    );
  }

  return <div className="flex flex-col gap-4">{rendered}</div>;
}
