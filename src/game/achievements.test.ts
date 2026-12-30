import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, evaluateAchievements } from './achievements';
import type { LevelProgress } from './types';

const EMPTY_STATS = {
  totalLaunches: 0,
  totalAbilities: 0,
  totalBlocksDestroyed: 0,
  totalPigsEliminated: 0,
  totalBlasts: 0,
  bestSingleRunCombo: 0,
};

describe('achievements', () => {
  it('unlocks achievements when criteria are met and never re-emits already unlocked ones', () => {
    const levels: Record<number, LevelProgress> = {
      1: {
        stars: 3,
        bestScore: 20000,
        completed: true,
        bestAccuracyPct: 100,
        challenges: {
          one_bird: { completed: true, bestScore: 22000, attempts: 1 },
          time_trial: { completed: true, bestScore: 18000, attempts: 1 },
          classic: { completed: true, bestScore: 19000, attempts: 1 },
        },
      },
    };
    const stats = {
      ...EMPTY_STATS,
      totalLaunches: 2,
      totalAbilities: 10,
      totalBlocksDestroyed: 65,
      totalBlasts: 8,
    };

    const first = evaluateAchievements({ levels, stats, existingUnlocked: {} });
    const unlockedIds = first.newlyUnlocked.map((a) => a.id);
    expect(unlockedIds).toContain('first_launch');
    expect(unlockedIds).toContain('perfect_shot');
    expect(unlockedIds).toContain('demolition_expert');
    expect(unlockedIds).toContain('chain_master');
    expect(unlockedIds).toContain('ability_specialist');
    expect(unlockedIds).toContain('challenge_seeker');
    expect(unlockedIds).toContain('speed_runner');
    expect(unlockedIds).toContain('one_bird_wonder');

    // Re-evaluating with existingUnlocked prevents duplicates
    const existing = Object.fromEntries(unlockedIds.map((id) => [id, { unlockedAt: 1234 }]));
    const second = evaluateAchievements({ levels, stats, existingUnlocked: existing });
    expect(second.newlyUnlocked).toHaveLength(0);
    expect(second.items).toHaveLength(ACHIEVEMENTS.length);
  });

  it('caps progress at target and unlocks chapter/campaign cosmetics including alpine_frost', () => {
    const allLevels: Record<number, LevelProgress> = {};
    for (let id = 1; id <= 10; id++) {
      allLevels[id] = { stars: 3, bestScore: 20000, completed: true };
    }

    const res = evaluateAchievements({
      levels: allLevels,
      stats: { ...EMPTY_STATS, totalBlocksDestroyed: 500 },
      existingUnlocked: {},
    });

    const demoItem = res.items.find((i) => i.def.id === 'demolition_expert');
    expect(demoItem?.progress).toBe(demoItem?.target);
    expect(res.unlockedCosmetics).toContain('classic');
    expect(res.unlockedCosmetics).toContain('meadow_gold');
    expect(res.unlockedCosmetics).toContain('canyon_ember');
    expect(res.unlockedCosmetics).toContain('alpine_frost');
    expect(res.unlockedCosmetics).toContain('star_crown');
    expect(res.unlockedCosmetics).toContain('master_trail');
  });
});
