import { beforeEach, describe, expect, it } from 'vitest';
import { loadSaveData, recordWeeklyChallengeResult } from './persistence';
import { getLocalWeekKey, getWeeklyChallengeSpec } from './weeklyChallenge';

describe('weekly challenge generator & persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('produces stable ISO week keys within the same week', () => {
    const monday = new Date(2026, 0, 5); // 2026-W02 Monday
    const sunday = new Date(2026, 0, 11); // 2026-W02 Sunday
    const nextMonday = new Date(2026, 0, 12); // 2026-W03 Monday

    expect(getLocalWeekKey(monday)).toBe('2026-W02');
    expect(getLocalWeekKey(sunday)).toBe('2026-W02');
    expect(getLocalWeekKey(nextMonday)).toBe('2026-W03');
  });

  it('generates identical specs deterministically for the same week key', () => {
    const a = getWeeklyChallengeSpec('2026-W14');
    const b = getWeeklyChallengeSpec('2026-W14');
    expect(a).toEqual(b);
    expect(a.weekKey).toBe('2026-W14');
    expect(a.baseLevelId).toBeGreaterThanOrEqual(3);
    expect(a.birds.length).toBeGreaterThanOrEqual(2);
    expect(a.levelDef.isChallenge).toBe(true);
    expect(a.targetScore).toBeGreaterThan(0);
  });

  it('records weekly completion once per week while preserving best score', () => {
    recordWeeklyChallengeResult('2026-W14', 18000, false);
    expect(loadSaveData().weekly).toEqual({
      totalCompleted: 0,
      bestScoreByWeek: {},
    });

    recordWeeklyChallengeResult('2026-W14', 24500, true);
    recordWeeklyChallengeResult('2026-W14', 19000, true);
    recordWeeklyChallengeResult('2026-W14', 27800, true);

    expect(loadSaveData().weekly).toEqual({
      totalCompleted: 1,
      lastCompletedWeek: '2026-W14',
      bestScoreByWeek: { '2026-W14': 27800 },
    });

    recordWeeklyChallengeResult('2026-W15', 21000, true);
    expect(loadSaveData().weekly).toEqual({
      totalCompleted: 2,
      lastCompletedWeek: '2026-W15',
      bestScoreByWeek: {
        '2026-W14': 27800,
        '2026-W15': 21000,
      },
    });
  });

  it('ignores malformed week keys when recording results', () => {
    recordWeeklyChallengeResult('bad-key', 99999, true);
    expect(loadSaveData().weekly).toEqual({
      totalCompleted: 0,
      bestScoreByWeek: {},
    });
  });
});
