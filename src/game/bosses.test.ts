import { describe, expect, it } from 'vitest';
import {
  BOSS_THEMES,
  computeBossHitMultiplier,
  getBossByTheme,
  getBossPhaseIndex,
  getBossWeakPointWorldPos,
  isWeakPointHit,
} from './bosses';

describe('biome bosses', () => {
  it('defines a distinct multi-phase boss encounter for every biome', () => {
    const names = new Set<string>();
    const attacks = new Set<string>();

    for (const theme of BOSS_THEMES) {
      const boss = getBossByTheme(theme);
      expect(boss.theme).toBe(theme);
      expect(boss.maxHp).toBeGreaterThanOrEqual(150);
      expect(boss.phaseLabels).toHaveLength(3);
      expect(boss.weakPoint.critMultiplier).toBeGreaterThan(2);
      expect(boss.levelDef.pigs.some((p) => p.type === 'king')).toBe(true);
      names.add(boss.name);
      attacks.add(boss.attackKind);
    }

    expect(names.size).toBe(3);
    expect(attacks.size).toBe(3);
  });

  it('transitions phases strictly at 66% and 33% HP thresholds', () => {
    expect(getBossPhaseIndex(100, 100)).toBe(1);
    expect(getBossPhaseIndex(67, 100)).toBe(1);
    expect(getBossPhaseIndex(66, 100)).toBe(2);
    expect(getBossPhaseIndex(34, 100)).toBe(2);
    expect(getBossPhaseIndex(33, 100)).toBe(3);
    expect(getBossPhaseIndex(0, 100)).toBe(3);
  });

  it('computes rotated weak-point hit coordinates and scales damage multipliers by phase', () => {
    const meadow = getBossByTheme('meadow');
    const wpTop = getBossWeakPointWorldPos(meadow, 1000, 500, 0);
    expect(isWeakPointHit(meadow, wpTop.x, wpTop.y, 1000, 500, 0)).toBe(true);
    expect(isWeakPointHit(meadow, 1000, 540, 1000, 500, 0)).toBe(false);

    // Rotated 90° clockwise moves top offset (0, -36) right to (+36, 0)
    const wpRot = getBossWeakPointWorldPos(meadow, 1000, 500, Math.PI / 2);
    expect(wpRot.x).toBeCloseTo(1036, 1);
    expect(wpRot.y).toBeCloseTo(500, 1);

    const canyon = getBossByTheme('canyon');
    expect(computeBossHitMultiplier(canyon, 1, 'body')).toBeLessThan(1);
    expect(computeBossHitMultiplier(canyon, 3, 'body')).toBe(1);
    expect(computeBossHitMultiplier(canyon, 2, 'weak_point')).toBeGreaterThan(2);
    expect(computeBossHitMultiplier(canyon, 3, 'weak_point')).toBeGreaterThan(
      computeBossHitMultiplier(canyon, 2, 'weak_point'),
    );
    expect(computeBossHitMultiplier(canyon, 3, 'blast')).toBeGreaterThan(
      computeBossHitMultiplier(canyon, 1, 'blast'),
    );
  });
});
