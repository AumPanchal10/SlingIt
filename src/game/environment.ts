import type { EnvironmentZoneDef, PressureSwitchDef } from './types';

export const ICE_SURFACE_FRICTION = 0.06;
export const STANDARD_PLATFORM_FRICTION = 0.9;
export const BRIDGE_PLATFORM_FRICTION = 0.8;
export const ROTATING_PLATFORM_FRICTION = 0.65;
export const DEFAULT_BRIDGE_MAX_HITS = 2;

export function isPointInZone(x: number, y: number, zone: EnvironmentZoneDef): boolean {
  const halfW = zone.w * 0.5;
  const halfH = zone.h * 0.5;
  return (
    x >= zone.x - halfW &&
    x <= zone.x + halfW &&
    y >= zone.y - halfH &&
    y <= zone.y + halfH
  );
}

export interface ZoneForceResult {
  /** Additive Matter.js force X (already scaled by body mass). */
  fx: number;
  /** Additive Matter.js force Y (already scaled by body mass). */
  fy: number;
  /** True when the body lies inside at least one active zone. */
  inZone: boolean;
  /** True when inside a wind tunnel. */
  inWindTunnel: boolean;
  /** True when inside a gravity zone. */
  inGravityZone: boolean;
}

/**
 * Pure deterministic calculation of combined Matter.js forces from wind tunnels
 * and localized gravity zones at world position `(x, y)`.
 *
 * Gravity zone `gravityScale`:
 * - `< 1` (e.g. `0.2` or `-0.35`) reduces or reverses gravity inside the zone.
 * - `> 1` (e.g. `1.85`) amplifies downward pull inside the zone.
 */
export function computeZoneForces(
  x: number,
  y: number,
  mass: number,
  zones: readonly EnvironmentZoneDef[] | undefined,
  baseGravityScale = 0.001,
): ZoneForceResult {
  if (!zones || zones.length === 0 || mass <= 0) {
    return { fx: 0, fy: 0, inZone: false, inWindTunnel: false, inGravityZone: false };
  }
  let fx = 0;
  let fy = 0;
  let inWindTunnel = false;
  let inGravityZone = false;

  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    if (!isPointInZone(x, y, zone)) continue;
    if (zone.kind === 'wind_tunnel') {
      inWindTunnel = true;
      fx += (zone.forceX ?? 0) * mass;
      fy += (zone.forceY ?? 0) * mass;
    } else if (zone.kind === 'gravity_zone') {
      inGravityZone = true;
      const targetScale = zone.gravityScale ?? 0.35;
      // Offset Matter.js world gravity (`1.0 * baseGravityScale * mass`) toward `targetScale`.
      fy += (targetScale - 1) * baseGravityScale * mass;
    }
  }

  return {
    fx,
    fy,
    inZone: inWindTunnel || inGravityZone,
    inWindTunnel,
    inGravityZone,
  };
}

/**
 * Advances a rotating beam platform's angle deterministically and wraps into [-PI, PI].
 */
export function advanceRotatingAngle(
  angle: number,
  angularSpeed: number,
  dtSec: number,
): number {
  const next = angle + angularSpeed * dtSec;
  const twoPi = Math.PI * 2;
  const wrapped = ((next + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
  return wrapped;
}

/**
 * Returns true when a collapsing bridge has absorbed enough heavy hits to give way.
 */
export function shouldBridgeCollapse(
  hitsTaken: number,
  maxHits: number = DEFAULT_BRIDGE_MAX_HITS,
): boolean {
  return hitsTaken >= Math.max(1, maxHits);
}

/**
 * Circular body vs pressure switch pad hit check (with generous vertical pad clearance).
 */
export function isSwitchTriggeredByBody(
  sw: Pick<PressureSwitchDef, 'x' | 'y' | 'w' | 'h'>,
  bodyX: number,
  bodyY: number,
  bodyRadius: number,
): boolean {
  const halfW = sw.w * 0.5 + bodyRadius;
  const halfH = sw.h * 0.5 + bodyRadius + 6;
  return Math.abs(bodyX - sw.x) <= halfW && Math.abs(bodyY - sw.y) <= halfH;
}

/**
 * Resolves a switch activation into an ordered, cycle-safe cascade list of switches
 * to fire (BFS order). Guarantees each switch ID is visited at most once.
 */
export function resolveSwitchChain(
  switches: readonly PressureSwitchDef[],
  startSwitchId: string,
): PressureSwitchDef[] {
  const byId = new Map<string, PressureSwitchDef>();
  for (let i = 0; i < switches.length; i++) {
    byId.set(switches[i].id, switches[i]);
  }
  const start = byId.get(startSwitchId);
  if (!start) return [];

  const visited = new Set<string>([start.id]);
  const queue: PressureSwitchDef[] = [start];
  const result: PressureSwitchDef[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    result.push(current);

    if (current.action === 'chain' && current.chainIds) {
      for (const nextId of current.chainIds) {
        if (visited.has(nextId)) continue;
        const nextSw = byId.get(nextId);
        if (nextSw) {
          visited.add(nextId);
          queue.push(nextSw);
        }
      }
    }
  }

  return result;
}
