import Matter from 'matter-js';
import { soundEngine } from './audio';
import type { ParticleShape } from './ParticleSystem';
import {
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type BlockMaterial,
  type BlockShape,
  type PigType,
} from './types';

export interface BlockEntity {
  id: number;
  material: BlockMaterial;
  shape?: BlockShape;
  body: Matter.Body;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  damageStage: 0 | 1 | 2;
  flashTimer: number;
  destroyed: boolean;
}

export interface PigEntity {
  id: number;
  type: PigType;
  body: Matter.Body;
  hp: number;
  maxHp: number;
  flashTimer: number;
  destroyed: boolean;
  blinkTimer: number;
  blinkDuration: number;
}

export interface ActiveBirdEntity {
  type: BirdType;
  body: Matter.Body;
  abilityUsed: boolean;
  visible: boolean;
  autoBoomTimer: number;
  isEgg?: boolean;
  inflated?: boolean;
  boomerangUsed?: boolean;
  slamActive?: boolean;
  slamLanded?: boolean;
  redFlareDone?: boolean;
  spawnIndex?: number;
}

interface CollisionEventItem {
  a: Matter.Body;
  b: Matter.Body;
  speed: number;
}

export interface CollisionContext {
  world: Matter.World;
  blocks: BlockEntity[];
  pigs: PigEntity[];
  bodyToBlock: Map<number, BlockEntity>;
  bodyToPig: Map<number, PigEntity>;
  activeBird: ActiveBirdEntity | null;
  extraBirds?: ActiveBirdEntity[];
  countAlivePigs: () => number;
  addShake: (amount: number) => void;
  addHitStop?: (duration: number) => void;
  triggerSlowMo: (duration: number, force?: boolean) => void;
  onShotEvent?: (kind: 'pig' | 'block' | 'tnt' | 'ground', label?: string) => void;
  spawnBurst: (
    x: number,
    y: number,
    color: string,
    count: number,
    shape: ParticleShape,
    speed: number,
  ) => void;
  spawnRing: (
    x: number,
    y: number,
    radius: number,
    maxRadius: number,
    alpha: number,
    color: string,
    opts?: { lineWidth?: number; scaleY?: number; fillColor?: string; growSpeed?: number },
  ) => void;
  addPopupScore: (
    points: number,
    wx: number,
    wy: number,
    text: string,
    color: string,
    scale?: number,
  ) => void;
}

const MIN_COLLISION_SPEED = 1.7;
const MIN_COLLISION_SPEED_SQ = MIN_COLLISION_SPEED * MIN_COLLISION_SPEED;

export class CollisionSystem {
  private pendingCollisions: CollisionEventItem[] = [];
  private processingCollisions: CollisionEventItem[] = [];
  private pendingCollisionCount = 0;
  private processingCollisionCount = 0;

  public resetQueue(): void {
    this.pendingCollisionCount = 0;
    this.processingCollisionCount = 0;
  }

  /**
   * Wake every undestroyed block and pig so interconnected structures always respond to gravity.
   */
  public wakeAll(ctx: CollisionContext): void {
    for (let i = 0; i < ctx.blocks.length; i++) {
      const blk = ctx.blocks[i];
      if (!blk.destroyed) Matter.Sleeping.set(blk.body, false);
    }
    for (let i = 0; i < ctx.pigs.length; i++) {
      const pig = ctx.pigs[i];
      if (!pig.destroyed) Matter.Sleeping.set(pig.body, false);
    }
  }

  /**
   * Wake sleeping blocks and pigs sitting above or beside a disturbed support.
   */
  public wakeAbove(x: number, y: number, halfWidth: number, ctx: CollisionContext): void {
    for (let i = 0; i < ctx.blocks.length; i++) {
      const blk = ctx.blocks[i];
      if (blk.destroyed) continue;
      if (blk.body.position.y <= y + 60 && Math.abs(blk.body.position.x - x) <= halfWidth) {
        Matter.Sleeping.set(blk.body, false);
      }
    }
    for (let i = 0; i < ctx.pigs.length; i++) {
      const pig = ctx.pigs[i];
      if (pig.destroyed) continue;
      if (pig.body.position.y <= y + 60 && Math.abs(pig.body.position.x - x) <= halfWidth) {
        Matter.Sleeping.set(pig.body, false);
      }
    }
  }

  public enqueuePairs(pairs: Matter.Pair[]): void {
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      const a = pair.bodyA;
      const b = pair.bodyB;
      const dvx = a.velocity.x - b.velocity.x;
      const dvy = a.velocity.y - b.velocity.y;
      const speedSq = dvx * dvx + dvy * dvy;
      if (speedSq > MIN_COLLISION_SPEED_SQ) {
        const speed = Math.sqrt(speedSq);
        const idx = this.pendingCollisionCount++;
        const slot = this.pendingCollisions[idx];
        if (slot) {
          slot.a = a;
          slot.b = b;
          slot.speed = speed;
        } else {
          this.pendingCollisions.push({ a, b, speed });
        }
      }
    }
  }

  /**
   * Flush queued collisions safely AFTER Matter.Engine.update() using a pooled double buffer.
   */
  public flush(ctx: CollisionContext): void {
    if (this.pendingCollisionCount <= 0) return;
    const tmp = this.pendingCollisions;
    this.pendingCollisions = this.processingCollisions;
    this.processingCollisions = tmp;
    this.processingCollisionCount = this.pendingCollisionCount;
    this.pendingCollisionCount = 0;

    for (let i = 0; i < this.processingCollisionCount; i++) {
      const item = this.processingCollisions[i];
      this.processCollision(item.a, item.b, item.speed, ctx);
    }
    this.processingCollisionCount = 0;
  }

  private findCollidingBird(
    a: Matter.Body,
    b: Matter.Body,
    ctx: CollisionContext,
  ): ActiveBirdEntity | null {
    if (
      ctx.activeBird &&
      ctx.activeBird.visible &&
      (a.id === ctx.activeBird.body.id || b.id === ctx.activeBird.body.id)
    ) {
      return ctx.activeBird;
    }
    if (ctx.extraBirds) {
      for (let i = 0; i < ctx.extraBirds.length; i++) {
        const eb = ctx.extraBirds[i];
        if (eb.visible && (a.id === eb.body.id || b.id === eb.body.id)) {
          return eb;
        }
      }
    }
    return null;
  }

  public processCollision(
    a: Matter.Body,
    b: Matter.Body,
    speed: number,
    ctx: CollisionContext,
  ): void {
    const blkA = ctx.bodyToBlock.get(a.id);
    const blkB = ctx.bodyToBlock.get(b.id);
    const pigA = ctx.bodyToPig.get(a.id);
    const pigB = ctx.bodyToPig.get(b.id);

    const hitBird = this.findCollidingBird(a, b, ctx);
    const isBirdHit = hitBird !== null;

    if (hitBird) {
      const bx = hitBird.body.position.x;
      const by = hitBird.body.position.y;
      const hitGround = a.label === 'ground' || b.label === 'ground';

      // Matilda's egg bomb explodes immediately on first solid impact
      if (hitBird.isEgg) {
        hitBird.visible = false;
        Matter.Composite.remove(ctx.world, hitBird.body);
        ctx.addHitStop?.(0.05);
        this.triggerExplosion(bx, by, 165, 0.25, false, ctx);
        ctx.addPopupScore(250, bx, by, 'EGG BOOM!', '#fef3c7', 1.24);
        return;
      }

      if (hitGround) {
        ctx.onShotEvent?.('ground');
      }

      // Terence Heavy Slam & Silver Loop Dive ground/structure impact -> wide visible dust ring!
      if (hitBird.slamActive && !hitBird.slamLanded && speed > 2.5) {
        hitBird.slamLanded = true;
        hitBird.slamActive = false;
        const ringY = hitGround ? Math.min(WORLD_2D.GROUND_Y - 2, by + 22) : by + 18;
        ctx.spawnRing(bx, ringY, 18, 168, 0.92, '#e2e8f0', {
          lineWidth: 11,
          scaleY: 0.34,
          fillColor: 'rgba(203, 213, 225, 0.25)',
          growSpeed: 9,
        });
        ctx.spawnRing(
          bx,
          ringY,
          10,
          105,
          0.9,
          hitBird.type === 'silver' ? '#7dd3fc' : '#fbbf24',
          {
            lineWidth: 6,
            scaleY: 0.34,
            growSpeed: 13,
          },
        );
        ctx.spawnBurst(bx, ringY - 4, '#d6d3d1', 16, 'dust', 6.5);
        ctx.spawnBurst(bx, ringY - 6, '#94a3b8', 10, 'rect', 5.8);
        ctx.addShake(hitBird.type === 'terence' ? 15 : 12);
        ctx.addHitStop?.(0.045);

        const slamRadius = hitBird.type === 'terence' ? 148 : 132;
        const slamDmg = hitBird.type === 'terence' ? 36 : 30;
        for (const blk of ctx.blocks) {
          if (blk.destroyed) continue;
          const dist = Math.hypot(blk.body.position.x - bx, blk.body.position.y - by);
          if (dist < slamRadius) {
            Matter.Sleeping.set(blk.body, false);
            this.damageBlock(blk, (1 - dist / slamRadius) * slamDmg, ctx);
          }
        }
        for (const pig of ctx.pigs) {
          if (pig.destroyed) continue;
          const dist = Math.hypot(pig.body.position.x - bx, pig.body.position.y - by);
          if (dist < slamRadius - 14) {
            Matter.Sleeping.set(pig.body, false);
            this.damagePig(pig, (1 - dist / (slamRadius - 14)) * 32, ctx);
          }
        }
      }

      // Red signature focused crimson-gold impact flare on first crisp hit
      if (
        hitBird.type === 'red' &&
        !hitBird.redFlareDone &&
        (blkA || blkB || pigA || pigB) &&
        speed > 4.2
      ) {
        hitBird.redFlareDone = true;
        ctx.spawnRing(bx, by, 10, 74, 0.85, '#f87171', { lineWidth: 5, growSpeed: 14 });
        ctx.spawnBurst(bx, by, '#fca5a5', 8, 'shard', 4.6);
        ctx.addHitStop?.(0.024);
      }

      if (speed > 2.2) {
        ctx.addShake(Math.min(10, speed * 0.6));
        if (hitBird.type === 'bomb' && !hitBird.abilityUsed && hitBird.autoBoomTimer < 0) {
          hitBird.autoBoomTimer = 1.15;
        }
      }

      if (pigA || pigB) ctx.onShotEvent?.('pig');
      else if (blkA?.material === 'tnt' || blkB?.material === 'tnt') ctx.onShotEvent?.('tnt');
      else if (blkA || blkB) ctx.onShotEvent?.('block');

      // Wake the entire structure on bird impact so upper tiers never stay frozen in mid-air
      if (blkA || blkB || pigA || pigB) {
        this.wakeAll(ctx);
      }
    } else if (blkA || blkB || pigA || pigB) {
      // Debris collisions also wake everything stacked above the struck pieces
      if (blkA && !blkA.destroyed) {
        this.wakeAbove(blkA.body.position.x, blkA.body.position.y, blkA.w * 0.5 + 160, ctx);
      }
      if (blkB && !blkB.destroyed) {
        this.wakeAbove(blkB.body.position.x, blkB.body.position.y, blkB.w * 0.5 + 160, ctx);
      }
      if (pigA && !pigA.destroyed) {
        this.wakeAbove(pigA.body.position.x, pigA.body.position.y, 160, ctx);
      }
      if (pigB && !pigB.destroyed) {
        this.wakeAbove(pigB.body.position.x, pigB.body.position.y, 160, ctx);
      }
    }

    const baseMult = isBirdHit
      ? hitBird.type === 'terence'
        ? 4.0
        : hitBird.type === 'silver' && hitBird.abilityUsed
          ? 3.4
          : hitBird.type === 'bubbles' && hitBird.inflated
            ? 3.2
            : 2.5
      : 1.7;

    if (blkA && !blkA.destroyed) {
      const glassBonus = hitBird?.type === 'blues' && blkA.material === 'glass' ? 2.6 : 1;
      this.damageBlock(blkA, speed * baseMult * glassBonus, ctx);
    }
    if (blkB && !blkB.destroyed) {
      const glassBonus = hitBird?.type === 'blues' && blkB.material === 'glass' ? 2.6 : 1;
      this.damageBlock(blkB, speed * baseMult * glassBonus, ctx);
    }
    if (pigA && !pigA.destroyed) this.damagePig(pigA, speed * baseMult * 1.45, ctx);
    if (pigB && !pigB.destroyed) this.damagePig(pigB, speed * baseMult * 1.45, ctx);
  }

  public damageBlock(block: BlockEntity, rawDmg: number, ctx: CollisionContext): void {
    if (block.destroyed) return;
    const matFactor =
      block.material === 'glass'
        ? 1.75
        : block.material === 'tnt'
          ? 1.4
          : block.material === 'wood'
            ? 1.0
            : 0.56;
    block.hp -= rawDmg * matFactor;
    soundEngine.playImpact(block.material, Math.min(1, rawDmg / 18));

    if (block.hp <= 0) {
      this.destroyBlock(block, true, ctx);
      return;
    }

    if (rawDmg >= 3.2) {
      block.flashTimer = 0.095;
      const chipColor =
        block.material === 'glass'
          ? '#e0f2fe'
          : block.material === 'stone'
            ? '#cbd5e1'
            : block.material === 'tnt'
              ? '#fb923c'
              : '#dfa05c';
      const chipShape: ParticleShape =
        block.material === 'glass'
          ? 'shard'
          : block.material === 'wood'
            ? 'splinter'
            : block.material === 'tnt'
              ? 'ember'
              : 'rect';
      ctx.spawnBurst(
        block.body.position.x,
        block.body.position.y,
        chipColor,
        4,
        chipShape,
        3.6,
      );
    }
    const ratio = block.hp / block.maxHp;
    if (ratio < 0.36) {
      block.damageStage = 2;
    } else if (ratio < 0.72) {
      block.damageStage = 1;
    }
  }

  public destroyBlock(
    block: BlockEntity,
    awardScore: boolean,
    ctx: CollisionContext,
  ): void {
    if (block.destroyed) return;
    block.destroyed = true;
    const x = block.body.position.x;
    const y = block.body.position.y;
    Matter.Composite.remove(ctx.world, block.body);
    ctx.bodyToBlock.delete(block.body.id);
    // Crucial: Matter.js does NOT wake sleeping bodies resting on top of a removed support!
    this.wakeAll(ctx);

    if (block.material === 'tnt') {
      ctx.onShotEvent?.('tnt');
      ctx.addHitStop?.(0.055);
      this.triggerExplosion(x, y, 175, 0.24, true, ctx);
      if (awardScore) ctx.addPopupScore(1500, x, y, 'BOOM! +1500', '#fb923c', 1.25);
      return;
    }

    // Distinct material-specific debris & atmospheric dust/glint
    if (block.material === 'glass') {
      ctx.spawnRing(x, y, 6, 46, 0.72, '#e0f2fe', { lineWidth: 3.5, growSpeed: 16 });
      ctx.spawnBurst(x, y, '#bae6fd', 12, 'shard', 6.2);
      ctx.spawnBurst(x, y, '#ffffff', 6, 'shard', 4.8);
    } else if (block.material === 'stone') {
      ctx.spawnBurst(x, y, '#94a3b8', 10, 'rect', 5.2);
      ctx.spawnBurst(x, y, '#64748b', 6, 'shard', 4.0);
      ctx.spawnBurst(x, y, '#cbd5e1', 7, 'dust', 3.6);
    } else {
      ctx.spawnBurst(x, y, '#c98842', 7, 'splinter', 5.8);
      ctx.spawnBurst(x, y, '#92400e', 5, 'rect', 4.6);
      ctx.spawnBurst(x, y, '#e7c697', 5, 'dust', 2.8);
    }

    if (awardScore) {
      const pts = block.material === 'stone' ? 600 : block.material === 'wood' ? 400 : 250;
      ctx.addPopupScore(pts, x, y, `+${pts}`, block.material === 'glass' ? '#7dd3fc' : '#fef08a');
    }

    // Dramatic slow motion when multiple blocks cascade rapidly
    let moving = 0;
    for (let i = 0; i < ctx.blocks.length; i++) {
      const bl = ctx.blocks[i];
      if (!bl.destroyed && bl.body.speed > 2.2) {
        moving++;
        if (moving >= 4) {
          ctx.triggerSlowMo(0.95);
          break;
        }
      }
    }
  }

  public damagePig(pig: PigEntity, dmg: number, ctx: CollisionContext): void {
    if (pig.destroyed) return;
    pig.hp -= dmg;
    if (dmg >= 3) pig.flashTimer = 0.11;
    if (pig.hp > 0) return;

    pig.destroyed = true;
    const x = pig.body.position.x;
    const y = pig.body.position.y;
    Matter.Composite.remove(ctx.world, pig.body);
    ctx.bodyToPig.delete(pig.body.id);
    this.wakeAbove(x, y, 220, ctx);

    soundEngine.playPigPop();
    ctx.spawnRing(x, y, 8, pig.type === 'king' ? 92 : 56, 0.85, '#86efac', {
      lineWidth: 6,
      growSpeed: 13,
    });
    ctx.spawnBurst(x, y, '#86efac', 14, 'circle', 6.2);
    ctx.spawnBurst(x, y, '#fef08a', pig.type === 'king' ? 12 : 4, 'ember', 5.2);
    if (pig.type === 'king') ctx.addHitStop?.(0.06);
    const pts = PIG_STATS[pig.type].score;
    ctx.addPopupScore(
      pts,
      x,
      y,
      pig.type === 'king' ? `KING +${pts}!` : `+${pts}`,
      '#86efac',
      pig.type === 'king' ? 1.35 : 1.08,
    );
    ctx.addShake(pig.type === 'king' ? 13 : 6);

    if (ctx.countAlivePigs() === 0) {
      ctx.triggerSlowMo(1.5, true);
    }
  }

  public triggerExplosion(
    x: number,
    y: number,
    radius: number,
    strength: number,
    isTnt: boolean,
    ctx: CollisionContext,
  ): void {
    soundEngine.playExplosion();
    ctx.addShake(isTnt ? 18 : 14);
    ctx.triggerSlowMo(1.0);

    ctx.spawnRing(x, y, 14, radius * 1.18, 0.94, isTnt ? '#fb923c' : '#fde047', {
      lineWidth: 11,
      fillColor: 'rgba(251, 146, 60, 0.22)',
      growSpeed: 10,
    });
    ctx.spawnRing(x, y, 6, radius * 0.72, 0.88, '#fef08a', { lineWidth: 6, growSpeed: 15 });
    ctx.spawnBurst(x, y, '#f97316', 18, 'circle', 8.2);
    ctx.spawnBurst(x, y, '#fef08a', 12, 'ember', 7.4);
    ctx.spawnBurst(x, y, '#475569', 12, 'dust', 4.6);

    // Wake every structure body so nothing stays frozen after a blast removes lower supports
    this.wakeAll(ctx);

    for (const blk of ctx.blocks) {
      if (blk.destroyed) continue;
      const dx = blk.body.position.x - x;
      const dy = blk.body.position.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius * 1.35) {
        Matter.Sleeping.set(blk.body, false);
      }
      if (dist < radius && dist > 0.001) {
        const f = (1 - dist / radius) * strength * Math.max(0.6, blk.body.mass * 0.25);
        Matter.Body.applyForce(blk.body, blk.body.position, {
          x: (dx / dist) * f,
          y: (dy / dist) * f - f * 0.35,
        });
        this.damageBlock(blk, (1 - dist / radius) * (blk.material === 'tnt' ? 40 : 62), ctx);
      }
    }

    for (const pig of ctx.pigs) {
      if (pig.destroyed) continue;
      const dx = pig.body.position.x - x;
      const dy = pig.body.position.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius * 1.15) {
        Matter.Sleeping.set(pig.body, false);
        const falloff = 1 - dist / (radius * 1.15);
        this.damagePig(pig, 95 * falloff, ctx);
      }
    }
  }
}
