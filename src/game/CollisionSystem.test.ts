import Matter from 'matter-js';
import { describe, expect, it, vi } from 'vitest';
import {
  CollisionSystem,
  type BlockEntity,
  type CollisionContext,
  type PigEntity,
} from './CollisionSystem';

function makeContext(world: Matter.World) {
  const ctx: CollisionContext = {
    world,
    blocks: [],
    pigs: [],
    bodyToBlock: new Map(),
    bodyToPig: new Map(),
    activeBird: null,
    countAlivePigs: () => ctx.pigs.filter((p) => !p.destroyed).length,
    addShake: vi.fn(),
    triggerSlowMo: vi.fn(),
    spawnBurst: vi.fn(),
    spawnRing: vi.fn(),
    addPopupScore: vi.fn(),
  };
  return ctx;
}

describe('CollisionSystem', () => {
  it('filters slow contacts and processes fast queued collisions after update', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const blkBody = Matter.Bodies.rectangle(100, 100, 40, 40);
    const groundBody = Matter.Bodies.rectangle(100, 140, 200, 20, { isStatic: true });
    Matter.Composite.add(engine.world, [blkBody, groundBody]);

    const block: BlockEntity = {
      id: 1,
      material: 'wood',
      body: blkBody,
      w: 40,
      h: 40,
      hp: 20,
      maxHp: 20,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(block);
    ctx.bodyToBlock.set(blkBody.id, block);

    // Slow contact below threshold should be ignored
    Matter.Body.setVelocity(blkBody, { x: 0.5, y: 0 });
    collisions.enqueuePairs([{ bodyA: blkBody, bodyB: groundBody } as Matter.Pair]);
    collisions.flush(ctx);
    expect(block.hp).toBe(20);

    // Fast contact should damage the block and advance damageStage
    Matter.Body.setVelocity(blkBody, { x: 8, y: 0 });
    collisions.enqueuePairs([{ bodyA: blkBody, bodyB: groundBody } as Matter.Pair]);
    collisions.flush(ctx);
    expect(block.hp).toBeLessThan(20);
    expect(block.damageStage).toBeGreaterThanOrEqual(1);

    Matter.Engine.clear(engine);
  });

  it('destroys a pig on lethal damage, awards score, and triggers slow motion when last pig falls', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const pigBody = Matter.Bodies.circle(200, 200, 21);
    Matter.Composite.add(engine.world, pigBody);

    const pig: PigEntity = {
      id: 2,
      type: 'scout',
      body: pigBody,
      hp: 20,
      maxHp: 20,
      flashTimer: 0,
      destroyed: false,
      blinkTimer: 1,
      blinkDuration: 0,
    };
    ctx.pigs.push(pig);
    ctx.bodyToPig.set(pigBody.id, pig);

    collisions.damagePig(pig, 30, ctx);

    expect(pig.destroyed).toBe(true);
    expect(ctx.bodyToPig.size).toBe(0);
    expect(ctx.addPopupScore).toHaveBeenCalledWith(3000, 200, 200, '+3000', '#86efac', 1.08);
    expect(ctx.triggerSlowMo).toHaveBeenCalledWith(1.5, true);

    Matter.Engine.clear(engine);
  });

  it('spawns a wide ground dust ring when Terence slams into the ground', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const terenceBody = Matter.Bodies.circle(500, 590, 31);
    const groundBody = Matter.Bodies.rectangle(500, 680, 1000, 120, {
      isStatic: true,
      label: 'ground',
    });
    Matter.Composite.add(engine.world, [terenceBody, groundBody]);

    ctx.activeBird = {
      type: 'terence',
      body: terenceBody,
      abilityUsed: true,
      visible: true,
      autoBoomTimer: -1,
      slamActive: true,
      slamLanded: false,
    };

    collisions.processCollision(terenceBody, groundBody, 14, ctx);

    expect(ctx.activeBird.slamLanded).toBe(true);
    expect(ctx.activeBird.slamActive).toBe(false);
    expect(ctx.spawnRing).toHaveBeenCalledWith(
      500,
      612,
      18,
      168,
      0.92,
      '#e2e8f0',
      expect.objectContaining({ scaleY: 0.34 }),
    );
    expect(ctx.spawnBurst).toHaveBeenCalledWith(500, 608, '#d6d3d1', 16, 'dust', 6.5);

    Matter.Engine.clear(engine);
  });

  it('applies bonus glass damage for The Blues and detonates Matilda eggs on impact', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const glassBody = Matter.Bodies.rectangle(300, 300, 20, 80);
    const bluesBody = Matter.Bodies.circle(275, 300, 16);
    Matter.Composite.add(engine.world, [glassBody, bluesBody]);

    const glassBlock: BlockEntity = {
      id: 9,
      material: 'glass',
      body: glassBody,
      w: 20,
      h: 80,
      hp: 40,
      maxHp: 40,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(glassBlock);
    ctx.bodyToBlock.set(glassBody.id, glassBlock);
    ctx.activeBird = {
      type: 'blues',
      body: bluesBody,
      abilityUsed: true,
      visible: true,
      autoBoomTimer: -1,
    };

    collisions.processCollision(bluesBody, glassBody, 6, ctx);
    expect(glassBlock.destroyed).toBe(true);

    const eggBody = Matter.Bodies.circle(400, 500, 14);
    const groundBody = Matter.Bodies.rectangle(400, 680, 1000, 120, {
      isStatic: true,
      label: 'ground',
    });
    Matter.Composite.add(engine.world, [eggBody, groundBody]);
    const egg: NonNullable<CollisionContext['extraBirds']>[number] = {
      type: 'matilda',
      body: eggBody,
      abilityUsed: true,
      visible: true,
      autoBoomTimer: -1,
      isEgg: true,
    };
    ctx.extraBirds = [egg];

    collisions.processCollision(eggBody, groundBody, 10, ctx);
    expect(egg.visible).toBe(false);
    expect(ctx.addPopupScore).toHaveBeenCalledWith(250, 400, 500, 'EGG BOOM!', '#fef3c7', 1.24);

    Matter.Engine.clear(engine);
  });

  it('wakes sleeping upper blocks so they fall under gravity when their support is destroyed', () => {
    const engine = Matter.Engine.create({ enableSleeping: true });
    engine.gravity.y = 1;
    engine.gravity.scale = 0.001;
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const groundBody = Matter.Bodies.rectangle(500, 680, 1200, 120, {
      isStatic: true,
      label: 'ground',
    });
    const lowerBody = Matter.Bodies.rectangle(500, 580, 80, 80);
    const upperBody = Matter.Bodies.rectangle(500, 500, 80, 80);
    Matter.Sleeping.set(lowerBody, true);
    Matter.Sleeping.set(upperBody, true);
    Matter.Composite.add(engine.world, [groundBody, lowerBody, upperBody]);

    const lowerBlock: BlockEntity = {
      id: 10,
      material: 'wood',
      body: lowerBody,
      w: 80,
      h: 80,
      hp: 20,
      maxHp: 20,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    const upperBlock: BlockEntity = {
      id: 11,
      material: 'stone',
      body: upperBody,
      w: 80,
      h: 80,
      hp: 40,
      maxHp: 40,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(lowerBlock, upperBlock);
    ctx.bodyToBlock.set(lowerBody.id, lowerBlock);
    ctx.bodyToBlock.set(upperBody.id, upperBlock);

    const initialY = upperBody.position.y;
    collisions.destroyBlock(lowerBlock, true, ctx);

    expect(upperBody.isSleeping).toBe(false);

    for (let i = 0; i < 30; i++) {
      Matter.Engine.update(engine, 1000 / 60);
    }

    expect(upperBody.position.y).toBeGreaterThan(initialY + 20);

    Matter.Engine.clear(engine);
  });
});
