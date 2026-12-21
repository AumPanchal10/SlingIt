import {
  PIG_STATS,
  WORLD_2D,
  type BlockDef,
  type BlockMaterial,
  type LevelDef,
  type LevelProgress,
  type PigDef,
  type PigType,
} from './types';

const STORAGE_KEY = 'featherfling2d_progress_v1';
const G = WORLD_2D.GROUND_Y;

/** Places a block whose BOTTOM edge rests at `bottomY` (measured down from top, or pass `G - elevation`). */
function b(
  x: number,
  elevation: number,
  w: number,
  h: number,
  material: BlockMaterial,
  angle = 0,
): BlockDef {
  return { x, y: G - elevation - h / 2, w, h, material, angle };
}

/** Places a pig whose BOTTOM rests at `elevation` pixels above ground. */
function p(x: number, elevation: number, type: PigType = 'scout'): PigDef {
  return { x, y: G - elevation - PIG_STATS[type].radius, type };
}

/** Places a standard 48x48 TNT crate resting at `elevation` pixels above ground. */
function tnt(x: number, elevation: number): BlockDef {
  return b(x, elevation, 48, 48, 'tnt');
}

export const LEVELS: LevelDef[] = [
  // Level 1: Meadow Outpost
  {
    id: 1,
    name: 'Meadow Outpost',
    subtitle: 'Topple your first timber shelter',
    theme: 'meadow',
    birds: ['ruby', 'ruby', 'zephyr'],
    starThresholds: [6000, 11000, 17000],
    blocks: [
      b(940, 0, 22, 110, 'wood'),
      b(1060, 0, 22, 110, 'wood'),
      b(1000, 110, 160, 22, 'wood'),
      b(965, 132, 20, 74, 'glass'),
      b(1035, 132, 20, 74, 'glass'),
      b(1000, 206, 110, 20, 'wood'),
      // Small side crate
      b(1145, 0, 44, 44, 'wood'),
    ],
    pigs: [p(1000, 0, 'scout'), p(1000, 132, 'scout')],
  },

  // Level 2: Twin Timber Towers
  {
    id: 2,
    name: 'Twin Timber',
    subtitle: 'Knock the first tower into the second',
    theme: 'meadow',
    birds: ['ruby', 'zephyr', 'ruby', 'ruby'],
    starThresholds: [10000, 16000, 23000],
    blocks: [
      // Left tower
      b(870, 0, 22, 116, 'wood'),
      b(966, 0, 22, 116, 'wood'),
      b(918, 116, 134, 22, 'wood'),
      b(885, 138, 18, 80, 'glass'),
      b(951, 138, 18, 80, 'glass'),
      b(918, 218, 108, 20, 'wood'),
      // Right tower
      b(1100, 0, 22, 116, 'wood'),
      b(1196, 0, 22, 116, 'wood'),
      b(1148, 116, 134, 22, 'wood'),
      b(1115, 138, 18, 80, 'wood'),
      b(1181, 138, 18, 80, 'wood'),
      b(1148, 218, 108, 20, 'wood'),
      // Glass bridge linking them
      b(1033, 116, 112, 18, 'glass'),
    ],
    pigs: [p(918, 0, 'scout'), p(1033, 134, 'scout'), p(1148, 0, 'scout')],
  },

  // Level 3: Sunlit Glasshouse
  {
    id: 3,
    name: 'Sunlit Glasshouse',
    subtitle: 'Shatter the glass to spark the TNT crate',
    theme: 'meadow',
    birds: ['zephyr', 'ruby', 'boomer', 'ruby'],
    starThresholds: [11000, 18000, 26000],
    blocks: [
      // Outer glass conservatory
      b(880, 0, 20, 106, 'glass'),
      b(1130, 0, 20, 106, 'glass'),
      b(1005, 106, 290, 22, 'wood'),
      // Middle glass pillars
      b(955, 0, 18, 106, 'glass'),
      b(1055, 0, 18, 106, 'glass'),
      // Second floor glass arch
      b(935, 128, 20, 92, 'glass'),
      b(1075, 128, 20, 92, 'glass'),
      b(1005, 220, 182, 22, 'glass'),
      b(1005, 242, 48, 48, 'wood'),
      // TNT centerpiece
      tnt(1005, 0),
    ],
    pigs: [p(917, 0, 'scout'), p(1093, 0, 'scout'), p(1005, 128, 'guard')],
  },

  // Level 4: Cedar Watchtower
  {
    id: 4,
    name: 'Cedar Watchtower',
    subtitle: 'Crack the stone base to fell the spire',
    theme: 'meadow',
    birds: ['ruby', 'boulder', 'zephyr', 'ruby'],
    starThresholds: [13000, 20000, 29000],
    blocks: [
      // Front lookout shack
      b(820, 0, 22, 86, 'wood'),
      b(905, 0, 22, 86, 'wood'),
      b(862, 86, 124, 20, 'wood'),
      // Tall stone-based main watchtower
      b(1005, 0, 32, 74, 'stone'),
      b(1115, 0, 32, 74, 'stone'),
      b(1060, 74, 164, 22, 'wood'),
      b(1015, 96, 22, 104, 'wood'),
      b(1105, 96, 22, 104, 'wood'),
      b(1060, 200, 144, 22, 'wood'),
      b(1025, 222, 18, 92, 'glass'),
      b(1095, 222, 18, 92, 'glass'),
      b(1060, 314, 120, 20, 'wood'),
      // Side TNT stack
      b(1210, 0, 36, 98, 'wood'),
      tnt(1210, 98),
    ],
    pigs: [
      p(862, 0, 'scout'),
      p(1060, 96, 'scout'),
      p(1060, 222, 'guard'),
      p(1060, 334, 'scout'),
    ],
  },

  // Level 5: Redrock Span (Canyon Theme!)
  {
    id: 5,
    name: 'Redrock Span',
    subtitle: 'Chain a blast across the canyon bridge',
    theme: 'canyon',
    birds: ['boomer', 'zephyr', 'ruby', 'boulder'],
    starThresholds: [14000, 22000, 31000],
    blocks: [
      // Three stone/wood piers
      b(850, 0, 32, 114, 'stone'),
      b(1020, 0, 26, 114, 'wood'),
      b(1190, 0, 32, 114, 'stone'),
      // Two long bridge decks
      b(935, 114, 202, 22, 'wood'),
      b(1105, 114, 202, 22, 'wood'),
      // Upper left glass turret
      b(880, 136, 20, 90, 'glass'),
      b(976, 136, 20, 90, 'glass'),
      b(928, 226, 132, 20, 'wood'),
      // Upper right wood turret
      b(1064, 136, 20, 90, 'wood'),
      b(1160, 136, 20, 90, 'wood'),
      b(1112, 226, 132, 20, 'wood'),
      // TNT beneath center pier
      tnt(935, 0),
      tnt(1105, 0),
    ],
    pigs: [
      p(895, 0, 'scout'),
      p(1145, 0, 'scout'),
      p(928, 136, 'guard'),
      p(1112, 136, 'guard'),
    ],
  },

  // Level 6: Granite Bastion
  {
    id: 6,
    name: 'Granite Bastion',
    subtitle: 'Arc over the shield wall or smash straight through',
    theme: 'canyon',
    birds: ['boulder', 'boomer', 'zephyr', 'ruby'],
    starThresholds: [13000, 21000, 30000],
    blocks: [
      // Heavy front stone shield wall
      b(860, 0, 36, 110, 'stone'),
      b(860, 110, 34, 96, 'stone'),
      // Inner sanctuary
      b(980, 0, 24, 120, 'wood'),
      b(1160, 0, 24, 120, 'wood'),
      b(1070, 120, 224, 24, 'stone'),
      // Upper skylight tower
      b(1010, 144, 20, 88, 'glass'),
      b(1130, 144, 20, 88, 'glass'),
      b(1070, 232, 162, 22, 'wood'),
      // Sneaky TNT inside
      tnt(926, 0),
    ],
    pigs: [p(1035, 0, 'guard'), p(1105, 0, 'scout'), p(1070, 144, 'guard')],
  },

  // Level 7: Domino Mesa
  {
    id: 7,
    name: 'Domino Mesa',
    subtitle: 'One precise nudge triggers the cascade',
    theme: 'canyon',
    birds: ['zephyr', 'ruby', 'boomer', 'ruby'],
    starThresholds: [16000, 25000, 35000],
    blocks: [
      // Tall domino pillars
      b(775, 0, 24, 178, 'wood'),
      b(860, 0, 24, 178, 'wood'),
      b(945, 0, 24, 178, 'stone'),
      b(1030, 0, 22, 130, 'glass'),
      // Rear pig hall
      b(1135, 0, 24, 124, 'wood'),
      b(1275, 0, 24, 124, 'wood'),
      b(1205, 124, 184, 22, 'wood'),
      b(1155, 146, 20, 88, 'glass'),
      b(1255, 146, 20, 88, 'glass'),
      b(1205, 234, 140, 22, 'wood'),
      // Domino chain TNT
      tnt(1082, 0),
      tnt(1205, 0),
    ],
    pigs: [
      p(817, 0, 'scout'),
      p(902, 0, 'scout'),
      p(988, 0, 'scout'),
      p(1205, 146, 'guard'),
      p(1262, 0, 'guard'),
    ],
  },

  // Level 8: Pinecrest Keeps (Alpine Theme!)
  {
    id: 8,
    name: 'Pinecrest Keeps',
    subtitle: 'Crack the outer gate to reach the inner keep',
    theme: 'alpine',
    birds: ['boulder', 'zephyr', 'boomer', 'ruby', 'boomer'],
    starThresholds: [18000, 27000, 38000],
    blocks: [
      // Front stone keep
      b(840, 0, 28, 118, 'stone'),
      b(955, 0, 28, 118, 'stone'),
      b(897, 118, 164, 24, 'wood'),
      b(858, 142, 20, 92, 'wood'),
      b(936, 142, 20, 92, 'wood'),
      b(897, 234, 126, 22, 'stone'),
      // Mid courtyard TNT
      tnt(1035, 0),
      // Rear tall keep
      b(1115, 0, 28, 134, 'stone'),
      b(1255, 0, 28, 134, 'stone'),
      b(1185, 134, 190, 24, 'wood'),
      b(1135, 158, 22, 98, 'wood'),
      b(1235, 158, 22, 98, 'wood'),
      b(1185, 256, 152, 22, 'wood'),
      b(1185, 278, 52, 52, 'glass'),
    ],
    pigs: [
      p(897, 0, 'guard'),
      p(897, 142, 'scout'),
      p(1035, 48, 'scout'),
      p(1185, 0, 'guard'),
      p(1185, 158, 'scout'),
    ],
  },

  // Level 9: Frostspire Citadel (King Pig!)
  {
    id: 9,
    name: 'Frostspire Citadel',
    subtitle: 'Topple the royal frost hall',
    theme: 'alpine',
    birds: ['boulder', 'boomer', 'zephyr', 'boomer', 'ruby'],
    starThresholds: [21000, 31000, 43000],
    blocks: [
      // Outer glass terrace
      b(810, 0, 22, 102, 'glass'),
      b(905, 0, 22, 102, 'glass'),
      b(857, 102, 138, 22, 'wood'),
      // Center stone arch
      b(980, 0, 30, 128, 'stone'),
      b(1115, 0, 30, 128, 'stone'),
      b(1047, 128, 184, 24, 'stone'),
      b(998, 152, 20, 104, 'glass'),
      b(1096, 152, 20, 104, 'glass'),
      b(1047, 256, 148, 22, 'wood'),
      // Rear royal throne tower
      b(1205, 0, 30, 128, 'stone'),
      b(1325, 0, 30, 128, 'stone'),
      b(1265, 128, 168, 24, 'wood'),
      b(1220, 152, 20, 106, 'wood'),
      b(1310, 152, 20, 106, 'wood'),
      b(1265, 258, 144, 22, 'stone'),
      // TNT vaults
      tnt(942, 0),
      tnt(1160, 0),
    ],
    pigs: [
      p(857, 0, 'scout'),
      p(1047, 0, 'guard'),
      p(1047, 152, 'scout'),
      p(1265, 0, 'guard'),
      p(1265, 152, 'king'),
    ],
  },

  // Level 10: Grand Crown Fortress
  {
    id: 10,
    name: 'Crown Fortress',
    subtitle: 'Bring down the grand alpine stronghold',
    theme: 'alpine',
    birds: ['boulder', 'boomer', 'zephyr', 'boomer', 'boulder', 'ruby'],
    starThresholds: [26000, 38000, 52000],
    blocks: [
      // Front bastion wall
      b(785, 0, 32, 114, 'stone'),
      b(875, 0, 26, 114, 'wood'),
      b(830, 114, 140, 22, 'wood'),
      b(802, 136, 20, 86, 'glass'),
      b(858, 136, 20, 86, 'glass'),
      b(830, 222, 104, 20, 'wood'),
      // Grand center hall
      b(965, 0, 32, 136, 'stone'),
      b(1135, 0, 32, 136, 'stone'),
      b(1050, 136, 224, 26, 'wood'),
      b(985, 162, 24, 108, 'wood'),
      b(1115, 162, 24, 108, 'wood'),
      b(1050, 270, 184, 24, 'stone'),
      b(1005, 294, 18, 86, 'glass'),
      b(1095, 294, 18, 86, 'glass'),
      b(1050, 380, 134, 22, 'wood'),
      // Rear royal vault
      b(1225, 0, 30, 132, 'stone'),
      b(1345, 0, 30, 132, 'stone'),
      b(1285, 132, 166, 24, 'stone'),
      b(1240, 156, 20, 96, 'glass'),
      b(1330, 156, 20, 96, 'glass'),
      b(1285, 252, 142, 22, 'wood'),
      // Explosive chain crates
      tnt(920, 0),
      tnt(1180, 0),
    ],
    pigs: [
      p(830, 136, 'scout'),
      p(1015, 0, 'guard'),
      p(1085, 0, 'guard'),
      p(1050, 162, 'king'),
      p(1285, 0, 'guard'),
      p(1285, 156, 'scout'),
    ],
  },
];

const VALID_LEVEL_IDS = new Set<number>(LEVELS.map((l) => l.id));
const LEVEL_ID_PATTERN = /^\d+$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeStars(value: number): number {
  return Math.min(3, Math.max(0, Math.trunc(value)));
}

function sanitizeScore(value: number): number {
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value)));
}

function validateProgress(raw: unknown): Record<number, LevelProgress> {
  if (!isPlainObject(raw)) return {};

  const validated: Record<number, LevelProgress> = {};
  for (const [key, entry] of Object.entries(raw)) {
    if (!LEVEL_ID_PATTERN.test(key)) continue;
    const levelId = Number(key);
    if (!VALID_LEVEL_IDS.has(levelId)) continue;
    if (!isPlainObject(entry)) continue;

    const rawStars = entry.stars;
    const rawBestScore = entry.bestScore;
    const rawCompleted = entry.completed;

    if (typeof rawStars !== 'number' || !Number.isFinite(rawStars)) continue;
    if (typeof rawBestScore !== 'number' || !Number.isFinite(rawBestScore)) continue;
    if (rawCompleted !== undefined && typeof rawCompleted !== 'boolean') continue;

    const record: LevelProgress = {
      stars: sanitizeStars(rawStars),
      bestScore: sanitizeScore(rawBestScore),
    };
    if (rawCompleted !== undefined) {
      record.completed = rawCompleted;
    }
    validated[levelId] = record;
  }

  return validated;
}

export function loadProgress(): Record<number, LevelProgress> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return validateProgress(parsed);
  } catch {
    return {};
  }
}

export function saveLevelProgress(
  levelId: number,
  stars: number,
  score: number,
): Record<number, LevelProgress> {
  const current = loadProgress();
  if (!VALID_LEVEL_IDS.has(levelId)) return current;

  const safeStars = Number.isFinite(stars) ? sanitizeStars(stars) : 0;
  const safeScore = Number.isFinite(score) ? sanitizeScore(score) : 0;
  const prev = current[levelId] ?? { stars: 0, bestScore: 0 };
  current[levelId] = {
    stars: Math.max(prev.stars, safeStars),
    bestScore: Math.max(prev.bestScore, safeScore),
    completed: true,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore quota issues
  }
  return current;
}

export function isLevelUnlocked(
  levelId: number,
  progress: Record<number, LevelProgress>,
): boolean {
  if (levelId <= 1) return true;
  const prev = progress[levelId - 1];
  return Boolean(prev?.completed) || (prev?.stars ?? 0) >= 1;
}
