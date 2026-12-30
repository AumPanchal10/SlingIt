import { getChallengeByType } from './campaign';
import { createSeededRng, hashSeedString } from './dailyChallenge';
import { LEVELS } from './levels';
import { MUTATOR_IDS, getMutator, type GameplayMutator, type MutatorId } from './mutators';
import {
  BIRD_TYPES,
  type BirdType,
  type ChallengeType,
  type ChallengeVariantDef,
  type LevelDef,
} from './types';

export interface WeeklyChallengeSpec {
  weekKey: string;
  seed: number;
  baseLevelId: number;
  title: string;
  subtitle: string;
  challengeType: ChallengeType;
  /** Authoritative challenge definition shared by display, limits, and outcome evaluation. */
  variant: ChallengeVariantDef;
  mutatorId: MutatorId;
  mutator: GameplayMutator;
  birds: BirdType[];
  /** Defined only for `score` challenges, matching `variant.targetScore` exactly. */
  targetScore?: number;
  bonusReward: number;
  levelDef: LevelDef;
}

const WEEKLY_CHALLENGE_POOL: ChallengeType[] = [
  'score',
  'destruction',
  'accuracy',
  'time_trial',
  'limited_ability',
  'one_bird',
];

/**
 * Returns a deterministic ISO-8601 week key (`YYYY-Www`) so every player sees
 * the same rotating weekly challenge regardless of timezone offset quirks.
 */
export function getLocalWeekKey(date: Date = new Date()): string {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Generates the deterministic Weekly Challenge for any `YYYY-Www` week key.
 */
export function getWeeklyChallengeSpec(weekKey: string = getLocalWeekKey()): WeeklyChallengeSpec {
  const seed = hashSeedString(`slingit_weekly_${weekKey}`);
  const rng = createSeededRng(seed);

  // Favor mid-to-late fortresses for a rewarding weekly showcase
  const candidateLevels = LEVELS.filter((l) => l.id >= 3);
  const baseLevel = candidateLevels[Math.floor(rng() * candidateLevels.length)] ?? LEVELS[0];
  const challengeType = WEEKLY_CHALLENGE_POOL[Math.floor(rng() * WEEKLY_CHALLENGE_POOL.length)];
  const mutatorId = MUTATOR_IDS[Math.floor(rng() * MUTATOR_IDS.length)];
  const mutator = getMutator(mutatorId)!;
  const variant = getChallengeByType(baseLevel, challengeType);

  const count = Math.max(1, Math.min(variant.birdLimit, baseLevel.birds.length));
  const pool = [...BIRD_TYPES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const birds = pool.slice(0, count);

  const bonusReward =
    6000 +
    (baseLevel.difficulty === 'advanced' ? 2500 : baseLevel.difficulty === 'intermediate' ? 1250 : 0);

  const levelDef: LevelDef = {
    ...baseLevel,
    name: `Weekly · ${baseLevel.name}`,
    subtitle: `${mutator.name} · ${variant.restrictionText}`,
    mechanicTag: `Weekly · ${mutator.shortLabel}`,
    isChallenge: true,
    birds,
    wind: mutator.windOverride ?? baseLevel.wind,
  };

  return {
    weekKey,
    seed,
    baseLevelId: baseLevel.id,
    title: `Weekly Gauntlet · ${baseLevel.name}`,
    subtitle: `${mutator.name} · ${variant.label}`,
    challengeType,
    variant,
    mutatorId,
    mutator,
    birds,
    ...(challengeType === 'score' && variant.targetScore !== undefined
      ? { targetScore: variant.targetScore }
      : {}),
    bonusReward,
    levelDef,
  };
}
