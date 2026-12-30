import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { FeatherFling2DEngine } from './game/engine2d';
import { isLevelUnlocked, loadProgress } from './game/levels';
import { hasCompletedTutorial } from './game/onboarding';
import { loadSaveData } from './game/persistence';
import type { BirdType, ChallengeType } from './game/types';
import { createMockCanvas2DContext } from './test/canvasMock';

const trackerMock = vi.hoisted(() => {
  let onStatus: ((status: string, msg: string) => void) | undefined;
  let onHand: ((state: unknown) => void) | undefined;
  let currentStatus = 'idle';
  return {
    start: vi.fn(async () => {
      currentStatus = 'active';
      onStatus?.('active', '');
    }),
    stop: vi.fn(() => {
      currentStatus = 'idle';
      onStatus?.('idle', '');
    }),
    dispose: vi.fn(),
    attachElements: vi.fn(),
    setShowOverlay: vi.fn(),
    getStatus: vi.fn(() => currentStatus),
    emitStatus(status: string, msg = '') {
      currentStatus = status;
      onStatus?.(status, msg);
    },
    emitHand(state: unknown) {
      onHand?.(state);
    },
    setCallbacks(cb: { onStatus?: (status: string, msg: string) => void; onHand?: (state: unknown) => void }) {
      onStatus = cb.onStatus;
      onHand = cb.onHand;
    },
    reset() {
      currentStatus = 'idle';
      onStatus = undefined;
      onHand = undefined;
      this.start.mockClear();
      this.stop.mockClear();
      this.dispose.mockClear();
      this.attachElements.mockClear();
      this.setShowOverlay.mockClear();
      this.getStatus.mockClear();
    },
  };
});

vi.mock('./game/handTracker', () => ({
  HandTracker: class {
    constructor(callbacks: {
      onStatus?: (status: string, msg: string) => void;
      onHand?: (state: unknown) => void;
    }) {
      trackerMock.setCallbacks(callbacks);
    }
    start = trackerMock.start;
    stop = trackerMock.stop;
    dispose = trackerMock.dispose;
    attachElements = trackerMock.attachElements;
    setShowOverlay = trackerMock.setShowOverlay;
    getStatus = trackerMock.getStatus;
  },
}));

describe('App multi-component integration journeys', () => {
  let capturedEngine: FeatherFling2DEngine | null = null;
  let rafQueue: Map<number, FrameRequestCallback>;
  let nextRafId = 1;
  let nowMs = 1000;

  beforeEach(() => {
    window.localStorage.clear();
    trackerMock.reset();
    capturedEngine = null;
    rafQueue = new Map();
    nextRafId = 1;
    nowMs = 1000;

    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() =>
      createMockCanvas2DContext(),
    );

    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        const id = nextRafId++;
        rafQueue.set(id, cb);
        return id;
      }),
    );
    vi.stubGlobal(
      'cancelAnimationFrame',
      vi.fn((id: number) => {
        rafQueue.delete(id);
      }),
    );

    // Capture the real FeatherFling2DEngine instance constructed by App
    const origStartGame = FeatherFling2DEngine.prototype.startGame;
    vi.spyOn(FeatherFling2DEngine.prototype, 'startGame').mockImplementation(function (
      this: FeatherFling2DEngine,
      levelId?: number,
      customBirds?: BirdType[],
      challengeMode?: boolean,
      challengeType?: ChallengeType,
    ) {
      // oxlint-disable-next-line typescript/no-this-alias -- capturing mock receiver instance
      capturedEngine = this;
      return origStartGame.call(this, levelId, customBirds, challengeMode, challengeType);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function flushFrame(dtMs = 60) {
    const entry = Array.from(rafQueue.values())[0];
    if (!entry) return;
    rafQueue.clear();
    nowMs += dtMs;
    entry(nowMs);
  }

  function forceVictory(score = 14500) {
    const internal = capturedEngine as unknown as {
      score: number;
      birdsQueue: string[];
      loadedBirdType: string | null;
      finishVictory: () => void;
    };
    internal.score = score;
    internal.birdsQueue = [];
    internal.loadedBirdType = null;
    internal.finishVictory();
  }

  function forceAiming() {
    const internal = capturedEngine as unknown as {
      state: { phase: string };
      pushHud: (force?: boolean) => void;
      worldToScreenX: (wx: number) => number;
      worldToScreenY: (wy: number) => number;
    };
    internal.state.phase = 'aiming';
    internal.pushHud(true);
    return internal;
  }

  it('customizes the flock and launches level 1 with the selected squad order', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /flock/i }));
    expect(screen.getByRole('heading', { name: /choose your flock/i })).toBeInTheDocument();

    // Select Cinder and assign it into Slot #1
    await user.click(screen.getByRole('button', { name: /Cinder Demolitionist/i }));
    await user.click(screen.getByRole('button', { name: /assign cinder to slot #1/i }));
    expect(screen.getByRole('button', { name: /select slot 1: cinder/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /launch level/i }));

    expect(screen.getByText(/Lv 1/)).toBeInTheDocument();
    // Advance past the brief intro pan so the flock dock appears
    act(() => {
      forceAiming();
    });
    expect(await screen.findByText('Cinder', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Shockwave blast')).toBeInTheDocument();
  });

  it('completes level 1, saves progress, returns to menu, and reflects unlocked progress', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start game/i }));
    expect(capturedEngine).not.toBeNull();

    forceVictory(14500);

    expect(await screen.findByRole('heading', { name: /level cleared!/i })).toBeInTheDocument();
    const progress = loadProgress();
    expect(progress[1]).toEqual({
      stars: 2,
      bestScore: 14500,
      completed: true,
      bestDestructionPct: 0,
      rank: 'B',
      attempts: 1,
    });
    expect(isLevelUnlocked(2, progress)).toBe(true);

    // Return to level select and verify saved score & unlocked Level 2
    await user.click(screen.getByRole('button', { name: /^levels$/i }));
    expect(screen.getByRole('heading', { name: /campaign map/i })).toBeInTheDocument();
    expect(screen.getByText(/14,500/)).toBeInTheDocument();
    const level2Card = screen.getByRole('button', { name: /sky island perch/i });
    expect(level2Card).not.toBeDisabled();

    // Return to main menu and verify Continue CTA + total stars
    await user.click(screen.getByRole('button', { name: /^back$/i }));
    expect(screen.getByRole('button', { name: /continue · lv 2/i })).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 30/)).toBeInTheDocument();
  });

  it('advances from victory modal to next level with freshly initialized state', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start game/i }));
    forceVictory(12000);

    expect(await screen.findByRole('heading', { name: /level cleared!/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /next level/i }));

    expect(screen.getByText(/Lv 2/)).toBeInTheDocument();
    expect(screen.getByText(/Sky Island Perch/)).toBeInTheDocument();
    expect(screen.getByText(/4\/4/)).toBeInTheDocument();
    expect(screen.getByText('Score').parentElement).toHaveTextContent(/Score\s*0/);
  });

  it('resets score, ability state, and bird queue when restarting after activating an ability', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /flock/i }));
    await user.click(screen.getByRole('button', { name: /Zip Speedster/i }));
    await user.click(screen.getByRole('button', { name: /swap zip/i }));
    await user.click(screen.getByRole('button', { name: /launch level/i }));

    const internal = capturedEngine as unknown as {
      state: { phase: string };
      input: {
        isAiming: boolean;
        pouchX: number;
        pouchY: number;
        launchVx: number;
        launchVy: number;
      };
      score: number;
      launchBird: () => void;
      emitHud: () => void;
    };

    internal.state.phase = 'aiming';
    internal.input.isAiming = true;
    internal.input.pouchX = 180;
    internal.input.pouchY = 510;
    internal.input.launchVx = 12;
    internal.input.launchVy = -6;
    internal.launchBird();

    const abilityBtn = await screen.findByRole('button', { name: /superspeed dash/i });
    await user.click(abilityBtn);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /superspeed dash/i })).not.toBeInTheDocument();
    });
    expect(internal.score).toBe(200);

    // Restart cleanly clears score and restores full flock
    await user.click(screen.getByRole('button', { name: /restart level/i }));
    expect(internal.score).toBe(0);
    expect(screen.getByText('Zip', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText(/3\/3/)).toBeInTheDocument();
  });

  it('keeps mouse slingshot aiming working after enabling then disabling the camera', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start game/i }));
    expect(trackerMock.start).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/no hand seen/i)).toBeInTheDocument();

    // Turn off active camera
    await user.click(screen.getByRole('button', { name: /turn off camera/i }));
    expect(trackerMock.stop).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/^camera off$/i)).toBeInTheDocument();

    // Verify mouse drag still aims the slingshot on canvas
    const internal = forceAiming();
    const canvas = document.querySelector('canvas');
    expect(canvas).not.toBeNull();
    const sling = {
      x: internal.worldToScreenX(250),
      y: internal.worldToScreenY(486),
    };

    canvas!.dispatchEvent(
      new MouseEvent('pointerdown', { clientX: sling.x, clientY: sling.y, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent('pointermove', {
        clientX: sling.x - 80,
        clientY: sling.y + 30,
        bubbles: true,
      }),
    );
    flushFrame(60);

    expect(await screen.findByText(/Power \d+%/i)).toBeInTheDocument();

    // Navigating back and starting again should respect the user's choice to keep camera off
    await user.click(screen.getByRole('button', { name: /level select/i }));
    await user.click(screen.getByRole('button', { name: /^back$/i }));
    await user.click(screen.getByRole('button', { name: /start game/i }));
    expect(trackerMock.start).toHaveBeenCalledTimes(1);
  });

  it('handles browser resize events during active gameplay without losing canvas or HUD', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start game/i }));
    const canvas = document.querySelector('canvas');
    expect(canvas).not.toBeNull();

    // Simulate landscape mobile resize
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 844 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390 });
    window.dispatchEvent(new Event('resize'));

    expect(document.querySelector('canvas')).toBe(canvas);
    expect(screen.getByText(/Lv 1/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /restart level/i })).toBeVisible();

    // Simulate portrait mobile resize and back to desktop
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
    window.dispatchEvent(new Event('resize'));
    expect(document.querySelector('canvas')).toBe(canvas);
    expect(screen.getByText(/Lv 1/)).toBeVisible();

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 720 });
    window.dispatchEvent(new Event('resize'));
  });

  it('enters and exits fullscreen cleanly from menu and gameplay', async () => {
    const user = userEvent.setup();
    let activeFullscreen: Element | null = null;
    const requestFullscreen = vi.fn(async () => {
      activeFullscreen = document.documentElement;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    const exitFullscreen = vi.fn(async () => {
      activeFullscreen = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    });

    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => activeFullscreen,
    });
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    });
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFullscreen,
    });

    render(<App />);

    // Enter fullscreen on main menu
    await user.click(screen.getByRole('button', { name: /enter fullscreen/i }));
    expect(requestFullscreen).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: /exit fullscreen/i })).toBeInTheDocument();

    // Start gameplay while fullscreen and confirm HUD reflects active fullscreen state
    await user.click(screen.getByRole('button', { name: /start game/i }));
    const exitBtn = screen.getByRole('button', { name: /exit fullscreen/i });
    expect(exitBtn).toBeInTheDocument();

    // Exit fullscreen during gameplay
    await user.click(exitBtn);
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: /enter fullscreen/i })).toBeInTheDocument();
  });

  it('only completes the tutorial when a bird ability is actually used, not on settling or victory', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start game/i }));
    const internal = capturedEngine as unknown as {
      state: { phase: string };
      input: {
        isAiming: boolean;
        powerPct: number;
        pouchX: number;
        pouchY: number;
        launchVx: number;
        launchVy: number;
      };
      activeBird: { abilityUsed: boolean } | null;
      currentShotAbilityUsed: boolean;
      abilityFeedbackTimer: number;
      launchBird: () => void;
      pushHud: (force?: boolean) => void;
    };

    // Step 1 -> 2 (aim with pull >= 15%)
    act(() => {
      internal.state.phase = 'aiming';
      internal.input.isAiming = true;
      internal.input.powerPct = 40;
      internal.pushHud(true);
    });
    expect(await screen.findByText(/step 2\/3/i)).toBeInTheDocument();

    // Step 2 -> 3 (launch bird)
    act(() => {
      internal.input.pouchX = 180;
      internal.input.pouchY = 510;
      internal.input.launchVx = 12;
      internal.input.launchVy = -6;
      internal.launchBird();
    });
    expect(await screen.findByText(/step 3\/3/i)).toBeInTheDocument();

    // Settling without activating ability must NOT complete the tutorial and should offer Continue
    act(() => {
      internal.state.phase = 'settling';
      internal.pushHud(true);
    });
    expect(hasCompletedTutorial()).toBe(false);
    expect(await screen.findByRole('button', { name: /continue/i })).toBeInTheDocument();

    // Victory without activating ability must NOT complete the tutorial
    act(() => {
      forceVictory(12000);
    });
    expect(hasCompletedTutorial()).toBe(false);

    // Completing an ability (active -> used after feedback timer expires) marks tutorial done
    act(() => {
      internal.state.phase = 'launched';
      if (internal.activeBird) internal.activeBird.abilityUsed = true;
      internal.currentShotAbilityUsed = true;
      internal.abilityFeedbackTimer = 0;
      internal.pushHud(true);
    });
    expect(hasCompletedTutorial()).toBe(true);
  });

  it('shows tutorial for first-time players, persists skip/completion across reload, and supports replay', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);

    // First-time player sees Step 1/3 on Level 1 after intro
    await user.click(screen.getByRole('button', { name: /start game/i }));
    act(() => {
      forceAiming();
    });
    expect(await screen.findByText(/step 1\/3/i)).toBeInTheDocument();

    // Skipping persists completion and hides the coach
    await user.click(screen.getByRole('button', { name: /skip tutorial/i }));
    expect(hasCompletedTutorial()).toBe(true);
    expect(screen.queryByText(/step 1\/3/i)).not.toBeInTheDocument();

    // Simulate reload: tutorial stays hidden
    unmount();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /start game/i }));
    act(() => {
      forceAiming();
    });
    expect(screen.queryByText(/step 1\/3/i)).not.toBeInTheDocument();

    // Replay First-Time Tutorial from Settings resets completion and shows Step 1/3 again
    await user.click(screen.getByRole('button', { name: /open settings/i }));
    await user.click(screen.getByRole('button', { name: /replay first-time tutorial/i }));
    expect(hasCompletedTutorial()).toBe(false);
    act(() => {
      forceAiming();
    });
    expect(await screen.findByText(/step 1\/3/i)).toBeInTheDocument();
  });

  it('resumes tutorial after restart, avoids getting stuck across level switches, and works with camera denied', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /start game/i }));

    // Simulate camera permission denied
    act(() => {
      trackerMock.emitStatus('denied', 'Camera permission denied.');
    });
    expect(await screen.findByText(/camera off|denied/i)).toBeInTheDocument();

    const internal = capturedEngine as unknown as {
      state: { phase: string };
      input: {
        isAiming: boolean;
        powerPct: number;
        pouchX: number;
        pouchY: number;
        launchVx: number;
        launchVy: number;
      };
      activeBird: { abilityUsed: boolean } | null;
      currentShotAbilityUsed: boolean;
      abilityFeedbackTimer: number;
      launchBird: () => void;
      pushHud: (force?: boolean) => void;
      worldToScreenX: (wx: number) => number;
      worldToScreenY: (wy: number) => number;
    };

    // Level 1 aiming shows Step 1/3 even with camera denied
    act(() => {
      forceAiming();
    });
    expect(await screen.findByText(/step 1\/3/i)).toBeInTheDocument();

    // Switch to Level 2: tutorial hides cleanly
    await user.click(screen.getByRole('button', { name: /level select/i }));
    act(() => {
      capturedEngine?.startGame(2);
      forceAiming();
    });
    expect(screen.queryByText(/step 1\/3/i)).not.toBeInTheDocument();

    // Return to Level 1: tutorial resumes cleanly and isn't stuck
    act(() => {
      capturedEngine?.startGame(1);
      forceAiming();
    });
    expect(await screen.findByText(/step 1\/3/i)).toBeInTheDocument();

    // Restart Level 1: tutorial stays active at Step 1/3
    await user.click(screen.getByRole('button', { name: /restart level/i }));
    act(() => {
      forceAiming();
    });
    expect(await screen.findByText(/step 1\/3/i)).toBeInTheDocument();

    // Mouse drag aims & advances tutorial (Step 1 -> Step 2) with camera denied
    const canvas = document.querySelector('canvas');
    expect(canvas).not.toBeNull();
    const sling = {
      x: internal.worldToScreenX(250),
      y: internal.worldToScreenY(486),
    };
    act(() => {
      canvas!.dispatchEvent(
        new MouseEvent('pointerdown', { clientX: sling.x, clientY: sling.y, bubbles: true }),
      );
      window.dispatchEvent(
        new MouseEvent('pointermove', {
          clientX: sling.x - 90,
          clientY: sling.y + 30,
          bubbles: true,
        }),
      );
      flushFrame(60);
    });
    expect(await screen.findByText(/step 2\/3/i)).toBeInTheDocument();

    // Release launches bird (Step 2 -> Step 3)
    act(() => {
      window.dispatchEvent(
        new MouseEvent('pointerup', {
          clientX: sling.x - 90,
          clientY: sling.y + 30,
          bubbles: true,
        }),
      );
    });
    expect(await screen.findByText(/step 3\/3/i)).toBeInTheDocument();

    // Activating ability completes the tutorial even with camera denied
    act(() => {
      internal.state.phase = 'launched';
      if (internal.activeBird) internal.activeBird.abilityUsed = true;
      internal.currentShotAbilityUsed = true;
      internal.abilityFeedbackTimer = 0;
      internal.pushHud(true);
    });
    expect(hasCompletedTutorial()).toBe(true);
    expect(await screen.findByText(/you’re ready!/i)).toBeInTheDocument();
  });

  it('migrates legacy v1 save, unlocks & equips chapter reward, and records a failed Time Trial attempt without overwriting normal progress', async () => {
    window.localStorage.setItem(
      'featherfling2d_progress_v1',
      JSON.stringify({
        1: { stars: 3, bestScore: 20000, completed: true, rank: 'S' },
        2: { stars: 3, bestScore: 22000, completed: true, rank: 'A' },
        3: { stars: 2, bestScore: 18500, completed: true, rank: 'B' },
        4: { stars: 3, bestScore: 24000, completed: true, rank: 'S' },
      }),
    );

    const user = userEvent.setup();
    render(<App />);

    // 1. Open Progress Hub directly from Start Menu & confirm legacy migration unlocked achievement
    await user.click(screen.getByRole('button', { name: /progress/i }));
    await user.click(screen.getByRole('tab', { name: /achievements/i }));
    expect(screen.getByText('Meadow Conqueror')).toBeInTheDocument();

    // 2. Switch to Rewards tab and equip Golden Meadow trail unlocked by legacy save
    await user.click(screen.getByRole('tab', { name: /rewards/i }));
    expect(screen.getByText('Golden Meadow')).toBeInTheDocument();
    const equipButtons = screen.getAllByRole('button', { name: /equip trail/i });
    await user.click(equipButtons[0]);

    expect(loadSaveData().selectedCosmetic).toBe('meadow_gold');
    expect(loadSaveData().achievements.meadow_conqueror).toBeDefined();

    // Close Progress Hub
    await user.click(screen.getByRole('button', { name: /close progress hub/i }));

    // 3. Launch Level 1 Time Trial challenge via Flock / CharacterSelect UI
    await user.click(screen.getByRole('button', { name: /levels/i }));
    expect(screen.getByRole('heading', { name: /campaign map/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /meadow outpost/i }));
    await user.click(screen.getByRole('button', { name: /^challenge$/i }));
    await user.click(screen.getByRole('radio', { name: /time trial/i }));
    await user.click(screen.getByRole('button', { name: /launch challenge/i }));

    expect(capturedEngine).not.toBeNull();
    act(() => {
      forceAiming();
    });
    expect(await screen.findByText(/s left/i)).toBeInTheDocument();

    // 4. Advance simulation past Time Trial limit (40s on Level 1) so timeout fails cleanly
    const internal = capturedEngine as unknown as {
      stepSimulation: (simDt: number, rawDt: number) => void;
    };
    act(() => {
      internal.stepSimulation(45, 45);
    });

    expect(await screen.findByText(/challenge failed/i)).toBeInTheDocument();
    expect(screen.getByText(/time limit expired/i)).toBeInTheDocument();

    // 5. Verify persistence preserved normal bests and equipped cosmetic while logging 1 failed attempt
    const afterFail = loadSaveData();
    expect(afterFail.selectedCosmetic).toBe('meadow_gold');
    expect(afterFail.levels[1].completed).toBe(true);
    expect(afterFail.levels[1].bestScore).toBe(20000);
    expect(afterFail.levels[1].rank).toBe('S');
    expect(afterFail.levels[1].challenges?.time_trial).toMatchObject({
      completed: false,
      bestScore: 0,
      attempts: 1,
    });
  });
});
