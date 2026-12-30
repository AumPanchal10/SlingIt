import { getChallengeByType } from './campaign';
import type { ChallengeType, ChallengeVariantDef, GamePhase, LevelDef } from './types';

export interface TimeTrialTickResult {
  expired: boolean;
  limitSec?: number;
  shouldRecordFailure: boolean;
}

export interface ChallengeHudFields {
  challengeMode: boolean;
  challengeType: ChallengeType;
  challengeLabel: string;
  challengeTargetLabel: string;
  challengeReward: number;
  challengeObjectiveMet: boolean | undefined;
  challengeFailedReason: string | undefined;
  challengeTimeLeftSec: number | undefined;
  mechanicTag: string;
  isChallenge: boolean;
}

const ACTIVE_TIMER_PHASES: ReadonlySet<GamePhase> = new Set([
  'aiming',
  'launched',
  'settling',
]);

/**
 * Pure lifecycle controller for per-run challenge mode state.
 * Keeps challenge timers, limits, and single-shot failure guards out of `engine2d.ts`
 * with zero DOM, Canvas, or Matter.js dependencies.
 */
export class ChallengeController {
  public mode = false;
  public type: ChallengeType = 'classic';
  public elapsedSec = 0;
  public objectiveMet: boolean | undefined = undefined;
  public failedReason = '';
  public attemptRecorded = false;
  private variantOverride: ChallengeVariantDef | null = null;

  public reset(
    mode = false,
    type: ChallengeType = 'classic',
    variantOverride?: ChallengeVariantDef,
  ): void {
    this.mode = mode;
    this.type = mode ? type : 'classic';
    this.elapsedSec = 0;
    this.objectiveMet = undefined;
    this.failedReason = '';
    this.attemptRecorded = false;
    this.variantOverride = mode && variantOverride ? variantOverride : null;
  }

  public getActiveVariant(level: LevelDef): ChallengeVariantDef {
    return this.variantOverride ?? getChallengeByType(level, this.type);
  }

  public getBirdLimit(level: LevelDef): number {
    return this.mode ? this.getActiveVariant(level).birdLimit : level.birds.length;
  }

  public getAbilityLimit(level: LevelDef): number | undefined {
    return this.mode ? this.getActiveVariant(level).abilityLimit : level.abilityLimit;
  }

  public getReward(level: LevelDef): number {
    return this.mode ? this.getActiveVariant(level).reward : 0;
  }

  public getTimeLeftSec(level: LevelDef): number | undefined {
    if (!this.mode || this.type !== 'time_trial') return undefined;
    const limitSec = this.getActiveVariant(level).timeLimitSec ?? 45;
    return Math.max(0, Math.ceil(limitSec - this.elapsedSec));
  }

  public setOutcome(met: boolean | undefined, reason = ''): void {
    this.objectiveMet = met;
    this.failedReason = reason;
  }

  /**
   * Advances the Time Trial countdown while gameplay is active.
   * Returns `expired: true` exactly when the countdown runs out with pigs alive,
   * and `shouldRecordFailure: true` only once per run to prevent duplicate attempt writes.
   */
  public tickTimeTrial(
    level: LevelDef,
    phase: GamePhase,
    rawDt: number,
    pigsAlive: number,
  ): TimeTrialTickResult {
    if (
      !this.mode ||
      this.type !== 'time_trial' ||
      !ACTIVE_TIMER_PHASES.has(phase)
    ) {
      return { expired: false, shouldRecordFailure: false };
    }

    const limitSec = this.getActiveVariant(level).timeLimitSec ?? 45;
    const dt = Number.isFinite(rawDt) && rawDt > 0 ? rawDt : 0;
    this.elapsedSec += dt;

    if (this.elapsedSec >= limitSec && pigsAlive > 0) {
      this.elapsedSec = limitSec;
      this.objectiveMet = false;
      this.failedReason = `Time limit expired (${limitSec}s)`;
      const shouldRecordFailure = !this.attemptRecorded;
      this.attemptRecorded = true;
      return { expired: true, limitSec, shouldRecordFailure };
    }

    return { expired: false, shouldRecordFailure: false };
  }

  public toHudFields(level: LevelDef): ChallengeHudFields {
    const challenge = this.getActiveVariant(level);
    return {
      challengeMode: this.mode,
      challengeType: this.type,
      challengeLabel: challenge.label,
      challengeTargetLabel: challenge.restrictionText,
      challengeReward: this.mode ? challenge.reward : 0,
      challengeObjectiveMet: this.objectiveMet,
      challengeFailedReason: this.failedReason || undefined,
      challengeTimeLeftSec: this.getTimeLeftSec(level),
      mechanicTag: this.mode ? `Challenge · ${challenge.label}` : level.mechanicTag,
      isChallenge: Boolean(this.mode || level.isChallenge),
    };
  }
}
