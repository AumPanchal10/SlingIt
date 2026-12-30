import { describe, expect, it } from 'vitest';
import {
  COSMETIC_REWARDS,
  MASTERY_TIERS,
  computeMasteryPoints,
  createEmptyBirdMastery,
  getBirdMasterySnapshot,
  mergeBirdMastery,
  sanitizeBirdMastery,
} from './mastery';

describe('mastery', () => {
  it('computes points deterministically and advances through all mastery tiers', () => {
    expect(computeMasteryPoints(createEmptyBirdMastery())).toBe(0);
    expect(getBirdMasterySnapshot().tier.title).toBe('Newcomer');

    const skilled = getBirdMasterySnapshot({
      launches: 5, // 15
      abilitiesUsed: 2, // 10
      blocksDestroyed: 0,
      pigsEliminated: 0,
      bestScoreContribution: 5000,
    });
    expect(skilled.points).toBe(25);
    expect(skilled.tier.title).toBe('Skilled');
    expect(skilled.nextTier?.title).toBe('Veteran');

    const legend = getBirdMasterySnapshot({
      launches: 40, // 120
      abilitiesUsed: 20, // 100
      blocksDestroyed: 50, // 100
      pigsEliminated: 10, // 80
      bestScoreContribution: 25000,
    });
    expect(legend.points).toBe(400);
    expect(legend.tier.title).toBe('Legend');
    expect(legend.isMaxTier).toBe(true);
    expect(legend.progressPct).toBe(100);
    expect(MASTERY_TIERS.map((t) => t.title)).toEqual([
      'Newcomer',
      'Skilled',
      'Veteran',
      'Master',
      'Legend',
    ]);
  });

  it('sanitizes malformed values and merges deltas safely without regressing best score', () => {
    const clean = sanitizeBirdMastery({
      launches: -5,
      abilitiesUsed: Number.NaN,
      blocksDestroyed: 7.9,
      pigsEliminated: 'invalid',
      bestScoreContribution: 12000.4,
    });
    expect(clean).toEqual({
      launches: 0,
      abilitiesUsed: 0,
      blocksDestroyed: 7,
      pigsEliminated: 0,
      bestScoreContribution: 12000,
    });

    const merged = mergeBirdMastery(clean, {
      launches: 2,
      blocksDestroyed: 3,
      bestScoreContribution: 8000,
    });
    expect(merged).toEqual({
      launches: 2,
      abilitiesUsed: 0,
      blocksDestroyed: 10,
      pigsEliminated: 0,
      bestScoreContribution: 12000,
    });
  });

  it('includes classic cosmetic as default and keeps all reward IDs unique', () => {
    const ids = COSMETIC_REWARDS.map((c) => c.id);
    expect(ids[0]).toBe('classic');
    expect(new Set(ids).size).toBe(COSMETIC_REWARDS.length);
  });
});
