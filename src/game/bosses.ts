import {
  PIG_STATS,
  WORLD_2D,
  type BlockDef,
  type LevelDef,
  type PigDef,
  type ThemeId,
} from './types';

export type BossPhase = 1 | 2 | 3;
export type BossAttackKind = 'thorn_pulse' | 'seismic_quake' | 'blizzard_gust';
export type BossHitKind = 'body' | 'weak_point' | 'blast';

export interface BossWeakPointDef {
  label: string;
  /** Offset in world pixels relative to boss body center (rotated with body angle). */
  offsetX: number;
  offsetY: number;
  /** Hit detection radius around the weak point center. */
  hitRadius: number;
  /** Critical damage multiplier when struck directly. */
  critMultiplier: number;
  color: string;
}

export interface BossDef {
  id: string;
  theme: ThemeId;
  name: string;
  title: string;
  maxHp: number;
  bodyScale: number;
  attackKind: BossAttackKind;
  attackLabel: string;
  attackIntervalSec: number;
  phaseLabels: [string, string, string];
  /** Damage multiplier on non-weak-point body hits during Phase 1 (armor). */
  phase1ArmorMult: number;
  /** Damage multiplier on explosive blast damage during Phase 3 (overload/shatter). */
  phase3BlastMult: number;
  weakPoint: BossWeakPointDef;
  rewardScore: number;
  levelDef: LevelDef;
}

const G = WORLD_2D.GROUND_Y;

function blockAt(
  x: number,
  elevation: number,
  w: number,
  h: number,
  material: BlockDef['material'],
): BlockDef {
  return { x, y: G - elevation - h / 2, w, h, material };
}

function pigAt(x: number, elevation: number, type: PigDef['type']): PigDef {
  return { x, y: G - elevation - PIG_STATS[type].radius, type };
}

export const BIOME_BOSSES: Record<ThemeId, BossDef> = {
  meadow: {
    id: 'boss_meadow_bramble',
    theme: 'meadow',
    name: 'Bramble King',
    title: 'Lord of Sunlit Meadow',
    maxHp: 185,
    bodyScale: 1.38,
    attackKind: 'thorn_pulse',
    attackLabel: 'Thorn Pulse',
    attackIntervalSec: 9.5,
    phaseLabels: ['Palisade Guard', 'Thorn Shield', 'Enraged Crown'],
    phase1ArmorMult: 0.85,
    phase3BlastMult: 1.3,
    weakPoint: {
      label: 'Crown Jewel',
      offsetX: 0,
      offsetY: -36,
      hitRadius: 28,
      critMultiplier: 2.25,
      color: '#fde047',
    },
    rewardScore: 15000,
    levelDef: {
      id: 4,
      name: 'Boss · Bramble King',
      subtitle: 'Strike the Crown Jewel weak point to shatter his throne!',
      theme: 'meadow',
      difficulty: 'intermediate',
      mechanicTag: 'Boss · Thorn Pulse',
      isChallenge: true,
      birds: ['terence', 'bomb', 'chuck', 'blues', 'matilda'],
      platforms: [
        { x: 1050, topY: G - 26, w: 460, h: 26, kind: 'terrace' },
        { id: 'meadow_boss_bridge', x: 1055, topY: G - 188, w: 185, h: 18, kind: 'bridge', maxHits: 2 },
      ],
      switches: [
        {
          id: 'meadow_sw_1',
          x: 760,
          y: G - 10,
          w: 44,
          h: 16,
          action: 'chain',
          chainIds: ['meadow_sw_2'],
          targetPlatformId: 'meadow_boss_bridge',
          label: 'Trigger',
        },
        {
          id: 'meadow_sw_2',
          x: 830,
          y: G - 10,
          w: 38,
          h: 14,
          action: 'detonate',
          targetX: 1055,
          targetY: G - 208,
          blastRadius: 142,
        },
      ],
      blocks: [
        blockAt(870, 26, 24, 126, 'wood'),
        blockAt(980, 26, 22, 126, 'glass'),
        blockAt(1130, 26, 22, 126, 'glass'),
        blockAt(1235, 26, 24, 126, 'wood'),
        blockAt(925, 152, 140, 20, 'wood'),
        blockAt(1182, 152, 140, 20, 'wood'),
        blockAt(1055, 152, 160, 20, 'wood'),
        blockAt(910, 26, 38, 46, 'barrel'),
        blockAt(1055, 172, 48, 48, 'tnt'),
        blockAt(1200, 26, 38, 46, 'barrel'),
      ],
      pigs: [
        pigAt(930, 172, 'scout'),
        pigAt(1180, 172, 'scout'),
        pigAt(1055, 26, 'king'),
      ],
      starThresholds: [18000, 26000, 34000],
    },
  },
  canyon: {
    id: 'boss_canyon_ironclad',
    theme: 'canyon',
    name: 'Ironclad Rex',
    title: 'Warden of Redrock Canyon',
    maxHp: 235,
    bodyScale: 1.44,
    attackKind: 'seismic_quake',
    attackLabel: 'Seismic Quake',
    attackIntervalSec: 8.5,
    phaseLabels: ['Stone Shell', 'Seismic Quake', 'Core Overload'],
    phase1ArmorMult: 0.72,
    phase3BlastMult: 1.4,
    weakPoint: {
      label: 'Core Vent',
      offsetX: -28,
      offsetY: -8,
      hitRadius: 27,
      critMultiplier: 2.4,
      color: '#fb923c',
    },
    rewardScore: 20000,
    levelDef: {
      id: 7,
      name: 'Boss · Ironclad Rex',
      subtitle: 'Armor deflects glancing blows — hit the Core Vent or blast TNT!',
      theme: 'canyon',
      difficulty: 'advanced',
      mechanicTag: 'Boss · Seismic Quake',
      isChallenge: true,
      birds: ['bomb', 'terence', 'silver', 'hal', 'bubbles'],
      platforms: [
        { x: 1070, topY: G - 26, w: 480, h: 26, kind: 'terrace' },
        { x: 1215, topY: G - 220, w: 140, h: 26, kind: 'island' },
        {
          id: 'canyon_spinner',
          x: 690,
          topY: G - 235,
          w: 150,
          h: 18,
          kind: 'rotating',
          angularSpeed: 1.05,
          initialAngle: 0.35,
        },
      ],
      zones: [
        {
          id: 'canyon_wind_tunnel',
          kind: 'wind_tunnel',
          x: 560,
          y: G - 280,
          w: 260,
          h: 115,
          forceX: 0.00055,
          forceY: -0.00018,
          label: 'UPDRAFT',
        },
      ],
      switches: [
        {
          id: 'canyon_sw_tnt',
          x: 810,
          y: G - 10,
          w: 44,
          h: 16,
          action: 'detonate',
          targetX: 942,
          targetY: G - 50,
          blastRadius: 150,
        },
      ],
      obstacles: [{ x: 750, y: G - 82, w: 24, h: 164, kind: 'iron_pillar' }],
      blocks: [
        blockAt(890, 26, 26, 132, 'stone'),
        blockAt(995, 26, 24, 132, 'stone'),
        blockAt(1145, 26, 24, 132, 'stone'),
        blockAt(1255, 26, 26, 132, 'stone'),
        blockAt(942, 158, 138, 22, 'stone'),
        blockAt(1200, 158, 138, 22, 'stone'),
        blockAt(1070, 158, 162, 22, 'wood'),
        blockAt(942, 26, 48, 48, 'tnt'),
        blockAt(1215, 220, 38, 46, 'barrel'),
        blockAt(1070, 180, 48, 48, 'tnt'),
      ],
      pigs: [
        pigAt(942, 180, 'guard'),
        pigAt(1215, 266, 'scout'),
        pigAt(1070, 26, 'king'),
      ],
      starThresholds: [22000, 31000, 40000],
    },
  },
  alpine: {
    id: 'boss_alpine_frostmaw',
    theme: 'alpine',
    name: 'Frostmaw Titan',
    title: 'Sovereign of Frostspire Peaks',
    maxHp: 280,
    bodyScale: 1.5,
    attackKind: 'blizzard_gust',
    attackLabel: 'Blizzard Gust',
    attackIntervalSec: 8.0,
    phaseLabels: ['Glacial Bastion', 'Blizzard Gust', 'Glacial Shatter'],
    phase1ArmorMult: 0.78,
    phase3BlastMult: 1.45,
    weakPoint: {
      label: 'Frost Heart',
      offsetX: 0,
      offsetY: -34,
      hitRadius: 29,
      critMultiplier: 2.3,
      color: '#67e8f9',
    },
    rewardScore: 25000,
    levelDef: {
      id: 10,
      name: 'Boss · Frostmaw Titan',
      subtitle: 'Outplay shifting blizzards and shatter the Frost Heart weak point!',
      theme: 'alpine',
      difficulty: 'advanced',
      mechanicTag: 'Boss · Blizzard Gust',
      isChallenge: true,
      wind: { forceX: -0.0002, gustAmp: 0.00012, gustSpeed: 1.15 },
      obstacles: [{ x: 760, y: G - 185, r: 24, kind: 'bumper' }],
      birds: ['silver', 'bomb', 'blues', 'terence', 'chuck', 'matilda'],
      platforms: [
        { x: 1080, topY: G - 26, w: 480, h: 26, kind: 'ice' },
        { x: 960, topY: G - 210, w: 150, h: 24, kind: 'suspended', anchorY: 36 },
        { id: 'alpine_ice_bridge', x: 1200, topY: G - 188, w: 155, h: 18, kind: 'bridge', maxHits: 1 },
      ],
      zones: [
        {
          id: 'alpine_lowg',
          kind: 'gravity_zone',
          x: 610,
          y: G - 265,
          w: 220,
          h: 220,
          gravityScale: 0.28,
          label: 'LOW-G FIELD',
        },
        {
          id: 'alpine_wind',
          kind: 'wind_tunnel',
          x: 820,
          y: G - 340,
          w: 210,
          h: 96,
          forceX: 0.00048,
          forceY: 0,
        },
      ],
      switches: [
        {
          id: 'alpine_sw_bridge',
          x: 790,
          y: G - 10,
          w: 44,
          h: 16,
          action: 'collapse',
          targetPlatformId: 'alpine_ice_bridge',
        },
      ],
      blocks: [
        blockAt(890, 26, 22, 134, 'glass'),
        blockAt(995, 26, 24, 134, 'stone'),
        blockAt(1165, 26, 24, 134, 'stone'),
        blockAt(1270, 26, 22, 134, 'glass'),
        blockAt(942, 160, 140, 20, 'glass'),
        blockAt(1218, 160, 140, 20, 'glass'),
        blockAt(1080, 160, 178, 22, 'stone'),
        blockAt(960, 210, 38, 46, 'barrel'),
        blockAt(1080, 182, 48, 48, 'tnt'),
        blockAt(1218, 180, 48, 48, 'tnt'),
      ],
      pigs: [
        pigAt(942, 180, 'guard'),
        pigAt(1218, 228, 'guard'),
        pigAt(1080, 26, 'king'),
      ],
      starThresholds: [26000, 36000, 48000],
    },
  },
};

export const BOSS_THEMES: ThemeId[] = ['meadow', 'canyon', 'alpine'];

export function getBossByTheme(theme: ThemeId): BossDef {
  return BIOME_BOSSES[theme];
}

export function getBossPhaseIndex(hp: number, maxHp: number): BossPhase {
  if (maxHp <= 0) return 3;
  const ratio = hp / maxHp;
  if (ratio > 2 / 3) return 1;
  if (ratio > 1 / 3) return 2;
  return 3;
}

/**
 * World-space center of a boss's weak point accounting for body rotation.
 */
export function getBossWeakPointWorldPos(
  boss: BossDef,
  bodyX: number,
  bodyY: number,
  bodyAngle: number,
): { x: number; y: number } {
  const cos = Math.cos(bodyAngle);
  const sin = Math.sin(bodyAngle);
  const ox = boss.weakPoint.offsetX;
  const oy = boss.weakPoint.offsetY;
  return {
    x: bodyX + ox * cos - oy * sin,
    y: bodyY + ox * sin + oy * cos,
  };
}

export function isWeakPointHit(
  boss: BossDef,
  hitX: number,
  hitY: number,
  bodyX: number,
  bodyY: number,
  bodyAngle: number,
): boolean {
  const wp = getBossWeakPointWorldPos(boss, bodyX, bodyY, bodyAngle);
  return Math.hypot(hitX - wp.x, hitY - wp.y) <= boss.weakPoint.hitRadius;
}

/**
 * Pure deterministic damage multiplier reflecting boss armor, weak point crits,
 * and final-phase overload/shatter vulnerability.
 */
export function computeBossHitMultiplier(
  boss: BossDef,
  phase: BossPhase,
  hitKind: BossHitKind,
): number {
  if (hitKind === 'weak_point') {
    // Phase 3 enraged weak point becomes even more exposed (+15% bonus crit)
    return phase === 3
      ? boss.weakPoint.critMultiplier * 1.15
      : boss.weakPoint.critMultiplier;
  }
  if (hitKind === 'blast') {
    return phase === 3 ? boss.phase3BlastMult : 1.05;
  }
  // Body hits respect Phase 1 armor plating, softened in Phase 2 and removed in Phase 3
  if (phase === 1) return boss.phase1ArmorMult;
  if (phase === 2) return (boss.phase1ArmorMult + 1) * 0.5;
  return 1.0;
}
