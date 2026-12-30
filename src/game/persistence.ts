import { ACHIEVEMENTS, evaluateAchievements, type AchievementDef, type AchievementStatsSnapshot } from './achievements';
import { getPreviousDateKey } from './dailyChallenge';
import { LEVELS, loadProgress, saveLevelProgress, type SaveLevelStats } from './levels';
import { COSMETIC_REWARDS, mergeBirdMastery, sanitizeBirdMastery } from './mastery';
import {
  sanitizeLoadout,
  type CustomizationLoadout,
} from './customization';
import {
  applySpeedrunResult,
  mergeLeaderboardEntries,
  sanitizeLeaderboardEntry,
  sanitizeRunReplay,
  sanitizeSpeedrunStats,
  shouldReplaceBestReplay,
  type LeaderboardEntry,
  type RunReplayDef,
  type SpeedrunStats,
} from './replays';
import {
  BIRD_TYPES,
  type AchievementId,
  type BirdType,
  type ChallengeType,
  type CharacterMasteryStats,
  type CosmeticId,
  type LevelChallengeRecord,
  type LevelProgress,
  type ThemeId,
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

export interface DailyProgressRecord {
  streak: number;
  bestStreak: number;
  totalCompleted: number;
  lastCompletedDate?: string;
  bestScoreByDate: Record<string, number>;
}

export interface EndlessProgressRecord {
  bestWave: number;
  bestScore: number;
  totalWavesCleared: number;
}

export interface BossProgressRecord {
  defeated: boolean;
  bestScore: number;
  bestBirdsUsed: number;
  attempts: number;
}

export interface SaveDataV2 {
  version: 2;
  levels: Record<number, LevelProgress>;
  mastery: Partial<Record<BirdType, CharacterMasteryStats>>;
  achievements: Partial<Record<AchievementId, { unlockedAt: number }>>;
  stats: AchievementStatsSnapshot;
  selectedCosmetic: CosmeticId;
  unlockedCosmetics: CosmeticId[];
  daily?: DailyProgressRecord;
  endless?: EndlessProgressRecord;
  bosses?: Partial<Record<ThemeId, BossProgressRecord>>;
  replays?: Record<string, RunReplayDef>;
  speedrun?: SpeedrunStats;
  leaderboard?: LeaderboardEntry[];
  customization?: CustomizationLoadout;
  playerTag?: string;
  weekly?: {
    totalCompleted: number;
    lastCompletedWeek?: string;
    bestScoreByWeek: Record<string, number>;
  };
}

export function createEmptyDailyRecord(): DailyProgressRecord {
  return {
    streak: 0,
    bestStreak: 0,
    totalCompleted: 0,
    bestScoreByDate: {},
  };
}

export function createEmptyEndlessRecord(): EndlessProgressRecord {
  return {
    bestWave: 0,
    bestScore: 0,
    totalWavesCleared: 0,
  };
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

  if (isPlainObject(raw.daily)) {
    const bestScoreByDate: Record<string, number> = {};
    if (isPlainObject(raw.daily.bestScoreByDate)) {
      for (const [dateKey, val] of Object.entries(raw.daily.bestScoreByDate)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && typeof val === 'number' && Number.isFinite(val)) {
          bestScoreByDate[dateKey] = safeInt(val);
        }
      }
    }
    base.daily = {
      streak: safeInt(raw.daily.streak),
      bestStreak: safeInt(raw.daily.bestStreak),
      totalCompleted: safeInt(raw.daily.totalCompleted),
      ...(typeof raw.daily.lastCompletedDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(raw.daily.lastCompletedDate)
        ? { lastCompletedDate: raw.daily.lastCompletedDate }
        : {}),
      bestScoreByDate,
    };
  }

  if (isPlainObject(raw.endless)) {
    base.endless = {
      bestWave: safeInt(raw.endless.bestWave),
      bestScore: safeInt(raw.endless.bestScore),
      totalWavesCleared: safeInt(raw.endless.totalWavesCleared),
    };
  }

  if (isPlainObject(raw.bosses)) {
    const validThemes: ThemeId[] = ['meadow', 'canyon', 'alpine'];
    const bosses: Partial<Record<ThemeId, BossProgressRecord>> = {};
    for (const theme of validThemes) {
      const entry = raw.bosses[theme];
      if (!isPlainObject(entry)) continue;
      bosses[theme] = {
        defeated: Boolean(entry.defeated),
        bestScore: safeInt(entry.bestScore),
        bestBirdsUsed: safeInt(entry.bestBirdsUsed),
        attempts: Math.max(1, safeInt(entry.attempts) || 1),
      };
    }
    if (Object.keys(bosses).length > 0) {
      base.bosses = bosses;
    }
  }

  if (isPlainObject(raw.replays)) {
    const replays: Record<string, RunReplayDef> = {};
    for (const [scopeKey, entry] of Object.entries(raw.replays)) {
      const sanitized = sanitizeRunReplay(entry);
      if (sanitized) replays[scopeKey] = sanitized;
    }
    if (Object.keys(replays).length > 0) {
      base.replays = replays;
    }
  }

  if (raw.speedrun) {
    const speedrun = sanitizeSpeedrunStats(raw.speedrun);
    if (speedrun) base.speedrun = speedrun;
  }

  if (Array.isArray(raw.leaderboard)) {
    const entries: LeaderboardEntry[] = [];
    for (const item of raw.leaderboard) {
      const sanitized = sanitizeLeaderboardEntry(item);
      if (sanitized) entries.push(sanitized);
    }
    if (entries.length > 0) {
      base.leaderboard = entries;
    }
  }

  if (isPlainObject(raw.customization)) {
    base.customization = sanitizeLoadout(raw.customization);
  }

  if (typeof raw.playerTag === 'string') {
    const cleanTag = raw.playerTag.trim().slice(0, 20);
    if (cleanTag) base.playerTag = cleanTag;
  }

  if (isPlainObject(raw.weekly)) {
    const bestScoreByWeek: Record<string, number> = {};
    if (isPlainObject(raw.weekly.bestScoreByWeek)) {
      for (const [weekKey, val] of Object.entries(raw.weekly.bestScoreByWeek)) {
        if (/^\d{4}-W\d{2}$/.test(weekKey) && typeof val === 'number' && Number.isFinite(val)) {
          bestScoreByWeek[weekKey] = safeInt(val);
        }
      }
    }
    base.weekly = {
      totalCompleted: safeInt(raw.weekly.totalCompleted),
      ...(typeof raw.weekly.lastCompletedWeek === 'string' &&
      /^\d{4}-W\d{2}$/.test(raw.weekly.lastCompletedWeek)
        ? { lastCompletedWeek: raw.weekly.lastCompletedWeek }
        : {}),
      bestScoreByWeek,
    };
  }

  return base;
}

function applyAchievementSync(data: SaveDataV2): {
  newlyUnlocked: AchievementDef[];
  changed: boolean;
} {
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
  return { newlyUnlocked: evalRes.newlyUnlocked, changed };
}

/**
 * Pure migration from legacy v1 level-progress map (`featherfling2d_progress_v1`)
 * into the current versioned v2 save schema without side effects.
 */
export function migrateV1ToV2(legacy: Record<number, LevelProgress>): SaveDataV2 {
  const base = createEmptySaveData();
  base.levels = validateSaveData({ version: SAVE_SCHEMA_VERSION, levels: legacy }).levels;
  return base;
}

/**
 * Pure schema-version dispatcher for persisted save payloads.
 * Future schema bumps (v3+) should add an explicit `case` here rather than
 * relying on implicit field defaults.
 */
export function deserializeSaveRecord(
  parsed: unknown,
  legacy: Record<number, LevelProgress> = {},
): { data: SaveDataV2; changed: boolean } {
  const rawVersion = isPlainObject(parsed) ? parsed.version : undefined;

  switch (rawVersion) {
    case 2: {
      const data = validateSaveData(parsed);
      let mergedLegacy = false;
      // Merge any v1 entries that are missing in v2 (defensive for tests/imports)
      for (const [key, entry] of Object.entries(legacy)) {
        const levelId = Number(key);
        if (!data.levels[levelId] && entry) {
          data.levels[levelId] = { ...entry };
          mergedLegacy = true;
        }
      }
      return { data, changed: mergedLegacy };
    }
    default: {
      // Unversioned or legacy payload: validate any usable v2-shaped fields,
      // then backfill missing level entries from v1 progress.
      const base = migrateV1ToV2(legacy);
      if (isPlainObject(parsed)) {
        const validated = validateSaveData(parsed);
        const mergedLevels: Record<number, LevelProgress> = { ...base.levels, ...validated.levels };
        return {
          data: {
            ...validated,
            version: SAVE_SCHEMA_VERSION,
            levels: mergedLevels,
          },
          changed: true,
        };
      }
      return { data: base, changed: Object.keys(base.levels).length > 0 };
    }
  }
}

/**
 * Loads the versioned v2 save record, seamlessly migrating legacy v1 progress
 * (`featherfling2d_progress_v1`) when no v2 record exists yet and syncing any
 * earned achievements and cosmetic rewards.
 */
export function loadSaveData(): SaveDataV2 {
  try {
    const rawV2 = window.localStorage.getItem(SAVE_STORAGE_KEY);
    const legacy = loadProgress();
    if (rawV2) {
      const parsed: unknown = JSON.parse(rawV2);
      const { data, changed: migrationChanged } = deserializeSaveRecord(parsed, legacy);
      const syncRes = applyAchievementSync(data);
      if (migrationChanged || syncRes.changed) {
        persistSaveData(data);
      }
      return data;
    }

    // Migrate legacy v1 progress into versioned v2 schema
    const migrated = migrateV1ToV2(legacy);
    if (Object.keys(migrated.levels).length > 0) {
      applyAchievementSync(migrated);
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
    // Quota fallback: prune oldest cached ghost replays while preserving all progress & records
    if (data.replays) {
      const entries = Object.entries(data.replays).sort(
        (a, b) => (b[1].recordedAt ?? 0) - (a[1].recordedAt ?? 0),
      );
      const keepCount = Math.floor(entries.length / 2);
      const pruned: Record<string, RunReplayDef> = {};
      for (let i = 0; i < keepCount; i++) {
        pruned[entries[i][0]] = entries[i][1];
      }
      const slim: SaveDataV2 = {
        ...data,
        replays: keepCount > 0 ? pruned : undefined,
      };
      try {
        window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(slim));
      } catch {
        // Privacy mode or storage completely unavailable — fail safely without crashing gameplay
      }
    }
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

  const { newlyUnlocked } = applyAchievementSync(data);
  persistSaveData(data);
  return { save: data, newlyUnlocked };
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
    /** True when the run ended in failure (e.g. Time Trial timeout) rather than a level clear. */
    failed?: boolean;
  },
): { save: SaveDataV2; newlyUnlocked: AchievementDef[] } {
  if (challengeInfo?.failed) {
    const data = loadSaveData();
    const prevLevel = data.levels[levelId] ?? { stars: 0, bestScore: 0 };
    const challenges = { ...(prevLevel.challenges ?? {}) };
    const prevRec = challenges[challengeInfo.type];
    const nextRec: LevelChallengeRecord = {
      completed: Boolean(prevRec?.completed),
      bestScore: prevRec?.bestScore ?? 0,
      attempts: (prevRec?.attempts ?? 0) + 1,
    };
    if (prevRec?.bestValue !== undefined) {
      nextRec.bestValue = prevRec.bestValue;
    }
    challenges[challengeInfo.type] = nextRec;
    data.levels[levelId] = {
      ...prevLevel,
      challenges,
    };
    persistSaveData(data);
    return { save: data, newlyUnlocked: [] };
  }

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
  const { newlyUnlocked } = applyAchievementSync(data);
  persistSaveData(data);
  return { save: data, newlyUnlocked };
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
  const { newlyUnlocked, changed } = applyAchievementSync(data);
  if (changed) persistSaveData(data);
  return { save: data, newlyUnlocked };
}

/**
 * Records a completed Daily Challenge run without overwriting normal campaign records.
 * Consecutive calendar days increment the streak idempotently once per date key.
 */
export function recordDailyChallengeResult(
  dateKey: string,
  score: number,
  completed: boolean,
): SaveDataV2 {
  const data = loadSaveData();
  const daily = data.daily
    ? { ...data.daily, bestScoreByDate: { ...data.daily.bestScoreByDate } }
    : createEmptyDailyRecord();

  const cleanScore = safeInt(score);
  if (completed && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    const prevDateScore = daily.bestScoreByDate[dateKey] ?? 0;
    daily.bestScoreByDate[dateKey] = Math.max(prevDateScore, cleanScore);

    if (daily.lastCompletedDate !== dateKey) {
      const yesterday = getPreviousDateKey(dateKey);
      daily.streak = daily.lastCompletedDate === yesterday ? daily.streak + 1 : 1;
      daily.bestStreak = Math.max(daily.bestStreak, daily.streak);
      daily.totalCompleted += 1;
      daily.lastCompletedDate = dateKey;
    }
  }

  data.daily = daily;
  persistSaveData(data);
  return data;
}

/**
 * Records a cleared Endless Siege wave and updates personal best wave/score locally.
 */
export function recordEndlessWaveResult(
  wave: number,
  cumulativeScore: number,
): SaveDataV2 {
  const data = loadSaveData();
  const endless = data.endless ? { ...data.endless } : createEmptyEndlessRecord();
  const cleanWave = Math.max(1, safeInt(wave));
  const cleanScore = safeInt(cumulativeScore);

  endless.bestWave = Math.max(endless.bestWave, cleanWave);
  endless.bestScore = Math.max(endless.bestScore, cleanScore);
  endless.totalWavesCleared += 1;

  data.endless = endless;
  persistSaveData(data);
  return data;
}

/**
 * Records a Biome Boss encounter outcome (victory or attempt) without altering campaign level records.
 */
export function recordBossResult(
  theme: ThemeId,
  result: { defeated: boolean; score: number; birdsUsed: number },
): SaveDataV2 {
  const data = loadSaveData();
  const bosses: Partial<Record<ThemeId, BossProgressRecord>> = { ...(data.bosses ?? {}) };
  const prev = bosses[theme];
  const cleanScore = safeInt(result.score);
  const cleanBirds = Math.max(0, safeInt(result.birdsUsed));

  const nextBestBirds =
    result.defeated && cleanBirds > 0
      ? prev && prev.bestBirdsUsed > 0
        ? Math.min(prev.bestBirdsUsed, cleanBirds)
        : cleanBirds
      : (prev?.bestBirdsUsed ?? 0);

  bosses[theme] = {
    defeated: Boolean(prev?.defeated || result.defeated),
    bestScore: result.defeated ? Math.max(prev?.bestScore ?? 0, cleanScore) : (prev?.bestScore ?? 0),
    bestBirdsUsed: nextBestBirds,
    attempts: (prev?.attempts ?? 0) + 1,
  };

  data.bosses = bosses;
  persistSaveData(data);
  return data;
}

export interface CompetitionSaveResult {
  save: SaveDataV2;
  isNewBestReplay: boolean;
  isNewSpeedrunBest: boolean;
  bestTimeSec: number;
  scopeRank: number;
}

/**
 * Atomically saves a best-run ghost replay (when beating best score or tying faster),
 * updates speedrun timing statistics, and records a leaderboard-ready entry.
 */
export function recordRunReplayAndCompetition(
  replay: RunReplayDef,
  stars: number,
  playerTag = 'You',
): CompetitionSaveResult {
  const data = loadSaveData();
  const replays: Record<string, RunReplayDef> = { ...(data.replays ?? {}) };
  const isNewBestReplay = shouldReplaceBestReplay(replays[replay.scopeKey], replay);
  if (isNewBestReplay) {
    replays[replay.scopeKey] = replay;
    data.replays = replays;
  }

  const speedrunRes = applySpeedrunResult(
    data.speedrun,
    replay.levelId,
    replay.durationSec,
    replay.mode,
  );
  data.speedrun = speedrunRes.stats;

  const entry: LeaderboardEntry = {
    id: `${replay.scopeKey}:${replay.recordedAt}:${replay.score}`,
    levelId: replay.levelId,
    mode: replay.mode,
    scopeKey: replay.scopeKey,
    score: safeInt(replay.score),
    rank: replay.rank,
    stars: Math.min(3, Math.max(0, Math.trunc(stars))),
    birdsUsed: Math.max(0, safeInt(replay.birdsUsed)),
    accuracyPct: Math.min(100, Math.max(0, Math.round(replay.accuracyPct))),
    destructionPct: Math.min(100, Math.max(0, Math.round(replay.destructionPct))),
    clearTimeSec: Math.max(0.1, Math.round(replay.durationSec * 100) / 100),
    recordedAt: replay.recordedAt,
    playerTag: (playerTag === 'You' && data.playerTag ? data.playerTag : playerTag).trim().slice(0, 20) || 'You',
  };

  const merged = mergeLeaderboardEntries(data.leaderboard ?? [], entry, 5);
  data.leaderboard = merged.entries;

  persistSaveData(data);
  const bestTimeSec =
    replay.mode === 'campaign'
      ? (speedrunRes.stats.fastestByLevel[replay.levelId] ?? replay.durationSec)
      : (speedrunRes.stats.bestTimeSec ?? replay.durationSec);

  return {
    save: data,
    isNewBestReplay,
    isNewSpeedrunBest: speedrunRes.isNewBest,
    bestTimeSec,
    scopeRank: merged.scopeRank,
  };
}

export function getBestRunReplay(scopeKey: string): RunReplayDef | null {
  const data = loadSaveData();
  return data.replays?.[scopeKey] ?? null;
}

export interface PersonalRecordsSummary {
  totalCampaignScore: number;
  totalStars: number;
  bestAccuracyPct: number;
  bestDestructionPct: number;
  fastestClearSec?: number;
  averageClearSec?: number;
  totalClearedRuns: number;
  bossesDefeated: number;
  dailyBestStreak: number;
  endlessBestWave: number;
  endlessBestScore: number;
}

export function getPersonalRecordsSummary(saveData: SaveDataV2): PersonalRecordsSummary {
  let totalCampaignScore = 0;
  let totalStars = 0;
  let bestAccuracyPct = 0;
  let bestDestructionPct = 0;
  for (const lv of Object.values(saveData.levels)) {
    totalCampaignScore += lv.bestScore ?? 0;
    totalStars += lv.stars ?? 0;
    if ((lv.bestAccuracyPct ?? 0) > bestAccuracyPct) bestAccuracyPct = lv.bestAccuracyPct ?? 0;
    if ((lv.bestDestructionPct ?? 0) > bestDestructionPct) {
      bestDestructionPct = lv.bestDestructionPct ?? 0;
    }
  }
  return {
    totalCampaignScore,
    totalStars,
    bestAccuracyPct,
    bestDestructionPct,
    fastestClearSec: saveData.speedrun?.bestTimeSec,
    averageClearSec: saveData.speedrun?.averageTimeSec,
    totalClearedRuns: saveData.speedrun?.totalClearedRuns ?? 0,
    bossesDefeated: Object.values(saveData.bosses ?? {}).filter((b) => b?.defeated).length,
    dailyBestStreak: saveData.daily?.bestStreak ?? 0,
    endlessBestWave: saveData.endless?.bestWave ?? 0,
    endlessBestScore: saveData.endless?.bestScore ?? 0,
  };
}

export function updateCustomizationLoadout(
  patch: Partial<CustomizationLoadout>,
): SaveDataV2 {
  const data = loadSaveData();
  const current = sanitizeLoadout(data.customization);
  data.customization = sanitizeLoadout({ ...current, ...patch });
  persistSaveData(data);
  return data;
}

export function recordWeeklyChallengeResult(
  weekKey: string,
  score: number,
  completed: boolean,
): SaveDataV2 {
  const data = loadSaveData();
  const weekly = data.weekly
    ? { ...data.weekly, bestScoreByWeek: { ...data.weekly.bestScoreByWeek } }
    : { totalCompleted: 0, bestScoreByWeek: {} };

  const cleanScore = safeInt(score);
  if (completed && /^\d{4}-W\d{2}$/.test(weekKey)) {
    weekly.bestScoreByWeek[weekKey] = Math.max(weekly.bestScoreByWeek[weekKey] ?? 0, cleanScore);
    if (weekly.lastCompletedWeek !== weekKey) {
      weekly.totalCompleted += 1;
      weekly.lastCompletedWeek = weekKey;
    }
  }

  data.weekly = weekly;
  persistSaveData(data);
  return data;
}

export function updatePlayerProfileTag(rawTag: string): SaveDataV2 {
  const data = loadSaveData();
  const clean = rawTag.replace(/\s+/g, ' ').trim().slice(0, 20);
  data.playerTag = clean || 'You';
  persistSaveData(data);
  return data;
}


