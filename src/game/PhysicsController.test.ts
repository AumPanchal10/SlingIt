import { describe, expect, it, vi } from 'vitest';
import type { BlockEntity, PigEntity } from './CollisionSystem';
import { PhysicsController } from './PhysicsController';
import { WORLD_2D } from './types';

describe('PhysicsController', () => {
  it('initializes Matter.js world with configured gravity and ground slab', () => {
    const physics = new PhysicsController();

    expect(physics.getGravity()).toEqual({
      x: 0,
      y: 1.0,
      scale: WORLD_2D.GRAVITY_SCALE,
    });
    expect(physics.groundBody.isStatic).toBe(true);
    expect(physics.groundBody.label).toBe('ground');
    expect(physics.getDynamicBodyCount()).toBe(0);

    physics.setGravity(0.15, 0.8, 0.002);
    expect(physics.getGravity()).toEqual({ x: 0.15, y: 0.8, scale: 0.002 });

    physics.dispose();
  });

  it('creates and removes bodies, applies wind, and steps simulation', () => {
    const onCollisionStart = vi.fn();
    const physics = new PhysicsController({ onCollisionStart });

    const blockBody = physics.createBlockBody(900, 400, 60, 20, 'wood', 0);
    const pigBody = physics.createPigBody(960, 380, 'scout');
    const birdBody = physics.createBirdBody(250, 480, 12, -8, 'red');
    const eggBody = physics.createEggBody(300, 300, 0, 5);
    const platBody = physics.createPlatformBody({
      x: 800,
      topY: 420,
      w: 140,
      h: 24,
      kind: 'suspended',
    });
    const obsBody = physics.createObstacleBody({ x: 600, y: 360, kind: 'bumper', r: 24 });

    expect(physics.getDynamicBodyCount()).toBe(6);
    expect(blockBody.isSleeping).toBe(true);
    expect(pigBody.isSleeping).toBe(true);
    expect(birdBody.label).toBe('bird:red');
    expect(eggBody.label).toBe('bird:egg');
    expect(platBody.isStatic).toBe(true);
    expect(obsBody.label).toBe('obstacle:bumper');

    const startX = birdBody.position.x;
    physics.applyWindForce(birdBody, 0.002);
    physics.step();
    expect(birdBody.position.x).toBeGreaterThan(startX);

    physics.releaseSuspendedBody(platBody);
    expect(platBody.isStatic).toBe(false);

    physics.removeBody(eggBody);
    expect(physics.getDynamicBodyCount()).toBe(5);

    physics.dispose();
    // Subsequent steps after dispose are safe no-ops
    expect(() => physics.step()).not.toThrow();
  });

  it('applies radial push and damage callbacks to nearby blocks and pigs', () => {
    const physics = new PhysicsController();
    const blkBody = physics.createBlockBody(520, 400, 40, 40, 'wood', 0);
    const farBody = physics.createBlockBody(1200, 400, 40, 40, 'stone', 0);
    const pigBody = physics.createPigBody(540, 400, 'scout');

    const blocks: BlockEntity[] = [
      {
        id: 1,
        material: 'wood',
        shape: 'rect',
        body: blkBody,
        w: 40,
        h: 40,
        hp: 20,
        maxHp: 20,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      },
      {
        id: 2,
        material: 'stone',
        shape: 'rect',
        body: farBody,
        w: 40,
        h: 40,
        hp: 40,
        maxHp: 40,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      },
    ];
    const pigs: PigEntity[] = [
      {
        id: 3,
        type: 'scout',
        body: pigBody,
        hp: 15,
        maxHp: 15,
        flashTimer: 0,
        destroyed: false,
        blinkTimer: 2,
        blinkDuration: 0,
      },
    ];

    const onDamageBlock = vi.fn();
    const onDamagePig = vi.fn();
    physics.applyRadialPush(500, 400, 140, 0.2, 0.1, blocks, pigs, 10, true, onDamageBlock, onDamagePig);

    expect(blkBody.isSleeping).toBe(false);
    expect(farBody.isSleeping).toBe(true);
    expect(pigBody.isSleeping).toBe(false);
    expect(pigBody.velocity.y).toBeLessThan(0);
    expect(onDamageBlock).toHaveBeenCalledTimes(1);
    expect(onDamagePig).toHaveBeenCalledTimes(1);

    physics.dispose();
  });

  it('applies per-material density, friction, restitution, and air drag to block bodies', () => {
    const physics = new PhysicsController();

    const glass = physics.createBlockBody(400, 400, 40, 40, 'glass', 0);
    const wood = physics.createBlockBody(500, 400, 40, 40, 'wood', 0);
    const stone = physics.createBlockBody(600, 400, 40, 40, 'stone', 0);
    const tnt = physics.createBlockBody(700, 400, 40, 40, 'tnt', 0);
    const barrel = physics.createBlockBody(800, 400, 40, 40, 'barrel', 0);

    expect(stone.density).toBeGreaterThan(wood.density);
    expect(wood.density).toBeGreaterThan(glass.density);
    expect(stone.mass).toBeGreaterThan(wood.mass);
    expect(wood.mass).toBeGreaterThan(glass.mass);

    expect(stone.friction).toBeGreaterThan(wood.friction);
    expect(wood.friction).toBeGreaterThan(glass.friction);
    expect(glass.restitution).toBeGreaterThan(wood.restitution);
    expect(wood.restitution).toBeGreaterThan(stone.restitution);

    expect(barrel.friction).toBeLessThan(tnt.friction);
    expect(barrel.restitution).toBeGreaterThan(tnt.restitution);

    physics.dispose();
  });
});
