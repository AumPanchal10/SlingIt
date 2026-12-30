import { beforeEach, describe, expect, it } from 'vitest';
import {
  LEVELS,
  computeLevelRank,
  dedupeBirdSquad,
  getChallengeVariant,
  getRankBreakdown,
  isLevelUnlocked,
  loadProgress,
  saveLevelProgress,
} from './levels';
import { PIG_STATS, WORLD_2D } from './types';

const STORAGE_KEY = 'featherfling2d_progress_v1';

describe('level progress & unlock rules', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('saves progress when a level is completed', () => {
    const saved = saveLevelProgress(1, 2, 12500);
    expect(saved[1]).toEqual({
      stars: 2,
      bestScore: 12500,
      completed: true,
    });

    const reloaded = loadProgress();
    expect(reloaded[1]).toEqual({
      stars: 2,
      bestScore: 12500,
      completed: true,
    });
  });

  it('unlocks the next level when completed with zero stars', () => {
    saveLevelProgress(1, 0, 2400);
    const progress = loadProgress();

    expect(progress[1]?.stars).toBe(0);
    expect(progress[1]?.completed).toBe(true);
    expect(isLevelUnlocked(2, progress)).toBe(true);
    expect(isLevelUnlocked(3, progress)).toBe(false);
  });

  it('preserves higher best score and star count across replays', () => {
    saveLevelProgress(1, 3, 19000);
    saveLevelProgress(1, 1, 8000);

    const progress = loadProgress();
    expect(progress[1]).toEqual({
      stars: 3,
      bestScore: 19000,
      completed: true,
    });
  });

  it('filters malformed or out-of-range localStorage progress entries', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        '1': { stars: 99, bestScore: 14500.8, completed: true },
        '2': { stars: -2, bestScore: -100 },
        '999': { stars: 3, bestScore: 50000 },
        abc: { stars: 2, bestScore: 10000 },
        '3': { stars: 'two', bestScore: 10000 },
        '4': { stars: 2, bestScore: 10000, completed: 'yes' },
        '5': null,
      }),
    );

    const progress = loadProgress();
    expect(progress[1]).toEqual({ stars: 3, bestScore: 14500, completed: true });
    expect(progress[2]).toEqual({ stars: 0, bestScore: 0 });
    expect(progress[3]).toBeUndefined();
    expect(progress[4]).toBeUndefined();
    expect(progress[5]).toBeUndefined();
    expect(progress[999]).toBeUndefined();
  });

  it('keeps level 1 unlocked by default and ignores invalid save IDs', () => {
    expect(isLevelUnlocked(1, {})).toBe(true);
    expect(isLevelUnlocked(2, {})).toBe(false);

    const saved = saveLevelProgress(LEVELS.length + 5, 3, 99999);
    expect(Object.keys(saved)).toHaveLength(0);
  });

  it('defines strictly unique birds in every level and deduplicates custom squads', () => {
    for (const level of LEVELS) {
      expect(new Set(level.birds).size).toBe(level.birds.length);
      expect(level.birds.length).toBeLessThanOrEqual(4);
    }

    expect(dedupeBirdSquad(['bomb', 'bomb', 'terence', 'bomb'], 3)).toEqual([
      'bomb',
      'terence',
      'red',
    ]);
  });

  it('keeps every pig reachable from the slingshot and every block/pig properly supported', () => {
    const gPerStep = WORLD_2D.GRAVITY_SCALE * WORLD_2D.STEP_MS * WORLD_2D.STEP_MS;
    const drag = 1 - WORLD_2D.AIR_DRAG;

    function bestTrajectoryDistance(targetX: number, targetY: number, pullFrac: number): number {
      const speed = WORLD_2D.MAX_PULL * pullFrac * WORLD_2D.LAUNCH_SPEED_SCALE;
      let best = Infinity;
      for (let deg = -5; deg <= 78; deg += 0.5) {
        const rad = (deg * Math.PI) / 180;
        let x = WORLD_2D.SLING_X;
        let y = WORLD_2D.POUCH_Y;
        let vx = Math.cos(rad) * speed;
        let vy = -Math.sin(rad) * speed;
        for (let step = 0; step < 300; step++) {
          vx *= drag;
          vy = vy * drag + gPerStep;
          x += vx;
          y += vy;
          const d = Math.hypot(x - targetX, y - targetY);
          if (d < best) best = d;
          if (y > WORLD_2D.GROUND_Y + 20 || x > 2000) break;
        }
      }
      return best;
    }

    for (const level of LEVELS) {
      const plats = (level.platforms ?? []).map((pl) => ({
        left: pl.x - pl.w / 2,
        right: pl.x + pl.w / 2,
        top: pl.topY,
        bottom: pl.topY + pl.h,
      }));
      const blocks = level.blocks.map((blk, idx) => ({
        idx,
        left: blk.x - blk.w / 2,
        right: blk.x + blk.w / 2,
        top: blk.y - blk.h / 2,
        bottom: blk.y + blk.h / 2,
      }));

      for (const pig of level.pigs) {
        const r = PIG_STATS[pig.type].radius;
        expect(
          bestTrajectoryDistance(pig.x, pig.y, 1.0),
          `Level ${level.id} (${level.name}) pig at (${pig.x}, ${pig.y}) should be reachable at full pull`,
        ).toBeLessThanOrEqual(28);
        expect(
          bestTrajectoryDistance(pig.x, pig.y, 0.88),
          `Level ${level.id} (${level.name}) pig at (${pig.x}, ${pig.y}) should be reachable at 88% pull`,
        ).toBeLessThanOrEqual(32);

        const bottom = pig.y + r;
        const supported =
          Math.abs(bottom - WORLD_2D.GROUND_Y) <= 4 ||
          plats.some(
            (pl) => Math.abs(bottom - pl.top) <= 5 && pig.x >= pl.left + 2 && pig.x <= pl.right - 2,
          ) ||
          blocks.some(
            (blk) => Math.abs(bottom - blk.top) <= 5 && pig.x >= blk.left + 2 && pig.x <= blk.right - 2,
          );
        expect(
          supported,
          `Level ${level.id} (${level.name}) pig at (${pig.x}, ${pig.y}) must be supported`,
        ).toBe(true);
      }

      for (const blk of blocks) {
        const onGround = Math.abs(blk.bottom - WORLD_2D.GROUND_Y) <= 3;
        const onPlat = plats.some(
          (pl) =>
            Math.abs(blk.bottom - pl.top) <= 4 &&
            Math.min(blk.right, pl.right) - Math.max(blk.left, pl.left) >= 6,
        );
        const onBlock = blocks.some(
          (other) =>
            other.idx !== blk.idx &&
            Math.abs(blk.bottom - other.top) <= 4 &&
            Math.min(blk.right, other.right) - Math.max(blk.left, other.left) >= 6,
        );
        expect(
          onGround || onPlat || onBlock,
          `Level ${level.id} (${level.name}) block #${blk.idx} must be supported`,
        ).toBe(true);
      }
    }
  });

  it('classifies all 10 levels into difficulty tiers and covers every Track 4 mechanic', () => {
    expect(LEVELS).toHaveLength(10);

    const tiers = new Set(LEVELS.map((l) => l.difficulty));
    expect(tiers.has('easy')).toBe(true);
    expect(tiers.has('intermediate')).toBe(true);
    expect(tiers.has('advanced')).toBe(true);

    for (const lvl of LEVELS) {
      expect(lvl.mechanicTag.trim().length).toBeGreaterThan(0);
      expect(lvl.bonusObjective).toBeDefined();
      expect(lvl.bonusObjective!.reward).toBeGreaterThan(0);
    }

    expect(LEVELS.some((l) => l.platforms?.some((p) => p.kind === 'moving'))).toBe(true);
    expect(LEVELS.some((l) => l.platforms?.some((p) => p.kind === 'suspended'))).toBe(true);
    expect(LEVELS.some((l) => l.blocks.some((b) => b.material === 'barrel'))).toBe(true);
    expect(LEVELS.some((l) => Boolean(l.wind))).toBe(true);
    expect(LEVELS.some((l) => (l.obstacles?.length ?? 0) > 0)).toBe(true);
    expect(LEVELS.some((l) => l.isChallenge && l.birds.length <= 3)).toBe(true);

    const saved = saveLevelProgress(2, 2, 18000, true);
    expect(saved[2]?.bonusComplete).toBe(true);
    const reloaded = loadProgress();
    expect(reloaded[2]?.bonusComplete).toBe(true);
    // Replaying without bonus should preserve earned bonusComplete
    const replayed = saveLevelProgress(2, 1, 9000, false);
    expect(replayed[2]?.bonusComplete).toBe(true);
  });

  it('computes mastery ranks and merges/validates replay statistics', () => {
    expect(computeLevelRank(3, true, 70)).toBe('S');
    expect(computeLevelRank(3, false, 90)).toBe('S');
    expect(computeLevelRank(2, true, 50)).toBe('A');
    expect(computeLevelRank(2, false, 60)).toBe('B');
    expect(computeLevelRank(1, true, 40)).toBe('B');
    expect(computeLevelRank(1, false, 40)).toBe('C');
    expect(computeLevelRank(0, false, 20)).toBe('C');
    // Higher destruction and accuracy improve ranking where intended
    expect(computeLevelRank(1, false, 65, 40)).toBe('B');
    expect(computeLevelRank(1, false, 30, 80)).toBe('B');
    expect(computeLevelRank(2, false, 78, 40)).toBe('A');
    expect(computeLevelRank(2, false, 40, 85)).toBe('A');
    expect(computeLevelRank(3, false, 40, 92)).toBe('S');

    // Challenge levels enforce ability limits
    expect(LEVELS.some((l) => l.isChallenge && l.abilityLimit === 1)).toBe(true);

    const first = saveLevelProgress(4, 2, 22000, true, {
      destructionPct: 68,
      birdsUsed: 3,
      rank: 'A',
    });
    expect(first[4]).toEqual({
      stars: 2,
      bestScore: 22000,
      completed: true,
      bonusComplete: true,
      bestDestructionPct: 68,
      fewestBirdsUsed: 3,
      rank: 'A',
      attempts: 1,
    });

    // Replay with fewer birds and higher rank updates best records and increments attempts
    const second = saveLevelProgress(4, 3, 31500, true, {
      destructionPct: 84,
      birdsUsed: 2,
      rank: 'S',
    });
    expect(second[4]).toMatchObject({
      stars: 3,
      bestScore: 31500,
      bestDestructionPct: 84,
      fewestBirdsUsed: 2,
      rank: 'S',
      attempts: 2,
    });

    // Replay with worse metrics preserves best records
    const third = saveLevelProgress(4, 1, 14000, false, {
      destructionPct: 40,
      birdsUsed: 4,
      rank: 'B',
    });
    expect(third[4]).toMatchObject({
      stars: 3,
      bestScore: 31500,
      bonusComplete: true,
      bestDestructionPct: 84,
      fewestBirdsUsed: 2,
      rank: 'S',
      attempts: 3,
    });

    // Malformed rank & out-of-range stats are sanitized safely
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        '6': {
          stars: 2,
          bestScore: 15000,
          completed: true,
          rank: 'Z',
          bestDestructionPct: 140,
          fewestBirdsUsed: -2,
          attempts: 0,
        },
      }),
    );
    const sanitized = loadProgress();
    expect(sanitized[6]).toEqual({
      stars: 2,
      bestScore: 15000,
      completed: true,
      bestDestructionPct: 100,
    });
  });

  it('provides a balanced difficulty curve, challenge variants, and preserves challenge/accuracy progress across replays', () => {
    for (const lvl of LEVELS) {
      const [s1, s2, s3] = lvl.starThresholds;
      expect(s1).toBeGreaterThan(0);
      expect(s2).toBeGreaterThan(s1);
      expect(s3).toBeGreaterThan(s2);

      const challenge = getChallengeVariant(lvl);
      expect(challenge.birdLimit).toBeGreaterThanOrEqual(2);
      expect(challenge.birdLimit).toBeLessThanOrEqual(lvl.birds.length);
      expect(challenge.abilityLimit).toBeGreaterThanOrEqual(0);
      expect(challenge.reward).toBeGreaterThanOrEqual(3000);
      expect(challenge.restrictionText.length).toBeGreaterThan(0);
    }

    // Level 3 (3 pigs) has slightly lower thresholds than Level 2 (4 pigs), and Lv 7 is achievable
    expect(LEVELS[2].starThresholds[2]).toBeLessThanOrEqual(LEVELS[1].starThresholds[2]);
    expect(LEVELS[6].starThresholds[2]).toBeLessThanOrEqual(33000);
    expect(getChallengeVariant(LEVELS[2]).abilityLimit).toBe(0);
    expect(getChallengeVariant(LEVELS[6]).abilityLimit).toBe(0);

    // Save challenge clear with accuracy
    const first = saveLevelProgress(3, 2, 18000, true, {
      accuracyPct: 75,
      challengeComplete: true,
    });
    expect(first[3]).toMatchObject({
      bestAccuracyPct: 75,
      challengeComplete: true,
      challengeBestScore: 18000,
    });

    // Replay in standard mode with lower accuracy must keep challengeComplete and bestAccuracyPct
    const replayed = saveLevelProgress(3, 1, 11000, false, {
      accuracyPct: 40,
      challengeComplete: false,
    });
    expect(replayed[3]).toMatchObject({
      bestScore: 18000,
      bestAccuracyPct: 75,
      challengeComplete: true,
      challengeBestScore: 18000,
    });

    // Sanitize out-of-range accuracy & challenge score
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        '2': {
          stars: 2,
          bestScore: 15000,
          completed: true,
          bestAccuracyPct: 180,
          challengeComplete: true,
          challengeBestScore: -500,
        },
      }),
    );
    const cleaned = loadProgress();
    expect(cleaned[2]).toEqual({
      stars: 2,
      bestScore: 15000,
      completed: true,
      bestAccuracyPct: 100,
      challengeComplete: true,
    });
  });

  it('explains why each mastery rank was awarded and how to reach the next tier', () => {
    const sRank = getRankBreakdown(3, true, 88, 92);
    expect(sRank.rank).toBe('S');
    expect(sRank.criteriaScope).toBe('achieved');
    expect(sRank.summary).toContain('3 stars');
    expect(sRank.summary).toContain('bonus goal');
    expect(sRank.summary).toContain('88% destruction');
    expect(sRank.summary).toContain('92% accuracy');
    expect(sRank.nextHint).toBeNull();
    expect(sRank.criteria.every((c) => c.met)).toBe(true);

    // 3-star A rank shows S-rank targets for promotion
    const aFromStars = getRankBreakdown(3, false, 70, 80);
    expect(aFromStars.rank).toBe('A');
    expect(aFromStars.criteriaScope).toBe('next');
    expect(aFromStars.summary).toBe('3 stars earned');
    expect(aFromStars.nextHint).toContain('S Rank');
    expect(aFromStars.criteria.find((c) => c.id === 'stars')?.met).toBe(true);
    expect(aFromStars.criteria.find((c) => c.id === 'bonus')?.met).toBe(false);
    expect(aFromStars.criteria.find((c) => c.id === 'destruction')?.detail).toBe('70% / 85%');
    expect(aFromStars.criteria.find((c) => c.id === 'accuracy')?.detail).toBe('80% / 90%');

    // 2-star A rank earned via 78% destruction marks 75% threshold as met
    const aFromDestruction = getRankBreakdown(2, false, 78, 40);
    expect(aFromDestruction.rank).toBe('A');
    expect(aFromDestruction.criteriaScope).toBe('achieved');
    expect(aFromDestruction.summary).toBe('2 stars + 78% destruction');
    expect(aFromDestruction.criteria.find((c) => c.id === 'stars')).toMatchObject({
      met: true,
      detail: '2/2 stars',
    });
    expect(aFromDestruction.criteria.find((c) => c.id === 'destruction')).toMatchObject({
      met: true,
      detail: '78% / 75%',
    });
    expect(aFromDestruction.criteria.find((c) => c.id === 'accuracy')).toMatchObject({
      met: false,
      detail: '40% / 80%',
    });
    expect(aFromDestruction.nextHint).toContain('85% destruction');

    // 2-star A rank earned via 82% accuracy marks 80% threshold as met
    const aFromAccuracy = getRankBreakdown(2, false, 45, 82);
    expect(aFromAccuracy.rank).toBe('A');
    expect(aFromAccuracy.criteriaScope).toBe('achieved');
    expect(aFromAccuracy.summary).toBe('2 stars + 82% accuracy');
    expect(aFromAccuracy.criteria.find((c) => c.id === 'destruction')).toMatchObject({
      met: false,
      detail: '45% / 75%',
    });
    expect(aFromAccuracy.criteria.find((c) => c.id === 'accuracy')).toMatchObject({
      met: true,
      detail: '82% / 80%',
    });

    // 2-star B rank shows next-tier A-rank destruction/accuracy targets
    const bFromStars = getRankBreakdown(2, false, 60, 70);
    expect(bFromStars.rank).toBe('B');
    expect(bFromStars.criteriaScope).toBe('next');
    expect(bFromStars.summary).toBe('2 stars earned');
    expect(bFromStars.criteria.find((c) => c.id === 'destruction')?.detail).toBe('60% / 75%');
    expect(bFromStars.criteria.find((c) => c.id === 'accuracy')?.detail).toBe('70% / 80%');
    expect(bFromStars.nextHint).toContain('A Rank');

    // 1-star B rank earned via 64% destruction marks 60% threshold as met
    const bFromDestruction = getRankBreakdown(1, false, 64, 50);
    expect(bFromDestruction.rank).toBe('B');
    expect(bFromDestruction.criteriaScope).toBe('achieved');
    expect(bFromDestruction.summary).toContain('64% destruction');
    expect(bFromDestruction.criteria.find((c) => c.id === 'stars')).toMatchObject({
      met: true,
      detail: '1/1 star',
    });
    expect(bFromDestruction.criteria.find((c) => c.id === 'destruction')).toMatchObject({
      met: true,
      detail: '64% / 60%',
    });
    expect(bFromDestruction.criteria.find((c) => c.id === 'accuracy')).toMatchObject({
      met: false,
      detail: '50% / 75%',
    });
    expect(bFromDestruction.nextHint).toContain('A Rank');

    // 1-star B rank earned via 76% accuracy marks 75% threshold as met
    const bFromAccuracy = getRankBreakdown(1, false, 35, 76);
    expect(bFromAccuracy.rank).toBe('B');
    expect(bFromAccuracy.criteriaScope).toBe('achieved');
    expect(bFromAccuracy.summary).toBe('1 star + 76% accuracy');
    expect(bFromAccuracy.criteria.find((c) => c.id === 'destruction')).toMatchObject({
      met: false,
      detail: '35% / 60%',
    });
    expect(bFromAccuracy.criteria.find((c) => c.id === 'accuracy')).toMatchObject({
      met: true,
      detail: '76% / 75%',
    });

    const cRank = getRankBreakdown(1, false, 30, 40);
    expect(cRank.rank).toBe('C');
    expect(cRank.criteriaScope).toBe('next');
    expect(cRank.summary).toBe('1 star clear');
    expect(cRank.criteria.find((c) => c.id === 'destruction')?.detail).toBe('30% / 60%');
    expect(cRank.criteria.find((c) => c.id === 'accuracy')?.detail).toBe('40% / 75%');
    expect(cRank.nextHint).toContain('B Rank');

    const zeroStar = getRankBreakdown(0, false, 10, 20);
    expect(zeroStar.rank).toBe('C');
    expect(zeroStar.summary).toBe('Cleared below 1 star');
    expect(zeroStar.criteria.find((c) => c.id === 'stars')).toMatchObject({
      met: false,
      detail: '0/1 star',
    });
  });
});
