import type { WindConfig } from './types';

export type MutatorId =
  | 'low_gravity'
  | 'high_wind'
  | 'super_bouncy'
  | 'fragile_fort'
  | 'armored_pigs'
  | 'volatile_blast';

export interface GameplayMutator {
  id: MutatorId;
  name: string;
  shortLabel: string;
  description: string;
  /** Multiplier applied to Matter.js gravity Y (1 = normal). */
  gravityScale: number;
  /** Multiplier applied to block/ground restitution during spawn (1 = normal). */
  blockRestitutionMult: number;
  /** Multiplier applied to bird restitution during launch (1 = normal). */
  birdRestitutionMult: number;
  /** Multiplier applied to collision impact damage (1 = normal). */
  impactDamageMult: number;
  /** Multiplier applied to pig starting HP (1 = normal). */
  pigHpMult: number;
  /** Multiplier applied to TNT/barrel/Bomb explosion radius (1 = normal). */
  blastRadiusMult: number;
  /** Multiplier applied to explosion impulse force (1 = normal). */
  blastForceMult: number;
  /** Optional strong wind override applied across the arena. */
  windOverride?: WindConfig;
  /** Accent color token name for subtle UI badges. */
  accent: 'sky' | 'amber' | 'rose' | 'emerald' | 'violet' | 'cyan';
}

export const MUTATOR_IDS: MutatorId[] = [
  'low_gravity',
  'high_wind',
  'super_bouncy',
  'fragile_fort',
  'armored_pigs',
  'volatile_blast',
];

export const GAMEPLAY_MUTATORS: Record<MutatorId, GameplayMutator> = {
  low_gravity: {
    id: 'low_gravity',
    name: 'Low Gravity',
    shortLabel: 'Low Grav',
    description: 'Soaring long-range arcs with lighter debris floats.',
    gravityScale: 0.68,
    blockRestitutionMult: 1,
    birdRestitutionMult: 1.05,
    impactDamageMult: 1.05,
    pigHpMult: 1,
    blastRadiusMult: 1,
    blastForceMult: 1.15,
    accent: 'cyan',
  },
  high_wind: {
    id: 'high_wind',
    name: 'Gale Force',
    shortLabel: 'Gale Wind',
    description: 'Strong shifting crosswinds bend every high arc.',
    gravityScale: 1,
    blockRestitutionMult: 1,
    birdRestitutionMult: 1,
    impactDamageMult: 1,
    pigHpMult: 1,
    blastRadiusMult: 1,
    blastForceMult: 1,
    windOverride: { forceX: -0.00038, gustAmp: 0.00018, gustSpeed: 1.5 },
    accent: 'sky',
  },
  super_bouncy: {
    id: 'super_bouncy',
    name: 'Pinball Fort',
    shortLabel: 'Bouncy',
    description: 'Springy collisions send birds and blocks ricocheting.',
    gravityScale: 1,
    blockRestitutionMult: 1.85,
    birdRestitutionMult: 1.75,
    impactDamageMult: 1,
    pigHpMult: 1,
    blastRadiusMult: 1,
    blastForceMult: 1.1,
    accent: 'emerald',
  },
  fragile_fort: {
    id: 'fragile_fort',
    name: 'Brittle Siege',
    shortLabel: 'Brittle',
    description: 'Cracked materials take 1.5× impact damage for huge collapses.',
    gravityScale: 1,
    blockRestitutionMult: 1,
    birdRestitutionMult: 1,
    impactDamageMult: 1.5,
    pigHpMult: 1,
    blastRadiusMult: 1.08,
    blastForceMult: 1,
    accent: 'amber',
  },
  armored_pigs: {
    id: 'armored_pigs',
    name: 'Heavy Shells',
    shortLabel: 'Armored',
    description: 'Pigs gain 45% more durability — favor heavy hitters and TNT.',
    gravityScale: 1,
    blockRestitutionMult: 1,
    birdRestitutionMult: 1,
    impactDamageMult: 1,
    pigHpMult: 1.45,
    blastRadiusMult: 1,
    blastForceMult: 1,
    accent: 'violet',
  },
  volatile_blast: {
    id: 'volatile_blast',
    name: 'Mega Blast',
    shortLabel: 'Mega Blast',
    description: 'Explosions trigger 45% wider shockwaves and stronger chain reactions.',
    gravityScale: 1,
    blockRestitutionMult: 1,
    birdRestitutionMult: 1,
    impactDamageMult: 1.1,
    pigHpMult: 1,
    blastRadiusMult: 1.45,
    blastForceMult: 1.35,
    accent: 'rose',
  },
};

export function getMutator(id: MutatorId | null | undefined): GameplayMutator | null {
  if (!id) return null;
  return GAMEPLAY_MUTATORS[id] ?? null;
}
