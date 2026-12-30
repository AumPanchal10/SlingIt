import type { CharacterMasteryStats, CosmeticId } from './types';

export interface MasteryTier {
  level: number;
  title: 'Newcomer' | 'Skilled' | 'Veteran' | 'Master' | 'Legend';
  minPoints: number;
}

export const MASTERY_TIERS: MasteryTier[] = [
  { level: 0, title: 'Newcomer', minPoints: 0 },
  { level: 1, title: 'Skilled', minPoints: 25 },
  { level: 2, title: 'Veteran', minPoints: 80 },
  { level: 3, title: 'Master', minPoints: 180 },
  { level: 4, title: 'Legend', minPoints: 340 },
];

export interface CosmeticRewardDef {
  id: CosmeticId;
  name: string;
  description: string;
  accentColor: string;
  secondaryColor: string;
  unlockRequirement: string;
}

/**
 * Purely cosmetic trail & sling-accent unlocks earned through gameplay mastery.
 * No pay-to-win stats or balance modifiers.
 */
export const COSMETIC_REWARDS: CosmeticRewardDef[] = [
  {
    id: 'classic',
    name: 'Classic Feather',
    description: 'Crisp sunlit white flight dots matching each bird.',
    accentColor: '#f8fafc',
    secondaryColor: '#cbd5e1',
    unlockRequirement: 'Unlocked by default',
  },
  {
    id: 'meadow_gold',
    name: 'Golden Meadow',
    description: 'Warm harvest-gold trail shimmer earned in Chapter 1.',
    accentColor: '#facc15',
    secondaryColor: '#34d399',
    unlockRequirement: 'Clear Chapter 1: Sunlit Meadow',
  },
  {
    id: 'canyon_ember',
    name: 'Canyon Ember',
    description: 'Glowing terracotta sparks forged in Chapter 2.',
    accentColor: '#fb923c',
    secondaryColor: '#f43f5e',
    unlockRequirement: 'Clear Chapter 2: Redrock Canyon',
  },
  {
    id: 'alpine_frost',
    name: 'Alpine Frost',
    description: 'Glacial ice-blue streaks from the high peaks.',
    accentColor: '#38bdf8',
    secondaryColor: '#e0f2fe',
    unlockRequirement: 'Clear Chapter 3: Frostspire Peaks',
  },
  {
    id: 'star_crown',
    name: 'Starlight Crown',
    description: 'Celebratory golden badge shimmer for star collectors.',
    accentColor: '#fde047',
    secondaryColor: '#f59e0b',
    unlockRequirement: 'Earn 15+ campaign stars',
  },
  {
    id: 'master_trail',
    name: 'Flock Legend',
    description: 'Prismatic crest celebrating mastery across every tier.',
    accentColor: '#c084fc',
    secondaryColor: '#38bdf8',
    unlockRequirement: 'Complete all 10 campaign levels',
  },
];

export function createEmptyBirdMastery(): CharacterMasteryStats {
  return {
    launches: 0,
    abilitiesUsed: 0,
    blocksDestroyed: 0,
    pigsEliminated: 0,
    bestScoreContribution: 0,
  };
}

export function computeMasteryPoints(stats: CharacterMasteryStats): number {
  return (
    Math.max(0, Math.floor(stats.launches)) * 3 +
    Math.max(0, Math.floor(stats.abilitiesUsed)) * 5 +
    Math.max(0, Math.floor(stats.blocksDestroyed)) * 2 +
    Math.max(0, Math.floor(stats.pigsEliminated)) * 8
  );
}

export interface BirdMasterySnapshot {
  points: number;
  tier: MasteryTier;
  nextTier: MasteryTier | null;
  progressPct: number;
  isMaxTier: boolean;
}

export function getBirdMasterySnapshot(
  rawStats?: CharacterMasteryStats,
): BirdMasterySnapshot {
  const stats = rawStats ?? createEmptyBirdMastery();
  const points = computeMasteryPoints(stats);

  let tierIdx = 0;
  for (let i = 0; i < MASTERY_TIERS.length; i++) {
    if (points >= MASTERY_TIERS[i].minPoints) tierIdx = i;
  }

  const tier = MASTERY_TIERS[tierIdx];
  const nextTier = MASTERY_TIERS[tierIdx + 1] ?? null;
  const progressPct = nextTier
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(((points - tier.minPoints) / (nextTier.minPoints - tier.minPoints)) * 100),
        ),
      )
    : 100;

  return {
    points,
    tier,
    nextTier,
    progressPct,
    isMaxTier: nextTier === null,
  };
}

export function sanitizeBirdMastery(raw: unknown): CharacterMasteryStats {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return createEmptyBirdMastery();
  }
  const obj = raw as Record<string, unknown>;
  const safeInt = (val: unknown): number =>
    typeof val === 'number' && Number.isFinite(val) && val > 0
      ? Math.min(Number.MAX_SAFE_INTEGER, Math.floor(val))
      : 0;

  return {
    launches: safeInt(obj.launches),
    abilitiesUsed: safeInt(obj.abilitiesUsed),
    blocksDestroyed: safeInt(obj.blocksDestroyed),
    pigsEliminated: safeInt(obj.pigsEliminated),
    bestScoreContribution: safeInt(obj.bestScoreContribution),
  };
}

export function mergeBirdMastery(
  current: CharacterMasteryStats | undefined,
  delta: Partial<CharacterMasteryStats>,
): CharacterMasteryStats {
  const base = current ?? createEmptyBirdMastery();
  const addSafe = (prev: number, inc: number | undefined): number =>
    typeof inc === 'number' && Number.isFinite(inc) && inc > 0
      ? Math.min(Number.MAX_SAFE_INTEGER, prev + Math.floor(inc))
      : prev;
  const bestCand =
    typeof delta.bestScoreContribution === 'number' &&
    Number.isFinite(delta.bestScoreContribution) &&
    delta.bestScoreContribution > 0
      ? Math.floor(delta.bestScoreContribution)
      : 0;

  return {
    launches: addSafe(base.launches, delta.launches),
    abilitiesUsed: addSafe(base.abilitiesUsed, delta.abilitiesUsed),
    blocksDestroyed: addSafe(base.blocksDestroyed, delta.blocksDestroyed),
    pigsEliminated: addSafe(base.pigsEliminated, delta.pigsEliminated),
    bestScoreContribution: Math.max(base.bestScoreContribution, bestCand),
  };
}
