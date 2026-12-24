import type { ParticleShape } from './ParticleSystem';
import type { BlockMaterial } from './types';

export interface MaterialPhysicsSpec {
  /** Matter.js density (mass per unit area). */
  density: number;
  /** Surface friction coefficient (0..1). */
  friction: number;
  /** Bounciness / restitution (0..1). */
  restitution: number;
  /** Air resistance factor per step. */
  frictionAir: number;
  /** Base structural HP before block-area scaling. */
  baseHp: number;
  /** Multiplier applied to incoming raw damage (>1 fragile, <1 resistant). */
  damageFactor: number;
  /** Minimum raw impact damage required before any damage/chipping registers. */
  breakThreshold: number;
  /** Score awarded when destroyed normally. */
  scoreValue: number;
  /** Chip particle color emitted on non-lethal impacts. */
  chipColor: string;
  /** Chip particle shape emitted on non-lethal impacts. */
  chipShape: ParticleShape;
  /** Dust particle color emitted on heavy damage or destruction. */
  dustColor: string;
  /** Explosion radius in world pixels (explosives only). */
  blastRadius?: number;
  /** Explosion force scale (explosives only). */
  blastStrength?: number;
  /** Maximum damage applied at explosion epicenter against non-explosive blocks. */
  blastDamage?: number;
  /** Maximum damage applied at explosion epicenter against other explosives. */
  chainDamage?: number;
}

/**
 * Single source of truth for material physics, durability, resistance,
 * break thresholds, blast tuning, and debris styling.
 */
export const MATERIAL_PROPERTIES: Record<BlockMaterial, MaterialPhysicsSpec> = {
  wood: {
    density: 0.0018,
    friction: 0.72,
    restitution: 0.09,
    frictionAir: 0.012,
    baseHp: 22,
    damageFactor: 1.0,
    breakThreshold: 2.2,
    scoreValue: 400,
    chipColor: '#dfa05c',
    chipShape: 'splinter',
    dustColor: '#e7c697',
  },
  glass: {
    density: 0.0011,
    friction: 0.32,
    restitution: 0.16,
    frictionAir: 0.014,
    baseHp: 9,
    damageFactor: 1.75,
    breakThreshold: 1.0,
    scoreValue: 250,
    chipColor: '#e0f2fe',
    chipShape: 'glass_shard',
    dustColor: '#bae6fd',
  },
  stone: {
    density: 0.0044,
    friction: 0.88,
    restitution: 0.05,
    frictionAir: 0.009,
    baseHp: 46,
    damageFactor: 0.56,
    breakThreshold: 4.4,
    scoreValue: 600,
    chipColor: '#cbd5e1',
    chipShape: 'rect',
    dustColor: '#cbd5e1',
  },
  tnt: {
    density: 0.0016,
    friction: 0.76,
    restitution: 0.07,
    frictionAir: 0.012,
    baseHp: 7,
    damageFactor: 1.4,
    breakThreshold: 1.4,
    scoreValue: 1500,
    chipColor: '#fb923c',
    chipShape: 'ember',
    dustColor: '#1e293b',
    blastRadius: 185,
    blastStrength: 0.26,
    blastDamage: 64,
    chainDamage: 46,
  },
  barrel: {
    density: 0.0019,
    friction: 0.58,
    restitution: 0.12,
    frictionAir: 0.011,
    baseHp: 6,
    damageFactor: 1.6,
    breakThreshold: 1.2,
    scoreValue: 1800,
    chipColor: '#fb923c',
    chipShape: 'ember',
    dustColor: '#334155',
    blastRadius: 215,
    blastStrength: 0.31,
    blastDamage: 68,
    chainDamage: 50,
  },
};

export const EXPLOSION_LIMITS = {
  /** Maximum nested synchronous explosion recursion depth. */
  MAX_DEPTH: 4,
  /** Maximum chained explosive detonations allowed in a single shot/wave. */
  MAX_CHAIN_DETONATIONS: 8,
  /** Maximum closest blocks affected by a single explosion wave. */
  MAX_TARGETS_PER_BLAST: 28,
  /** Safe upper bound for single-frame blast velocity impulse (prevents tunneling). */
  MAX_BLAST_SPEED: 22,
  /** Maximum raw damage accepted from a single collision event. */
  MAX_SINGLE_CONTACT_DAMAGE: 120,
} as const;

export function getMaterialProperties(material: BlockMaterial): MaterialPhysicsSpec {
  return MATERIAL_PROPERTIES[material];
}

export function computeBlockMaxHp(material: BlockMaterial, w: number, h: number): number {
  const safeArea = Math.max(100, Math.abs(w * h));
  const areaScale = Math.max(0.85, Math.sqrt(safeArea / 2200));
  return MATERIAL_PROPERTIES[material].baseHp * areaScale;
}

export interface ImpactDamageParams {
  material: BlockMaterial;
  relativeSpeed: number;
  /** Dot-product alignment between relative velocity and collision normal (0 = glancing, 1 = head-on). */
  normalAlignment?: number;
  /** Mass of the striking body. */
  strikerMass?: number;
  /** Mass of the target body. */
  targetMass?: number;
  /** Whether the impact comes from an active bird projectile. */
  isBirdHit: boolean;
  /** Base damage multiplier from projectile/debris type. */
  baseMult: number;
  /** Bird-vs-material effectiveness bonus (default 1). */
  materialBonus?: number;
  /** Heavy falling-stone crushing bonus (default 1). */
  stoneCrush?: number;
  /** Optional contact intensity boost derived from penetration depth (default 1). */
  contactIntensity?: number;
}

/**
 * Computes raw structural damage before material damageFactor is applied.
 * Returns 0 when the impact is below the material's break threshold so minor
 * resting bumps and low-energy grazes do not chip durable structures.
 */
export function computeImpactDamage(params: ImpactDamageParams): number {
  const {
    material,
    relativeSpeed,
    normalAlignment = 1,
    strikerMass = 1,
    targetMass = 1,
    isBirdHit,
    baseMult,
    materialBonus = 1,
    stoneCrush = 1,
    contactIntensity = 1,
  } = params;

  if (!Number.isFinite(relativeSpeed) || relativeSpeed <= 0) return 0;

  const spec = MATERIAL_PROPERTIES[material];
  const clampedAlign = Math.max(0, Math.min(1, Number.isFinite(normalAlignment) ? normalAlignment : 1));
  // Head-on impacts deliver 100%; glancing scrapes deliver down to 55%
  const directionFactor = 0.55 + 0.45 * clampedAlign;

  // For debris-to-debris contacts, heavier strikers hit harder against lighter targets.
  // Static terrain/walls have infinite mass in Matter.js, so treat them as neutral (1.0).
  const massFactor =
    isBirdHit || !Number.isFinite(strikerMass) || !Number.isFinite(targetMass)
      ? 1
      : Math.max(0.78, Math.min(1.35, Math.sqrt(Math.max(0.1, strikerMass) / Math.max(0.25, targetMass))));

  const clampedIntensity = Math.max(0.85, Math.min(1.25, Number.isFinite(contactIntensity) ? contactIntensity : 1));

  const raw =
    relativeSpeed *
    baseMult *
    materialBonus *
    stoneCrush *
    directionFactor *
    massFactor *
    clampedIntensity;

  if (raw < spec.breakThreshold) return 0;
  return Math.min(EXPLOSION_LIMITS.MAX_SINGLE_CONTACT_DAMAGE, raw);
}

/**
 * Computes smooth explosion distance falloff in [0, 1].
 */
export function computeExplosionFalloff(distance: number, radius: number): number {
  if (!Number.isFinite(distance) || !Number.isFinite(radius) || radius <= 0) return 0;
  if (distance >= radius) return 0;
  if (distance <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - distance / radius));
}

/**
 * Computes staggered fuse delay so nearby explosives ripple sequentially instead of instantaneously.
 */
export function computeChainFuseDelay(distance: number, radius: number, isBarrel = false): number {
  const ratio = radius > 0 ? Math.max(0, Math.min(1, distance / radius)) : 0;
  const base = isBarrel ? 0.12 : 0.14;
  return base + ratio * 0.22;
}

/**
 * Clamps a velocity vector to avoid physics tunneling on extreme blast impulses.
 */
export function clampVelocity(
  vx: number,
  vy: number,
  maxSpeed: number = EXPLOSION_LIMITS.MAX_BLAST_SPEED,
): { x: number; y: number } {
  if (!Number.isFinite(vx) || !Number.isFinite(vy)) return { x: 0, y: 0 };
  const speedSq = vx * vx + vy * vy;
  if (speedSq <= maxSpeed * maxSpeed) return { x: vx, y: vy };
  const scale = maxSpeed / Math.sqrt(speedSq);
  return { x: vx * scale, y: vy * scale };
}
