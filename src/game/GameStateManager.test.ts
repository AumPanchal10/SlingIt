import { beforeEach, describe, expect, it } from 'vitest';
import { GameStateManager } from './GameStateManager';
import { isLevelUnlocked, loadProgress } from './levels';

describe('GameStateManager', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('awards zero stars below first threshold yet unlocks the next level', () => {
    const manager = new GameStateManager();
    manager.loadLevelState(1, 'launched');
    manager.addScore(1500);

    const res = manager.finishVictory(0);
    expect(res.alreadyVictory).toBe(false);
    expect(res.starsEarned).toBe(0);
    expect(res.isNewBest).toBe(true);
    expect(isLevelUnlocked(2, loadProgress())).toBe(true);
  });

  it('calculates bonus birds, star tiers, and guards duplicate finishVictory calls', () => {
    const manager = new GameStateManager();
    manager.loadLevelState(1, 'launched');
    manager.addScore(11000);

    // 2 remaining birds => +7000 => 18000 (3 stars on level 1: threshold 17000)
    const first = manager.finishVictory(2);
    expect(first.starsEarned).toBe(3);
    expect(manager.score).toBe(18000);

    const second = manager.finishVictory(2);
    expect(second.alreadyVictory).toBe(true);
    expect(manager.score).toBe(18000);
  });

  it('evaluates shot settlement outcomes accurately', () => {
    const manager = new GameStateManager();
    manager.loadLevelState(1, 'launched');

    expect(manager.evaluateShotEnd(0.1, 0, 0, true, false, false, 1)).toBe('victory');
    expect(manager.evaluateShotEnd(0.9, 1, 0, true, false, false, 1)).toBe('next_bird');

    manager.loadLevelState(1, 'launched');
    expect(manager.evaluateShotEnd(0.9, 1, 0, true, false, false, 0)).toBe('failed');
  });

  it('adds challenge reward to challengeBestScore without inflating normal-mode bestScore', () => {
    const manager = new GameStateManager();
    manager.loadLevelState(2, 'launched');
    manager.addScore(14000);

    const win = manager.finishVictory(1, false, 0, 72, 2, {
      accuracyPct: 80,
      challengeMode: true,
      challengeReward: 3000,
    });
    expect(win.alreadyVictory).toBe(false);
    // Run display score includes bonus bird + challenge reward: 14000 + 3500 + 3000 = 20500
    expect(manager.score).toBe(20500);
    // Normal-mode bestScore excludes the +3000 challenge reward (14000 + 3500 = 17500)
    expect(manager.bestScore).toBe(17500);
    expect(manager.challengeComplete).toBe(true);
    expect(manager.challengeBestScore).toBe(20500);
    expect(manager.bestAccuracyPct).toBe(80);

    const saved = loadProgress();
    expect(saved[2]).toMatchObject({
      bestScore: 17500,
      bestAccuracyPct: 80,
      challengeComplete: true,
      challengeBestScore: 20500,
    });

    // Replay in standard mode with lower score & accuracy preserves challenge completion & best accuracy
    manager.loadLevelState(2, 'launched');
    manager.addScore(8000);
    const replay = manager.finishVictory(0, false, 0, 40, 3, {
      accuracyPct: 33,
      challengeMode: false,
    });
    expect(replay.isNewBest).toBe(false);
    expect(loadProgress()[2]).toMatchObject({
      bestScore: 17500,
      bestAccuracyPct: 80,
      challengeComplete: true,
      challengeBestScore: 20500,
    });
  });

  it('validates lowest rank, restart reset, tied scores, reload persistence, and incomplete attempts', () => {
    const manager = new GameStateManager();

    // Poor result receives lowest rank C
    manager.loadLevelState(1, 'launched');
    manager.addScore(1800);
    const poor = manager.finishVictory(0, false, 0, 10, 3, { accuracyPct: 25 });
    expect(poor.starsEarned).toBe(0);
    expect(poor.rank).toBe('C');
    expect(manager.lastRank).toBe('C');

    // Strong run earns S rank and persists across reload (new GameStateManager instance)
    manager.loadLevelState(1, 'launched');
    manager.addScore(19000);
    const great = manager.finishVictory(1, true, 2500, 90, 2, { accuracyPct: 95 });
    expect(great.rank).toBe('S');

    // Restarting resets current run's lastRank to C while keeping saved bestRank S
    const reloaded = new GameStateManager();
    reloaded.loadLevelState(1, 'aiming');
    expect(reloaded.lastRank).toBe('C');
    expect(reloaded.bestRank).toBe('S');
    expect(reloaded.bestScore).toBe(25000); // 19000 + 3500 + 2500

    // Tied score does not flag isNewBest and keeps saved S rank
    reloaded.addScore(25000);
    const tied = reloaded.finishVictory(0, false, 0, 30, 3, { accuracyPct: 33 });
    expect(tied.isNewBest).toBe(false);
    expect(tied.rank).toBe('A'); // current run rank reflects actual run (3 stars, low dest/acc)
    expect(loadProgress()[1]?.rank).toBe('S'); // saved best rank remains S
    expect(loadProgress()[1]?.bestScore).toBe(25000);

    // Incomplete/failed attempt does not overwrite saved progress or bump attempts
    const attemptsBefore = loadProgress()[1]?.attempts;
    reloaded.loadLevelState(1, 'launched');
    reloaded.addScore(30000);
    reloaded.markFailed();
    expect(loadProgress()[1]).toMatchObject({
      bestScore: 25000,
      rank: 'S',
      attempts: attemptsBefore,
    });
  });
});
