import {
  BIRD_TYPES,
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type BlockDef,
  type BlockMaterial,
  type BlockShape,
  type LevelDef,
  type LevelProgress,
  type PigDef,
  type PigType,
  type PlatformDef,
} from './types';

export function dedupeBirdSquad(birds: BirdType[], maxSlots: number): BirdType[] {
  const seen = new Set<BirdType>();
  const result: BirdType[] = [];
  const cap = Math.min(maxSlots, BIRD_TYPES.length);

  for (const bird of birds) {
    if (result.length >= cap) break;
    if (!seen.has(bird) && BIRD_TYPES.includes(bird)) {
      seen.add(bird);
      result.push(bird);
    }
  }

  for (const fallback of BIRD_TYPES) {
    if (result.length >= cap) break;
    if (!seen.has(fallback)) {
      seen.add(fallback);
      result.push(fallback);
    }
  }

  return result;
}

const STORAGE_KEY = 'featherfling2d_progress_v1';
const G = WORLD_2D.GROUND_Y;

/** Places a block whose BOTTOM edge rests at `elevation` pixels above ground. */
function b(
  x: number,
  elevation: number,
  w: number,
  h: number,
  material: BlockMaterial,
  angle = 0,
  shape?: BlockShape,
): BlockDef {
  return { x, y: G - elevation - h / 2, w, h, material, angle, shape };
}

/** Places a pig whose BOTTOM rests at `elevation` pixels above ground. */
function p(x: number, elevation: number, type: PigType = 'scout'): PigDef {
  return { x, y: G - elevation - PIG_STATS[type].radius, type };
}

/** Places a standard 48x48 TNT crate resting at `elevation` pixels above ground. */
function tnt(x: number, elevation: number): BlockDef {
  return b(x, elevation, 48, 48, 'tnt');
}

/** Places a static floating island or stepped earth terrace measured upward from ground. */
function plat(
  x: number,
  elevationTop: number,
  w: number,
  h: number,
  kind: 'island' | 'terrace',
): PlatformDef {
  return { x, topY: G - elevationTop, w, h, kind };
}

export const LEVELS: LevelDef[] = [
  // Level 1: Symmetrical Spire Castle (inspired by reference image 2)
  {
    id: 1,
    name: 'Meadow Outpost',
    subtitle: 'Breach the twin-spire timber castle and ice vault',
    theme: 'meadow',
    birds: ['red', 'chuck', 'blues'],
    starThresholds: [6000, 11000, 17000],
    platforms: [plat(1040, 22, 460, 22, 'terrace')],
    blocks: [
      // Left outer bastion
      b(840, 22, 18, 108, 'wood'),
      b(892, 22, 18, 108, 'wood'),
      b(866, 130, 96, 18, 'wood'),
      b(852, 148, 46, 44, 'stone'),
      b(852, 192, 46, 46, 'stone', 0, 'wedge_l'),

      // Central tall timber arch (above ice vault)
      b(932, 22, 20, 114, 'wood'),
      b(1148, 22, 20, 114, 'wood'),
      b(1040, 136, 238, 18, 'wood'),

      // Ice/glass vault supported by side glass pillars protecting the 3 pigs
      b(955, 22, 14, 48, 'glass'),
      b(1125, 22, 14, 48, 'glass'),
      b(1040, 70, 184, 14, 'glass'),
      b(1012, 84, 52, 14, 'glass'),
      b(1068, 84, 52, 14, 'glass'),
      b(1040, 98, 56, 14, 'glass'),

      // Upper central belfry with stacked narrow wood slats
      b(964, 154, 20, 128, 'wood'),
      b(1116, 154, 20, 128, 'wood'),
      b(1040, 282, 176, 18, 'wood'),
      b(1040, 154, 62, 14, 'wood'),
      b(1040, 168, 62, 14, 'wood'),
      b(1040, 182, 62, 14, 'wood'),
      b(1040, 196, 62, 14, 'wood'),
      b(1040, 210, 62, 14, 'wood'),
      b(1040, 224, 62, 14, 'wood'),
      b(1040, 238, 62, 14, 'wood'),
      b(1040, 252, 62, 14, 'wood'),

      // Twin stone spire wedges crowning the top arch
      b(984, 300, 48, 48, 'stone', 0, 'wedge_l'),
      b(1096, 300, 48, 48, 'stone', 0, 'wedge_r'),

      // Right outer bastion
      b(1188, 22, 18, 108, 'wood'),
      b(1240, 22, 18, 108, 'wood'),
      b(1214, 130, 96, 18, 'wood'),
      b(1228, 148, 46, 44, 'stone'),
      b(1228, 192, 46, 46, 'stone', 0, 'wedge_r'),
    ],
    pigs: [p(988, 22, 'scout'), p(1040, 22, 'guard'), p(1092, 22, 'scout')],
  },

  // Level 2: Floating Islands & Terraces (inspired by reference image 1)
  {
    id: 2,
    name: 'Sky Island Perch',
    subtitle: 'Clear the floating island and stepped TNT terrace',
    theme: 'meadow',
    birds: ['chuck', 'red', 'blues', 'bomb'],
    starThresholds: [11000, 17500, 25000],
    platforms: [
      plat(885, 58, 165, 58, 'terrace'),
      plat(1110, 74, 230, 74, 'terrace'),
      plat(1090, 296, 165, 50, 'island'),
    ],
    blocks: [
      // Left terrace timber frame + glass wedge cap
      b(840, 58, 18, 92, 'wood'),
      b(926, 58, 18, 92, 'wood'),
      b(883, 150, 120, 18, 'wood'),
      b(862, 168, 42, 42, 'stone', 0, 'wedge_r'),
      b(906, 168, 42, 42, 'glass'),
      b(906, 210, 42, 36, 'wood', 0, 'triangle'),

      // Lower right terrace with TNT crate under wood frame
      b(1040, 74, 20, 96, 'wood'),
      b(1152, 74, 20, 96, 'wood'),
      b(1096, 170, 146, 18, 'wood'),
      tnt(1096, 74),
      b(1096, 188, 44, 40, 'wood', 0, 'triangle'),

      // Floating island perch in mid-air
      b(1042, 296, 20, 76, 'glass'),
      b(1138, 296, 20, 76, 'wood'),
      b(1090, 372, 132, 18, 'wood'),
      b(1090, 390, 46, 42, 'wood', 0, 'triangle'),
    ],
    pigs: [
      p(883, 58, 'scout'),
      p(1096, 122, 'scout'),
      p(1202, 74, 'guard'),
      p(1090, 296, 'scout'),
    ],
  },

  // Level 3: Sunlit Glasshouse (Chuck leads for fast ability tests)
  {
    id: 3,
    name: 'Sunlit Glasshouse',
    subtitle: 'Shatter the glass to spark the TNT crate',
    theme: 'meadow',
    birds: ['chuck', 'blues', 'bomb', 'matilda'],
    starThresholds: [11000, 18000, 26000],
    platforms: [plat(1005, 24, 340, 24, 'terrace')],
    blocks: [
      b(880, 24, 20, 106, 'glass'),
      b(1130, 24, 20, 106, 'glass'),
      b(1005, 130, 290, 22, 'wood'),
      b(955, 24, 18, 106, 'glass'),
      b(1055, 24, 18, 106, 'glass'),
      b(935, 152, 20, 92, 'glass'),
      b(1075, 152, 20, 92, 'glass'),
      b(1005, 244, 182, 22, 'glass'),
      b(965, 266, 44, 44, 'glass', 0, 'wedge_l'),
      b(1045, 266, 44, 44, 'glass', 0, 'wedge_r'),
      tnt(1005, 24),
    ],
    pigs: [p(917, 24, 'scout'), p(1093, 24, 'scout'), p(1005, 152, 'guard')],
  },

  // Level 4: Twin Terraces (Matilda & Bubbles shine)
  {
    id: 4,
    name: 'Twin Terraces',
    subtitle: 'Drop an egg on the stepped valley forts',
    theme: 'meadow',
    birds: ['matilda', 'bubbles', 'hal', 'terence'],
    starThresholds: [13000, 20000, 29000],
    platforms: [
      plat(835, 48, 150, 48, 'terrace'),
      plat(1045, 92, 175, 92, 'terrace'),
      plat(1195, 196, 128, 48, 'island'),
    ],
    blocks: [
      // Lower left fort
      b(790, 48, 20, 92, 'wood'),
      b(880, 48, 20, 92, 'wood'),
      b(835, 140, 124, 20, 'wood'),
      b(835, 160, 44, 42, 'stone', 0, 'triangle'),
      // Elevated middle bastion
      b(990, 92, 24, 102, 'stone'),
      b(1100, 92, 24, 102, 'stone'),
      b(1045, 194, 150, 20, 'wood'),
      b(1010, 214, 20, 82, 'glass'),
      b(1080, 214, 20, 82, 'glass'),
      b(1045, 296, 118, 18, 'wood'),
      tnt(1045, 92),
      // Floating island lookout (framed cleanly within comfortable shot range)
      b(1162, 196, 18, 66, 'wood'),
      b(1228, 196, 18, 66, 'wood'),
      b(1195, 262, 98, 16, 'wood'),
    ],
    pigs: [
      p(835, 48, 'scout'),
      p(1045, 140, 'scout'),
      p(1045, 214, 'guard'),
      p(1195, 196, 'scout'),
    ],
  },

  // Level 5: Redrock Span (Canyon Theme!)
  {
    id: 5,
    name: 'Redrock Span',
    subtitle: 'Chain a blast across the canyon bridge',
    theme: 'canyon',
    birds: ['bomb', 'stella', 'chuck', 'terence'],
    starThresholds: [14000, 22000, 31000],
    platforms: [plat(1020, 28, 410, 28, 'terrace')],
    blocks: [
      b(850, 28, 32, 114, 'stone'),
      b(1020, 28, 26, 114, 'wood'),
      b(1190, 28, 32, 114, 'stone'),
      b(935, 142, 168, 22, 'wood'),
      b(1105, 142, 168, 22, 'wood'),
      b(880, 164, 20, 90, 'glass'),
      b(976, 164, 20, 90, 'glass'),
      b(928, 254, 132, 20, 'wood'),
      b(928, 274, 46, 44, 'stone', 0, 'triangle'),
      b(1064, 164, 20, 90, 'wood'),
      b(1160, 164, 20, 90, 'wood'),
      b(1112, 254, 132, 20, 'wood'),
      b(1112, 274, 46, 44, 'wood', 0, 'triangle'),
      tnt(945, 28),
      tnt(1095, 28),
    ],
    pigs: [
      p(890, 28, 'scout'),
      p(1150, 28, 'scout'),
      p(928, 164, 'guard'),
      p(1112, 164, 'guard'),
    ],
  },

  // Level 6: Granite Bastion
  {
    id: 6,
    name: 'Granite Bastion',
    subtitle: 'Curve Hal behind the shield wall or dive with Silver',
    theme: 'canyon',
    birds: ['hal', 'silver', 'terence', 'bomb'],
    starThresholds: [13000, 21000, 30000],
    platforms: [plat(1215, 236, 128, 48, 'island')],
    blocks: [
      b(840, 0, 36, 110, 'stone'),
      b(840, 110, 34, 96, 'stone'),
      b(840, 206, 36, 40, 'stone', 0, 'wedge_r'),
      b(960, 0, 24, 120, 'wood'),
      b(1140, 0, 24, 120, 'wood'),
      b(1050, 120, 224, 24, 'stone'),
      b(990, 144, 20, 88, 'glass'),
      b(1110, 144, 20, 88, 'glass'),
      b(1050, 232, 162, 22, 'wood'),
      tnt(906, 0),
      b(1182, 236, 18, 66, 'glass'),
      b(1248, 236, 18, 66, 'glass'),
      b(1215, 302, 96, 16, 'wood'),
    ],
    pigs: [
      p(1015, 0, 'guard'),
      p(1085, 0, 'scout'),
      p(1050, 144, 'guard'),
      p(1215, 236, 'scout'),
    ],
  },

  // Level 7: Boomerang Mesa
  {
    id: 7,
    name: 'Boomerang Mesa',
    subtitle: 'Trigger a floating-island cascade into the mesa hall',
    theme: 'canyon',
    birds: ['hal', 'bubbles', 'stella', 'matilda'],
    starThresholds: [16000, 25000, 35000],
    platforms: [
      plat(900, 240, 165, 58, 'island'),
      plat(1195, 54, 210, 54, 'terrace'),
    ],
    blocks: [
      // Ground domino pillars
      b(785, 0, 24, 162, 'wood'),
      b(870, 0, 24, 162, 'wood'),
      b(955, 0, 24, 162, 'stone'),
      // Floating island crate stack
      b(852, 240, 20, 74, 'wood'),
      b(948, 240, 20, 74, 'wood'),
      b(900, 314, 134, 18, 'wood'),
      tnt(900, 240),
      // Rear terrace hall
      b(1130, 54, 24, 120, 'wood'),
      b(1260, 54, 24, 120, 'wood'),
      b(1195, 174, 176, 22, 'wood'),
      b(1152, 196, 20, 86, 'glass'),
      b(1238, 196, 20, 86, 'glass'),
      b(1195, 282, 136, 20, 'wood'),
      b(1150, 302, 42, 42, 'stone', 0, 'wedge_l'),
      b(1240, 302, 42, 42, 'stone', 0, 'wedge_r'),
      tnt(1176, 54),
    ],
    pigs: [
      p(828, 0, 'scout'),
      p(912, 0, 'scout'),
      p(1035, 0, 'scout'),
      p(1195, 196, 'guard'),
      p(1224, 54, 'guard'),
    ],
  },

  // Level 8: Pinecrest Keeps (Alpine Theme!)
  {
    id: 8,
    name: 'Pinecrest Keeps',
    subtitle: 'Crack the alpine spire keep and floating island outpost',
    theme: 'alpine',
    birds: ['silver', 'terence', 'blues', 'bomb'],
    starThresholds: [18000, 27000, 38000],
    platforms: [
      plat(897, 36, 175, 36, 'terrace'),
      plat(1045, 285, 140, 54, 'island'),
      plat(1195, 58, 195, 58, 'terrace'),
    ],
    blocks: [
      // Front stone keep
      b(840, 36, 28, 118, 'stone'),
      b(954, 36, 28, 118, 'stone'),
      b(897, 154, 162, 22, 'wood'),
      b(858, 176, 20, 86, 'glass'),
      b(936, 176, 20, 86, 'glass'),
      b(897, 262, 126, 20, 'stone'),
      // Floating mid island
      b(1045, 285, 48, 48, 'tnt'),
      // Rear tall keep with spire caps
      b(1130, 58, 28, 128, 'stone'),
      b(1260, 58, 28, 128, 'stone'),
      b(1195, 186, 178, 22, 'wood'),
      b(1148, 208, 22, 92, 'wood'),
      b(1242, 208, 22, 92, 'wood'),
      b(1195, 300, 148, 20, 'wood'),
      b(1152, 320, 44, 44, 'stone', 0, 'wedge_l'),
      b(1238, 320, 44, 44, 'stone', 0, 'wedge_r'),
    ],
    pigs: [
      p(897, 36, 'guard'),
      p(897, 176, 'scout'),
      p(1035, 0, 'scout'),
      p(1195, 58, 'guard'),
      p(1195, 208, 'scout'),
    ],
  },

  // Level 9: Frostspire Citadel (King Pig!)
  {
    id: 9,
    name: 'Frostspire Citadel',
    subtitle: 'Topple the royal frost hall and floating spire',
    theme: 'alpine',
    birds: ['stella', 'matilda', 'bomb', 'terence'],
    starThresholds: [21000, 31000, 43000],
    platforms: [
      plat(1080, 28, 596, 28, 'terrace'),
      plat(920, 312, 130, 52, 'island'),
    ],
    blocks: [
      // Outer glass terrace
      b(834, 28, 22, 102, 'glass'),
      b(924, 28, 22, 102, 'glass'),
      b(879, 130, 132, 20, 'wood'),
      // Center stone arch
      b(1010, 28, 28, 128, 'stone'),
      b(1142, 28, 28, 128, 'stone'),
      b(1076, 156, 184, 24, 'stone'),
      b(1028, 180, 20, 104, 'glass'),
      b(1124, 180, 20, 104, 'glass'),
      b(1076, 284, 148, 22, 'wood'),
      b(1076, 306, 52, 48, 'stone', 0, 'triangle'),
      // High island TNT drop
      tnt(920, 312),
      // Rear royal throne tower
      b(1224, 28, 26, 126, 'stone'),
      b(1324, 28, 26, 126, 'stone'),
      b(1274, 154, 146, 22, 'wood'),
      b(1228, 176, 20, 96, 'wood'),
      b(1320, 176, 20, 96, 'wood'),
      b(1274, 272, 126, 22, 'stone'),
      tnt(966, 28),
      tnt(1183, 28),
    ],
    pigs: [
      p(879, 28, 'scout'),
      p(1076, 28, 'guard'),
      p(1076, 180, 'scout'),
      p(1274, 28, 'guard'),
      p(1274, 176, 'king'),
    ],
  },

  // Level 10: Grand Crown Fortress (Finale)
  {
    id: 10,
    name: 'Crown Fortress',
    subtitle: 'Bring down the grand alpine stronghold',
    theme: 'alpine',
    birds: ['silver', 'bubbles', 'bomb', 'terence'],
    starThresholds: [26000, 38000, 52000],
    platforms: [
      plat(1050, 32, 590, 32, 'terrace'),
      plat(885, 344, 130, 42, 'island'),
      plat(1215, 344, 130, 42, 'island'),
    ],
    blocks: [
      // Front bastion wall
      b(797, 32, 28, 112, 'stone'),
      b(885, 32, 26, 112, 'wood'),
      b(841, 144, 134, 20, 'wood'),
      b(804, 164, 20, 84, 'glass'),
      b(878, 164, 20, 84, 'glass'),
      b(841, 248, 102, 18, 'wood'),
      // Grand center hall
      b(965, 32, 32, 132, 'stone'),
      b(1135, 32, 32, 132, 'stone'),
      b(1050, 164, 224, 24, 'wood'),
      b(985, 188, 24, 106, 'wood'),
      b(1115, 188, 24, 106, 'wood'),
      b(1050, 294, 184, 22, 'stone'),
      b(1008, 316, 46, 46, 'stone', 0, 'wedge_l'),
      b(1092, 316, 46, 46, 'stone', 0, 'wedge_r'),
      // Twin floating islands flanking the spire
      tnt(885, 344),
      tnt(1215, 344),
      // Rear royal vault
      b(1225, 32, 28, 128, 'stone'),
      b(1325, 32, 28, 128, 'stone'),
      b(1275, 160, 146, 22, 'stone'),
      b(1240, 182, 20, 92, 'glass'),
      b(1310, 182, 20, 92, 'glass'),
      b(1275, 274, 120, 20, 'wood'),
      tnt(924, 32),
      tnt(1180, 32),
    ],
    pigs: [
      p(841, 164, 'scout'),
      p(1015, 32, 'guard'),
      p(1085, 32, 'guard'),
      p(1050, 188, 'king'),
      p(1275, 32, 'guard'),
      p(1275, 182, 'scout'),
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
