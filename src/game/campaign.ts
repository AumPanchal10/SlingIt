import { LEVELS, getChallengeVariant, isLevelUnlocked } from './levels';
import type {
  ChallengeType,
  ChallengeVariantDef,
  LevelDef,
  LevelProgress,
  ThemeId,
} from './types';

export interface CampaignChapter {
  id: string;
  number: number;
  theme: ThemeId;
  title: string;
  subtitle: string;
  levelIds: number[];
  rewardLabel: string;
}

/**
 * Audited partitioning of the 10 existing levels into three biome chapters.
 * No extra levels are invented here; every ID maps directly to `LEVELS`.
 */
export const CAMPAIGN_CHAPTERS: CampaignChapter[] = [
  {
    id: 'meadow',
    number: 1,
    theme: 'meadow',
    title: 'Sunlit Meadow',
    subtitle: 'Master glass vaults, barrel chains, bumper banks, and rising skybridges.',
    levelIds: [1, 2, 3, 4],
    rewardLabel: 'Golden Meadow Trail',
  },
  {
    id: 'canyon',
    number: 2,
    theme: 'canyon',
    title: 'Redrock Canyon',
    subtitle: 'Snap hanging payloads, breach iron shields, and clear tight-roster mesas.',
    levelIds: [5, 6, 7],
    rewardLabel: 'Canyon Ember Trail',
  },
  {
    id: 'alpine',
    number: 3,
    theme: 'alpine',
    title: 'Frostspire Peaks',
    subtitle: 'Fight alpine crosswinds, multi-layer citadels, and the Crown Fortress.',
    levelIds: [8, 9, 10],
    rewardLabel: 'Alpine Frost Trail',
  },
];

export interface ChapterProgress {
  chapter: CampaignChapter;
  completedLevels: number;
  totalLevels: number;
  unlockedLevels: number;
  starsEarned: number;
  maxStars: number;
  sRanks: number;
  bonuses: number;
  challengesCleared: number;
  isUnlocked: boolean;
  isComplete: boolean;
  completionPct: number;
}

export function isLevelCompleted(entry: LevelProgress | undefined): boolean {
  return Boolean(entry?.completed) || (entry?.stars ?? 0) >= 1;
}

export function getChapterProgress(
  chapter: CampaignChapter,
  progress: Record<number, LevelProgress>,
): ChapterProgress {
  let completedLevels = 0;
  let unlockedLevels = 0;
  let starsEarned = 0;
  let sRanks = 0;
  let bonuses = 0;
  let challengesCleared = 0;

  for (const id of chapter.levelIds) {
    const entry = progress[id];
    if (isLevelUnlocked(id, progress)) unlockedLevels++;
    if (isLevelCompleted(entry)) completedLevels++;
    starsEarned += entry?.stars ?? 0;
    if (entry?.rank === 'S') sRanks++;
    if (entry?.bonusComplete) bonuses++;
    if (entry?.challengeComplete) challengesCleared++;
  }

  const totalLevels = chapter.levelIds.length;
  const maxStars = totalLevels * 3;
  return {
    chapter,
    completedLevels,
    totalLevels,
    unlockedLevels,
    starsEarned,
    maxStars,
    sRanks,
    bonuses,
    challengesCleared,
    isUnlocked: unlockedLevels > 0,
    isComplete: totalLevels > 0 && completedLevels === totalLevels,
    completionPct: totalLevels > 0 ? Math.round((completedLevels / totalLevels) * 100) : 0,
  };
}

export interface CampaignSummary {
  completedLevels: number;
  totalLevels: number;
  unlockedLevels: number;
  completedChapters: number;
  totalChapters: number;
  totalStars: number;
  maxStars: number;
  sRanks: number;
  bonuses: number;
  totalChallengeClears: number;
}

export function getCampaignSummary(progress: Record<number, LevelProgress>): CampaignSummary {
  let completedChapters = 0;
  let totalChallengeClears = 0;
  let completedLevels = 0;
  let unlockedLevels = 0;
  let totalStars = 0;
  let sRanks = 0;
  let bonuses = 0;

  for (const chapter of CAMPAIGN_CHAPTERS) {
    const cp = getChapterProgress(chapter, progress);
    if (cp.isComplete) completedChapters++;
  }

  for (const lvl of LEVELS) {
    const entry = progress[lvl.id];
    if (isLevelUnlocked(lvl.id, progress)) unlockedLevels++;
    if (isLevelCompleted(entry)) completedLevels++;
    totalStars += entry?.stars ?? 0;
    if (entry?.rank === 'S') sRanks++;
    if (entry?.bonusComplete) bonuses++;
    if (entry?.challenges) {
      totalChallengeClears += Object.values(entry.challenges).filter((c) => c?.completed).length;
    } else if (entry?.challengeComplete) {
      totalChallengeClears += 1;
    }
  }

  return {
    completedLevels,
    totalLevels: LEVELS.length,
    unlockedLevels,
    completedChapters,
    totalChapters: CAMPAIGN_CHAPTERS.length,
    totalStars,
    maxStars: LEVELS.length * 3,
    sRanks,
    bonuses,
    totalChallengeClears,
  };
}

export const CHALLENGE_TYPE_META: Record<
  ChallengeType,
  { name: string; shortLabel: string; description: string }
> = {
  classic: {
    name: 'Classic',
    shortLabel: 'Classic',
    description: 'Reduced flock size and strict ability cap.',
  },
  one_bird: {
    name: 'One Bird',
    shortLabel: '1 Bird',
    description: 'Clear every pig in a single launch.',
  },
  limited_ability: {
    name: 'No Abilities',
    shortLabel: '0 Abil',
    description: 'Win purely on trajectory and physics — no special abilities.',
  },
  destruction: {
    name: 'Demolition',
    shortLabel: 'Destr.',
    description: 'Topple a high percentage of the fortress blocks.',
  },
  accuracy: {
    name: 'Sharpshooter',
    shortLabel: 'Acc.',
    description: 'Maintain high shot accuracy on every launch.',
  },
  score: {
    name: 'High Score',
    shortLabel: 'Score',
    description: 'Surpass the target base score before bonuses.',
  },
  time_trial: {
    name: 'Time Trial',
    shortLabel: 'Timed',
    description: 'Clear the level before the countdown hits zero.',
  },
};

/**
 * Returns the full catalog of playable challenge variants for any level,
 * preserving the existing `classic` variant first for backward compatibility.
 */
export function getLevelChallenges(level: LevelDef): ChallengeVariantDef[] {
  const classic = getChallengeVariant(level);
  const diffBonus =
    level.difficulty === 'advanced' ? 2000 : level.difficulty === 'intermediate' ? 1000 : 0;
  const targetDestruction =
    level.difficulty === 'advanced' ? 75 : level.difficulty === 'intermediate' ? 70 : 65;
  const targetAccuracy = level.difficulty === 'easy' ? 100 : 80;
  const targetScore = Math.round((level.starThresholds[1] * 1.08) / 500) * 500;
  const timeLimitSec =
    level.difficulty === 'advanced' ? 60 : level.difficulty === 'intermediate' ? 50 : 40;

  return [
    {
      ...classic,
      id: `l${level.id}_classic`,
      type: 'classic',
    },
    {
      id: `l${level.id}_one_bird`,
      type: 'one_bird',
      label: 'One-Bird Clear',
      restrictionText: 'Defeat every pig with only 1 launch',
      birdLimit: 1,
      abilityLimit: 1,
      reward: 5000 + diffBonus,
    },
    {
      id: `l${level.id}_limited_ability`,
      type: 'limited_ability',
      label: 'No Abilities',
      restrictionText: 'Clear the level with 0 special abilities used',
      birdLimit: level.birds.length,
      abilityLimit: 0,
      reward: 3500 + diffBonus,
    },
    {
      id: `l${level.id}_destruction`,
      type: 'destruction',
      label: `Destroy ${targetDestruction}%+`,
      restrictionText: `Destroy at least ${targetDestruction}% of fort blocks`,
      birdLimit: level.birds.length,
      abilityLimit: Math.max(1, classic.abilityLimit),
      targetPct: targetDestruction,
      reward: 3500 + diffBonus,
    },
    {
      id: `l${level.id}_accuracy`,
      type: 'accuracy',
      label: `${targetAccuracy}% Accuracy`,
      restrictionText: `Clear with at least ${targetAccuracy}% shot accuracy`,
      birdLimit: level.birds.length,
      abilityLimit: Math.max(1, classic.abilityLimit),
      targetPct: targetAccuracy,
      reward: 3000 + diffBonus,
    },
    {
      id: `l${level.id}_score`,
      type: 'score',
      label: `Score ${targetScore.toLocaleString()}+`,
      restrictionText: `Earn at least ${targetScore.toLocaleString()} base points`,
      birdLimit: level.birds.length,
      abilityLimit: Math.max(1, classic.abilityLimit),
      targetScore,
      reward: 4000 + diffBonus,
    },
    {
      id: `l${level.id}_time_trial`,
      type: 'time_trial',
      label: `${timeLimitSec}s Time Trial`,
      restrictionText: `Defeat every pig within ${timeLimitSec} seconds`,
      birdLimit: level.birds.length,
      abilityLimit: Math.max(1, classic.abilityLimit),
      timeLimitSec,
      reward: 4000 + diffBonus,
    },
  ];
}

export function getChallengeByType(
  level: LevelDef,
  type: ChallengeType,
): ChallengeVariantDef {
  const all = getLevelChallenges(level);
  return all.find((c) => c.type === type) ?? all[0];
}

export interface ChallengeEvalInput {
  birdsUsed: number;
  abilitiesUsed: number;
  destructionPct: number;
  accuracyPct: number;
  baseScore: number;
  elapsedSec: number;
}

export interface ChallengeEvalResult {
  achieved: boolean;
  reason?: string;
  metricValue: number;
  summaryText: string;
}

/**
 * Pure deterministic evaluator determining whether a completed challenge run
 * satisfied the selected challenge's restriction and target condition.
 */
export function evaluateChallengeOutcome(
  challenge: ChallengeVariantDef,
  input: ChallengeEvalInput,
): ChallengeEvalResult {
  const type = challenge.type ?? 'classic';

  if (type === 'one_bird') {
    const ok = input.birdsUsed <= 1;
    return {
      achieved: ok,
      metricValue: input.birdsUsed,
      summaryText: ok ? 'Cleared in 1 bird!' : `Used ${input.birdsUsed} birds (max 1)`,
      ...(ok ? {} : { reason: 'Requires clearing in 1 bird' }),
    };
  }

  if (type === 'limited_ability') {
    const ok = input.abilitiesUsed <= challenge.abilityLimit;
    return {
      achieved: ok,
      metricValue: input.abilitiesUsed,
      summaryText: ok
        ? `Used ${input.abilitiesUsed}/${challenge.abilityLimit} abilities`
        : `Used ${input.abilitiesUsed} abilities (max ${challenge.abilityLimit})`,
      ...(ok ? {} : { reason: `Ability limit exceeded (${challenge.abilityLimit} max)` }),
    };
  }

  if (type === 'destruction') {
    const target = challenge.targetPct ?? 70;
    const ok = input.destructionPct >= target;
    return {
      achieved: ok,
      metricValue: input.destructionPct,
      summaryText: `${input.destructionPct}% / ${target}% destroyed`,
      ...(ok ? {} : { reason: `Needed ${target}% destruction (reached ${input.destructionPct}%)` }),
    };
  }

  if (type === 'accuracy') {
    const target = challenge.targetPct ?? 80;
    const ok = input.accuracyPct >= target;
    return {
      achieved: ok,
      metricValue: input.accuracyPct,
      summaryText: `${input.accuracyPct}% / ${target}% accuracy`,
      ...(ok ? {} : { reason: `Needed ${target}% accuracy (reached ${input.accuracyPct}%)` }),
    };
  }

  if (type === 'score') {
    const target = challenge.targetScore ?? 10000;
    const ok = input.baseScore >= target;
    return {
      achieved: ok,
      metricValue: input.baseScore,
      summaryText: `${input.baseScore.toLocaleString()} / ${target.toLocaleString()} pts`,
      ...(ok
        ? {}
        : {
            reason: `Needed ${target.toLocaleString()} base pts (scored ${input.baseScore.toLocaleString()})`,
          }),
    };
  }

  if (type === 'time_trial') {
    const limit = challenge.timeLimitSec ?? 45;
    const ok = input.elapsedSec <= limit;
    const rounded = Math.round(input.elapsedSec * 10) / 10;
    return {
      achieved: ok,
      metricValue: rounded,
      summaryText: `${rounded}s / ${limit}s`,
      ...(ok ? {} : { reason: `Time limit exceeded (${rounded}s / ${limit}s)` }),
    };
  }

  // Classic variant: bird and ability limits enforced during gameplay
  const ok =
    input.birdsUsed <= challenge.birdLimit && input.abilitiesUsed <= challenge.abilityLimit;
  return {
    achieved: ok,
    metricValue: input.baseScore,
    summaryText: ok ? challenge.label : 'Challenge restrictions exceeded',
    ...(ok ? {} : { reason: 'Challenge restrictions exceeded' }),
  };
}
