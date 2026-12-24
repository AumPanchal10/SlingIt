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

  it('adds challenge reward, persists accuracy, and preserves best records on replay', () => {
    const manager = new GameStateManager();
    manager.loadLevelState(2, 'launched');
    manager.addScore(14000);

    const win = manager.finishVictory(1, false, 0, 72, 2, {
      accuracyPct: 80,
      challengeMode: true,
      challengeReward: 3000,
    });
    expect(win.alreadyVictory).toBe(false);
    // 14000 + 3500 (1 bird) + 3000 (challenge) = 20500
    expect(manager.score).toBe(20500);
    expect(manager.challengeComplete).toBe(true);
    expect(manager.challengeBestScore).toBe(20500);
    expect(manager.bestAccuracyPct).toBe(80);

    const saved = loadProgress();
    expect(saved[2]).toMatchObject({
      bestScore: 20500,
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
      bestScore: 20500,
      bestAccuracyPct: 80,
      challengeComplete: true,
      challengeBestScore: 20500,
    });
  });
});
