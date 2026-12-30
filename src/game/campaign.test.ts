import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_CHAPTERS,
  evaluateChallengeOutcome,
  getCampaignSummary,
  getChallengeByType,
  getChapterProgress,
  getLevelChallenges,
} from './campaign';
import { LEVELS } from './levels';
import type { LevelProgress } from './types';

describe('campaign', () => {
  it('partitions all 10 existing levels cleanly across 3 biome chapters with no duplicates', () => {
    expect(CAMPAIGN_CHAPTERS).toHaveLength(3);
    const ids = CAMPAIGN_CHAPTERS.flatMap((c) => c.levelIds);
    expect(ids).toHaveLength(LEVELS.length);
    expect(new Set(ids).size).toBe(LEVELS.length);
    expect(ids.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('tracks chapter unlock, completion, stars, S-ranks, bonuses, and campaign summary', () => {
    const progress: Record<number, LevelProgress> = {
      1: { stars: 3, bestScore: 20000, completed: true, rank: 'S', bonusComplete: true },
      2: { stars: 2, bestScore: 17000, completed: true, rank: 'A' },
      3: { stars: 3, bestScore: 23000, completed: true, rank: 'S', challengeComplete: true },
      4: {
        stars: 1,
        bestScore: 13000,
        completed: true,
        challenges: {
          one_bird: { completed: true, bestScore: 18000, attempts: 1 },
          time_trial: { completed: true, bestScore: 16500, attempts: 2 },
        },
      },
    };

    const ch1 = getChapterProgress(CAMPAIGN_CHAPTERS[0], progress);
    expect(ch1.isComplete).toBe(true);
    expect(ch1.completedLevels).toBe(4);
    expect(ch1.starsEarned).toBe(9);
    expect(ch1.maxStars).toBe(12);
    expect(ch1.sRanks).toBe(2);
    expect(ch1.bonuses).toBe(1);
    expect(ch1.completionPct).toBe(100);

    const ch2 = getChapterProgress(CAMPAIGN_CHAPTERS[1], progress);
    expect(ch2.isUnlocked).toBe(true); // Level 5 unlocked after clearing level 4
    expect(ch2.unlockedLevels).toBe(1);
    expect(ch2.isComplete).toBe(false);

    const ch3 = getChapterProgress(CAMPAIGN_CHAPTERS[2], progress);
    expect(ch3.isUnlocked).toBe(false);

    const summary = getCampaignSummary(progress);
    expect(summary.completedLevels).toBe(4);
    expect(summary.completedChapters).toBe(1);
    expect(summary.totalStars).toBe(9);
    expect(summary.totalChallengeClears).toBe(3); // 1 legacy on Lv3 + 2 records on Lv4
  });

  it('exposes all 7 challenge variants for every level with classic first', () => {
    const level = LEVELS[0];
    const variants = getLevelChallenges(level);
    expect(variants.map((v) => v.type)).toEqual([
      'classic',
      'one_bird',
      'limited_ability',
      'destruction',
      'accuracy',
      'score',
      'time_trial',
    ]);
  });

  it('evaluates pass and fail outcomes accurately for every challenge type', () => {
    const level = LEVELS[1];

    const oneBird = getChallengeByType(level, 'one_bird');
    expect(
      evaluateChallengeOutcome(oneBird, {
        birdsUsed: 1,
        abilitiesUsed: 1,
        destructionPct: 40,
        accuracyPct: 100,
        baseScore: 10000,
        elapsedSec: 12,
      }).achieved,
    ).toBe(true);
    expect(
      evaluateChallengeOutcome(oneBird, {
        birdsUsed: 2,
        abilitiesUsed: 0,
        destructionPct: 80,
        accuracyPct: 100,
        baseScore: 20000,
        elapsedSec: 12,
      }).achieved,
    ).toBe(false);

    const noAbil = getChallengeByType(level, 'limited_ability');
    expect(
      evaluateChallengeOutcome(noAbil, {
        birdsUsed: 3,
        abilitiesUsed: 0,
        destructionPct: 50,
        accuracyPct: 66,
        baseScore: 12000,
        elapsedSec: 20,
      }).achieved,
    ).toBe(true);
    expect(
      evaluateChallengeOutcome(noAbil, {
        birdsUsed: 2,
        abilitiesUsed: 1,
        destructionPct: 90,
        accuracyPct: 100,
        baseScore: 20000,
        elapsedSec: 10,
      }).achieved,
    ).toBe(false);

    const destr = getChallengeByType(level, 'destruction');
    const targetPct = destr.targetPct ?? 65;
    expect(
      evaluateChallengeOutcome(destr, {
        birdsUsed: 2,
        abilitiesUsed: 1,
        destructionPct: targetPct,
        accuracyPct: 50,
        baseScore: 10000,
        elapsedSec: 20,
      }).achieved,
    ).toBe(true);
    expect(
      evaluateChallengeOutcome(destr, {
        birdsUsed: 2,
        abilitiesUsed: 1,
        destructionPct: targetPct - 1,
        accuracyPct: 100,
        baseScore: 20000,
        elapsedSec: 10,
      }).achieved,
    ).toBe(false);

    const acc = getChallengeByType(level, 'accuracy');
    const accTarget = acc.targetPct ?? 100;
    expect(
      evaluateChallengeOutcome(acc, {
        birdsUsed: 2,
        abilitiesUsed: 0,
        destructionPct: 40,
        accuracyPct: accTarget,
        baseScore: 10000,
        elapsedSec: 15,
      }).achieved,
    ).toBe(true);
    expect(
      evaluateChallengeOutcome(acc, {
        birdsUsed: 2,
        abilitiesUsed: 0,
        destructionPct: 90,
        accuracyPct: accTarget - 1,
        baseScore: 20000,
        elapsedSec: 10,
      }).achieved,
    ).toBe(false);

    const scoreCh = getChallengeByType(level, 'score');
    const scoreTarget = scoreCh.targetScore ?? 15000;
    expect(
      evaluateChallengeOutcome(scoreCh, {
        birdsUsed: 2,
        abilitiesUsed: 0,
        destructionPct: 60,
        accuracyPct: 80,
        baseScore: scoreTarget,
        elapsedSec: 15,
      }).achieved,
    ).toBe(true);
    expect(
      evaluateChallengeOutcome(scoreCh, {
        birdsUsed: 2,
        abilitiesUsed: 0,
        destructionPct: 60,
        accuracyPct: 80,
        baseScore: scoreTarget - 100,
        elapsedSec: 15,
      }).achieved,
    ).toBe(false);

    const timeTrial = getChallengeByType(level, 'time_trial');
    const limit = timeTrial.timeLimitSec ?? 40;
    expect(
      evaluateChallengeOutcome(timeTrial, {
        birdsUsed: 2,
        abilitiesUsed: 0,
        destructionPct: 50,
        accuracyPct: 100,
        baseScore: 11000,
        elapsedSec: limit,
      }).achieved,
    ).toBe(true);
    expect(
      evaluateChallengeOutcome(timeTrial, {
        birdsUsed: 2,
        abilitiesUsed: 0,
        destructionPct: 50,
        accuracyPct: 100,
        baseScore: 11000,
        elapsedSec: limit + 0.5,
      }).achieved,
    ).toBe(false);

    const classic = getChallengeByType(level, 'classic');
    expect(
      evaluateChallengeOutcome(classic, {
        birdsUsed: classic.birdLimit,
        abilitiesUsed: classic.abilityLimit,
        destructionPct: 50,
        accuracyPct: 50,
        baseScore: 10000,
        elapsedSec: 20,
      }).achieved,
    ).toBe(true);
    expect(
      evaluateChallengeOutcome(classic, {
        birdsUsed: classic.birdLimit + 1,
        abilitiesUsed: 0,
        destructionPct: 50,
        accuracyPct: 50,
        baseScore: 10000,
        elapsedSec: 20,
      }).achieved,
    ).toBe(false);
  });
});
