import { beforeEach, describe, expect, it } from 'vitest';
import { generateEndlessWave } from './endless';
import {
  getBestRunReplay,
  getPersonalRecordsSummary,
  loadSaveData,
  persistSaveData,
  recordEndlessWaveResult,
  recordRunReplayAndCompetition,
  updatePlayerProfileTag,
} from './persistence';
import {
  applySpeedrunResult,
  buildLeaderboardExport,
  computeLeaderboardScopeKey,
  downsampleShotPoints,
  formatSpeedrunTime,
  mergeLeaderboardEntries,
  sampleReplayPositionAtTime,
  shouldReplaceBestReplay,
  type LeaderboardEntry,
  type RunReplayDef,
} from './replays';

describe('replays, ghosts, speedrun stats, and leaderboards', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('downsamples shot paths while preserving exact start and end samples', () => {
    const raw = Array.from({ length: 100 }, (_, i) => ({ x: i * 10, y: 500 - i, t: i * 0.05 }));
    const sampled = downsampleShotPoints(raw, 12);
    expect(sampled).toHaveLength(12);
    expect(sampled[0]).toEqual({ x: 0, y: 500, t: 0 });
    expect(sampled[11]).toEqual({ x: 990, y: 401, t: 4.95 });
  });

  it('interpolates replay bird positions linearly across time', () => {
    const pts = [
      { x: 100, y: 400, t: 0 },
      { x: 300, y: 200, t: 1 },
      { x: 500, y: 400, t: 2 },
    ];
    expect(sampleReplayPositionAtTime(pts, 0)).toEqual({ x: 100, y: 400, done: false });
    expect(sampleReplayPositionAtTime(pts, 0.5)).toEqual({ x: 200, y: 300, done: false });
    expect(sampleReplayPositionAtTime(pts, 1.5)).toEqual({ x: 400, y: 300, done: false });
    expect(sampleReplayPositionAtTime(pts, 3)).toEqual({ x: 500, y: 400, done: true });
    expect(sampleReplayPositionAtTime([], 0)).toBeNull();
  });

  it('formats speedrun times compactly for seconds and minutes', () => {
    expect(formatSpeedrunTime(8.34)).toBe('8.3s');
    expect(formatSpeedrunTime(60)).toBe('1:00.0');
    expect(formatSpeedrunTime(72.6)).toBe('1:12.6');
  });

  it('computes speedrun aggregates and per-level best times', () => {
    const first = applySpeedrunResult(undefined, 1, 14.2, 'campaign');
    expect(first.isNewBest).toBe(true);
    expect(first.stats.bestTimeSec).toBe(14.2);
    expect(first.stats.fastestByLevel[1]).toBe(14.2);

    const slower = applySpeedrunResult(first.stats, 1, 18.0, 'campaign');
    expect(slower.isNewBest).toBe(false);
    expect(slower.stats.fastestByLevel[1]).toBe(14.2);
    expect(slower.stats.totalClearedRuns).toBe(2);
    expect(slower.stats.averageTimeSec).toBe(16.1);

    const faster = applySpeedrunResult(slower.stats, 1, 10.5, 'campaign');
    expect(faster.isNewBest).toBe(true);
    expect(faster.stats.fastestByLevel[1]).toBe(10.5);
    expect(faster.stats.bestTimeSec).toBe(10.5);
  });

  it('ranks leaderboard entries deterministically and builds versioned JSON exports', () => {
    const base = {
      levelId: 1,
      mode: 'campaign' as const,
      scopeKey: 'campaign:1',
      rank: 'A' as const,
      stars: 2,
      birdsUsed: 2,
      accuracyPct: 80,
      destructionPct: 75,
      playerTag: 'You',
    };
    const e1: LeaderboardEntry = { ...base, id: 'e1', score: 10000, clearTimeSec: 15, recordedAt: 100 };
    const e2: LeaderboardEntry = { ...base, id: 'e2', score: 12000, clearTimeSec: 20, recordedAt: 200 };
    const e3: LeaderboardEntry = { ...base, id: 'e3', score: 12000, clearTimeSec: 11, recordedAt: 300 };

    const r1 = mergeLeaderboardEntries([], e1, 2);
    const r2 = mergeLeaderboardEntries(r1.entries, e2, 2);
    const r3 = mergeLeaderboardEntries(r2.entries, e3, 2);

    expect(r3.scopeRank).toBe(1);
    expect(r3.entries.map((e) => e.id)).toEqual(['e3', 'e2']);

    const exported = buildLeaderboardExport(r3.entries, 999);
    expect(exported.schemaVersion).toBe(1);
    expect(exported.exportedAt).toBe(999);
    expect(exported.entries).toHaveLength(2);
  });

  it('persists best-run ghosts (score/time tie-break), speedrun stats, and personal records summary', () => {
    const scopeKey = computeLeaderboardScopeKey('campaign', 2);
    const runA: RunReplayDef = {
      levelId: 2,
      mode: 'campaign',
      scopeKey,
      score: 14000,
      durationSec: 16.5,
      birdsUsed: 2,
      accuracyPct: 100,
      destructionPct: 70,
      rank: 'A',
      recordedAt: 1000,
      shots: [
        {
          bird: 'red',
          shotIndex: 0,
          points: [
            { x: 250, y: 486, t: 0 },
            { x: 920, y: 420, t: 1.4 },
          ],
          scoreDelta: 14000,
          hitPig: true,
          hitTnt: false,
          powerPct: 82,
          angleDeg: 34,
          durationSec: 1.4,
        },
      ],
    };
    const res1 = recordRunReplayAndCompetition(runA, 2);
    expect(res1.isNewBestReplay).toBe(true);
    expect(res1.isNewSpeedrunBest).toBe(true);
    expect(getBestRunReplay(scopeKey)?.score).toBe(14000);

    // Same score, faster time replaces best ghost
    const runB: RunReplayDef = { ...runA, durationSec: 12.1, recordedAt: 2000 };
    expect(shouldReplaceBestReplay(runA, runB)).toBe(true);
    const res2 = recordRunReplayAndCompetition(runB, 3);
    expect(res2.isNewBestReplay).toBe(true);
    expect(getBestRunReplay(scopeKey)?.durationSec).toBe(12.1);

    // Lower score does NOT overwrite saved best ghost
    const runC: RunReplayDef = { ...runA, score: 9000, durationSec: 9.0, recordedAt: 3000 };
    const res3 = recordRunReplayAndCompetition(runC, 1);
    expect(res3.isNewBestReplay).toBe(false);
    expect(getBestRunReplay(scopeKey)?.score).toBe(14000);

    const loaded = loadSaveData();
    expect(loaded.leaderboard).toHaveLength(3);
    const summary = getPersonalRecordsSummary(loaded);
    expect(summary.totalClearedRuns).toBe(3);
    expect(summary.fastestClearSec).toBe(9);
  });

  it('scopes Endless replay ghosts by layout seed while keeping personal-best wave and score global', () => {
    const waveA = generateEndlessWave(2, 1001);
    const waveB = generateEndlessWave(2, 2002);
    const waveANext = generateEndlessWave(3, 1001);

    const scopeA = computeLeaderboardScopeKey('endless', waveA.levelDef.id, {
      endlessWave: waveA.wave,
      endlessSeed: waveA.runSeed,
    });
    const scopeB = computeLeaderboardScopeKey('endless', waveB.levelDef.id, {
      endlessWave: waveB.wave,
      endlessSeed: waveB.runSeed,
    });
    const scopeANext = computeLeaderboardScopeKey('endless', waveANext.levelDef.id, {
      endlessWave: waveANext.wave,
      endlessSeed: waveANext.runSeed,
    });

    expect(scopeA).toBe('endless:s1001:w2');
    expect(scopeB).toBe('endless:s2002:w2');
    expect(scopeANext).toBe('endless:s1001:w3');
    expect(scopeA).not.toBe(scopeB);
    expect(scopeA).not.toBe(scopeANext);

    const replayA: RunReplayDef = {
      levelId: waveA.levelDef.id,
      mode: 'endless',
      scopeKey: scopeA,
      score: 18000,
      durationSec: 14.5,
      birdsUsed: 2,
      accuracyPct: 100,
      destructionPct: 80,
      rank: 'S',
      recordedAt: 5000,
      shots: [
        {
          bird: 'bomb',
          shotIndex: 0,
          points: [
            { x: 250, y: 486, t: 0 },
            { x: 1020, y: 410, t: 1.3 },
          ],
          scoreDelta: 18000,
          hitPig: true,
          hitTnt: true,
          powerPct: 90,
          angleDeg: 36,
          durationSec: 1.3,
        },
      ],
    };

    recordRunReplayAndCompetition(replayA, 3);
    expect(getBestRunReplay(scopeA)?.score).toBe(18000);
    // A different layout seed for the same wave must never show seed 1001's ghost
    expect(getBestRunReplay(scopeB)).toBeNull();
    // Re-playing the exact same seed and wave still finds its matching ghost
    expect(getBestRunReplay(computeLeaderboardScopeKey('endless', waveA.levelDef.id, {
      endlessWave: 2,
      endlessSeed: 1001,
    }))?.score).toBe(18000);

    // Global Endless personal-best wave/score stays independent of layout-scoped ghosts
    recordEndlessWaveResult(2, 18000);
    recordEndlessWaveResult(4, 31500);
    const summary = getPersonalRecordsSummary(loadSaveData());
    expect(summary.endlessBestWave).toBe(4);
    expect(summary.endlessBestScore).toBe(31500);
  });

  it('applies saved player profile tag to leaderboard entries and prunes oldest replays on quota error', () => {
    updatePlayerProfileTag('  Ace  Flinger  ');
    expect(loadSaveData().playerTag).toBe('Ace Flinger');

    const baseReplay: RunReplayDef = {
      levelId: 1,
      mode: 'campaign',
      scopeKey: 'campaign:1',
      score: 15000,
      durationSec: 12,
      birdsUsed: 2,
      accuracyPct: 100,
      destructionPct: 80,
      rank: 'S',
      recordedAt: 100,
      shots: [],
    };
    const res = recordRunReplayAndCompetition(baseReplay, 3);
    expect(res.save.leaderboard?.[0].playerTag).toBe('Ace Flinger');

    // Simulate a single QuotaExceededError on write: oldest replay pruned, newest & progress kept
    const data = loadSaveData();
    data.replays = {
      'campaign:1': { ...baseReplay, scopeKey: 'campaign:1', recordedAt: 100 },
      'campaign:2': { ...baseReplay, levelId: 2, scopeKey: 'campaign:2', recordedAt: 200 },
      'campaign:3': { ...baseReplay, levelId: 3, scopeKey: 'campaign:3', recordedAt: 300 },
      'campaign:4': { ...baseReplay, levelId: 4, scopeKey: 'campaign:4', recordedAt: 400 },
    };

    const origSetItem = Storage.prototype.setItem;
    let attempts = 0;
    Storage.prototype.setItem = function mockedSetItem(key: string, value: string) {
      attempts += 1;
      if (attempts === 1) {
        throw new Error('QuotaExceededError');
      }
      return origSetItem.call(this, key, value);
    };
    try {
      persistSaveData(data);
    } finally {
      Storage.prototype.setItem = origSetItem;
    }

    const recovered = loadSaveData();
    expect(attempts).toBe(2);
    expect(recovered.playerTag).toBe('Ace Flinger');
    expect(recovered.leaderboard).toHaveLength(1);
    expect(Object.keys(recovered.replays ?? {}).sort()).toEqual(['campaign:3', 'campaign:4']);
  });
});
