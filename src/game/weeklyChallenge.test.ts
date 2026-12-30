import { beforeEach, describe, expect, it } from 'vitest';
import { ChallengeController } from './ChallengeController';
import { evaluateChallengeOutcome, getChallengeByType } from './campaign';
import { LEVELS } from './levels';
import { loadSaveData, recordWeeklyChallengeResult } from './persistence';
import type { ChallengeType } from './types';
import {
  getLocalWeekKey,
  getWeeklyChallengeSpec,
  type WeeklyChallengeSpec,
} from './weeklyChallenge';

const WEEKLY_TYPES: ChallengeType[] = [
  'score',
  'destruction',
  'accuracy',
  'time_trial',
  'limited_ability',
  'one_bird',
];

function findWeeklySpecsByType(): Map<ChallengeType, WeeklyChallengeSpec> {
  const found = new Map<ChallengeType, WeeklyChallengeSpec>();
  for (let year = 2025; year <= 2027 && found.size < WEEKLY_TYPES.length; year++) {
    for (let week = 1; week <= 52 && found.size < WEEKLY_TYPES.length; week++) {
      const spec = getWeeklyChallengeSpec(`${year}-W${String(week).padStart(2, '0')}`);
      if (!found.has(spec.challengeType)) {
        found.set(spec.challengeType, spec);
      }
    }
  }
  return found;
}

describe('weekly challenge generator & persistence', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('produces stable ISO week keys within the same week', () => {
    const monday = new Date(2026, 0, 5); // 2026-W02 Monday
    const sunday = new Date(2026, 0, 11); // 2026-W02 Sunday
    const nextMonday = new Date(2026, 0, 12); // 2026-W03 Monday

    expect(getLocalWeekKey(monday)).toBe('2026-W02');
    expect(getLocalWeekKey(sunday)).toBe('2026-W02');
    expect(getLocalWeekKey(nextMonday)).toBe('2026-W03');
  });

  it('generates identical specs deterministically for the same week key', () => {
    const a = getWeeklyChallengeSpec('2026-W14');
    const b = getWeeklyChallengeSpec('2026-W14');
    expect(a).toEqual(b);
    expect(a.weekKey).toBe('2026-W14');
    expect(a.baseLevelId).toBeGreaterThanOrEqual(3);
    expect(a.birds.length).toBeGreaterThanOrEqual(1);
    expect(a.levelDef.isChallenge).toBe(true);
    expect(a.variant).toBeDefined();
    expect(a.levelDef.subtitle).toContain(a.variant.restrictionText);
  });

  it('gives exactly one bird when the weekly challenge type is one_bird', () => {
    const byType = findWeeklySpecsByType();
    const oneBirdSpec = byType.get('one_bird');

    expect(oneBirdSpec).toBeDefined();
    expect(oneBirdSpec!.challengeType).toBe('one_bird');
    expect(oneBirdSpec!.birds).toHaveLength(1);
    expect(oneBirdSpec!.levelDef.birds).toHaveLength(1);
  });

  it('uses one authoritative target, display text, and evaluator across every weekly variant', () => {
    const byType = findWeeklySpecsByType();
    expect(byType.size).toBe(WEEKLY_TYPES.length);

    for (const type of WEEKLY_TYPES) {
      const spec = byType.get(type)!;
      const baseLevel = LEVELS.find((l) => l.id === spec.baseLevelId)!;
      const authoritative = getChallengeByType(baseLevel, type);

      // Single authoritative variant shared by spec, controller, HUD, and evaluator
      expect(spec.variant).toEqual(authoritative);
      expect(spec.subtitle).toBe(`${spec.mutator.name} · ${authoritative.label}`);
      expect(spec.levelDef.subtitle).toBe(
        `${spec.mutator.name} · ${authoritative.restrictionText}`,
      );

      const controller = new ChallengeController();
      controller.reset(true, spec.challengeType, spec.variant);
      expect(controller.getActiveVariant(spec.levelDef)).toEqual(authoritative);
      expect(controller.toHudFields(spec.levelDef).challengeTargetLabel).toBe(
        authoritative.restrictionText,
      );
      expect(controller.toHudFields(spec.levelDef).challengeLabel).toBe(authoritative.label);

      // Non-score challenges must not advertise a misleading score target
      if (type === 'score') {
        expect(spec.targetScore).toBe(authoritative.targetScore);
        expect(spec.levelDef.subtitle).toContain(authoritative.targetScore!.toLocaleString());
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 0,
            destructionPct: 50,
            accuracyPct: 80,
            baseScore: authoritative.targetScore!,
            elapsedSec: 20,
          }).achieved,
        ).toBe(true);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 0,
            destructionPct: 50,
            accuracyPct: 80,
            baseScore: authoritative.targetScore! - 1,
            elapsedSec: 20,
          }).achieved,
        ).toBe(false);
      } else {
        expect(spec.targetScore).toBeUndefined();
        expect(spec.levelDef.subtitle).not.toMatch(/Target\s+\d/);
      }

      if (type === 'one_bird') {
        expect(spec.birds).toHaveLength(1);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 1,
            abilitiesUsed: 0,
            destructionPct: 50,
            accuracyPct: 100,
            baseScore: 1000,
            elapsedSec: 10,
          }).achieved,
        ).toBe(true);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 0,
            destructionPct: 50,
            accuracyPct: 100,
            baseScore: 1000,
            elapsedSec: 10,
          }).achieved,
        ).toBe(false);
      }

      if (type === 'limited_ability') {
        expect(spec.variant.abilityLimit).toBe(0);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 0,
            destructionPct: 50,
            accuracyPct: 80,
            baseScore: 1000,
            elapsedSec: 15,
          }).achieved,
        ).toBe(true);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 1,
            destructionPct: 50,
            accuracyPct: 80,
            baseScore: 1000,
            elapsedSec: 15,
          }).achieved,
        ).toBe(false);
      }

      if (type === 'destruction') {
        const target = authoritative.targetPct!;
        expect(spec.levelDef.subtitle).toContain(`${target}%`);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 0,
            destructionPct: target,
            accuracyPct: 80,
            baseScore: 1000,
            elapsedSec: 15,
          }).achieved,
        ).toBe(true);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 0,
            destructionPct: target - 1,
            accuracyPct: 80,
            baseScore: 1000,
            elapsedSec: 15,
          }).achieved,
        ).toBe(false);
      }

      if (type === 'accuracy') {
        const target = authoritative.targetPct!;
        expect(spec.levelDef.subtitle).toContain(`${target}%`);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 0,
            destructionPct: 50,
            accuracyPct: target,
            baseScore: 1000,
            elapsedSec: 15,
          }).achieved,
        ).toBe(true);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 0,
            destructionPct: 50,
            accuracyPct: target - 1,
            baseScore: 1000,
            elapsedSec: 15,
          }).achieved,
        ).toBe(false);
      }

      if (type === 'time_trial') {
        const limit = authoritative.timeLimitSec!;
        expect(spec.levelDef.subtitle).toContain(`${limit} seconds`);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 0,
            destructionPct: 50,
            accuracyPct: 80,
            baseScore: 1000,
            elapsedSec: limit,
          }).achieved,
        ).toBe(true);
        expect(
          evaluateChallengeOutcome(spec.variant, {
            birdsUsed: 2,
            abilitiesUsed: 0,
            destructionPct: 50,
            accuracyPct: 80,
            baseScore: 1000,
            elapsedSec: limit + 0.1,
          }).achieved,
        ).toBe(false);
      }
    }
  });

  it('records weekly completion once per week while preserving best score', () => {
    recordWeeklyChallengeResult('2026-W14', 18000, false);
    expect(loadSaveData().weekly).toEqual({
      totalCompleted: 0,
      bestScoreByWeek: {},
    });

    recordWeeklyChallengeResult('2026-W14', 24500, true);
    recordWeeklyChallengeResult('2026-W14', 19000, true);
    recordWeeklyChallengeResult('2026-W14', 27800, true);

    expect(loadSaveData().weekly).toEqual({
      totalCompleted: 1,
      lastCompletedWeek: '2026-W14',
      bestScoreByWeek: { '2026-W14': 27800 },
    });

    recordWeeklyChallengeResult('2026-W15', 21000, true);
    expect(loadSaveData().weekly).toEqual({
      totalCompleted: 2,
      lastCompletedWeek: '2026-W15',
      bestScoreByWeek: {
        '2026-W14': 27800,
        '2026-W15': 21000,
      },
    });
  });

  it('ignores malformed week keys when recording results', () => {
    recordWeeklyChallengeResult('bad-key', 99999, true);
    expect(loadSaveData().weekly).toEqual({
      totalCompleted: 0,
      bestScoreByWeek: {},
    });
  });
});
