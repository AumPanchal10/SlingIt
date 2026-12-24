import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockCanvas2DContext } from '../test/canvasMock';
import { FeatherFling2DEngine } from './engine2d';
import { isLevelUnlocked, loadProgress } from './levels';
import { createDefaultSettings } from './settings';
import type { GameHudSnapshot } from './types';

function setDocumentHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => hidden,
  });
}

describe('FeatherFling2DEngine gameplay & loop guarantees', () => {
  let container: HTMLDivElement;
  let lastHud: GameHudSnapshot;
  let rafQueue: Map<number, FrameRequestCallback>;
  let nextRafId = 1;
  let nowMs = 1000;
  let cancelRafSpy: ReturnType<typeof vi.fn>;
  let requestRafSpy: ReturnType<typeof vi.fn>;

  let activeEngines: FeatherFling2DEngine[] = [];

  beforeEach(() => {
    window.localStorage.clear();
    setDocumentHidden(false);
    nowMs = 1000;
    nextRafId = 1;
    rafQueue = new Map();
    activeEngines = [];

    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => createMockCanvas2DContext(),
    );

    requestRafSpy = vi.fn((cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    });
    cancelRafSpy = vi.fn((id: number) => {
      rafQueue.delete(id);
    });

    vi.stubGlobal('requestAnimationFrame', requestRafSpy);
    vi.stubGlobal('cancelAnimationFrame', cancelRafSpy);

    container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { configurable: true, value: 1280 });
    Object.defineProperty(container, 'clientHeight', { configurable: true, value: 720 });
    document.body.appendChild(container);
  });

  afterEach(() => {
    for (const eng of activeEngines) {
      eng.dispose();
    }
    activeEngines = [];
    container.remove();
    setDocumentHidden(false);
    vi.unstubAllGlobals();
  });

  function createEngine() {
    const engine = new FeatherFling2DEngine(container, (snapshot) => {
      lastHud = snapshot;
    });
    activeEngines.push(engine);
    return engine;
  }

  function flushOneFrame(dtMs = 60) {
    const entry = Array.from(rafQueue.values())[0];
    if (!entry) return;
    rafQueue.clear();
    nowMs += dtMs;
    entry(nowMs);
  }

  it('saves progress, awards zero stars below threshold, and unlocks next level', () => {
    const engine = createEngine();
    engine.loadLevel(1, 'aiming');

    const internal = engine as unknown as {
      score: number;
      birdsQueue: string[];
      loadedBirdType: string | null;
      finishVictory: () => void;
    };

    // Keep total score well below Level 1's first star threshold (6000)
    internal.score = 1200;
    internal.birdsQueue = [];
    internal.loadedBirdType = null;
    internal.finishVictory();

    expect(lastHud.phase).toBe('victory');
    expect(lastHud.starsEarned).toBe(0);
    expect(lastHud.score).toBe(1200);

    const progress = loadProgress();
    expect(progress[1]).toEqual({
      stars: 0,
      bestScore: 1200,
      completed: true,
      bestDestructionPct: 0,
      rank: 'C',
      attempts: 1,
    });
    expect(isLevelUnlocked(2, progress)).toBe(true);

    engine.dispose();
  });

  it('resets score, birds, pigs, and physics bodies when restarting a level', () => {
    const engine = createEngine();
    engine.loadLevel(1, 'aiming');

    const internal = engine as unknown as {
      score: number;
      pigs: Array<{ destroyed: boolean }>;
      blocks: Array<{ body: { position: { x: number; y: number }; velocity: { x: number; y: number } } }>;
      birdsQueue: string[];
    };

    const initialBlockX = internal.blocks[0].body.position.x;
    const initialPigCount = internal.pigs.length;
    const initialQueueLength = internal.birdsQueue.length;

    // Mutate score and physics state mid-level
    internal.score = 9500;
    internal.pigs[0].destroyed = true;
    internal.blocks[0].body.position.x = initialBlockX + 220;
    internal.blocks[0].body.velocity.x = 14;
    internal.birdsQueue.pop();

    engine.restartLevel();

    expect(lastHud.phase).toBe('aiming');
    expect(lastHud.score).toBe(0);
    expect(lastHud.pigsAlive).toBe(initialPigCount);
    expect(internal.birdsQueue).toHaveLength(initialQueueLength);
    expect(internal.blocks[0].body.position.x).toBe(initialBlockX);
    expect(internal.blocks[0].body.velocity.x).toBe(0);

    engine.dispose();
  });

  it('keeps mouse slingshot aiming functional when no webcam is active', () => {
    const engine = createEngine();
    engine.loadLevel(1, 'aiming');

    const canvas = container.querySelector('canvas');
    expect(canvas).not.toBeNull();

    // Drag from slingshot anchor backward (screen coords via worldToScreen fallback)
    const internal = engine as unknown as {
      worldToScreenX: (wx: number) => number;
      worldToScreenY: (wy: number) => number;
    };
    const slingScreen = {
      x: internal.worldToScreenX(250),
      y: internal.worldToScreenY(486),
    };

    canvas!.dispatchEvent(
      new MouseEvent('pointerdown', {
        clientX: slingScreen.x,
        clientY: slingScreen.y,
        bubbles: true,
      }),
    );
    window.dispatchEvent(
      new MouseEvent('pointermove', {
        clientX: slingScreen.x - 80,
        clientY: slingScreen.y + 30,
        bubbles: true,
      }),
    );

    flushOneFrame(60);

    expect(lastHud.isAiming).toBe(true);
    expect(lastHud.aimSource).toBe('mouse');
    expect(lastHud.powerPct).toBeGreaterThan(0);

    window.dispatchEvent(
      new MouseEvent('pointerup', {
        clientX: slingScreen.x - 80,
        clientY: slingScreen.y + 30,
        bubbles: true,
      }),
    );
    expect(lastHud.phase).toBe('launched');

    engine.dispose();
  });

  it('pauses the loop when the tab is hidden and resumes without a physics jump', () => {
    const engine = createEngine();
    engine.loadLevel(1, 'aiming');

    const internal = engine as unknown as {
      elapsed: number;
      rafId: number;
      stepSimulation: (simDt: number, rawDt: number) => void;
    };
    const stepSpy = vi.spyOn(internal, 'stepSimulation');

    // Run one initial frame
    const firstFrame = Array.from(rafQueue.values())[0];
    rafQueue.clear();
    nowMs = 1016;
    firstFrame(nowMs);
    expect(stepSpy).toHaveBeenCalledTimes(1);

    const elapsedBeforeHide = internal.elapsed;

    // Hide browser tab — loop cancels cleanly
    setDocumentHidden(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(cancelRafSpy).toHaveBeenCalled();
    expect(internal.rafId).toBe(0);
    expect(rafQueue.size).toBe(0);

    // Simulate 60 seconds passing while tab is hidden
    nowMs += 60_000;

    // Return to tab — resets lastTs before scheduling next frame
    setDocumentHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(rafQueue.size).toBe(1);

    const resumeFrame = Array.from(rafQueue.values())[0];
    rafQueue.clear();
    nowMs += 16;
    resumeFrame(nowMs);

    const elapsedDelta = internal.elapsed - elapsedBeforeHide;
    expect(elapsedDelta).toBeGreaterThan(0);
    expect(elapsedDelta).toBeLessThanOrEqual(0.05);

    engine.dispose();
  });

  it('activates a bird ability only once even when triggered twice', () => {
    const engine = createEngine();
    // Level 3 starts with Chuck (superspeed dash ability)
    engine.loadLevel(3, 'aiming');

    const internal = engine as unknown as {
      score: number;
      activeBird: {
        type: string;
        abilityUsed: boolean;
        body: { velocity: { x: number; y: number } };
      };
      launchBird: () => void;
      input: {
        isAiming: boolean;
        pouchX: number;
        pouchY: number;
        launchVx: number;
        launchVy: number;
      };
    };

    internal.input.isAiming = true;
    internal.input.pouchX = 180;
    internal.input.pouchY = 510;
    internal.input.launchVx = 12;
    internal.input.launchVy = -6;
    internal.launchBird();

    expect(lastHud.phase).toBe('launched');
    expect(lastHud.activeBird).toBe('chuck');
    expect(lastHud.abilityReady).toBe(true);

    engine.triggerBirdAbility();
    const scoreAfterFirst = internal.score;
    const vxAfterFirst = internal.activeBird.body.velocity.x;
    expect(internal.activeBird.abilityUsed).toBe(true);
    expect(scoreAfterFirst).toBe(200);
    expect(lastHud.abilityReady).toBe(false);

    // Second trigger must be a strict no-op
    engine.triggerBirdAbility();
    expect(internal.score).toBe(scoreAfterFirst);
    expect(internal.activeBird.body.velocity.x).toBe(vxAfterFirst);

    engine.dispose();
  });

  it('applies custom squad order, preserves it on restart, and resets on next level', () => {
    const engine = createEngine();
    engine.loadLevel(1, 'aiming', ['bomb', 'terence', 'chuck']);

    expect(lastHud.activeBird).toBe('bomb');
    expect(lastHud.birdsRemaining).toEqual(['terence', 'chuck']);

    // Restart preserves the custom squad order
    engine.restartLevel();
    expect(lastHud.activeBird).toBe('bomb');
    expect(lastHud.birdsRemaining).toEqual(['terence', 'chuck']);

    // Next level resets to Level 2's default bird sequence
    engine.nextLevel();
    expect(lastHud.levelId).toBe(2);
    expect(lastHud.activeBird).toBe('chuck');
    expect(lastHud.birdsRemaining.length).toBeGreaterThan(0);

    // Passing duplicates is automatically deduplicated
    engine.loadLevel(1, 'aiming', ['bomb', 'bomb', 'terence']);
    const fullSquad = [lastHud.activeBird, ...lastHud.birdsRemaining];
    expect(fullSquad).toHaveLength(3);
    expect(new Set(fullSquad).size).toBe(3);

    engine.dispose();
  });

  it('scales adaptive particle budget on slow frames and disposes cleanly across cycles', () => {
    const engine = createEngine();
    engine.loadLevel(1, 'aiming');

    // Simulate sustained slow frames (> 24ms) to trigger adaptive particle budget scaling
    for (let i = 0; i < 45; i++) {
      flushOneFrame(42);
    }
    const slowedSnap = engine.getPerformanceSnapshot();
    expect(slowedSnap.adaptiveFactor).toBeLessThan(1.0);
    expect(slowedSnap.inputBound).toBe(true);

    // Cycle through multiple levels & restarts to confirm no entity/pool leak
    for (let i = 0; i < 5; i++) {
      engine.loadLevel((i % 10) + 1, 'aiming');
    }
    const afterCycles = engine.getPerformanceSnapshot();
    expect(afterCycles.pool.activeParticles).toBe(0);
    expect(afterCycles.blocks).toBeGreaterThan(0);

    engine.dispose();
    const disposedSnap = engine.getPerformanceSnapshot();
    expect(disposedSnap.inputBound).toBe(false);
    expect(disposedSnap.blocks).toBe(0);
    expect(disposedSnap.pigs).toBe(0);
    expect(disposedSnap.pool.activeParticles).toBe(0);
    expect(disposedSnap.collisions.flushCount).toBe(0);
    expect(rafQueue.size).toBe(0);
  });

  it('enforces abilityLimit on challenge levels and emits mastery stats on victory', () => {
    const engine = createEngine();
    engine.loadLevel(6, 'aiming');
    expect(lastHud.abilityLimit).toBe(1);
    expect(lastHud.isChallenge).toBe(true);

    const internal = engine as unknown as {
      abilitiesUsed: number;
      peakCombo: number;
      state: { phase: string };
      activeBird: { type: string; abilityUsed: boolean; visible: boolean } | null;
      score: number;
      birdsQueue: string[];
      loadedBirdType: string | null;
      finishVictory: () => void;
    };

    // Exhaust the 1 allowed ability on Level 6 without triggering on this shot
    internal.abilitiesUsed = 1;
    internal.state.phase = 'launched';
    internal.activeBird = { type: 'chuck', abilityUsed: false, visible: true };
    engine.triggerBirdAbility();

    expect(lastHud.abilityReady).toBe(false);
    expect(lastHud.abilityState).toBe('none');
    expect(lastHud.progressHint).toMatch(/ability limit reached/i);

    // Victory emits peakCombo and mastery rank
    internal.peakCombo = 4;
    internal.score = 33000;
    internal.birdsQueue = [];
    internal.loadedBirdType = null;
    internal.finishVictory();

    expect(lastHud.phase).toBe('victory');
    expect(lastHud.starsEarned).toBe(3);
    expect(lastHud.peakCombo).toBe(4);
    expect(lastHud.rank).toBe('A');
    expect(lastHud.attempts).toBe(1);

    internal.activeBird = null;
    engine.dispose();
  });

  it('enforces challenge variant restrictions and tracks shot accuracy through victory', () => {
    const engine = createEngine();
    engine.loadLevel(2, 'aiming');
    expect(lastHud.challengeMode).toBe(false);
    const standardBirdsTotal = lastHud.birdsTotal ?? 0;

    // Start challenge variant for Level 2 (bird limit reduced by 1, ability limit capped at 1)
    engine.startChallengeLevel(2);
    expect(lastHud.challengeMode).toBe(true);
    expect(lastHud.birdsTotal).toBe(Math.max(2, standardBirdsTotal - 1));
    expect(lastHud.abilityLimit).toBe(1);
    expect(lastHud.mechanicTag).toMatch(/^Challenge · /);

    // Restart preserves challenge mode
    engine.restartLevel();
    expect(lastHud.challengeMode).toBe(true);
    expect(lastHud.birdsTotal).toBe(Math.max(2, standardBirdsTotal - 1));

    const internal = engine as unknown as {
      birdsUsed: number;
      shotsHit: number;
      currentShotCounted: boolean;
      currentShotHitBlock: boolean;
      currentShotHitPig: boolean;
      currentShotHitTnt: boolean;
      score: number;
      birdsQueue: string[];
      loadedBirdType: string | null;
      evaluateShotFeedback: () => void;
      finishVictory: () => void;
    };

    // Shot 1: missed
    internal.birdsUsed = 1;
    internal.currentShotCounted = false;
    internal.currentShotHitBlock = false;
    internal.currentShotHitPig = false;
    internal.currentShotHitTnt = false;
    internal.evaluateShotFeedback();
    expect(internal.shotsHit).toBe(0);

    // Shot 2: winning shot that hit a pig without evaluateShotFeedback running first
    internal.birdsUsed = 2;
    internal.currentShotCounted = false;
    internal.currentShotHitBlock = true;
    internal.currentShotHitPig = true;
    internal.score = 15000;
    internal.birdsQueue = [];
    internal.loadedBirdType = null;
    internal.finishVictory();

    expect(lastHud.phase).toBe('victory');
    expect(lastHud.shotsFired).toBe(2);
    expect(lastHud.shotsHit).toBe(1);
    expect(lastHud.accuracyPct).toBe(50);
    expect(loadProgress()[2]?.challengeComplete).toBe(true);
    expect(loadProgress()[2]?.bestAccuracyPct).toBe(50);

    // Next level exits challenge mode back to standard
    engine.nextLevel();
    expect(lastHud.levelId).toBe(3);
    expect(lastHud.challengeMode).toBe(false);

    engine.dispose();
  });

  it('respects reducedMotion and graphicsQuality for destruction hit-stop, flash, streaks, and burst scaling', () => {
    const engine = createEngine();
    engine.loadLevel(1, 'aiming');

    const internal = engine as unknown as {
      hitStopTimer: number;
      impactFlash: number;
      addHitStop: (d: number) => void;
      addImpactFlash: (intensity: number, color: string) => void;
      getCollisionContext: () => {
        spawnBurst: (x: number, y: number, color: string, count: number, shape: string, speed: number) => void;
        spawnStreak?: (x: number, y: number, angle: number, color: string, count?: number, length?: number) => void;
      };
      particles: {
        spawnBurst: (...args: unknown[]) => void;
        spawnStreak: (...args: unknown[]) => void;
      };
    };

    const burstSpy = vi.spyOn(internal.particles, 'spawnBurst');
    const streakSpy = vi.spyOn(internal.particles, 'spawnStreak');

    // Reduced motion suppresses hit-stop and screen impact flash
    engine.applySettings({
      ...createDefaultSettings(),
      graphicsQuality: 'high',
      reducedMotion: true,
    });
    internal.addHitStop(0.05);
    internal.addImpactFlash(0.4, '#fef9c3');
    expect(internal.hitStopTimer).toBe(0);
    expect(internal.impactFlash).toBe(0);

    // Low graphics quality suppresses impact flash & streaks and scales down particle bursts
    engine.applySettings({
      ...createDefaultSettings(),
      graphicsQuality: 'low',
      reducedMotion: false,
    });
    internal.addHitStop(0.04);
    expect(internal.hitStopTimer).toBe(0.04);
    internal.addImpactFlash(0.4, '#fef9c3');
    expect(internal.impactFlash).toBe(0);

    const ctx = internal.getCollisionContext();
    ctx.spawnBurst(100, 100, '#fff', 10, 'dust', 5);
    expect(burstSpy).toHaveBeenCalledWith(100, 100, '#fff', 6, 'dust', 5, undefined);
    ctx.spawnStreak?.(100, 100, 0, '#fff', 1, 40);
    expect(streakSpy).not.toHaveBeenCalled();

    engine.dispose();
  });
});


