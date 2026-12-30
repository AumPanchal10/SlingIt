import { beforeEach, describe, expect, it } from 'vitest';
import {
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  loadSaveData,
  recordBirdShotProgress,
  saveCampaignOrChallengeResult,
  selectActiveCosmetic,
} from './persistence';

describe('persistence v2', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('migrates legacy v1 progress seamlessly into versioned v2 storage', () => {
    window.localStorage.setItem(
      'featherfling2d_progress_v1',
      JSON.stringify({
        1: { stars: 3, bestScore: 21000, completed: true, rank: 'S' },
        2: { stars: 2, bestScore: 17000, completed: true },
      }),
    );

    const loaded = loadSaveData();
    expect(loaded.version).toBe(SAVE_SCHEMA_VERSION);
    expect(loaded.levels[1]).toMatchObject({ stars: 3, bestScore: 21000, rank: 'S' });
    expect(loaded.levels[2]).toMatchObject({ stars: 2, bestScore: 17000 });
    expect(window.localStorage.getItem(SAVE_STORAGE_KEY)).toBeTruthy();
  });

  it('recovers safely from corrupted or malformed JSON without throwing', () => {
    window.localStorage.setItem(SAVE_STORAGE_KEY, '{not valid json');
    const fromBadJson = loadSaveData();
    expect(fromBadJson.version).toBe(2);
    expect(fromBadJson.levels).toEqual({});
    expect(fromBadJson.selectedCosmetic).toBe('classic');

    window.localStorage.setItem(
      SAVE_STORAGE_KEY,
      JSON.stringify({
        version: 2,
        levels: {
          1: { stars: 99, bestScore: -50, rank: 'INVALID', attempts: -2 },
          999: { stars: 3, bestScore: 1000 },
        },
        mastery: { red: { launches: -1, blocksDestroyed: 4 }, bogus: { launches: 10 } },
        unlockedCosmetics: ['classic', 'nonexistent_cosmetic'],
        selectedCosmetic: 'meadow_gold', // not unlocked => must reset to classic
      }),
    );

    const sanitized = loadSaveData();
    expect(sanitized.levels[1].stars).toBe(3);
    expect(sanitized.levels[1].bestScore).toBe(0);
    expect(sanitized.levels[1].rank).toBeUndefined();
    expect(sanitized.levels[999]).toBeUndefined();
    expect(sanitized.mastery.red?.launches).toBe(0);
    expect(sanitized.mastery.red?.blocksDestroyed).toBe(4);
    expect(sanitized.selectedCosmetic).toBe('classic');
    expect(sanitized.unlockedCosmetics).toEqual(['classic']);
  });

  it('tracks separate challenge records without letting rewards inflate normal bestScore', () => {
    // First clear in challenge mode (baseScore 15000, total with reward 20000)
    saveCampaignOrChallengeResult(
      1,
      2,
      20000,
      false,
      { destructionPct: 70, accuracyPct: 100, birdsUsed: 1, rank: 'A', challengeComplete: true, baseScore: 15000 },
      { type: 'one_bird', completed: true, metricValue: 1 },
    );

    // Failed time_trial attempt records attempt without marking completed
    saveCampaignOrChallengeResult(
      1,
      1,
      10000,
      false,
      { destructionPct: 40, accuracyPct: 50, birdsUsed: 3, rank: 'C' },
      { type: 'time_trial', completed: false, metricValue: 45 },
    );

    const reloaded = loadSaveData();
    expect(reloaded.levels[1].bestScore).toBe(15000);
    expect(reloaded.levels[1].challengeBestScore).toBe(20000);
    expect(reloaded.levels[1].challenges?.one_bird).toMatchObject({
      completed: true,
      bestScore: 20000,
      bestValue: 1,
      attempts: 1,
    });
    expect(reloaded.levels[1].challenges?.time_trial).toMatchObject({
      completed: false,
      bestScore: 10000,
      attempts: 1,
    });
  });

  it('persists bird mastery, unlocks achievements once, and gates cosmetic equipping', () => {
    const first = recordBirdShotProgress('chuck', {
      launches: 1,
      abilitiesUsed: 1,
      blocksDestroyed: 5,
      pigsEliminated: 1,
      bestScoreContribution: 6000,
    });
    expect(first.newlyUnlocked.map((a) => a.id)).toContain('first_launch');

    const second = recordBirdShotProgress('chuck', { launches: 1 });
    expect(second.newlyUnlocked.map((a) => a.id)).not.toContain('first_launch');
    expect(second.save.mastery.chuck?.launches).toBe(2);

    // Locked cosmetic cannot be equipped
    const lockedAttempt = selectActiveCosmetic('meadow_gold');
    expect(lockedAttempt.selectedCosmetic).toBe('classic');

    // Complete chapter 1 to unlock meadow_gold, then equip it
    for (let id = 1; id <= 4; id++) {
      saveCampaignOrChallengeResult(id, 3, 20000, false, { destructionPct: 80, rank: 'A' });
    }
    const unlockedSave = loadSaveData();
    expect(unlockedSave.unlockedCosmetics).toContain('meadow_gold');

    const equipped = selectActiveCosmetic('meadow_gold');
    expect(equipped.selectedCosmetic).toBe('meadow_gold');
    expect(loadSaveData().selectedCosmetic).toBe('meadow_gold');
  });
});
