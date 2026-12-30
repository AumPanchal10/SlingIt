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

  it('tracks collapse combos with escalating score multipliers and emits glass_shard debris', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const makeGlass = (id: number, x: number): BlockEntity => {
      const body = Matter.Bodies.rectangle(x, 400, 30, 30);
      Matter.Composite.add(engine.world, body);
      const blk: BlockEntity = {
        id,
        material: 'glass',
        body,
        w: 30,
        h: 30,
        hp: 10,
        maxHp: 10,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      };
      ctx.blocks.push(blk);
      ctx.bodyToBlock.set(body.id, blk);
      return blk;
    };

    const g1 = makeGlass(1, 300);
    const g2 = makeGlass(2, 340);
    const g3 = makeGlass(3, 380);
    const g4 = makeGlass(4, 420);

    collisions.destroyBlock(g1, true, ctx);
    collisions.destroyBlock(g2, true, ctx);
    collisions.destroyBlock(g3, true, ctx);
    collisions.destroyBlock(g4, true, ctx);

    expect(collisions.getComboCount()).toBe(4);
    expect(ctx.spawnBurst).toHaveBeenCalledWith(300, 400, '#7dd3fc', 8, 'glass_shard', 6.4);
    // 1st glass = 250 (1x), 4th glass = 500 (2x) with COLLAPSE ×4! popup
    expect(ctx.addPopupScore).toHaveBeenCalledWith(500, 420, 400, 'COLLAPSE ×4! +500', '#fb923c', 1.18);

    collisions.tickCombo(2.0);
    expect(collisions.getComboCount()).toBe(0);

    Matter.Engine.clear(engine);
  });

  it('triggers TNT chain reactions safely with soot plumes and radial blast streaks', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    ctx.spawnStreak = vi.fn();
    ctx.addHitStop = vi.fn();
    const collisions = new CollisionSystem();

    const makeTnt = (id: number, x: number): BlockEntity => {
      const body = Matter.Bodies.rectangle(x, 500, 42, 42);
      Matter.Composite.add(engine.world, body);
      const blk: BlockEntity = {
        id,
        material: 'tnt',
        body,
        w: 42,
        h: 42,
        hp: 7,
        maxHp: 7,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      };
      ctx.blocks.push(blk);
      ctx.bodyToBlock.set(body.id, blk);
      return blk;
    };

    const t1 = makeTnt(1, 500);
    const t2 = makeTnt(2, 560);

    collisions.destroyBlock(t1, true, ctx);

    expect(t1.destroyed).toBe(true);
    expect(t2.destroyed).toBe(true);
    expect(ctx.addHitStop).toHaveBeenCalled();
    expect(ctx.spawnStreak).toHaveBeenCalled();
    expect(ctx.spawnBurst).toHaveBeenCalledWith(500, 500, '#1e293b', 9, 'dust', 4.8);

    Matter.Engine.clear(engine);
  });

  it('detonates explosive barrels with wider radius and dispatches onBlast and onObstacleHit hooks', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    ctx.onBlast = vi.fn();
    ctx.onObstacleHit = vi.fn();
    const collisions = new CollisionSystem();

    const barrelBody = Matter.Bodies.rectangle(600, 500, 38, 46);
    Matter.Composite.add(engine.world, barrelBody);
    const barrel: BlockEntity = {
      id: 42,
      material: 'barrel',
      body: barrelBody,
      w: 38,
      h: 46,
      hp: 6,
      maxHp: 6,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(barrel);
    ctx.bodyToBlock.set(barrelBody.id, barrel);

    collisions.destroyBlock(barrel, true, ctx);
    expect(barrel.destroyed).toBe(true);
    expect(ctx.onBlast).toHaveBeenCalledWith(600, 500, 215, true);
    expect(ctx.addPopupScore).toHaveBeenCalledWith(1800, 600, 500, 'BARREL BOOM! +1800', '#f97316', 1.32);

    const birdBody = Matter.Bodies.circle(400, 400, 20);
    const bumperBody = Matter.Bodies.circle(420, 400, 24, { isStatic: true, label: 'obstacle:bumper' });
    ctx.activeBird = {
      type: 'red',
      body: birdBody,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };
    collisions.processCollision(birdBody, bumperBody, 8, ctx);
    expect(ctx.onObstacleHit).toHaveBeenCalledWith(bumperBody, 'bumper', ctx.activeBird);

    Matter.Engine.clear(engine);
  });

  it('tracks rolling physics collision flush profiling metrics and supports reset', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const bodyA = Matter.Bodies.rectangle(100, 100, 40, 40);
    const bodyB = Matter.Bodies.rectangle(100, 140, 200, 20, { isStatic: true });
    Matter.Body.setVelocity(bodyA, { x: 10, y: 0 });
    collisions.enqueuePairs([{ bodyA, bodyB } as Matter.Pair]);
    collisions.flush(ctx);

    const prof = collisions.getProfileSnapshot();
    expect(prof.flushCount).toBe(1);
    expect(prof.totalProcessed).toBe(1);
    expect(prof.lastBatchCount).toBe(1);
    expect(prof.lastFlushMs).toBeGreaterThanOrEqual(0);
    expect(prof.maxFlushMs).toBeGreaterThanOrEqual(prof.avgFlushMs);

    collisions.resetProfile();
    expect(collisions.getProfileSnapshot().flushCount).toBe(0);
    Matter.Engine.clear(engine);
  });

  it('staggers TNT-to-barrel chain reactions with fuse timers and awards CHAIN bonus', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    ctx.deferChainReactions = true;
    const collisions = new CollisionSystem();

    const tntBody = Matter.Bodies.rectangle(500, 500, 42, 42);
    const barrelBody = Matter.Bodies.rectangle(590, 500, 38, 46);
    const beamBody = Matter.Bodies.rectangle(420, 480, 120, 18);
    Matter.Composite.add(engine.world, [tntBody, barrelBody, beamBody]);

    const tnt: BlockEntity = {
      id: 1,
      material: 'tnt',
      body: tntBody,
      w: 42,
      h: 42,
      hp: 7,
      maxHp: 7,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    const barrel: BlockEntity = {
      id: 2,
      material: 'barrel',
      body: barrelBody,
      w: 38,
      h: 46,
      hp: 6,
      maxHp: 6,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    const beam: BlockEntity = {
      id: 3,
      material: 'wood',
      body: beamBody,
      w: 120,
      h: 18,
      hp: 90,
      maxHp: 90,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(tnt, barrel, beam);
    ctx.bodyToBlock.set(tntBody.id, tnt);
    ctx.bodyToBlock.set(barrelBody.id, barrel);
    ctx.bodyToBlock.set(beamBody.id, beam);

    collisions.destroyBlock(tnt, true, ctx);

    // TNT explodes immediately, barrel enters primed fuse state, beam picks up spin torque
    expect(tnt.destroyed).toBe(true);
    expect(barrel.destroyed).toBe(false);
    expect(barrel.fuseTimer).toBeGreaterThan(0);
    expect(Math.abs(beamBody.angularVelocity)).toBeGreaterThan(0.05);

    // Advancing fuse timer detonates the barrel with CHAIN ×2 bonus
    collisions.tickBlockFuses(0.5, ctx);
    expect(barrel.destroyed).toBe(true);
    expect(collisions.getChainCount()).toBe(2);
    expect(ctx.addPopupScore).toHaveBeenCalledWith(
      2200,
      barrelBody.position.x,
      barrelBody.position.y,
      'CHAIN ×2 BARREL BOOM! +2200',
      '#f97316',
      1.38,
    );

    Matter.Engine.clear(engine);
  });

  it('applies heavy stone crushing bonus against wood beams and pigs', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const makeBlock = (id: number, material: BlockEntity['material'], x: number, y: number, hp: number) => {
      const body = Matter.Bodies.rectangle(x, y, 40, 40);
      Matter.Composite.add(engine.world, body);
      const blk: BlockEntity = {
        id,
        material,
        body,
        w: 40,
        h: 40,
        hp,
        maxHp: hp,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      };
      ctx.blocks.push(blk);
      ctx.bodyToBlock.set(body.id, blk);
      return blk;
    };

    const woodFromWood = makeBlock(1, 'wood', 100, 140, 40);
    const strikerWood = makeBlock(2, 'wood', 100, 100, 40);
    const woodFromStone = makeBlock(3, 'wood', 300, 140, 40);
    const strikerStone = makeBlock(4, 'stone', 300, 100, 40);
    Matter.Body.setVelocity(strikerWood.body, { x: 0, y: 5 });
    Matter.Body.setVelocity(strikerStone.body, { x: 0, y: 5 });

    collisions.processCollision(strikerWood.body, woodFromWood.body, 5, ctx);
    collisions.processCollision(strikerStone.body, woodFromStone.body, 5, ctx);

    expect(woodFromStone.hp).toBeLessThan(woodFromWood.hp);

    Matter.Engine.clear(engine);
  });

  it('deduplicates repeated body pairs within the same physics tick keeping the strongest impact', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const blkBody = Matter.Bodies.rectangle(200, 200, 40, 40);
    const groundBody = Matter.Bodies.rectangle(200, 240, 200, 20, { isStatic: true });
    Matter.Composite.add(engine.world, [blkBody, groundBody]);

    const block: BlockEntity = {
      id: 1,
      material: 'wood',
      body: blkBody,
      w: 40,
      h: 40,
      hp: 80,
      maxHp: 80,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(block);
    ctx.bodyToBlock.set(blkBody.id, block);

    // Enqueue the same pair twice in reverse order — should only process once
    Matter.Body.setVelocity(blkBody, { x: 0, y: 4 });
    collisions.enqueuePairs([{ bodyA: blkBody, bodyB: groundBody } as Matter.Pair]);
    Matter.Body.setVelocity(blkBody, { x: 0, y: 9 });
    collisions.enqueuePairs([{ bodyA: groundBody, bodyB: blkBody } as Matter.Pair]);

    collisions.flush(ctx);
    const prof = collisions.getProfileSnapshot();
    expect(prof.lastBatchCount).toBe(1);
    expect(prof.lastDedupedCount).toBe(1);
    // Damage should reflect the higher 9-speed head-on impact (9 * 1.7 = 15.3)
    expect(block.hp).toBeLessThan(66);

    Matter.Engine.clear(engine);
  });

  it('gates minor stone bumps below breakThreshold and reduces glancing scrape damage', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const makeBlock = (id: number, material: BlockEntity['material'], x: number, hp: number) => {
      const body = Matter.Bodies.rectangle(x, 200, 40, 40);
      Matter.Composite.add(engine.world, body);
      const blk: BlockEntity = {
        id,
        material,
        body,
        w: 40,
        h: 40,
        hp,
        maxHp: hp,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      };
      ctx.blocks.push(blk);
      ctx.bodyToBlock.set(body.id, blk);
      return blk;
    };

    const stone = makeBlock(1, 'stone', 100, 46);
    const wall = Matter.Bodies.rectangle(140, 200, 20, 100, { isStatic: true });
    collisions.processCollision(stone.body, wall, 2.0, ctx, 1, 0);
    expect(stone.hp).toBe(46);

    const woodHeadOn = makeBlock(2, 'wood', 300, 40);
    const woodGlancing = makeBlock(3, 'wood', 500, 40);
    const strikerA = Matter.Bodies.circle(260, 200, 20);
    const strikerB = Matter.Bodies.circle(460, 200, 20);
    Matter.Body.setVelocity(strikerA, { x: 6, y: 0 });
    Matter.Body.setVelocity(strikerB, { x: 6, y: 0 });

    // Head-on normal (1, 0) vs glancing normal (0, 1)
    collisions.processCollision(strikerA, woodHeadOn.body, 6, ctx, 1, 0);
    collisions.processCollision(strikerB, woodGlancing.body, 6, ctx, 0, 1);

    expect(woodHeadOn.hp).toBeLessThan(woodGlancing.hp);

    Matter.Engine.clear(engine);
  });

  it('emits extra progressive debris when crossing damage stages and triggers onImpactFlash on blasts', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    ctx.onImpactFlash = vi.fn();
    const collisions = new CollisionSystem();

    const blkBody = Matter.Bodies.rectangle(300, 300, 40, 40);
    Matter.Composite.add(engine.world, blkBody);
    const wood: BlockEntity = {
      id: 1,
      material: 'wood',
      body: blkBody,
      w: 40,
      h: 40,
      hp: 30,
      maxHp: 30,
      damageStage: 0,
      flashTimer: 0,
      destroyed: false,
    };
    ctx.blocks.push(wood);
    ctx.bodyToBlock.set(blkBody.id, wood);

    collisions.damageBlock(wood, 12, ctx, 300, 300, 1, 0);
    expect(wood.damageStage).toBe(1);
    expect(ctx.spawnBurst).toHaveBeenCalledWith(
      300,
      300,
      '#dfa05c',
      6,
      'splinter',
      4.4,
      expect.objectContaining({ vx: 1.4 }),
    );

    collisions.triggerExplosion(400, 400, 185, 0.26, true, ctx, false);
    expect(ctx.onImpactFlash).toHaveBeenCalledWith(0.36, '#fef9c3');

    Matter.Engine.clear(engine);
  });

  it('terminates large explosive chains cleanly, clamps blast velocities, and respects target cap', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    ctx.onBlast = vi.fn();
    const collisions = new CollisionSystem();

    // Create 14 tightly packed TNT crates (exceeds MAX_CHAIN_DETONATIONS = 8)
    for (let i = 0; i < 14; i++) {
      const body = Matter.Bodies.rectangle(500 + i * 10, 400, 36, 36);
      Matter.Composite.add(engine.world, body);
      const tnt: BlockEntity = {
        id: i + 1,
        material: 'tnt',
        body,
        w: 36,
        h: 36,
        hp: 7,
        maxHp: 7,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      };
      ctx.blocks.push(tnt);
      ctx.bodyToBlock.set(body.id, tnt);
    }

    // Also place 32 surrounding wood blocks (exceeds MAX_TARGETS_PER_BLAST = 28)
    for (let i = 0; i < 32; i++) {
      const angle = (i * Math.PI * 2) / 32;
      const body = Matter.Bodies.rectangle(560 + Math.cos(angle) * 90, 400 + Math.sin(angle) * 90, 20, 20);
      Matter.Composite.add(engine.world, body);
      const blk: BlockEntity = {
        id: 100 + i,
        material: 'wood',
        body,
        w: 20,
        h: 20,
        hp: 500,
        maxHp: 500,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      };
      ctx.blocks.push(blk);
      ctx.bodyToBlock.set(body.id, blk);
    }

    expect(() => collisions.destroyBlock(ctx.blocks[0], true, ctx)).not.toThrow();
    expect((ctx.onBlast as ReturnType<typeof vi.fn>).mock.calls.length).toBeLessThanOrEqual(8);

    // Every remaining dynamic body velocity must stay bounded (no tunneling explosion spikes)
    for (const blk of ctx.blocks) {
      if (!blk.destroyed) {
        expect(Math.hypot(blk.body.velocity.x, blk.body.velocity.y)).toBeLessThanOrEqual(22.1);
      }
    }

    Matter.Engine.clear(engine);
  });

  it('flushes 60 simultaneous collisions quickly without leaking queue entries', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const pairs: Matter.Pair[] = [];
    for (let i = 0; i < 60; i++) {
      const a = Matter.Bodies.rectangle(100 + i * 15, 300, 30, 30);
      const b = Matter.Bodies.rectangle(100 + i * 15, 340, 30, 30);
      Matter.Body.setVelocity(a, { x: 0, y: 5 + (i % 6) });
      Matter.Composite.add(engine.world, [a, b]);
      const blk: BlockEntity = {
        id: i + 1,
        material: i % 3 === 0 ? 'stone' : i % 3 === 1 ? 'wood' : 'glass',
        body: a,
        w: 30,
        h: 30,
        hp: 40,
        maxHp: 40,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      };
      ctx.blocks.push(blk);
      ctx.bodyToBlock.set(a.id, blk);
      pairs.push({ bodyA: a, bodyB: b } as Matter.Pair);
    }

    collisions.enqueuePairs(pairs);
    collisions.flush(ctx);

    const prof = collisions.getProfileSnapshot();
    expect(prof.lastBatchCount).toBe(60);
    expect(prof.lastDedupedCount).toBe(0);
    expect(prof.lastFlushMs).toBeLessThan(200);

    Matter.Engine.clear(engine);
  });

  it('damages strictly the 28 closest blocks out of 32 during a single controlled explosion', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const collisions = new CollisionSystem();

    const originX = 500;
    const originY = 400;
    const blocks: BlockEntity[] = [];

    // Place 32 non-explosive wood blocks at strictly increasing distances inside radius 185
    for (let i = 0; i < 32; i++) {
      const dist = 20 + i * 4.5; // range 20..159.5 (< 185)
      const angle = i * 0.7;
      const body = Matter.Bodies.rectangle(
        originX + Math.cos(angle) * dist,
        originY + Math.sin(angle) * dist,
        18,
        18,
      );
      Matter.Composite.add(engine.world, body);
      const blk: BlockEntity = {
        id: i + 1,
        material: 'wood',
        body,
        w: 18,
        h: 18,
        hp: 500,
        maxHp: 500,
        damageStage: 0,
        flashTimer: 0,
        destroyed: false,
      };
      blocks.push(blk);
      ctx.blocks.push(blk);
      ctx.bodyToBlock.set(body.id, blk);
    }

    collisions.triggerExplosion(originX, originY, 185, 0.26, true, ctx, false);

    const damaged = blocks.filter((b) => b.hp < b.maxHp);
    const untouched = blocks.filter((b) => b.hp === b.maxHp);
    expect(damaged).toHaveLength(28);
    expect(untouched).toHaveLength(4);
    // The 4 untouched blocks must be the 4 farthest from the blast origin (indices 28..31)
    expect(untouched.map((b) => b.id)).toEqual([29, 30, 31, 32]);

    Matter.Engine.clear(engine);
  });

  it('resets the chain detonation limit when a new shot starts via resetCombo', () => {
    const engine = Matter.Engine.create();
    const ctx = makeContext(engine.world);
    const onBlast = vi.fn();
    ctx.onBlast = onBlast;
    const collisions = new CollisionSystem();

    const spawnCluster = (startId: number, baseX: number) => {
      const cluster: BlockEntity[] = [];
      for (let i = 0; i < 12; i++) {
        const body = Matter.Bodies.rectangle(baseX + i * 8, 400, 36, 36);
        Matter.Composite.add(engine.world, body);
        const tnt: BlockEntity = {
          id: startId + i,
          material: 'tnt',
          body,
          w: 36,
          h: 36,
          hp: 7,
          maxHp: 7,
          damageStage: 0,
          flashTimer: 0,
          destroyed: false,
        };
        cluster.push(tnt);
        ctx.blocks.push(tnt);
        ctx.bodyToBlock.set(body.id, tnt);
      }
      return cluster;
    };

    // Shot 1 hits the per-wave cap of 8 detonations
    const wave1 = spawnCluster(1, 300);
    collisions.destroyBlock(wave1[0], true, ctx);
    const firstWaveBlasts = onBlast.mock.calls.length;
    expect(firstWaveBlasts).toBe(8);

    // Launching a new shot resets combo & chainDetonationsThisWave
    collisions.resetCombo();

    // Shot 2 gets a fresh budget of 8 detonations
    const wave2 = spawnCluster(100, 1100);
    collisions.destroyBlock(wave2[0], true, ctx);
    expect(onBlast.mock.calls.length - firstWaveBlasts).toBe(8);

    Matter.Engine.clear(engine);
  });
});

