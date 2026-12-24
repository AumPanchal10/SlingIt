import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BIRD_GUIDE_TIPS,
  TUTORIAL_STEPS,
  TUTORIAL_STORAGE_KEY,
  hasCompletedTutorial,
  markTutorialCompleted,
  resetTutorial,
} from './onboarding';
import { BIRD_TYPES } from './types';

describe('onboarding persistence & content', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to incomplete for a first-time player', () => {
    expect(hasCompletedTutorial()).toBe(false);
    expect(window.localStorage.getItem(TUTORIAL_STORAGE_KEY)).toBeNull();
  });

  it('persists tutorial completion and resets cleanly on replay', () => {
    markTutorialCompleted();
    expect(window.localStorage.getItem(TUTORIAL_STORAGE_KEY)).toBe('done');
    expect(hasCompletedTutorial()).toBe(true);

    resetTutorial();
    expect(window.localStorage.getItem(TUTORIAL_STORAGE_KEY)).toBeNull();
    expect(hasCompletedTutorial()).toBe(false);
  });

  it('ignores unexpected or malformed localStorage values', () => {
    window.localStorage.setItem(TUTORIAL_STORAGE_KEY, 'true');
    expect(hasCompletedTutorial()).toBe(false);

    window.localStorage.setItem(TUTORIAL_STORAGE_KEY, '{"done":true}');
    expect(hasCompletedTutorial()).toBe(false);

    window.localStorage.setItem(TUTORIAL_STORAGE_KEY, '');
    expect(hasCompletedTutorial()).toBe(false);
  });

  it('handles localStorage failures gracefully without throwing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });

    expect(() => hasCompletedTutorial()).not.toThrow();
    expect(hasCompletedTutorial()).toBe(false);
    expect(() => markTutorialCompleted()).not.toThrow();
    expect(() => resetTutorial()).not.toThrow();
  });

  it('defines ordered tutorial steps with both mouse/keyboard and touch copy', () => {
    expect(TUTORIAL_STEPS.aim.index).toBe(1);
    expect(TUTORIAL_STEPS.release.index).toBe(2);
    expect(TUTORIAL_STEPS.ability.index).toBe(3);

    for (const key of ['aim', 'release', 'ability', 'done'] as const) {
      const step = TUTORIAL_STEPS[key];
      expect(step.total).toBe(3);
      expect(step.title.trim().length).toBeGreaterThan(0);
      expect(step.body.trim().length).toBeGreaterThan(0);
      expect(step.touchBody.trim().length).toBeGreaterThan(0);
    }
  });

  it('provides an ability guide tip for every bird in the roster', () => {
    for (const bird of BIRD_TYPES) {
      const tip = BIRD_GUIDE_TIPS[bird];
      expect(tip, `missing guide tip for ${bird}`).toBeDefined();
      expect(tip.whenToTap.trim().length).toBeGreaterThan(0);
      expect(tip.categoryLabel.trim().length).toBeGreaterThan(0);
    }
  });
});
