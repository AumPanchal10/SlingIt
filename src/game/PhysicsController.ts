import Matter from 'matter-js';
import type { BlockEntity, PigEntity } from './CollisionSystem';
import {
  BRIDGE_PLATFORM_FRICTION,
  ICE_SURFACE_FRICTION,
  ROTATING_PLATFORM_FRICTION,
  STANDARD_PLATFORM_FRICTION,
} from './environment';
import { MATERIAL_PROPERTIES } from './materials';
import {
  BIRD_META,
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type BlockMaterial,
  type ObstacleDef,
  type PigType,
  type PlatformDef,
} from './types';

export interface PhysicsControllerOptions {
  onCollisionStart?: (pairs: Matter.Pair[]) => void;
}

/**
 * Owns Matter.js engine creation, gravity, ground slab, body lifecycle helpers,
 * wind forces, radial impulse physics, and clean teardown.
 */
export class PhysicsController {
  public readonly engine: Matter.Engine;
  public readonly world: Matter.World;
  public readonly groundBody: Matter.Body;

  private readonly collisionHandler: ((event: Matter.IEventCollision<Matter.Engine>) => void) | null;
  private disposed = false;

  constructor(options: PhysicsControllerOptions = {}) {
    this.engine = Matter.Engine.create({
      enableSleeping: true,
      positionIterations: 8,
      velocityIterations: 6,
    });
    this.world = this.engine.world;
    this.setGravity(0, 1.0, WORLD_2D.GRAVITY_SCALE);

    // Ground slab (top edge aligned exactly at WORLD_2D.GROUND_Y)
    this.groundBody = Matter.Bodies.rectangle(
      WORLD_2D.WIDTH * 0.5,
      WORLD_2D.GROUND_Y + 60,
      WORLD_2D.WIDTH * 3,
      120,
      {
        isStatic: true,
        friction: 0.85,
        restitution: 0.25,
        label: 'ground',
      },
    );
    Matter.Composite.add(this.world, this.groundBody);

    if (options.onCollisionStart) {
      const cb = options.onCollisionStart;
      this.collisionHandler = (event) => {
        cb(event.pairs);
      };
      Matter.Events.on(this.engine, 'collisionStart', this.collisionHandler);
    } else {
      this.collisionHandler = null;
    }
  }

  public setGravity(x: number, y: number, scale: number = this.engine.gravity.scale): void {
    this.engine.gravity.x = x;
    this.engine.gravity.y = y;
    this.engine.gravity.scale = scale;
  }

  public getGravity(): { x: number; y: number; scale: number } {
    return {
      x: this.engine.gravity.x,
      y: this.engine.gravity.y,
      scale: this.engine.gravity.scale,
    };
  }

  public step(stepMs: number = WORLD_2D.STEP_MS): void {
    if (this.disposed) return;
    Matter.Engine.update(this.engine, stepMs);
  }

  public addBody(body: Matter.Body): void {
    Matter.Composite.add(this.world, body);
  }

  public removeBody(body: Matter.Body): void {
    Matter.Composite.remove(this.world, body);
  }

  public getDynamicBodyCount(): number {
    const bodies = Matter.Composite.allBodies(this.world);
    let count = 0;
    for (let i = 0; i < bodies.length; i++) {
      if (bodies[i].id !== this.groundBody.id) count++;
    }
    return count;
  }

  public createPlatformBody(pl: PlatformDef): Matter.Body {
    const friction =
      pl.kind === 'ice'
        ? ICE_SURFACE_FRICTION
        : pl.kind === 'bridge'
          ? BRIDGE_PLATFORM_FRICTION
          : pl.kind === 'rotating'
            ? ROTATING_PLATFORM_FRICTION
            : STANDARD_PLATFORM_FRICTION;
    const restitution =
      pl.kind === 'rotating' ? 0.42 : pl.kind === 'ice' ? 0.22 : 0.16;
    const label =
      pl.kind === 'suspended'
        ? 'platform:suspended'
        : pl.kind === 'ice'
          ? 'platform:ice'
          : pl.kind === 'bridge'
            ? 'platform:bridge'
            : pl.kind === 'rotating'
              ? 'platform:rotating'
              : 'ground';
    const body = Matter.Bodies.rectangle(pl.x, pl.topY + pl.h / 2, pl.w, pl.h, {
      isStatic: true,
      density: 0.005,
      friction,
      restitution,
      angle: pl.initialAngle ?? 0,
      label,
    });
    // Matter.js setStatic() overrides friction/restitution on creation; re-apply explicitly.
    body.friction = friction;
    body.restitution = restitution;
    this.addBody(body);
    return body;
  }

  public createObstacleBody(ob: ObstacleDef): Matter.Body {
    const body =
      ob.kind === 'bumper'
        ? Matter.Bodies.circle(ob.x, ob.y, ob.r ?? 24, {
            isStatic: true,
            restitution: 1.18,
            friction: 0.15,
            label: 'obstacle:bumper',
          })
        : Matter.Bodies.rectangle(ob.x, ob.y, ob.w ?? 24, ob.h ?? 150, {
            isStatic: true,
            restitution: 0.55,
            friction: 0.3,
            label: 'obstacle:iron_pillar',
          });
    this.addBody(body);
    return body;
  }

  public createBlockBody(
    x: number,
    y: number,
    w: number,
    h: number,
    material: BlockMaterial,
    angle: number,
  ): Matter.Body {
    const spec = MATERIAL_PROPERTIES[material];
    const body = Matter.Bodies.rectangle(x, y, w, h, {
      angle,
      density: spec.density,
      friction: spec.friction,
      restitution: spec.restitution,
      frictionAir: spec.frictionAir,
      sleepThreshold: 75,
      label: `block:${material}`,
    });
    Matter.Sleeping.set(body, true);
    this.addBody(body);
    return body;
  }

  public createPigBody(x: number, y: number, type: PigType): Matter.Body {
    const stats = PIG_STATS[type];
    const body = Matter.Bodies.circle(x, y, stats.radius, {
      density: stats.density,
      friction: 0.65,
      restitution: 0.22,
      frictionAir: 0.016,
      sleepThreshold: 75,
      label: `pig:${type}`,
    });
    Matter.Sleeping.set(body, true);
    this.addBody(body);
    return body;
  }

  public createBirdBody(
    x: number,
    y: number,
    vx: number,
    vy: number,
    type: BirdType,
    isExtra = false,
  ): Matter.Body {
    const meta = BIRD_META[type];
    const body = Matter.Bodies.circle(x, y, meta.radius, {
      density: meta.density,
      restitution: 0.42,
      friction: 0.45,
      frictionAir: WORLD_2D.AIR_DRAG,
      label: isExtra ? `bird:${type}:extra` : `bird:${type}`,
    });
    Matter.Body.setVelocity(body, { x: vx, y: vy });
    this.addBody(body);
    return body;
  }

  public createEggBody(x: number, y: number, vx: number, vy: number): Matter.Body {
    const body = Matter.Bodies.circle(x, y, 14, {
      density: 0.0052,
      restitution: 0.2,
      friction: 0.4,
      frictionAir: 0.001,
      label: 'bird:egg',
    });
    Matter.Body.setVelocity(body, { x: vx, y: vy });
    this.addBody(body);
    return body;
  }

  public applyWindForce(body: Matter.Body, windX: number): void {
    if (windX === 0) return;
    Matter.Body.applyForce(body, body.position, {
      x: windX * body.mass * 0.35,
      y: 0,
    });
  }

  public releaseSuspendedBody(body: Matter.Body): void {
    Matter.Body.setStatic(body, false);
    Matter.Sleeping.set(body, false);
    Matter.Body.setVelocity(body, { x: 0, y: 1.5 });
  }

  public moveKinematicBody(body: Matter.Body, x: number, y: number, dx: number, dy: number): void {
    Matter.Body.setPosition(body, { x, y });
    Matter.Body.setVelocity(body, { x: dx, y: dy });
  }

  public carryBody(body: Matter.Body, dx: number, dy: number): void {
    Matter.Sleeping.set(body, false);
    Matter.Body.translate(body, { x: dx, y: dy });
  }

  public setVelocity(body: Matter.Body, vx: number, vy: number): void {
    Matter.Body.setVelocity(body, { x: vx, y: vy });
  }

  public setBodyAngle(body: Matter.Body, angle: number): void {
    Matter.Body.setAngle(body, angle);
  }

  public applyForce(body: Matter.Body, fx: number, fy: number): void {
    if (fx === 0 && fy === 0) return;
    Matter.Sleeping.set(body, false);
    Matter.Body.applyForce(body, body.position, { x: fx, y: fy });
  }

  public applyRadialPush(
    x: number,
    y: number,
    radius: number,
    forceX: number,
    forceY: number,
    blocks: BlockEntity[],
    pigs: PigEntity[],
    damage: number,
    liftMode: boolean,
    onDamageBlock: (blk: BlockEntity, amount: number) => void,
    onDamagePig: (pig: PigEntity, amount: number) => void,
  ): void {
    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
      if (blk.destroyed) continue;
      const dx = blk.body.position.x - x;
      const dy = blk.body.position.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius && dist > 0.001) {
        Matter.Sleeping.set(blk.body, false);
        const falloff = 1 - dist / radius;
        if (liftMode) {
          Matter.Body.setVelocity(blk.body, {
            x: blk.body.velocity.x + (dx / dist) * 3.5 * falloff,
            y: -9.5 * falloff - 2.5,
          });
        } else {
          const f = falloff * forceX * Math.max(0.55, blk.body.mass * 0.22);
          Matter.Body.applyForce(blk.body, blk.body.position, {
            x: (dx / dist) * f,
            y: (dy / dist) * f - forceY * falloff * 0.12,
          });
        }
        if (damage > 0) onDamageBlock(blk, damage * falloff);
      }
    }
    for (let i = 0; i < pigs.length; i++) {
      const pig = pigs[i];
      if (pig.destroyed) continue;
      const dx = pig.body.position.x - x;
      const dy = pig.body.position.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius && dist > 0.001) {
        Matter.Sleeping.set(pig.body, false);
        const falloff = 1 - dist / radius;
        if (liftMode) {
          Matter.Body.setVelocity(pig.body, {
            x: (dx / dist) * 4.5 * falloff,
            y: -10.5 * falloff - 2,
          });
        }
        if (damage > 0) onDamagePig(pig, damage * falloff);
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.collisionHandler) {
      Matter.Events.off(this.engine, 'collisionStart', this.collisionHandler);
    }
    Matter.Engine.clear(this.engine);
  }
}
