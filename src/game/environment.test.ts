import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BRIDGE_MAX_HITS,
  advanceRotatingAngle,
  computeZoneForces,
  isPointInZone,
  isSwitchTriggeredByBody,
  resolveSwitchChain,
  shouldBridgeCollapse,
} from './environment';
import type { EnvironmentZoneDef, PressureSwitchDef } from './types';

describe('environment mechanics helpers', () => {
  const windZone: EnvironmentZoneDef = {
    id: 'wt_1',
    kind: 'wind_tunnel',
    x: 500,
    y: 300,
    w: 200,
    h: 100,
    forceX: 0.0005,
    forceY: -0.0002,
  };

  const lowGZone: EnvironmentZoneDef = {
    id: 'gz_low',
    kind: 'gravity_zone',
    x: 520,
    y: 300,
    w: 200,
    h: 200,
    gravityScale: 0.25,
  };

  const heavyGZone: EnvironmentZoneDef = {
    id: 'gz_heavy',
    kind: 'gravity_zone',
    x: 900,
    y: 300,
    w: 160,
    h: 160,
    gravityScale: 1.8,
  };

  it('detects point containment inside environment zones', () => {
    expect(isPointInZone(500, 300, windZone)).toBe(true);
    expect(isPointInZone(600, 350, windZone)).toBe(true);
    expect(isPointInZone(601, 300, windZone)).toBe(false);
    expect(isPointInZone(500, 249, windZone)).toBe(false);
  });

  it('computes directional wind tunnel and low/heavy gravity zone forces scaled by mass', () => {
    const outside = computeZoneForces(100, 100, 2, [windZone, lowGZone, heavyGZone], 0.001);
    expect(outside).toEqual({
      fx: 0,
      fy: 0,
      inZone: false,
      inWindTunnel: false,
      inGravityZone: false,
    });

    const overlap = computeZoneForces(500, 300, 4, [windZone, lowGZone], 0.001);
    expect(overlap.inZone).toBe(true);
    expect(overlap.inWindTunnel).toBe(true);
    expect(overlap.inGravityZone).toBe(true);
    expect(overlap.fx).toBeCloseTo(0.002, 8);
    // wind (-0.0008) + low-G offset ((0.25 - 1) * 0.001 * 4 = -0.003)
    expect(overlap.fy).toBeCloseTo(-0.0038, 8);

    const heavy = computeZoneForces(900, 300, 2, [heavyGZone], 0.001);
    expect(heavy.inGravityZone).toBe(true);
    expect(heavy.inWindTunnel).toBe(false);
    // (1.8 - 1) * 0.001 * 2 = +0.0016
    expect(heavy.fy).toBeCloseTo(0.0016, 8);
  });

  it('advances rotating beam angles deterministically and wraps into [-PI, PI]', () => {
    const a1 = advanceRotatingAngle(0, 1.5, 0.5);
    expect(a1).toBeCloseTo(0.75, 6);

    const wrapped = advanceRotatingAngle(Math.PI - 0.1, 1.0, 0.4);
    expect(wrapped).toBeLessThan(0);
    expect(wrapped).toBeGreaterThan(-Math.PI);
  });

  it('evaluates collapsing bridge thresholds with default fallback', () => {
    expect(DEFAULT_BRIDGE_MAX_HITS).toBe(2);
    expect(shouldBridgeCollapse(1)).toBe(false);
    expect(shouldBridgeCollapse(2)).toBe(true);
    expect(shouldBridgeCollapse(1, 1)).toBe(true);
    expect(shouldBridgeCollapse(2, 3)).toBe(false);
  });

  it('detects circular body contact with pressure switch pads', () => {
    const sw: Pick<PressureSwitchDef, 'x' | 'y' | 'w' | 'h'> = { x: 760, y: 610, w: 44, h: 16 };
    expect(isSwitchTriggeredByBody(sw, 760, 595, 20)).toBe(true);
    expect(isSwitchTriggeredByBody(sw, 800, 610, 20)).toBe(true);
    expect(isSwitchTriggeredByBody(sw, 860, 610, 20)).toBe(false);
  });

  it('resolves multi-step switch chains in BFS order and terminates safely on cycles', () => {
    const switches: PressureSwitchDef[] = [
      { id: 'sw_a', x: 0, y: 0, w: 40, h: 16, action: 'chain', chainIds: ['sw_b', 'sw_c'] },
      { id: 'sw_b', x: 50, y: 0, w: 40, h: 16, action: 'chain', chainIds: ['sw_a', 'sw_d'] },
      { id: 'sw_c', x: 100, y: 0, w: 40, h: 16, action: 'collapse', targetPlatformId: 'br_1' },
      { id: 'sw_d', x: 150, y: 0, w: 40, h: 16, action: 'detonate', targetX: 900, targetY: 500 },
      { id: 'sw_isolated', x: 250, y: 0, w: 40, h: 16, action: 'collapse', targetPlatformId: 'br_2' },
    ];

    const resolved = resolveSwitchChain(switches, 'sw_a').map((s) => s.id);
    expect(resolved).toEqual(['sw_a', 'sw_b', 'sw_c', 'sw_d']);
    expect(resolveSwitchChain(switches, 'missing')).toEqual([]);
  });
});
