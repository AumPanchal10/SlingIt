import { CAMPAIGN_CHAPTERS, getCampaignSummary, getChapterProgress } from './campaign';
import type { AchievementId, CosmeticId, LevelProgress } from './types';

export type AchievementIconKey =
  | 'rocket'
  | 'target'
  | 'hammer'
  | 'flame'
  | 'star'
  | 'zap'
  | 'trophy'
  | 'clock'
  | 'award'
  | 'trees'
  | 'mountain'
  | 'crown';

export interface AchievementStatsSnapshot {
  totalLaunches: number;
  totalAbilities: number;
  totalBlocksDestroyed: number;
  totalPigsEliminated: number;
  totalBlasts: number;
  bestSingleRunCombo: number;
}

export interface AchievementEvalContext {
  levels: Record<number, LevelProgress>;
  stats: AchievementStatsSnapshot;
  existingUnlocked: Partial<Record<AchievementId, { unlockedAt: number }>>;
}

export interface AchievementDef {
  id: AchievementId;
  name: string;
  description: string;
  icon: AchievementIconKey;
  target: number;
  rewardLabel: string;
  rewardCosmetic?: CosmeticId;
  getProgress: (ctx: AchievementEvalContext) => number;
}

function countChallengeClearsByType(
  levels: Record<number, LevelProgress>,
  challengeType: string,
): number {
  let count = 0;
  for (const entry of Object.values(levels)) {
    if (entry?.challenges?.[challengeType as keyof NonNullable<LevelProgress['challenges']>]?.completed) {
      count++;
    }
  }
  return count;
}

function hasPerfectAccuracyVictory(levels: Record<number, LevelProgress>): boolean {
  return Object.values(levels).some(
    (entry) => Boolean(entry?.completed) && (entry?.bestAccuracyPct ?? 0) >= 100,
  );
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_launch',
    name: 'First Launch',
    description: 'Fire your very first bird from the slingshot.',
    icon: 'rocket',
    target: 1,
    rewardLabel: 'Trail Badge',
    getProgress: (ctx) => ctx.stats.totalLaunches,
  },
  {
    id: 'perfect_shot',
    name: 'Perfect Shot',
    description: 'Clear any level with 100% shot accuracy.',
    icon: 'target',
    target: 1,
    rewardLabel: 'Sharpshooter Crest',
    getProgress: (ctx) => (hasPerfectAccuracyVictory(ctx.levels) ? 1 : 0),
  },
  {
    id: 'demolition_expert',
    name: 'Demolition Expert',
    description: 'Destroy 60 fortress blocks across all levels.',
    icon: 'hammer',
    target: 60,
    rewardLabel: 'Stonebreaker Emblem',
    getProgress: (ctx) => ctx.stats.totalBlocksDestroyed,
  },
  {
    id: 'chain_master',
    name: 'Chain Reaction Master',
    description: 'Trigger 8 explosive TNT or barrel blasts.',
    icon: 'flame',
    target: 8,
    rewardLabel: 'Pyro Badge',
    getProgress: (ctx) => ctx.stats.totalBlasts,
  },
  {
    id: 'three_star_collector',
    name: 'Three-Star Collector',
    description: 'Earn 15 total campaign stars.',
    icon: 'star',
    target: 15,
    rewardLabel: 'Starlight Crown Trail',
    rewardCosmetic: 'star_crown',
    getProgress: (ctx) => getCampaignSummary(ctx.levels).totalStars,
  },
  {
    id: 'ability_specialist',
    name: 'Ability Specialist',
    description: 'Activate 10 special bird abilities mid-air.',
    icon: 'zap',
    target: 10,
    rewardLabel: 'Tactician Seal',
    getProgress: (ctx) => ctx.stats.totalAbilities,
  },
  {
    id: 'challenge_seeker',
    name: 'Challenge Seeker',
    description: 'Complete 3 level challenge variants.',
    icon: 'award',
    target: 3,
    rewardLabel: 'Challenger Crest',
    getProgress: (ctx) => getCampaignSummary(ctx.levels).totalChallengeClears,
  },
  {
    id: 'speed_runner',
    name: 'Time Trial Ace',
    description: 'Beat a Time Trial challenge before time runs out.',
    icon: 'clock',
    target: 1,
    rewardLabel: 'Stopwatch Seal',
    getProgress: (ctx) => countChallengeClearsByType(ctx.levels, 'time_trial'),
  },
  {
    id: 'one_bird_wonder',
    name: 'One-Bird Wonder',
    description: 'Clear a One-Bird Challenge in a single launch.',
    icon: 'trophy',
    target: 1,
    rewardLabel: 'Precision Emblem',
    getProgress: (ctx) => countChallengeClearsByType(ctx.levels, 'one_bird'),
  },
  {
    id: 'meadow_conqueror',
    name: 'Meadow Conqueror',
    description: 'Complete every level in Chapter 1: Sunlit Meadow.',
    icon: 'trees',
    target: CAMPAIGN_CHAPTERS[0].levelIds.length,
    rewardLabel: 'Golden Meadow Trail',
    rewardCosmetic: 'meadow_gold',
    getProgress: (ctx) => getChapterProgress(CAMPAIGN_CHAPTERS[0], ctx.levels).completedLevels,
  },
  {
    id: 'canyon_conqueror',
    name: 'Canyon Conqueror',
    description: 'Complete every level in Chapter 2: Redrock Canyon.',
    icon: 'mountain',
    target: CAMPAIGN_CHAPTERS[1].levelIds.length,
    rewardLabel: 'Canyon Ember Trail',
    rewardCosmetic: 'canyon_ember',
    getProgress: (ctx) => getChapterProgress(CAMPAIGN_CHAPTERS[1], ctx.levels).completedLevels,
  },
  {
    id: 'campaign_champion',
    name: 'Campaign Champion',
    description: 'Complete all 10 campaign levels across every biome.',
    icon: 'crown',
    target: getCampaignSummary({}).totalLevels,
    rewardLabel: 'Alpine Frost & Legend Trails',
    rewardCosmetic: 'master_trail',
    getProgress: (ctx) => getCampaignSummary(ctx.levels).completedLevels,
  },
];

export interface EvaluatedAchievement {
  def: AchievementDef;
  progress: number;
  target: number;
  unlocked: boolean;
  unlockedAt?: number;
}

export interface EvaluateAchievementsResult {
  items: EvaluatedAchievement[];
  newlyUnlocked: AchievementDef[];
  unlockedCosmetics: CosmeticId[];
}

/**
 * Evaluates all achievements idempotently and never re-emits an achievement
 * that is already recorded inside `existingUnlocked`.
 */
export function evaluateAchievements(
  ctx: AchievementEvalContext,
): EvaluateAchievementsResult {
  const items: EvaluatedAchievement[] = [];
  const newlyUnlocked: AchievementDef[] = [];
  const cosmeticSet = new Set<CosmeticId>(['classic']);

  for (const def of ACHIEVEMENTS) {
    const rawProg = Math.max(0, Math.floor(def.getProgress(ctx)));
    const cappedProg = Math.min(def.target, rawProg);
    const already = ctx.existingUnlocked[def.id];
    const met = rawProg >= def.target;

    if (already) {
      if (def.rewardCosmetic) cosmeticSet.add(def.rewardCosmetic);
      items.push({
        def,
        progress: def.target,
        target: def.target,
        unlocked: true,
        unlockedAt: already.unlockedAt,
      });
    } else if (met) {
      newlyUnlocked.push(def);
      if (def.rewardCosmetic) cosmeticSet.add(def.rewardCosmetic);
      items.push({
        def,
        progress: def.target,
        target: def.target,
        unlocked: true,
      });
    } else {
      items.push({
        def,
        progress: cappedProg,
        target: def.target,
        unlocked: false,
      });
    }
  }

  // Also grant Alpine Frost trail when Chapter 3 is complete
  if (getChapterProgress(CAMPAIGN_CHAPTERS[2], ctx.levels).isComplete) {
    cosmeticSet.add('alpine_frost');
  }

  return {
    items,
    newlyUnlocked,
    unlockedCosmetics: Array.from(cosmeticSet),
  };
}
