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
import {
  CHARACTER_SKINS,
  IMPACT_EFFECTS,
  LAUNCH_EFFECTS,
  SLINGSHOT_DESIGNS,
  VICTORY_ANIMS,
  getUnlockedCustomization,
  sanitizeLoadout,
  type CustomizationLoadout,
} from '../game/customization';
import { COSMETIC_REWARDS, getBirdMasterySnapshot } from '../game/mastery';
import { getPersonalRecordsSummary, type SaveDataV2 } from '../game/persistence';
import { buildLeaderboardExport, formatSpeedrunTime } from '../game/replays';
import { BIRD_META, BIRD_TYPES, type CosmeticId } from '../game/types';
import { BirdPortrait } from './CharacterPortraits';

export type ProgressHubTab = 'mastery' | 'achievements' | 'rewards' | 'records';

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
  onUpdateLoadout?: (patch: Partial<CustomizationLoadout>) => void;
  onUpdatePlayerTag?: (tag: string) => void;
  onClose: () => void;
}

export function ProgressHubModal({
  saveData,
  initialTab = 'mastery',
  onSelectCosmetic,
  onUpdateLoadout,
  onUpdatePlayerTag,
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
  const recordsSummary = useMemo(() => getPersonalRecordsSummary(saveData), [saveData]);
  const [copiedJson, setCopiedJson] = useState(false);
  const [playerTagInput, setPlayerTagInput] = useState(saveData.playerTag ?? 'You');

  const handleSavePlayerTag = () => {
    const clean = playerTagInput.replace(/\s+/g, ' ').trim().slice(0, 20) || 'You';
    setPlayerTagInput(clean);
    onUpdatePlayerTag?.(clean);
  };

  const handleCopyLeaderboard = () => {
    const payload = JSON.stringify(buildLeaderboardExport(saveData.leaderboard ?? []), null, 2);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(payload).catch(() => {});
    }
    setCopiedJson(true);
    window.setTimeout(() => setCopiedJson(false), 1800);
  };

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
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'records'}
            onClick={() => setTab('records')}
            className={`flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              tab === 'records'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-900 text-slate-200 border border-white/10 hover:bg-slate-800'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>Records</span>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'mastery' && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-2xl border border-white/12 bg-slate-900/80 p-3 text-center">
                <div>
                  <div className="text-[11px] font-medium text-slate-400">Bosses</div>
                  <div className="font-display text-lg font-bold text-rose-300 tabular-nums">
                    {Object.values(saveData.bosses ?? {}).filter((b) => b?.defeated).length}/3
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-400">Daily Streak</div>
                  <div className="font-display text-lg font-bold text-amber-300 tabular-nums">
                    {saveData.daily?.streak ?? 0}d
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-400">Daily Clears</div>
                  <div className="font-display text-lg font-bold text-white tabular-nums">
                    {saveData.daily?.totalCompleted ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-400">Best Wave</div>
                  <div className="font-display text-lg font-bold text-sky-300 tabular-nums">
                    {saveData.endless?.bestWave ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-400">Endless High</div>
                  <div className="font-display text-lg font-bold text-emerald-300 tabular-nums">
                    {(saveData.endless?.bestScore ?? 0).toLocaleString()}
                  </div>
                </div>
              </div>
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

              {/* Extended Customization: Slingshots, Character Skins, Launch/Impact FX & Victory Styles */}
              {(() => {
                const bossesDefeated = Object.values(saveData.bosses ?? {}).filter((b) => b?.defeated).length;
                const unlocks = getUnlockedCustomization(
                  saveData.unlockedCosmetics,
                  bossesDefeated,
                  campaignSummary.totalStars,
                );
                const loadout = sanitizeLoadout(saveData.customization);
                const sections: Array<{
                  label: string;
                  items: Array<{ id: string; name: string; swatch: string; unlocked: boolean; active: boolean; req: string; onPick: () => void }>;
                }> = [
                  {
                    label: 'Slingshot Designs',
                    items: SLINGSHOT_DESIGNS.map((d) => ({
                      id: d.id,
                      name: d.name,
                      swatch: d.palette.inner,
                      unlocked: unlocks.slingshots.includes(d.id),
                      active: loadout.slingshot === d.id,
                      req: d.unlockRequirement,
                      onPick: () => onUpdateLoadout?.({ slingshot: d.id }),
                    })),
                  },
                  {
                    label: 'Character Skins',
                    items: CHARACTER_SKINS.map((s) => ({
                      id: s.id,
                      name: s.name,
                      swatch: s.ringColor === 'transparent' ? '#64748b' : s.ringColor,
                      unlocked: unlocks.skins.includes(s.id),
                      active: loadout.skin === s.id,
                      req: s.unlockRequirement,
                      onPick: () => onUpdateLoadout?.({ skin: s.id }),
                    })),
                  },
                  {
                    label: 'Launch Effects',
                    items: LAUNCH_EFFECTS.map((l) => ({
                      id: l.id,
                      name: l.name,
                      swatch: l.burstColor,
                      unlocked: unlocks.launchEffects.includes(l.id),
                      active: loadout.launchEffect === l.id,
                      req: l.unlockRequirement,
                      onPick: () => onUpdateLoadout?.({ launchEffect: l.id }),
                    })),
                  },
                  {
                    label: 'Impact Effects',
                    items: IMPACT_EFFECTS.map((e) => ({
                      id: e.id,
                      name: e.name,
                      swatch: e.color,
                      unlocked: unlocks.impactEffects.includes(e.id),
                      active: loadout.impactEffect === e.id,
                      req: e.unlockRequirement,
                      onPick: () => onUpdateLoadout?.({ impactEffect: e.id }),
                    })),
                  },
                  {
                    label: 'Victory Animations',
                    items: VICTORY_ANIMS.map((v) => ({
                      id: v.id,
                      name: v.name,
                      swatch: v.accentColor,
                      unlocked: unlocks.victoryAnims.includes(v.id),
                      active: loadout.victoryAnim === v.id,
                      req: v.unlockRequirement,
                      onPick: () => onUpdateLoadout?.({ victoryAnim: v.id }),
                    })),
                  },
                ];
                return (
                  <div className="mt-2 flex flex-col gap-3 border-t border-white/10 pt-4">
                    {sections.map((section) => (
                      <div key={section.label}>
                        <div className="mb-1.5 text-xs font-bold text-slate-200">{section.label}</div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {section.items.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              disabled={!item.unlocked || !onUpdateLoadout}
                              title={item.unlocked ? item.name : item.req}
                              onClick={item.onPick}
                              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                                item.active
                                  ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                                  : item.unlocked
                                    ? 'border-white/12 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer'
                                    : 'border-white/6 bg-slate-950/60 text-slate-500 cursor-not-allowed'
                              }`}
                            >
                              <span
                                className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
                                style={{ backgroundColor: item.swatch }}
                              />
                              <span className="truncate">{item.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {tab === 'records' && (
            <div className="flex flex-col gap-4">
              {/* Personal Records & Speedrun Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 rounded-2xl border border-white/12 bg-slate-900/85 p-3 text-center tabular-nums">
                <div>
                  <div className="text-[11px] text-slate-400">Total Score</div>
                  <div className="font-display text-lg font-bold text-amber-300">
                    {recordsSummary.totalCampaignScore.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Fastest Clear</div>
                  <div className="font-display text-lg font-bold text-sky-300">
                    {recordsSummary.fastestClearSec !== undefined
                      ? formatSpeedrunTime(recordsSummary.fastestClearSec)
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Avg Time</div>
                  <div className="font-display text-lg font-bold text-white">
                    {recordsSummary.averageClearSec !== undefined
                      ? formatSpeedrunTime(recordsSummary.averageClearSec)
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Runs Cleared</div>
                  <div className="font-display text-lg font-bold text-emerald-300">
                    {recordsSummary.totalClearedRuns}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Best Accuracy</div>
                  <div className="font-display text-lg font-bold text-white">
                    {recordsSummary.bestAccuracyPct}%
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Best Wreck</div>
                  <div className="font-display text-lg font-bold text-orange-300">
                    {recordsSummary.bestDestructionPct}%
                  </div>
                </div>
              </div>

              {/* Speedrun Fastest Times per Level */}
              <div className="rounded-2xl border border-white/12 bg-slate-900/80 p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-white">
                    Fastest Level Clears
                  </h3>
                  <span className="text-xs text-slate-400">
                    Saved Ghosts: {Object.keys(saveData.replays ?? {}).length}
                  </span>
                </div>
                {Object.keys(saveData.speedrun?.fastestByLevel ?? {}).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Clear any level to record your speedrun time and save a best-run ghost.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 tabular-nums">
                    {Object.entries(saveData.speedrun?.fastestByLevel ?? {})
                      .sort(([a], [b]) => Number(a) - Number(b))
                      .map(([lvId, sec]) => (
                        <div
                          key={lvId}
                          className="rounded-xl border border-white/10 bg-slate-950/75 px-3 py-2 text-center"
                        >
                          <div className="text-[11px] text-slate-400">Level {lvId}</div>
                          <div className="font-display text-sm font-bold text-sky-300">
                            {formatSpeedrunTime(sec)}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Local Leaderboard (JSON-ready for future online sync) */}
              <div className="rounded-2xl border border-white/12 bg-slate-900/80 p-3.5">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-white">
                    Local Leaderboard
                  </h3>
                  <div className="flex items-center gap-2">
                    {onUpdatePlayerTag && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSavePlayerTag();
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={playerTagInput}
                          onChange={(e) => setPlayerTagInput(e.target.value.slice(0, 20))}
                          onBlur={handleSavePlayerTag}
                          maxLength={20}
                          aria-label="Player leaderboard tag"
                          placeholder="Your tag"
                          className="w-28 rounded-lg border border-white/15 bg-slate-950/80 px-2 py-1 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-lg border border-white/15 bg-slate-800 px-2 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                        >
                          Save
                        </button>
                      </form>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyLeaderboard}
                      className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors cursor-pointer"
                    >
                      {copiedJson ? 'Copied JSON' : 'Copy JSON'}
                    </button>
                  </div>
                </div>
                {(saveData.leaderboard ?? []).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No leaderboard entries yet. Finish a level, daily, boss, or wave to post your first run.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs tabular-nums">
                      <thead className="border-b border-white/10 text-slate-400">
                        <tr>
                          <th className="py-1.5 pr-2 font-medium">#</th>
                          <th className="py-1.5 pr-2 font-medium">Player</th>
                          <th className="py-1.5 pr-2 font-medium">Mode</th>
                          <th className="py-1.5 pr-2 font-medium">Score</th>
                          <th className="py-1.5 pr-2 font-medium">Rank</th>
                          <th className="py-1.5 pr-2 font-medium">Time</th>
                          <th className="py-1.5 font-medium">Birds</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5 text-slate-200">
                        {(saveData.leaderboard ?? []).slice(0, 12).map((entry, idx) => (
                          <tr key={entry.id}>
                            <td className="py-1.5 pr-2 font-bold text-amber-300">{idx + 1}</td>
                            <td className="py-1.5 pr-2 font-medium text-sky-200">{entry.playerTag || 'You'}</td>
                            <td className="py-1.5 pr-2 capitalize">{entry.scopeKey.replace(':', ' · ')}</td>
                            <td className="py-1.5 pr-2 font-bold text-white">
                              {entry.score.toLocaleString()}
                            </td>
                            <td className="py-1.5 pr-2 font-semibold text-emerald-300">
                              {entry.rank}
                            </td>
                            <td className="py-1.5 pr-2 text-sky-300">
                              {formatSpeedrunTime(entry.clearTimeSec)}
                            </td>
                            <td className="py-1.5">{entry.birdsUsed}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
