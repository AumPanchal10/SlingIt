import { describe, expect, it } from 'vitest';
import { ChallengeController } from './ChallengeController';
import { LEVELS } from './levels';

describe('ChallengeController', () => {
  const level1 = LEVELS[0];

  it('resets cleanly between standard and challenge runs', () => {
    const ctrl = new ChallengeController();
    ctrl.reset(true, 'time_trial');
    expect(ctrl.mode).toBe(true);
    expect(ctrl.type).toBe('time_trial');
    expect(ctrl.getTimeLeftSec(level1)).toBeGreaterThan(0);

    ctrl.tickTimeTrial(level1, 'aiming', 5, 2);
    ctrl.setOutcome(false, 'Time limit expired');
    ctrl.attemptRecorded = true;

    // Resetting into standard mode clears type, timer, outcome, and recording guard
    ctrl.reset(false, 'time_trial');
    expect(ctrl.mode).toBe(false);
    expect(ctrl.type).toBe('classic');
    expect(ctrl.elapsedSec).toBe(0);
    expect(ctrl.objectiveMet).toBeUndefined();
    expect(ctrl.failedReason).toBe('');
    expect(ctrl.attemptRecorded).toBe(false);
    expect(ctrl.getTimeLeftSec(level1)).toBeUndefined();
    expect(ctrl.getReward(level1)).toBe(0);
  });

  it('enforces challenge bird and ability limits while preserving normal level defaults', () => {
    const ctrl = new ChallengeController();

    ctrl.reset(false, 'classic');
    expect(ctrl.getBirdLimit(level1)).toBe(level1.birds.length);
    expect(ctrl.getAbilityLimit(level1)).toBe(level1.abilityLimit);

    ctrl.reset(true, 'one_bird');
    expect(ctrl.getBirdLimit(level1)).toBe(1);
    expect(ctrl.getAbilityLimit(level1)).toBe(1);
    expect(ctrl.getReward(level1)).toBeGreaterThan(0);

    ctrl.reset(true, 'limited_ability');
    expect(ctrl.getAbilityLimit(level1)).toBe(0);
  });

  it('ticks Time Trial only during active phases and guards failure recording to once per run', () => {
    const ctrl = new ChallengeController();
    ctrl.reset(true, 'time_trial');
    const limit = ctrl.getActiveVariant(level1).timeLimitSec ?? 45;

    // Menu / intro / victory do not advance timer
    expect(ctrl.tickTimeTrial(level1, 'menu', 10, 2).expired).toBe(false);
    expect(ctrl.tickTimeTrial(level1, 'intro', 10, 2).expired).toBe(false);
    expect(ctrl.tickTimeTrial(level1, 'victory', 10, 2).expired).toBe(false);
    expect(ctrl.elapsedSec).toBe(0);

    // Active play advances timer and reports remaining ceiling seconds
    expect(ctrl.tickTimeTrial(level1, 'aiming', 12.2, 2).expired).toBe(false);
    expect(ctrl.getTimeLeftSec(level1)).toBe(Math.ceil(limit - 12.2));

    // Reaching limit with 0 pigs alive does not fail
    expect(ctrl.tickTimeTrial(level1, 'launched', limit, 0).expired).toBe(false);

    // Re-test expiry with pigs alive: records failure once even if ticked again
    ctrl.reset(true, 'time_trial');
    const first = ctrl.tickTimeTrial(level1, 'settling', limit + 2, 1);
    expect(first).toEqual({
      expired: true,
      limitSec: limit,
      shouldRecordFailure: true,
    });
    expect(ctrl.elapsedSec).toBe(limit);
    expect(ctrl.objectiveMet).toBe(false);
    expect(ctrl.failedReason).toBe(`Time limit expired (${limit}s)`);

    const second = ctrl.tickTimeTrial(level1, 'settling', 1, 1);
    expect(second.expired).toBe(true);
    expect(second.shouldRecordFailure).toBe(false);
  });

  it('produces consistent HUD fields for both classic and challenge runs', () => {
    const ctrl = new ChallengeController();

    ctrl.reset(false);
    const stdHud = ctrl.toHudFields(level1);
    expect(stdHud.challengeMode).toBe(false);
    expect(stdHud.challengeReward).toBe(0);
    expect(stdHud.challengeFailedReason).toBeUndefined();
    expect(stdHud.challengeTimeLeftSec).toBeUndefined();
    expect(stdHud.mechanicTag).toBe(level1.mechanicTag);

    ctrl.reset(true, 'time_trial');
    const chHud = ctrl.toHudFields(level1);
    expect(chHud.challengeMode).toBe(true);
    expect(chHud.challengeType).toBe('time_trial');
    expect(chHud.challengeReward).toBeGreaterThan(0);
    expect(chHud.challengeTimeLeftSec).toBeGreaterThan(0);
    expect(chHud.mechanicTag).toContain('Challenge ·');
    expect(chHud.isChallenge).toBe(true);
  });
});
