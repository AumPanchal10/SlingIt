import { createSeededRng, hashSeedString } from './dailyChallenge';
import { MUTATOR_IDS, getMutator, type GameplayMutator, type MutatorId } from './mutators';
import {
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type BlockDef,
  type BlockMaterial,
  type EnvironmentZoneDef,
  type LevelDef,
  type ObstacleDef,
  type PigDef,
  type PigType,
  type PlatformDef,
  type PressureSwitchDef,
  type ThemeId,
} from './types';

export interface EndlessWaveSpec {
  wave: number;
  runSeed: number;
  biome: ThemeId;
  templateName: string;
  mutatorId: MutatorId | null;
  mutator: GameplayMutator | null;
  waveBonus: number;
  levelDef: LevelDef;
}

const G = WORLD_2D.GROUND_Y;
const BIOME_CYCLE: ThemeId[] = ['meadow', 'canyon', 'alpine'];

function blockAt(
  x: number,
  elevation: number,
  w: number,
  h: number,
  material: BlockMaterial,
): BlockDef {
  return { x, y: G - elevation - h / 2, w, h, material };
}

function pigAt(x: number, elevation: number, type: PigType): PigDef {
  return { x, y: G - elevation - PIG_STATS[type].radius, type };
}

function pickMaterial(wave: number, rng: () => number): BlockMaterial {
  const roll = rng();
  if (wave <= 2) {
    return roll < 0.35 ? 'glass' : 'wood';
  }
  if (wave <= 5) {
    return roll < 0.25 ? 'glass' : roll < 0.72 ? 'wood' : 'stone';
  }
  return roll < 0.18 ? 'glass' : roll < 0.56 ? 'wood' : 'stone';
}

function pickPigType(wave: number, slot: number, totalSlots: number, rng: () => number): PigType {
  if (wave >= 4 && slot === totalSlots - 1) return 'king';
  if (wave >= 2 && rng() < Math.min(0.65, 0.2 + wave * 0.08)) return 'guard';
  return 'scout';
}

function buildEndlessFlock(wave: number, rng: () => number): BirdType[] {
  const core: BirdType[] = ['red', 'chuck', 'bomb', 'blues'];
  const expanded: BirdType[] = ['matilda', 'terence', 'hal', 'bubbles', 'stella', 'silver'];
  const pool: BirdType[] = wave <= 2 ? [...core, 'matilda', 'bubbles'] : [...core, ...expanded];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // Always keep strong early waves approachable with 4 birds, scaling up to 5 on tougher keeps
  const count = wave >= 5 ? 5 : 4;
  return pool.slice(0, count);
}

/**
 * Generates an escalating, deterministic fortress wave for Endless Siege mode.
 * Combines 5 structural blueprints, rotating biomes, obstacles, explosives, and mutators.
 */
export function generateEndlessWave(wave: number, runSeed = 2026): EndlessWaveSpec {
  const safeWave = Math.max(1, Math.floor(wave));
  const safeSeed = Number.isFinite(runSeed) ? Math.max(0, Math.floor(runSeed)) : 2026;
  const seed = hashSeedString(`slingit_endless_${safeSeed}_w${safeWave}`);
  const rng = createSeededRng(seed);

  const biome = BIOME_CYCLE[Math.floor((safeWave - 1) / 2) % BIOME_CYCLE.length];
  const mutatorId: MutatorId | null =
    safeWave >= 2 && safeWave % 2 === 0
      ? MUTATOR_IDS[(Math.floor(safeWave / 2) - 1 + (safeSeed % MUTATOR_IDS.length)) % MUTATOR_IDS.length]
      : null;
  const mutator = getMutator(mutatorId);

  const templateIdx = (safeWave - 1) % 5;
  const blocks: BlockDef[] = [];
  const pigs: PigDef[] = [];
  const platforms: PlatformDef[] = [];
  const zones: EnvironmentZoneDef[] = [];
  const switches: PressureSwitchDef[] = [];
  const obstacles: ObstacleDef[] = [];

  if (templateIdx === 0) {
    // Twin Spire Vault
    platforms.push({ x: 1020, topY: G - 22, w: 460, h: 22, kind: biome === 'alpine' ? 'ice' : 'terrace' });
    const m1 = pickMaterial(safeWave, rng);
    const m2 = pickMaterial(safeWave, rng);
    for (const cx of [900, 1140]) {
      blocks.push(
        blockAt(cx - 42, 22, 22, 92, m1),
        blockAt(cx + 42, 22, 22, 92, m1),
        blockAt(cx, 114, 116, 20, m2),
        blockAt(cx - 28, 134, 18, 68, 'glass'),
        blockAt(cx + 28, 134, 18, 68, 'glass'),
        blockAt(cx, 202, 86, 18, m1),
      );
      pigs.push(pigAt(cx, 22, pickPigType(safeWave, 0, 3, rng)));
      pigs.push(pigAt(cx, 134, pickPigType(safeWave, 1, 3, rng)));
    }
    blocks.push(blockAt(1020, 22, 48, 48, 'tnt'));
    pigs.push(pigAt(1020, 70, pickPigType(safeWave, 2, 3, rng)));
  } else if (templateIdx === 1) {
    // Barrel Chain Bunker
    platforms.push({ x: 1030, topY: G - 20, w: 500, h: 20, kind: 'terrace' });
    const wallMat = pickMaterial(safeWave, rng);
    blocks.push(
      blockAt(860, 20, 24, 110, wallMat),
      blockAt(980, 20, 24, 110, wallMat),
      blockAt(1100, 20, 24, 110, wallMat),
      blockAt(1220, 20, 24, 110, wallMat),
      blockAt(920, 130, 150, 20, 'wood'),
      blockAt(1160, 130, 150, 20, 'wood'),
      blockAt(1040, 150, 180, 20, wallMat),
      blockAt(920, 20, 38, 46, 'barrel'),
      blockAt(1040, 20, 48, 48, 'tnt'),
      blockAt(1160, 20, 38, 46, 'barrel'),
    );
    pigs.push(
      pigAt(920, 150, pickPigType(safeWave, 0, 3, rng)),
      pigAt(1040, 170, pickPigType(safeWave, 1, 3, rng)),
      pigAt(1160, 150, pickPigType(safeWave, 2, 3, rng)),
    );
    switches.push({
      id: `endless_sw_${safeWave}`,
      x: 780,
      y: G - 10,
      w: 44,
      h: 16,
      action: 'detonate',
      targetX: 1040,
      targetY: G - 44,
      blastRadius: 140,
    });
    if (safeWave >= 3) {
      obstacles.push({ x: 760, y: G - 130, r: 22, kind: 'bumper' });
    }
  } else if (templateIdx === 2) {
    // Skybridge Siege
    platforms.push(
      { id: `endless_br_${safeWave}`, x: 910, topY: G - 150, w: 180, h: 24, kind: 'bridge', maxHits: 2 },
      { x: 1170, topY: G - 210, w: 180, h: 26, kind: biome === 'alpine' ? 'ice' : 'island' },
    );
    zones.push({
      id: `endless_wt_${safeWave}`,
      kind: 'wind_tunnel',
      x: 610,
      y: G - 260,
      w: 220,
      h: 100,
      forceX: 0.00046,
      forceY: -0.00012,
    });
    const m = pickMaterial(safeWave, rng);
    blocks.push(
      blockAt(855, 150, 20, 82, m),
      blockAt(965, 150, 20, 82, m),
      blockAt(910, 232, 136, 18, 'glass'),
      blockAt(1115, 210, 20, 82, m),
      blockAt(1225, 210, 20, 82, m),
      blockAt(1170, 292, 136, 18, m),
      blockAt(1040, 0, 48, 48, 'tnt'),
      blockAt(1040, 48, 38, 46, 'barrel'),
    );
    pigs.push(
      pigAt(910, 150, pickPigType(safeWave, 0, 3, rng)),
      pigAt(1170, 210, pickPigType(safeWave, 1, 3, rng)),
      pigAt(1040, 94, pickPigType(safeWave, 2, 3, rng)),
    );
    obstacles.push({ x: 785, y: G - 85, r: 22, kind: 'bumper' });
  } else if (templateIdx === 3) {
    // Moving Lift Citadel
    platforms.push(
      {
        x: 960,
        topY: G - 160,
        w: 170,
        h: 24,
        kind: 'suspended',
        anchorY: 40,
      },
      { x: 1185, topY: G - 22, w: 220, h: 22, kind: 'terrace' },
      {
        x: 700,
        topY: G - 245,
        w: 132,
        h: 16,
        kind: 'rotating',
        angularSpeed: 0.92,
      },
    );
    zones.push({
      id: `endless_gz_${safeWave}`,
      kind: 'gravity_zone',
      x: 540,
      y: G - 250,
      w: 190,
      h: 190,
      gravityScale: 0.32,
      label: 'LOW-G',
    });
    const m = pickMaterial(safeWave, rng);
    blocks.push(
      blockAt(910, 160, 20, 78, 'glass'),
      blockAt(1010, 160, 20, 78, 'glass'),
      blockAt(960, 238, 128, 18, 'wood'),
      blockAt(1120, 22, 24, 110, m),
      blockAt(1250, 22, 24, 110, m),
      blockAt(1185, 132, 162, 20, m),
      blockAt(1185, 22, 48, 48, 'tnt'),
    );
    pigs.push(
      pigAt(960, 160, pickPigType(safeWave, 0, 3, rng)),
      pigAt(1185, 152, pickPigType(safeWave, 1, 3, rng)),
      pigAt(1040, 0, pickPigType(safeWave, 2, 3, rng)),
    );
    obstacles.push({ x: 740, y: G - 75, w: 22, h: 150, kind: 'iron_pillar' });
  } else {
    // Crown Fortress
    platforms.push({ x: 1050, topY: G - 24, w: 500, h: 24, kind: 'terrace' });
    blocks.push(
      blockAt(860, 24, 24, 120, 'stone'),
      blockAt(980, 24, 22, 120, 'wood'),
      blockAt(1120, 24, 22, 120, 'wood'),
      blockAt(1240, 24, 24, 120, 'stone'),
      blockAt(920, 144, 146, 20, 'stone'),
      blockAt(1180, 144, 146, 20, 'stone'),
      blockAt(1050, 144, 146, 20, 'wood'),
      blockAt(995, 164, 20, 86, 'glass'),
      blockAt(1105, 164, 20, 86, 'glass'),
      blockAt(1050, 250, 140, 20, 'stone'),
      blockAt(1050, 24, 48, 48, 'tnt'),
      blockAt(920, 24, 38, 46, 'barrel'),
      blockAt(1180, 24, 38, 46, 'barrel'),
    );
    pigs.push(
      pigAt(920, 164, pickPigType(safeWave, 0, 4, rng)),
      pigAt(1180, 164, pickPigType(safeWave, 1, 4, rng)),
      pigAt(1050, 164, 'king'),
      pigAt(1050, 270, pickPigType(safeWave, 3, 4, rng)),
    );
    obstacles.push({ x: 750, y: G - 190, r: 22, kind: 'bumper' });
  }

  const templateNames = [
    'Twin Spire Vault',
    'Barrel Chain Bunker',
    'Skybridge Siege',
    'Suspended Citadel',
    'Crown Fortress',
  ];
  const templateName = templateNames[templateIdx];

  const baseWind =
    biome === 'alpine'
      ? {
          forceX: (safeWave % 2 === 0 ? -1 : 1) * (0.00018 + Math.min(0.00014, safeWave * 0.000015)),
          gustAmp: 0.0001,
          gustSpeed: 1.05,
        }
      : undefined;

  const waveBonus = 2000 + safeWave * 500;
  const target1 = 8000 + safeWave * 1500;
  const levelDef: LevelDef = {
    id: 1,
    name: `Wave ${safeWave} · ${templateName}`,
    subtitle: mutator
      ? `${mutator.name} · ${mutator.description}`
      : `Endless Siege · Clear all pigs to advance`,
    theme: biome,
    difficulty: safeWave <= 2 ? 'easy' : safeWave <= 5 ? 'intermediate' : 'advanced',
    mechanicTag: mutator ? `Wave ${safeWave} · ${mutator.shortLabel}` : `Wave ${safeWave}`,
    birds: buildEndlessFlock(safeWave, rng),
    platforms,
    zones: zones.length > 0 ? zones : undefined,
    switches: switches.length > 0 ? switches : undefined,
    obstacles: obstacles.length > 0 ? obstacles : undefined,
    blocks,
    pigs,
    wind: mutator?.windOverride ?? baseWind,
    starThresholds: [target1, target1 + 6000, target1 + 12000],
  };

  return {
    wave: safeWave,
    runSeed: safeSeed,
    biome,
    templateName,
    mutatorId,
    mutator,
    waveBonus,
    levelDef,
  };
}
