import { describe, expect, it } from 'vitest';
import { getDailyChallengeSpec, getLocalDateKey, getPreviousDateKey } from './dailyChallenge';

describe('dailyChallenge', () => {
  it('produces identical deterministic specs for the same calendar date key', () => {
    const a = getDailyChallengeSpec('2026-12-30');
    const b = getDailyChallengeSpec('2026-12-30');
    expect(a.seed).toBe(b.seed);
    expect(a.baseLevelId).toBe(b.baseLevelId);
    expect(a.mutatorId).toBe(b.mutatorId);
    expect(a.challengeType).toBe(b.challengeType);
    expect(a.birds).toEqual(b.birds);
    expect(new Set(a.birds).size).toBe(a.birds.length);
  });

  it('rotates challenges across different dates and applies mutator wind overrides', () => {
    const mutators = new Set<string>();
    const levels = new Set<number>();
    for (let day = 1; day <= 14; day++) {
      const key = `2026-11-${String(day).padStart(2, '0')}`;
      const spec = getDailyChallengeSpec(key);
      mutators.add(spec.mutatorId);
      levels.add(spec.baseLevelId);
      if (spec.mutator.windOverride) {
        expect(spec.levelDef.wind).toEqual(spec.mutator.windOverride);
      }
      expect(spec.levelDef.isChallenge).toBe(true);
      expect(spec.levelDef.pigs.length).toBeGreaterThan(0);
    }
    expect(mutators.size).toBeGreaterThan(2);
    expect(levels.size).toBeGreaterThan(3);
  });

  it('computes calendar date keys accurately across month and year boundaries', () => {
    expect(getPreviousDateKey('2026-01-01')).toBe('2025-12-31');
    expect(getPreviousDateKey('2026-03-01')).toBe('2026-02-28');
    expect(getLocalDateKey(new Date(2026, 4, 9))).toBe('2026-05-09');
  });
});
