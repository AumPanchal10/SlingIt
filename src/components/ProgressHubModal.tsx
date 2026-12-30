import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Crown,
  Flame,
  Hammer,
  Lock,
  Mountain,
  Rocket,
  Sparkles,
  Star,
  Target,
  Trees,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { ACHIEVEMENTS, evaluateAchievements, type AchievementIconKey } from '../game/achievements';
import { getCampaignSummary } from '../game/campaign';
import { COSMETIC_REWARDS, getBirdMasterySnapshot } from '../game/mastery';
import type { SaveDataV2 } from '../game/persistence';
import { BIRD_META, BIRD_TYPES, type CosmeticId } from '../game/types';
import { BirdPortrait } from './CharacterPortraits';

export type ProgressHubTab = 'mastery' | 'achievements' | 'rewards';

const ACHIEVEMENT_ICONS: Record<AchievementIconKey, typeof Trophy> = {
  rocket: Rocket,
  target: Target,
  hammer: Hammer,
  flame: Flame,
  star: Star,
  zap: Zap,
  trophy: Trophy,
  clock: Clock,
  award: Award,
  trees: Trees,
  mountain: Mountain,
  crown: Crown,
};

interface ProgressHubModalProps {
  saveData: SaveDataV2;
  initialTab?: ProgressHubTab;
  onSelectCosmetic: (id: CosmeticId) => void;
  onClose: () => void;
}

export function ProgressHubModal({
  saveData,
  initialTab = 'mastery',
  onSelectCosmetic,
  onClose,
}: ProgressHubModalProps) {
  const [tab, setTab] = useState<ProgressHubTab>(initialTab);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  // Capture opener, move focus inside dialog, trap Tab focus, handle Escape, and restore focus
  useEffect(() => {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      openerRef.current?.focus();
    };
  }, [onClose]);

  const campaignSummary = useMemo(() => getCampaignSummary(saveData.levels), [saveData.levels]);
  const evaluatedAchievements = useMemo(
    () =>
      evaluateAchievements({
        levels: saveData.levels,
        stats: saveData.stats,
        existingUnlocked: saveData.achievements,
      }).items,
    [saveData.levels, saveData.stats, saveData.achievements],
  );
  const unlockedAchievementCount = evaluatedAchievements.filter((a) => a.unlocked).length;
  const totalAchievements = ACHIEVEMENTS.length;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-3 sm:p-5 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-950/95 text-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 p-4 sm:p-5">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-2xl sm:text-3xl font-bold text-amber-300">
              Campaign Progress
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm font-medium text-slate-300 tabular-nums">
              {campaignSummary.completedLevels}/{campaignSummary.totalLevels} Levels ·{' '}
              {campaignSummary.completedChapters}/{campaignSummary.totalChapters} Chapters ·{' '}
              {campaignSummary.totalStars}/{campaignSummary.maxStars} Stars ·{' '}
              {unlockedAchievementCount}/{totalAchievements} Achievements
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close progress hub"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation tabs */}
        <div
          role="tablist"
          aria-label="Progress sections"
          className="flex items-center gap-2 border-b border-white/10 px-4 py-2.5 sm:px-5 overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mastery'}
            onClick={() => setTab('mastery')}
            className={`flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tab === 'mastery'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-900 text-slate-200 border border-white/10 hover:bg-slate-800'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>Mastery ({BIRD_TYPES.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'achievements'}
            onClick={() => setTab('achievements')}
            className={`flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tab === 'achievements'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-900 text-slate-200 border border-white/10 hover:bg-slate-800'
            }`}
          >
            <Trophy className="h-4 w-4" />
            <span>
              Achievements ({unlockedAchievementCount}/{totalAchievements})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'rewards'}
            onClick={() => setTab('rewards')}
            className={`flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tab === 'rewards'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-900 text-slate-200 border border-white/10 hover:bg-slate-800'
            }`}
          >
            <Crown className="h-4 w-4" />
            <span>
              Rewards ({saveData.unlockedCosmetics.length}/{COSMETIC_REWARDS.length})
            </span>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'mastery' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {BIRD_TYPES.map((bird) => {
                const meta = BIRD_META[bird];
                const stats = saveData.mastery[bird] ?? {
                  launches: 0,
                  abilitiesUsed: 0,
                  blocksDestroyed: 0,
                  pigsEliminated: 0,
                  bestScoreContribution: 0,
                };
                const snap = getBirdMasterySnapshot(stats);

                return (
                  <div
                    key={bird}
                    className="flex flex-col gap-2.5 rounded-2xl border border-white/12 bg-slate-900/85 p-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <BirdPortrait type={bird} className="h-11 w-11 shrink-0 drop-shadow" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-display text-base font-bold text-white truncate">
                            {meta.name}
                          </span>
                          <span className="text-xs font-bold text-amber-300 whitespace-nowrap">
                            {snap.tier.title}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] font-medium text-slate-400 tabular-nums">
                          <span>{snap.points} pts</span>
                          <span>
                            {snap.nextTier
                              ? `Next: ${snap.nextTier.title} (${snap.nextTier.minPoints})`
                              : 'Max Tier Reached'}
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-sky-400 transition-all duration-300"
                            style={{ width: `${snap.progressPct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-5 gap-1 border-t border-white/10 pt-2 text-center text-[10px] tabular-nums">
                      <div>
                        <div className="text-slate-400">Shots</div>
                        <div className="font-bold text-white">{stats.launches}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Abil.</div>
                        <div className="font-bold text-sky-300">{stats.abilitiesUsed}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Blocks</div>
                        <div className="font-bold text-amber-300">{stats.blocksDestroyed}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Pigs</div>
                        <div className="font-bold text-emerald-300">{stats.pigsEliminated}</div>
                      </div>
                      <div>
                        <div className="text-slate-400">Best</div>
                        <div className="font-bold text-white">
                          {stats.bestScoreContribution.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'achievements' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {evaluatedAchievements.map((item) => {
                const Icon = ACHIEVEMENT_ICONS[item.def.icon];
                const pct = Math.min(100, Math.round((item.progress / Math.max(1, item.target)) * 100));

                return (
                  <div
                    key={item.def.id}
                    className={`flex gap-3 rounded-2xl border p-3.5 transition-colors ${
                      item.unlocked
                        ? 'border-amber-300/45 bg-gradient-to-br from-amber-950/35 to-slate-900/90'
                        : 'border-white/10 bg-slate-900/75'
                    }`}
                  >
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                        item.unlocked
                          ? 'border-amber-300/60 bg-amber-400/20 text-amber-300'
                          : 'border-white/10 bg-slate-950 text-slate-500'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold text-white truncate">
                          {item.def.name}
                        </span>
                        {item.unlocked ? (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-300 whitespace-nowrap">
                            <Check className="h-3.5 w-3.5" />
                            <span>Unlocked</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-400 tabular-nums whitespace-nowrap">
                            {item.progress}/{item.target}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-300">{item.def.description}</p>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            item.unlocked
                              ? 'bg-emerald-400'
                              : 'bg-gradient-to-r from-sky-400 to-amber-300'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-1.5 text-[11px] font-medium text-slate-400">
                        Reward: <span className="text-amber-200">{item.def.rewardLabel}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'rewards' && (
            <div className="flex flex-col gap-3">
              <p className="text-xs font-medium text-slate-300">
                Cosmetic flight trails are purely visual rewards earned through gameplay mastery. Bird power and physics balance never change.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {COSMETIC_REWARDS.map((cos) => {
                  const unlocked = saveData.unlockedCosmetics.includes(cos.id);
                  const equipped = saveData.selectedCosmetic === cos.id;

                  return (
                    <div
                      key={cos.id}
                      className={`flex flex-col justify-between gap-3 rounded-2xl border p-3.5 ${
                        equipped
                          ? 'border-amber-300/75 bg-slate-900'
                          : unlocked
                            ? 'border-white/15 bg-slate-900/85'
                            : 'border-white/8 bg-slate-900/55'
                      }`}
                    >
                      <div>
                        <div
                          className="mb-3 flex h-14 w-full items-center justify-center rounded-xl border border-white/10"
                          style={{
                            background: `linear-gradient(120deg, ${cos.accentColor}33 0%, ${cos.secondaryColor}22 100%)`,
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: cos.secondaryColor }}
                            />
                            <span
                              className="h-3.5 w-3.5 rounded-full"
                              style={{ backgroundColor: cos.accentColor }}
                            />
                            <span
                              className="h-4.5 w-4.5 rounded-full shadow"
                              style={{ backgroundColor: cos.accentColor }}
                            />
                          </div>
                        </div>
                        <div className="font-display text-base font-bold text-white">{cos.name}</div>
                        <p className="mt-0.5 text-xs text-slate-300">{cos.description}</p>
                        <div className="mt-1.5 text-[11px] font-medium text-slate-400">
                          {unlocked ? 'Earned' : cos.unlockRequirement}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!unlocked || equipped}
                        onClick={() => onSelectCosmetic(cos.id)}
                        className={`flex min-h-[44px] sm:min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                          equipped
                            ? 'bg-amber-400/20 text-amber-200 border border-amber-300/40 cursor-default'
                            : unlocked
                              ? 'bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer'
                              : 'bg-slate-800 text-slate-400 border border-white/10 cursor-not-allowed'
                        }`}
                      >
                        {equipped ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Equipped</span>
                          </>
                        ) : unlocked ? (
                          <span>Equip Trail</span>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5" />
                            <span>Locked</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
