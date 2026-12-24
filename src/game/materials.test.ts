import { describe, expect, it } from 'vitest';
import {
  EXPLOSION_LIMITS,
  MATERIAL_PROPERTIES,
  clampVelocity,
  computeBlockMaxHp,
  computeChainFuseDelay,
  computeExplosionFalloff,
  computeImpactDamage,
  getMaterialProperties,
} from './materials';

describe('materials physics & damage model', () => {
  it('defines distinct, ordered physical properties across all destructible materials', () => {
    const wood = getMaterialProperties('wood');
    const glass = getMaterialProperties('glass');
    const stone = getMaterialProperties('stone');
    const tnt = getMaterialProperties('tnt');
    const barrel = getMaterialProperties('barrel');

    // Density & structural durability ordering: stone > wood > glass
    expect(stone.density).toBeGreaterThan(wood.density);
    expect(wood.density).toBeGreaterThan(glass.density);
    expect(stone.baseHp).toBeGreaterThan(wood.baseHp);
    expect(wood.baseHp).toBeGreaterThan(glass.baseHp);

    // Resistance & break thresholds: stone hardest to chip, glass easiest
    expect(stone.breakThreshold).toBeGreaterThan(wood.breakThreshold);
    expect(wood.breakThreshold).toBeGreaterThan(glass.breakThreshold);
    expect(stone.damageFactor).toBeLessThan(wood.damageFactor);
    expect(wood.damageFactor).toBeLessThan(glass.damageFactor);

    // Friction & restitution: stone grippiest/deadest, glass slickest/bounciest
    expect(stone.friction).toBeGreaterThan(wood.friction);
    expect(wood.friction).toBeGreaterThan(glass.friction);
    expect(glass.restitution).toBeGreaterThan(wood.restitution);
    expect(wood.restitution).toBeGreaterThan(stone.restitution);

    // Explosive barrel hits wider & harder than TNT crate
    expect(barrel.blastRadius).toBeGreaterThan(tnt.blastRadius ?? 0);
    expect(barrel.blastStrength).toBeGreaterThan(tnt.blastStrength ?? 0);
    expect(barrel.blastDamage).toBeGreaterThan(tnt.blastDamage ?? 0);
    expect(MATERIAL_PROPERTIES.barrel.scoreValue).toBeGreaterThan(MATERIAL_PROPERTIES.tnt.scoreValue);
  });

  it('scales block max HP by area with a lower bound clamp', () => {
    const tinyWood = computeBlockMaxHp('wood', 10, 10);
    const stdWood = computeBlockMaxHp('wood', 44, 50); // area = 2200 -> scale 1.0
    const largeWood = computeBlockMaxHp('wood', 100, 88); // area = 8800 -> scale 2.0

    expect(tinyWood).toBeCloseTo(MATERIAL_PROPERTIES.wood.baseHp * 0.85, 5);
    expect(stdWood).toBeCloseTo(MATERIAL_PROPERTIES.wood.baseHp, 5);
    expect(largeWood).toBeCloseTo(MATERIAL_PROPERTIES.wood.baseHp * 2, 5);
    expect(computeBlockMaxHp('stone', 44, 50)).toBeGreaterThan(stdWood);
  });

  it('gates minor bumps below breakThreshold and returns 0 for non-positive or NaN speed', () => {
    expect(
      computeImpactDamage({
        material: 'stone',
        relativeSpeed: 2.0,
        isBirdHit: false,
        baseMult: 1.7,
      }),
    ).toBe(0);

    // Same gentle contact breaks/chips glass (threshold 1.0)
    expect(
      computeImpactDamage({
        material: 'glass',
        relativeSpeed: 2.0,
        isBirdHit: false,
        baseMult: 1.7,
      }),
    ).toBeGreaterThan(0);

    expect(
      computeImpactDamage({
        material: 'wood',
        relativeSpeed: 0,
        isBirdHit: true,
        baseMult: 2.5,
      }),
    ).toBe(0);

    expect(
      computeImpactDamage({
        material: 'wood',
        relativeSpeed: Number.NaN,
        isBirdHit: true,
        baseMult: 2.5,
      }),
    ).toBe(0);
  });

  it('scales impact damage by direction alignment, debris mass ratio, contact intensity, and safety cap', () => {
    const headOn = computeImpactDamage({
      material: 'wood',
      relativeSpeed: 6,
      normalAlignment: 1,
      isBirdHit: true,
      baseMult: 2.5,
    });
    const glancing = computeImpactDamage({
      material: 'wood',
      relativeSpeed: 6,
      normalAlignment: 0,
      isBirdHit: true,
      baseMult: 2.5,
    });
    expect(headOn).toBeGreaterThan(glancing);
    expect(glancing).toBeCloseTo(headOn * 0.55, 5);

    const heavyDebris = computeImpactDamage({
      material: 'wood',
      relativeSpeed: 6,
      strikerMass: 12,
      targetMass: 3,
      isBirdHit: false,
      baseMult: 1.7,
    });
    const lightDebris = computeImpactDamage({
      material: 'wood',
      relativeSpeed: 6,
      strikerMass: 1,
      targetMass: 8,
      isBirdHit: false,
      baseMult: 1.7,
    });
    expect(heavyDebris).toBeGreaterThan(lightDebris);

    const deepContact = computeImpactDamage({
      material: 'wood',
      relativeSpeed: 6,
      isBirdHit: true,
      baseMult: 2.5,
      contactIntensity: 1.25,
    });
    expect(deepContact).toBeGreaterThan(headOn);

    // Extreme velocity is capped at MAX_SINGLE_CONTACT_DAMAGE
    const extreme = computeImpactDamage({
      material: 'wood',
      relativeSpeed: 999,
      isBirdHit: true,
      baseMult: 4.0,
      materialBonus: 2.6,
    });
    expect(extreme).toBe(EXPLOSION_LIMITS.MAX_SINGLE_CONTACT_DAMAGE);
  });

  it('computes bounded explosion falloff, staggered fuse delays, and safe velocity clamps', () => {
    expect(computeExplosionFalloff(0, 200)).toBe(1);
    expect(computeExplosionFalloff(100, 200)).toBeCloseTo(0.5, 5);
    expect(computeExplosionFalloff(200, 200)).toBe(0);
    expect(computeExplosionFalloff(250, 200)).toBe(0);
    expect(computeExplosionFalloff(10, 0)).toBe(0);
    expect(computeExplosionFalloff(Number.NaN, 200)).toBe(0);

    const nearDelay = computeChainFuseDelay(20, 200, false);
    const farDelay = computeChainFuseDelay(180, 200, false);
    const barrelNearDelay = computeChainFuseDelay(20, 200, true);
    expect(farDelay).toBeGreaterThan(nearDelay);
    expect(barrelNearDelay).toBeLessThan(nearDelay);

    const normal = clampVelocity(3, 4, 22);
    expect(normal).toEqual({ x: 3, y: 4 });

    const clamped = clampVelocity(30, 40, 20);
    expect(Math.hypot(clamped.x, clamped.y)).toBeCloseTo(20, 5);

    expect(clampVelocity(Number.NaN, 10)).toEqual({ x: 0, y: 0 });
    expect(clampVelocity(Number.POSITIVE_INFINITY, 0)).toEqual({ x: 0, y: 0 });
  });
});
