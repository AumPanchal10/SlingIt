import { ACHIEVEMENTS, evaluateAchievements, type AchievementDef, type AchievementStatsSnapshot } from './achievements';
import { LEVELS, loadProgress, saveLevelProgress, type SaveLevelStats } from './levels';
import { COSMETIC_REWARDS, mergeBirdMastery, sanitizeBirdMastery } from './mastery';
import {
  BIRD_TYPES,
  type AchievementId,
  type BirdType,
  type ChallengeType,
  type CharacterMasteryStats,
  type CosmeticId,
  type LevelChallengeRecord,
  type LevelProgress,
} from './types';

export const SAVE_STORAGE_KEY = 'featherfling2d_save_v2';
export const SAVE_SCHEMA_VERSION = 2 as const;

const VALID_ACHIEVEMENT_IDS = new Set<string>(ACHIEVEMENTS.map((a) => a.id));
const VALID_COSMETIC_IDS = new Set<string>(COSMETIC_REWARDS.map((c) => c.id));
const VALID_BIRD_SET = new Set<string>(BIRD_TYPES);
const VALID_LEVEL_ID_SET = new Set<number>(LEVELS.map((l) => l.id));
const VALID_CHALLENGE_TYPES = new Set<string>([
  'classic',
  'one_bird',
  'limited_ability',
  'destruction',
  'accuracy',
  'score',
  'time_trial',
]);

export interface SaveDataV2 {
  version: 2;
  levels: Record<number, LevelProgress>;
  mastery: Partial<Record<BirdType, CharacterMasteryStats>>;
  achievements: Partial<Record<AchievementId, { unlockedAt: number }>>;
  stats: AchievementStatsSnapshot;
  selectedCosmetic: CosmeticId;
  unlockedCosmetics: CosmeticId[];
}

export function createEmptySaveData(): SaveDataV2 {
  return {
    version: SAVE_SCHEMA_VERSION,
    levels: {},
    mastery: {},
    achievements: {},
    stats: {
      totalLaunches: 0,
      totalAbilities: 0,
      totalBlocksDestroyed: 0,
      totalPigsEliminated: 0,
      totalBlasts: 0,
      bestSingleRunCombo: 0,
    },
    selectedCosmetic: 'classic',
    unlockedCosmetics: ['classic'],
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeInt(value: unknown, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.min(max, Math.floor(value));
}

function sanitizeChallenges(
  raw: unknown,
): Partial<Record<ChallengeType, LevelChallengeRecord>> | undefined {
  if (!isPlainObject(raw)) return undefined;
  const out: Partial<Record<ChallengeType, LevelChallengeRecord>> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!VALID_CHALLENGE_TYPES.has(k) || !isPlainObject(v)) continue;
    const rec: LevelChallengeRecord = {
      completed: Boolean(v.completed),
      bestScore: safeInt(v.bestScore),
      attempts: Math.max(1, safeInt(v.attempts) || 1),
    };
    if (typeof v.bestValue === 'number' && Number.isFinite(v.bestValue)) {
      rec.bestValue = Math.max(0, v.bestValue);
    }
    out[k as ChallengeType] = rec;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function validateSaveData(raw: unknown): SaveDataV2 {
  const base = createEmptySaveData();
  if (!isPlainObject(raw)) return base;

  // Validate levels map
  if (isPlainObject(raw.levels)) {
    for (const [key, entry] of Object.entries(raw.levels)) {
      if (!/^\d+$/.test(key)) continue;
      const levelId = Number(key);
      if (!VALID_LEVEL_ID_SET.has(levelId) || !isPlainObject(entry)) continue;
      if (typeof entry.stars !== 'number' || !Number.isFinite(entry.stars)) continue;
      if (typeof entry.bestScore !== 'number' || !Number.isFinite(entry.bestScore)) continue;

      const rec: LevelProgress = {
        stars: Math.min(3, Math.max(0, Math.trunc(entry.stars))),
        bestScore: safeInt(entry.bestScore),
      };
      if (typeof entry.completed === 'boolean') rec.completed = entry.completed;
      if (typeof entry.bonusComplete === 'boolean') rec.bonusComplete = entry.bonusComplete;
      if (typeof entry.bestDestructionPct === 'number' && Number.isFinite(entry.bestDestructionPct)) {
        rec.bestDestructionPct = Math.min(100, Math.max(0, Math.round(entry.bestDestructionPct)));
      }
      if (typeof entry.bestAccuracyPct === 'number' && Number.isFinite(entry.bestAccuracyPct)) {
        rec.bestAccuracyPct = Math.min(100, Math.max(0, Math.round(entry.bestAccuracyPct)));
      }
      if (typeof entry.fewestBirdsUsed === 'number' && Number.isFinite(entry.fewestBirdsUsed) && entry.fewestBirdsUsed >= 1) {
        rec.fewestBirdsUsed = Math.floor(entry.fewestBirdsUsed);
      }
      if (entry.rank === 'S' || entry.rank === 'A' || entry.rank === 'B' || entry.rank === 'C') {
        rec.rank = entry.rank;
      }
      if (typeof entry.attempts === 'number' && Number.isFinite(entry.attempts) && entry.attempts >= 1) {
        rec.attempts = Math.floor(entry.attempts);
      }
      if (entry.challengeComplete === true) rec.challengeComplete = true;
      if (typeof entry.challengeBestScore === 'number' && Number.isFinite(entry.challengeBestScore) && entry.challengeBestScore >= 0) {
        rec.challengeBestScore = safeInt(entry.challengeBestScore);
      }
      const ch = sanitizeChallenges(entry.challenges);
      if (ch) rec.challenges = ch;
      base.levels[levelId] = rec;
    }
  }

  // Validate character mastery
  if (isPlainObject(raw.mastery)) {
    for (const [birdKey, stats] of Object.entries(raw.mastery)) {
      if (!VALID_BIRD_SET.has(birdKey)) continue;
      base.mastery[birdKey as BirdType] = sanitizeBirdMastery(stats);
    }
  }

  // Validate achievements
  if (isPlainObject(raw.achievements)) {
    for (const [achKey, meta] of Object.entries(raw.achievements)) {
      if (!VALID_ACHIEVEMENT_IDS.has(achKey) || !isPlainObject(meta)) continue;
      base.achievements[achKey as AchievementId] = {
        unlockedAt: safeInt(meta.unlockedAt) || Date.now(),
      };
    }
  }

  // Validate cumulative stats
  if (isPlainObject(raw.stats)) {
    base.stats = {
      totalLaunches: safeInt(raw.stats.totalLaunches),
      totalAbilities: safeInt(raw.stats.totalAbilities),
      totalBlocksDestroyed: safeInt(raw.stats.totalBlocksDestroyed),
      totalPigsEliminated: safeInt(raw.stats.totalPigsEliminated),
      totalBlasts: safeInt(raw.stats.totalBlasts),
      bestSingleRunCombo: safeInt(raw.stats.bestSingleRunCombo),
    };
  }

  // Validate cosmetics
  const unlockedSet = new Set<CosmeticId>(['classic']);
  if (Array.isArray(raw.unlockedCosmetics)) {
    for (const id of raw.unlockedCosmetics) {
      if (typeof id === 'string' && VALID_COSMETIC_IDS.has(id)) {
        unlockedSet.add(id as CosmeticId);
      }
    }
  }
  base.unlockedCosmetics = Array.from(unlockedSet);

  if (
    typeof raw.selectedCosmetic === 'string' &&
    VALID_COSMETIC_IDS.has(raw.selectedCosmetic) &&
    unlockedSet.has(raw.selectedCosmetic as CosmeticId)
  ) {
    base.selectedCosmetic = raw.selectedCosmetic as CosmeticId;
  }

  return base;
}

/**
 * Loads the versioned v2 save record, seamlessly migrating legacy v1 progress
 * (`featherfling2d_progress_v1`) when no v2 record exists yet.
 */
export function loadSaveData(): SaveDataV2 {
  try {
    const rawV2 = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (rawV2) {
      const parsed: unknown = JSON.parse(rawV2);
      const data = validateSaveData(parsed);
      // Merge any v1 entries that are newer/present (defensive for tests/imports)
      const legacy = loadProgress();
      for (const [key, entry] of Object.entries(legacy)) {
        const levelId = Number(key);
        if (!data.levels[levelId] && entry) {
          data.levels[levelId] = { ...entry };
        }
      }
      return data;
    }

    // Migrate legacy v1 progress into versioned v2 schema
    const legacy = loadProgress();
    const migrated = createEmptySaveData();
    migrated.levels = { ...legacy };
    if (Object.keys(legacy).length > 0) {
      persistSaveData(migrated);
    }
    return migrated;
  } catch {
    return createEmptySaveData();
  }
}

export function persistSaveData(data: SaveDataV2): void {
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota or privacy-mode storage errors
  }
}

/**
 * Records an individual bird shot's mastery contribution & global stats,
 * returning any newly unlocked achievements.
 */
export function recordBirdShotProgress(
  bird: BirdType,
  delta: Partial<CharacterMasteryStats>,
  extraStats?: { blasts?: number; peakCombo?: number },
): { save: SaveDataV2; newlyUnlocked: AchievementDef[] } {
  const data = loadSaveData();
  data.mastery[bird] = mergeBirdMastery(data.mastery[bird], delta);
  data.stats.totalLaunches += Math.max(0, Math.floor(delta.launches ?? 0));
  data.stats.totalAbilities += Math.max(0, Math.floor(delta.abilitiesUsed ?? 0));
  data.stats.totalBlocksDestroyed += Math.max(0, Math.floor(delta.blocksDestroyed ?? 0));
  data.stats.totalPigsEliminated += Math.max(0, Math.floor(delta.pigsEliminated ?? 0));
  data.stats.totalBlasts += Math.max(0, Math.floor(extraStats?.blasts ?? 0));
  if (extraStats?.peakCombo && extraStats.peakCombo > data.stats.bestSingleRunCombo) {
    data.stats.bestSingleRunCombo = Math.floor(extraStats.peakCombo);
  }

  const evalRes = evaluateAchievements({
    levels: data.levels,
    stats: data.stats,
    existingUnlocked: data.achievements,
  });
  const now = Date.now();
  for (const ach of evalRes.newlyUnlocked) {
    data.achievements[ach.id] = { unlockedAt: now };
  }
  const cosSet = new Set<CosmeticId>([...data.unlockedCosmetics, ...evalRes.unlockedCosmetics]);
  data.unlockedCosmetics = Array.from(cosSet);

  persistSaveData(data);
  return { save: data, newlyUnlocked: evalRes.newlyUnlocked };
}

/**
 * Saves a campaign or challenge level result into both v2 save storage and
 * legacy v1 progress mirror without letting challenge rewards overwrite normal records.
 */
export function saveCampaignOrChallengeResult(
  levelId: number,
  stars: number,
  score: number,
  bonusComplete: boolean,
  stats: SaveLevelStats,
  challengeInfo?: {
    type: ChallengeType;
    completed: boolean;
    metricValue?: number;
  },
): { save: SaveDataV2; newlyUnlocked: AchievementDef[] } {
  // Update legacy v1 progress mirror via existing tested helper
  const updatedLegacy = saveLevelProgress(levelId, stars, score, bonusComplete, {
    ...stats,
    ...(challengeInfo && !challengeInfo.completed ? { challengeComplete: false } : {}),
  });

  const data = loadSaveData();
  const prevLevel = data.levels[levelId] ?? { stars: 0, bestScore: 0 };
  const mergedLevel: LevelProgress = {
    ...(updatedLegacy[levelId] ?? prevLevel),
    ...(prevLevel.challenges ? { challenges: { ...prevLevel.challenges } } : {}),
  };

  if (challengeInfo) {
    const challenges = { ...(mergedLevel.challenges ?? {}) };
    const prevRec = challenges[challengeInfo.type];
    const nextRec: LevelChallengeRecord = {
      completed: Boolean(prevRec?.completed || challengeInfo.completed),
      bestScore: Math.max(prevRec?.bestScore ?? 0, safeInt(score)),
      attempts: (prevRec?.attempts ?? 0) + 1,
    };
    if (challengeInfo.metricValue !== undefined && Number.isFinite(challengeInfo.metricValue)) {
      if (challengeInfo.type === 'time_trial' || challengeInfo.type === 'one_bird') {
        nextRec.bestValue =
          prevRec?.bestValue !== undefined
            ? Math.min(prevRec.bestValue, challengeInfo.metricValue)
            : challengeInfo.metricValue;
      } else {
        nextRec.bestValue = Math.max(prevRec?.bestValue ?? 0, challengeInfo.metricValue);
      }
    } else if (prevRec?.bestValue !== undefined) {
      nextRec.bestValue = prevRec.bestValue;
    }
    challenges[challengeInfo.type] = nextRec;
    mergedLevel.challenges = challenges;
    if (challengeInfo.completed) {
      mergedLevel.challengeComplete = true;
      mergedLevel.challengeBestScore = Math.max(
        mergedLevel.challengeBestScore ?? 0,
        safeInt(score),
      );
    }
  }

  data.levels[levelId] = mergedLevel;

  // Evaluate achievements idempotently
  const evalRes = evaluateAchievements({
    levels: data.levels,
    stats: data.stats,
    existingUnlocked: data.achievements,
  });
  const now = Date.now();
  for (const ach of evalRes.newlyUnlocked) {
    data.achievements[ach.id] = { unlockedAt: now };
  }
  const cosSet = new Set<CosmeticId>([...data.unlockedCosmetics, ...evalRes.unlockedCosmetics]);
  data.unlockedCosmetics = Array.from(cosSet);

  persistSaveData(data);
  return { save: data, newlyUnlocked: evalRes.newlyUnlocked };
}

export function selectActiveCosmetic(cosmeticId: CosmeticId): SaveDataV2 {
  const data = loadSaveData();
  if (data.unlockedCosmetics.includes(cosmeticId)) {
    data.selectedCosmetic = cosmeticId;
    persistSaveData(data);
  }
  return data;
}

export function syncAchievementsFromCurrentSave(): {
  save: SaveDataV2;
  newlyUnlocked: AchievementDef[];
} {
  const data = loadSaveData();
  const evalRes = evaluateAchievements({
    levels: data.levels,
    stats: data.stats,
    existingUnlocked: data.achievements,
  });
  let changed = false;
  const now = Date.now();
  for (const ach of evalRes.newlyUnlocked) {
    data.achievements[ach.id] = { unlockedAt: now };
    changed = true;
  }
  const cosSet = new Set<CosmeticId>([...data.unlockedCosmetics, ...evalRes.unlockedCosmetics]);
  if (cosSet.size !== data.unlockedCosmetics.length) {
    data.unlockedCosmetics = Array.from(cosSet);
    changed = true;
  }
  if (changed) persistSaveData(data);
  return { save: data, newlyUnlocked: evalRes.newlyUnlocked };
}
