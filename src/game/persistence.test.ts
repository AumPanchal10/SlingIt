import { beforeEach, describe, expect, it } from 'vitest';
import {
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  deserializeSaveRecord,
  loadSaveData,
  migrateV1ToV2,
  recordBirdShotProgress,
  recordBossResult,
  recordDailyChallengeResult,
  recordEndlessWaveResult,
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

  it('unlocks earned achievements and grants cosmetic rewards when migrating a completed legacy v1 save', () => {
    window.localStorage.setItem(
      'featherfling2d_progress_v1',
      JSON.stringify({
        1: { stars: 3, bestScore: 20000, completed: true, rank: 'S' },
        2: { stars: 3, bestScore: 24000, completed: true, rank: 'S' },
        3: { stars: 3, bestScore: 23000, completed: true, rank: 'S' },
        4: { stars: 3, bestScore: 22000, completed: true, rank: 'A' },
      }),
    );

    const migrated = loadSaveData();
    expect(migrated.achievements.meadow_conqueror).toBeDefined();
    expect(migrated.unlockedCosmetics).toContain('meadow_gold');

    // Verify persisted in localStorage v2 record, not just derived on render
    const persisted = JSON.parse(window.localStorage.getItem(SAVE_STORAGE_KEY) ?? '{}');
    expect(persisted.achievements?.meadow_conqueror).toBeDefined();
    expect(persisted.unlockedCosmetics).toContain('meadow_gold');

    // Player can immediately equip the reward earned via legacy progress
    const equipped = selectActiveCosmetic('meadow_gold');
    expect(equipped.selectedCosmetic).toBe('meadow_gold');

    // Reloading again keeps unlocked state idempotent (same unlockedAt timestamp)
    const firstUnlockedAt = migrated.achievements.meadow_conqueror?.unlockedAt;
    const reloaded = loadSaveData();
    expect(reloaded.achievements.meadow_conqueror?.unlockedAt).toBe(firstUnlockedAt);
    expect(reloaded.selectedCosmetic).toBe('meadow_gold');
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

  it('keeps v1-to-v2 migration pure and explicitly dispatches by schema version', () => {
    const migrated = migrateV1ToV2({
      1: { stars: 3, bestScore: 19000, completed: true },
      999: { stars: 3, bestScore: 50000 }, // invalid level ID stripped
    });
    expect(migrated.version).toBe(2);
    expect(migrated.levels[1]).toEqual({ stars: 3, bestScore: 19000, completed: true });
    expect(migrated.levels[999]).toBeUndefined();
    expect(window.localStorage.getItem(SAVE_STORAGE_KEY)).toBeNull();

    // Unversioned payload triggers migration flag and merges missing legacy levels
    const unversioned = deserializeSaveRecord(
      { levels: { 2: { stars: 2, bestScore: 15000, completed: true } } },
      { 1: { stars: 3, bestScore: 19000, completed: true } },
    );
    expect(unversioned.changed).toBe(true);
    expect(unversioned.data.version).toBe(2);
    expect(unversioned.data.levels[1]?.bestScore).toBe(19000);
    expect(unversioned.data.levels[2]?.bestScore).toBe(15000);

    // Explicit v2 payload with no missing legacy levels does not trigger redundant rewrite
    const current = deserializeSaveRecord(
      {
        version: 2,
        levels: { 1: { stars: 3, bestScore: 21000, completed: true } },
      },
      { 1: { stars: 1, bestScore: 10000, completed: true } },
    );
    expect(current.changed).toBe(false);
    expect(current.data.levels[1]?.bestScore).toBe(21000);
  });

  it('tracks consecutive daily streaks idempotently and persists endless personal bests', () => {
    // Day 1 clear starts streak at 1
    let save = recordDailyChallengeResult('2026-12-28', 18000, true);
    expect(save.daily?.streak).toBe(1);
    expect(save.daily?.totalCompleted).toBe(1);

    // Replaying same date keeps higher score without double-incrementing streak
    save = recordDailyChallengeResult('2026-12-28', 22500, true);
    expect(save.daily?.streak).toBe(1);
    expect(save.daily?.totalCompleted).toBe(1);
    expect(save.daily?.bestScoreByDate['2026-12-28']).toBe(22500);

    // Consecutive day increments streak to 2
    save = recordDailyChallengeResult('2026-12-29', 19000, true);
    expect(save.daily?.streak).toBe(2);
    expect(save.daily?.bestStreak).toBe(2);
    expect(save.daily?.totalCompleted).toBe(2);

    // Skipping a day resets current streak to 1 while preserving bestStreak
    save = recordDailyChallengeResult('2026-12-31', 17500, true);
    expect(save.daily?.streak).toBe(1);
    expect(save.daily?.bestStreak).toBe(2);
    expect(save.daily?.totalCompleted).toBe(3);

    // Endless waves track best wave, high score, and total waves cleared
    save = recordEndlessWaveResult(1, 14000);
    save = recordEndlessWaveResult(2, 31000);
    expect(save.endless).toEqual({
      bestWave: 2,
      bestScore: 31000,
      totalWavesCleared: 2,
    });
    expect(loadSaveData().endless?.bestWave).toBe(2);
  });

  it('persists biome boss attempts, victory flag, bestScore, and fewest birds independently', () => {
    let save = recordBossResult('canyon', { defeated: false, score: 9000, birdsUsed: 4 });
    expect(save.bosses?.canyon).toEqual({
      defeated: false,
      bestScore: 0,
      bestBirdsUsed: 0,
      attempts: 1,
    });

    save = recordBossResult('canyon', { defeated: true, score: 32000, birdsUsed: 4 });
    expect(save.bosses?.canyon).toEqual({
      defeated: true,
      bestScore: 32000,
      bestBirdsUsed: 4,
      attempts: 2,
    });

    // Better clear updates both bestScore and bestBirdsUsed; failed rematch preserves both
    save = recordBossResult('canyon', { defeated: true, score: 35000, birdsUsed: 2 });
    save = recordBossResult('canyon', { defeated: false, score: 1000, birdsUsed: 5 });
    expect(save.bosses?.canyon).toEqual({
      defeated: true,
      bestScore: 35000,
      bestBirdsUsed: 2,
      attempts: 4,
    });
    expect(Object.keys(save.levels)).toHaveLength(0);
  });
});
