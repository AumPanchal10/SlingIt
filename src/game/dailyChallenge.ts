import { getChallengeByType } from './campaign';
import { LEVELS } from './levels';
import { MUTATOR_IDS, getMutator, type GameplayMutator, type MutatorId } from './mutators';
import { BIRD_TYPES, type BirdType, type ChallengeType, type LevelDef } from './types';

export type PlayMode = 'campaign' | 'daily' | 'weekly' | 'endless' | 'boss';

export interface DailyChallengeSpec {
  dateKey: string;
  seed: number;
  baseLevelId: number;
  title: string;
  subtitle: string;
  challengeType: ChallengeType;
  mutatorId: MutatorId;
  mutator: GameplayMutator;
  birds: BirdType[];
  bonusReward: number;
  levelDef: LevelDef;
}

const DAILY_CHALLENGE_POOL: ChallengeType[] = [
  'time_trial',
  'destruction',
  'accuracy',
  'limited_ability',
  'score',
  'one_bird',
];

/** Returns a local calendar date key formatted as `YYYY-MM-DD`. */
export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Simple deterministic 32-bit FNV-1a hash for date strings. */
export function hashSeedString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Fast deterministic Mulberry32 PRNG. */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Computes previous calendar date key (`YYYY-MM-DD`) cleanly without DST drift. */
export function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() - 1);
  const py = dt.getUTCFullYear();
  const pm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const pd = String(dt.getUTCDate()).padStart(2, '0');
  return `${py}-${pm}-${pd}`;
}

/**
 * Generates the deterministic Daily Challenge for any `YYYY-MM-DD` date key.
 * Every player on the same date sees the same fortress, flock, mutator, and goal.
 */
export function getDailyChallengeSpec(dateKey: string = getLocalDateKey()): DailyChallengeSpec {
  const seed = hashSeedString(`slingit_daily_${dateKey}`);
  const rng = createSeededRng(seed);

  const baseIdx = Math.floor(rng() * LEVELS.length);
  const baseLevel = LEVELS[baseIdx];
  const challengeType =
    DAILY_CHALLENGE_POOL[Math.floor(rng() * DAILY_CHALLENGE_POOL.length)];
  const mutatorId = MUTATOR_IDS[Math.floor(rng() * MUTATOR_IDS.length)];
  const mutator = getMutator(mutatorId)!;

  const variant = getChallengeByType(baseLevel, challengeType);

  // Build a deterministic rotated flock preserving key slot count
  const targetCount = Math.max(1, Math.min(variant.birdLimit, baseLevel.birds.length));
  const pool = [...BIRD_TYPES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const birds = pool.slice(0, targetCount);

  const bonusReward = 3500 + (baseLevel.difficulty === 'advanced' ? 1500 : baseLevel.difficulty === 'intermediate' ? 750 : 0);

  const levelDef: LevelDef = {
    ...baseLevel,
    name: `Daily · ${baseLevel.name}`,
    subtitle: `${mutator.name} · ${variant.restrictionText}`,
    mechanicTag: `Daily · ${mutator.shortLabel}`,
    isChallenge: true,
    birds,
    wind: mutator.windOverride ?? baseLevel.wind,
  };

  return {
    dateKey,
    seed,
    baseLevelId: baseLevel.id,
    title: `Daily Siege · ${baseLevel.name}`,
    subtitle: `${mutator.name} · ${variant.label}`,
    challengeType,
    mutatorId,
    mutator,
    birds,
    bonusReward,
    levelDef,
  };
}
