import { describe, expect, it } from 'vitest';
import { GAMEPLAY_MUTATORS, MUTATOR_IDS, getMutator } from './mutators';

describe('gameplay mutators', () => {
  it('defines valid positive multipliers for every mutator', () => {
    for (const id of MUTATOR_IDS) {
      const m = GAMEPLAY_MUTATORS[id];
      expect(m.id).toBe(id);
      expect(m.name.length).toBeGreaterThan(0);
      expect(m.shortLabel.length).toBeGreaterThan(0);
      expect(m.gravityScale).toBeGreaterThan(0);
      expect(m.blockRestitutionMult).toBeGreaterThan(0);
      expect(m.birdRestitutionMult).toBeGreaterThan(0);
      expect(m.impactDamageMult).toBeGreaterThan(0);
      expect(m.pigHpMult).toBeGreaterThan(0);
      expect(m.blastRadiusMult).toBeGreaterThan(0);
      expect(m.blastForceMult).toBeGreaterThan(0);
    }
  });

  it('returns null safely for empty mutator IDs and meaningful overrides for gameplay variants', () => {
    expect(getMutator(null)).toBeNull();
    expect(getMutator(undefined)).toBeNull();
    expect(getMutator('low_gravity')?.gravityScale).toBeLessThan(1);
    expect(getMutator('fragile_fort')?.impactDamageMult).toBeGreaterThan(1);
    expect(getMutator('armored_pigs')?.pigHpMult).toBeGreaterThan(1);
    expect(getMutator('volatile_blast')?.blastRadiusMult).toBeGreaterThan(1);
    expect(getMutator('high_wind')?.windOverride?.forceX).toBeDefined();
  });
});
