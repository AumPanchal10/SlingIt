import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockCanvas2DContext } from '../test/canvasMock';
import { FeatherFling2DEngine } from './engine2d';
import { isLevelUnlocked, loadProgress } from './levels';
import { createEmptySaveData, loadSaveData, persistSaveData } from './persistence';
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

  it('records failed Time Trial timeout attempts once, preserves best score/metric, ignores restarts, and does not unlock levels', () => {
    // Seed Level 1 with a completed Time Trial record
    const seed = createEmptySaveData();
    seed.levels[1] = {
      stars: 3,
      bestScore: 21000,
      completed: true,
      rank: 'S',
      attempts: 1,
      challengeComplete: true,
      challengeBestScore: 22500,
      challenges: {
        time_trial: {
          completed: true,
          bestScore: 22500,
          bestValue: 18.4,
          attempts: 1,
        },
      },
    };
    persistSaveData(seed);

    const engine = createEngine();
    engine.startChallengeLevel(1, 'time_trial');

    const internal = engine as unknown as {
      stepSimulation: (simDt: number, rawDt: number) => void;
    };

    // Partial run followed by restart must NOT record an attempt
    internal.stepSimulation(10, 10);
    engine.restartLevel();
    expect(loadSaveData().levels[1].challenges?.time_trial?.attempts).toBe(1);

    // Expire Time Trial countdown (Level 1 time limit is 40s)
    internal.stepSimulation(41, 41);
    expect(lastHud.phase).toBe('failed');
    expect(lastHud.challengeObjectiveMet).toBe(false);
    expect(lastHud.challengeFailedReason).toMatch(/Time limit expired/i);

    const afterTimeout = loadSaveData().levels[1];
    expect(afterTimeout.bestScore).toBe(21000);
    expect(afterTimeout.challenges?.time_trial).toEqual({
      completed: true,
      bestScore: 22500,
      bestValue: 18.4,
      attempts: 2,
    });

    // Additional ticks after timeout must NOT increment attempts again
    internal.stepSimulation(5, 5);
    expect(loadSaveData().levels[1].challenges?.time_trial?.attempts).toBe(2);

    // Timing out an uncompleted level must NOT mark it completed or unlock the next level
    engine.startChallengeLevel(2, 'time_trial');
    internal.stepSimulation(45, 45);
    expect(lastHud.phase).toBe('failed');
    const lv2 = loadSaveData().levels[2];
    expect(lv2?.completed).toBeUndefined();
    expect(lv2?.challenges?.time_trial).toEqual({
      completed: false,
      bestScore: 0,
      attempts: 1,
    });
    expect(isLevelUnlocked(3, loadSaveData().levels)).toBe(false);

    engine.dispose();
  });

  it('runs Daily Challenge and Endless Siege with active mutators and resets physics on returning to campaign', () => {
    window.localStorage.clear();
    const engine = createEngine();

    const internal = engine as unknown as {
      physics: { getGravity: () => { x: number; y: number; scale: number } };
      finishVictory: () => void;
    };

    // Daily Challenge launches with mutator & preserves empty campaign levels on victory
    engine.startDailyChallenge('2026-12-30');
    expect(lastHud.playMode).toBe('daily');
    expect(lastHud.dailyDateKey).toBe('2026-12-30');
    expect(lastHud.mutatorId).toBeTruthy();

    internal.finishVictory();
    expect(lastHud.phase).toBe('victory');
    expect(lastHud.dailyStreak).toBe(1);
    expect(loadSaveData().daily?.totalCompleted).toBe(1);
    expect(Object.keys(loadSaveData().levels)).toHaveLength(0);

    // Endless Siege starts Wave 1, records clear, advances to Wave 2 with active mutator
    engine.startEndlessSiege(1, 2026);
    expect(lastHud.playMode).toBe('endless');
    expect(lastHud.endlessWave).toBe(1);
    expect(lastHud.mutatorId).toBeNull();

    internal.finishVictory();
    expect(loadSaveData().endless?.bestWave).toBe(1);

    engine.nextLevel();
    expect(lastHud.playMode).toBe('endless');
    expect(lastHud.endlessWave).toBe(2);
    expect(lastHud.mutatorId).toBeTruthy();

    // Returning to campaign resets gravity back to standard 1.0 and clears mode tags
    engine.startGame(1);
    expect(lastHud.playMode).toBe('campaign');
    expect(lastHud.mutatorId).toBeNull();
    expect(internal.physics.getGravity().y).toBe(1.0);

    engine.dispose();
  });

  it('executes biome boss weak-point crits, phase shifts, periodic attacks, and victory persistence', () => {
    window.localStorage.clear();
    const engine = createEngine();

    const internal = engine as unknown as {
      bossEntity: { id: number; hp: number; maxHp: number; body: { position: { x: number; y: number }; angle: number } } | null;
      blocks: Array<unknown>;
      stepSimulation: (simDt: number, rawDt: number) => void;
      transformBossDamage: (
        pig: NonNullable<typeof internal.bossEntity>,
        dmg: number,
        sourceKind: 'impact' | 'blast' | 'slam',
        hitX?: number,
        hitY?: number,
      ) => number;
      handleBossDamaged: (pig: NonNullable<typeof internal.bossEntity>) => void;
      finishVictory: () => void;
      state: { phase: string };
    };

    engine.startBossBattle('meadow');
    expect(lastHud.playMode).toBe('boss');
    expect(lastHud.bossName).toBe('Bramble King');
    expect(lastHud.bossPhase).toBe(1);
    expect(internal.bossEntity).not.toBeNull();

    const bossPig = internal.bossEntity!;
    const blocksBefore = internal.blocks.length;

    // Direct weak-point strike deals > 2x damage vs body hit
    const bodyDmg = internal.transformBossDamage(bossPig, 20, 'impact', bossPig.body.position.x, bossPig.body.position.y + 10);
    const weakDmg = internal.transformBossDamage(bossPig, 20, 'impact', bossPig.body.position.x, bossPig.body.position.y - 36);
    expect(weakDmg).toBeGreaterThan(bodyDmg * 2);

    // Crossing below 66% HP triggers Phase 2 and drops a volatile barrel counterplay block
    bossPig.hp = Math.round(bossPig.maxHp * 0.55);
    internal.handleBossDamaged(bossPig);
    expect(lastHud.bossPhase).toBe(2);
    expect(internal.blocks.length).toBeGreaterThan(blocksBefore);

    // Boss attack timer pauses during aiming so players are never hit pre-launch
    const blocksBeforeAttack = internal.blocks.length;
    internal.stepSimulation(12, 12);
    expect(internal.blocks.length).toBe(blocksBeforeAttack);

    // Once active combat begins (launched/settling), crossing the attack interval fires Thorn Pulse
    internal.state.phase = 'launched';
    internal.stepSimulation(10, 10);
    expect(internal.blocks.length).toBeGreaterThan(blocksBeforeAttack);

    // Crossing below 33% HP triggers Phase 3
    bossPig.hp = Math.round(bossPig.maxHp * 0.25);
    internal.handleBossDamaged(bossPig);
    expect(lastHud.bossPhase).toBe(3);

    // Victory records boss defeat without altering campaign levels
    internal.finishVictory();
    expect(lastHud.phase).toBe('victory');
    expect(loadSaveData().bosses?.meadow?.defeated).toBe(true);
    expect(Object.keys(loadSaveData().levels)).toHaveLength(0);

    engine.dispose();
  });

  it('activates boss environmental mechanics: switch chains, collapsing bridges, rotating beams, ice, and zones', () => {
    window.localStorage.clear();
    const engine = createEngine();

    const internal = engine as unknown as {
      platforms: Array<{
        id?: string;
        kind: string;
        collapsed?: boolean;
        angle?: number;
        body: { friction: number; angle: number };
      }>;
      zones: Array<{ id: string; kind: string }>;
      switches: Array<{ id: string; triggered: boolean }>;
      triggerSwitchCascade: (id: string) => void;
      stepSimulation: (simDt: number, rawDt: number) => void;
    };

    // Meadow Boss: chain switch collapses bridge AND triggers linked detonation switch
    engine.startBossBattle('meadow');
    const bridge = internal.platforms.find((p) => p.id === 'meadow_boss_bridge');
    expect(bridge).toBeDefined();
    expect(bridge?.collapsed).toBe(false);
    expect(internal.switches.map((s) => s.id)).toEqual(['meadow_sw_1', 'meadow_sw_2']);

    internal.triggerSwitchCascade('meadow_sw_1');
    expect(internal.switches.every((s) => s.triggered)).toBe(true);
    expect(bridge?.collapsed).toBe(true);

    // Canyon Boss: rotating beam angle advances cleanly & wind tunnel is active
    engine.startBossBattle('canyon');
    const spinner = internal.platforms.find((p) => p.kind === 'rotating');
    expect(spinner).toBeDefined();
    expect(internal.zones.some((z) => z.kind === 'wind_tunnel')).toBe(true);
    const startAngle = spinner!.angle ?? 0;
    internal.stepSimulation(0.25, 0.25);
    expect(spinner!.angle).not.toBeCloseTo(startAngle, 4);
    expect(spinner!.body.angle).toBeCloseTo(spinner!.angle ?? 0, 6);

    // Alpine Boss: ice platform uses slick low friction & includes low-G gravity zone
    engine.startBossBattle('alpine');
    const icePlatform = internal.platforms.find((p) => p.kind === 'ice');
    expect(icePlatform).toBeDefined();
    expect(icePlatform!.body.friction).toBeLessThan(0.1);
    expect(internal.zones.some((z) => z.kind === 'gravity_zone')).toBe(true);

    engine.dispose();
  });

  it('records shot replays, saves best-run ghost, updates speedrun PB, and toggles ghost/replay playback', () => {
    window.localStorage.clear();
    const engine = createEngine();

    const internal = engine as unknown as {
      runShotsRecorded: Array<unknown>;
      runElapsedSec: number;
      finishVictory: () => void;
    };

    engine.startGame(1);
    expect(lastHud.hasBestGhost).toBe(false);
    expect(lastHud.hasShotReplay).toBe(false);

    // Seed a recorded shot and clear time, then win Level 1
    internal.runElapsedSec = 9.4;
    internal.runShotsRecorded.push({
      bird: 'red',
      shotIndex: 0,
      points: [
        { x: 250, y: 486, t: 0 },
        { x: 640, y: 290, t: 0.6 },
        { x: 960, y: 480, t: 1.3 },
      ],
      scoreDelta: 12000,
      hitPig: true,
      hitTnt: false,
      powerPct: 80,
      angleDeg: 35,
      durationSec: 1.3,
    });

    internal.finishVictory();
    expect(lastHud.phase).toBe('victory');
    expect(lastHud.hasBestGhost).toBe(true);
    expect(lastHud.hasShotReplay).toBe(true);
    expect(lastHud.isNewSpeedrunBest).toBe(true);
    expect(lastHud.leaderboardRank).toBe(1);
    expect(loadSaveData().speedrun?.fastestByLevel[1]).toBeCloseTo(9.4, 1);
    expect(loadSaveData().leaderboard).toHaveLength(1);

    // Ghost toggle and replay playback reflect on HUD snapshot
    expect(engine.toggleBestGhost()).toBe(false);
    expect(lastHud.ghostEnabled).toBe(false);
    expect(engine.toggleBestGhost()).toBe(true);
    expect(lastHud.ghostEnabled).toBe(true);

    expect(engine.startShotReplay()).toBe(true);
    expect(lastHud.replayPlaying).toBe(true);

    engine.dispose();
  });
});

