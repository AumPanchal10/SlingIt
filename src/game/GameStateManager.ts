import { LEVELS, computeLevelRank, loadProgress, saveLevelProgress } from './levels';
import type { GamePhase, LevelDef, LevelRank } from './types';

export type ShotEvaluationOutcome = 'continue' | 'victory' | 'next_bird' | 'failed';
export type IntroStage = 'pan_fort' | 'pan_back' | 'done';

export class GameStateManager {
  public phase: GamePhase = 'menu';
  public level: LevelDef = LEVELS[0];
  public score = 0;
  public bestScore = 0;
  public starsEarned = 0;
  public bonusBirds = 0;
  public isNewBest = false;
  public previousBest = 0;
  public lastRank: LevelRank = 'C';
  public bestRank: LevelRank | undefined = undefined;
  public bestDestructionPct = 0;
  public bestAccuracyPct = 0;
  public fewestBirdsUsed = 0;
  public attempts = 0;
  public challengeComplete = false;
  public challengeBestScore = 0;

  public introTimer = 0;
  public settleTimer = 0;
  public quietTimer = 0;
  public slowMoTimer = 0;
  public slowMoCooldown = 0;
  public hintTimer = 0;
  public progressHint = '';

  public loadLevelState(levelId: number, targetPhase: GamePhase): LevelDef {
    const def = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
    this.level = def;

    const progress = loadProgress();
    const entry = progress[def.id];
    this.bestScore = entry?.bestScore ?? 0;
    this.previousBest = this.bestScore;
    this.bestDestructionPct = entry?.bestDestructionPct ?? 0;
    this.bestAccuracyPct = entry?.bestAccuracyPct ?? 0;
    this.fewestBirdsUsed = entry?.fewestBirdsUsed ?? 0;
    this.attempts = entry?.attempts ?? 0;
    this.bestRank = entry?.rank;
    this.lastRank = 'C';
    this.challengeComplete = Boolean(entry?.challengeComplete);
    this.challengeBestScore = entry?.challengeBestScore ?? 0;
    this.score = 0;
    this.starsEarned = 0;
    this.bonusBirds = 0;
    this.isNewBest = false;
    this.phase = targetPhase;

    this.introTimer = 0;
    this.settleTimer = 0;
    this.quietTimer = 0;
    this.slowMoTimer = 0;
    this.slowMoCooldown = 0;
    this.hintTimer = 0;
    this.progressHint = '';
    return def;
  }

  public addScore(points: number): void {
    this.score += points;
  }

  public resetShotTimers(): void {
    this.settleTimer = 0;
    this.quietTimer = 0;
  }

  public getNextLevelId(): number {
    return this.level.id < LEVELS.length ? this.level.id + 1 : 1;
  }

  public triggerSlowMo(duration: number, force = false): boolean {
    if (!force && this.slowMoCooldown > 0) return false;
    const shouldPlaySound = this.slowMoTimer < duration * 0.5;
    this.slowMoTimer = Math.max(this.slowMoTimer, duration);
    this.slowMoCooldown = 3.0;
    return shouldPlaySound;
  }

  public tickSlowMo(rawDt: number): number {
    if (this.slowMoTimer > 0) this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
    if (this.slowMoCooldown > 0) this.slowMoCooldown = Math.max(0, this.slowMoCooldown - rawDt);
    return this.slowMoTimer > 0 ? 0.28 : 1.0;
  }

  public isSlowMotionActive(): boolean {
    return this.slowMoTimer > 0.05;
  }

  public setHint(text: string, duration = 1.45): void {
    this.progressHint = text;
    this.hintTimer = duration;
  }

  public tickHint(rawDt: number): void {
    if (this.hintTimer <= 0) return;
    this.hintTimer -= rawDt;
    if (this.hintTimer <= 0) {
      this.hintTimer = 0;
      this.progressHint = '';
    }
  }

  public tickIntro(rawDt: number): IntroStage {
    this.introTimer += rawDt;
    if (this.introTimer < 1.15) return 'pan_fort';
    if (this.introTimer < 2.25) return 'pan_back';
    this.phase = 'aiming';
    return 'done';
  }

  public evaluateShotEnd(
    rawDt: number,
    pigsAlive: number,
    birdSpeed: number,
    birdOut: boolean,
    movingBlocks: boolean,
    movingPigs: boolean,
    birdsRemainingCount: number,
  ): ShotEvaluationOutcome {
    if (this.phase !== 'launched' && this.phase !== 'settling') {
      return 'continue';
    }

    this.settleTimer += rawDt;
    if (pigsAlive === 0 && this.slowMoTimer <= 0.12) {
      return 'victory';
    }

    if ((birdSpeed < 0.85 || birdOut) && !movingBlocks && !movingPigs) {
      this.quietTimer += rawDt;
    } else {
      this.quietTimer = 0;
    }

    if (this.phase === 'launched' && (birdOut || birdSpeed < 1.1 || this.settleTimer > 4.2)) {
      this.phase = 'settling';
    }

    if (this.quietTimer > 0.8 || this.settleTimer > 6.2) {
      if (pigsAlive === 0) return 'victory';
      if (birdsRemainingCount > 0) return 'next_bird';
      return 'failed';
    }

    return 'continue';
  }

  public finishVictory(
    bonusBirds: number,
    bonusComplete = false,
    bonusReward = 0,
    destructionPct = 0,
    birdsUsed = 0,
    opts?: {
      accuracyPct?: number;
      challengeMode?: boolean;
      challengeReward?: number;
    },
  ): {
    alreadyVictory: boolean;
    starsEarned: number;
    isNewBest: boolean;
    bestScore: number;
    rank: LevelRank;
  } {
    if (this.phase === 'victory') {
      return {
        alreadyVictory: true,
        starsEarned: this.starsEarned,
        isNewBest: this.isNewBest,
        bestScore: this.bestScore,
        rank: this.lastRank,
      };
    }

    this.phase = 'victory';
    this.bonusBirds = bonusBirds;
    this.score += bonusBirds * 3500;
    if (bonusComplete && bonusReward > 0) {
      this.score += bonusReward;
    }
    const baseScore = this.score;
    const challengeReward = opts?.challengeMode ? Math.max(0, opts.challengeReward ?? 0) : 0;
    if (challengeReward > 0) {
      this.score += challengeReward;
    }

    const [t1, t2, t3] = this.level.starThresholds;
    // Stars and mastery rank for normal progression use baseScore so challenge bonus rewards
    // never overwrite normal-mode records incorrectly.
    const scoredForProgress = opts?.challengeMode ? baseScore : this.score;
    this.starsEarned =
      scoredForProgress >= t3 ? 3 : scoredForProgress >= t2 ? 2 : scoredForProgress >= t1 ? 1 : 0;
    const rank = computeLevelRank(
      this.starsEarned,
      bonusComplete,
      destructionPct,
      opts?.accuracyPct ?? 0,
    );
    this.lastRank = rank;

    const prevBest = this.bestScore;
    this.previousBest = prevBest;
    this.isNewBest = scoredForProgress > prevBest && scoredForProgress > 0;
    const saved = saveLevelProgress(
      this.level.id,
      this.starsEarned,
      this.score,
      bonusComplete,
      {
        destructionPct,
        ...(opts?.accuracyPct !== undefined ? { accuracyPct: opts.accuracyPct } : {}),
        birdsUsed: birdsUsed >= 1 ? birdsUsed : undefined,
        rank,
        ...(opts?.challengeMode ? { challengeComplete: true, baseScore } : {}),
      },
    );
    const entry = saved[this.level.id];
    this.bestScore = entry?.bestScore ?? baseScore;
    this.bestRank = entry?.rank ?? rank;
    this.bestDestructionPct = entry?.bestDestructionPct ?? destructionPct;
    this.bestAccuracyPct = entry?.bestAccuracyPct ?? opts?.accuracyPct ?? 0;
    this.fewestBirdsUsed = entry?.fewestBirdsUsed ?? birdsUsed;
    this.attempts = entry?.attempts ?? this.attempts + 1;
    this.challengeComplete = Boolean(entry?.challengeComplete);
    this.challengeBestScore = entry?.challengeBestScore ?? this.challengeBestScore;

    return {
      alreadyVictory: false,
      starsEarned: this.starsEarned,
      isNewBest: this.isNewBest,
      bestScore: this.bestScore,
      rank,
    };
  }

  public markFailed(): void {
    this.phase = 'failed';
  }
}
