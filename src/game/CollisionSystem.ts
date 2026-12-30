import Matter from 'matter-js';
import { soundEngine } from './audio';
import {
  EXPLOSION_LIMITS,
  MATERIAL_PROPERTIES,
  clampVelocity,
  computeChainFuseDelay,
  computeExplosionFalloff,
  computeImpactDamage,
} from './materials';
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
  fuseTimer?: number;
  fuseDuration?: number;
  fuseSparkTimer?: number;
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
  launchAnimTimer?: number;
  abilityAnimTimer?: number;
  impactTimer?: number;
  loopTimer?: number;
  loopDone?: boolean;
}

interface CollisionEventItem {
  a: Matter.Body;
  b: Matter.Body;
  speed: number;
  normalX: number;
  normalY: number;
  penetration: number;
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
  deferChainReactions?: boolean;
  impactDamageMult?: number;
  blastRadiusMult?: number;
  blastForceMult?: number;
  transformPigDamage?: (
    pig: PigEntity,
    dmg: number,
    sourceKind: 'impact' | 'blast' | 'slam',
    hitX?: number,
    hitY?: number,
  ) => number;
  onPigDamaged?: (pig: PigEntity, appliedDmg: number) => void;
  onShotEvent?: (kind: 'pig' | 'block' | 'tnt' | 'ground', label?: string) => void;
  onBlast?: (x: number, y: number, radius: number, isBarrel: boolean) => void;
  onImpactFlash?: (intensity: number, color: string) => void;
  onObstacleHit?: (body: Matter.Body, kind: 'bumper' | 'iron_pillar', bird: ActiveBirdEntity | null) => void;
  onBridgeHit?: (body: Matter.Body, speed: number) => void;
  spawnBurst: (
    x: number,
    y: number,
    color: string,
    count: number,
    shape: ParticleShape,
    speed: number,
    bias?: { vx?: number; vy?: number; spreadX?: number; spreadY?: number },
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
  spawnStreak?: (
    x: number,
    y: number,
    angle: number,
    color: string,
    count?: number,
    length?: number,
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

export interface CollisionProfileSnapshot {
  lastFlushMs: number;
  avgFlushMs: number;
  maxFlushMs: number;
  lastBatchCount: number;
  lastDedupedCount: number;
  totalProcessed: number;
  flushCount: number;
}

const MIN_COLLISION_SPEED = 1.7;
const MIN_COLLISION_SPEED_SQ = MIN_COLLISION_SPEED * MIN_COLLISION_SPEED;

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function pairKey(idA: number, idB: number): number {
  const lo = idA < idB ? idA : idB;
  const hi = idA < idB ? idB : idA;
  return lo * 65536 + hi;
}

export class CollisionSystem {
  private pendingCollisions: CollisionEventItem[] = [];
  private processingCollisions: CollisionEventItem[] = [];
  private pendingPairIndex = new Map<number, number>();
  private pendingCollisionCount = 0;
  private dedupedThisBatch = 0;
  private comboCount = 0;
  private comboTimer = 0;
  private chainCount = 0;
  private chainTimer = 0;
  private chainDetonationsThisWave = 0;
  private explosionDepth = 0;
  private activeBlastBodyIds = new Set<number>();

  // Lightweight rolling collision profiler
  private lastFlushMs = 0;
  private avgFlushMs = 0;
  private maxFlushMs = 0;
  private lastBatchCount = 0;
  private lastDedupedCount = 0;
  private totalProcessed = 0;
  private flushCount = 0;

  public resetQueue(): void {
    this.pendingCollisionCount = 0;
    this.pendingPairIndex.clear();
    this.dedupedThisBatch = 0;
    this.explosionDepth = 0;
    this.chainDetonationsThisWave = 0;
    this.activeBlastBodyIds.clear();
  }

  public resetProfile(): void {
    this.lastFlushMs = 0;
    this.avgFlushMs = 0;
    this.maxFlushMs = 0;
    this.lastBatchCount = 0;
    this.lastDedupedCount = 0;
    this.totalProcessed = 0;
    this.flushCount = 0;
  }

  public getProfileSnapshot(): CollisionProfileSnapshot {
    return {
      lastFlushMs: this.lastFlushMs,
      avgFlushMs: this.avgFlushMs,
      maxFlushMs: this.maxFlushMs,
      lastBatchCount: this.lastBatchCount,
      lastDedupedCount: this.lastDedupedCount,
      totalProcessed: this.totalProcessed,
      flushCount: this.flushCount,
    };
  }

  public resetCombo(): void {
    this.comboCount = 0;
    this.comboTimer = 0;
    this.chainCount = 0;
    this.chainTimer = 0;
    this.chainDetonationsThisWave = 0;
  }

  public tickCombo(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.comboCount = 0;
      }
    }
    if (this.chainTimer > 0) {
      this.chainTimer -= dt;
      if (this.chainTimer <= 0) {
        this.chainTimer = 0;
        this.chainCount = 0;
      }
    }
  }

  public getComboCount(): number {
    return this.comboCount;
  }

  public getChainCount(): number {
    return this.chainCount;
  }

  /**
   * Advances primed TNT/barrel fuses so blast chain reactions ripple sequentially
   * while damaged explosives tumble and spark across the fortress.
   */
  public tickBlockFuses(dt: number, ctx: CollisionContext): void {
    for (let i = 0; i < ctx.blocks.length; i++) {
      const blk = ctx.blocks[i];
      if (blk.destroyed || blk.fuseTimer === undefined) continue;
      blk.fuseTimer -= dt;
      blk.fuseSparkTimer = (blk.fuseSparkTimer ?? 0) - dt;
      if (blk.fuseSparkTimer <= 0) {
        blk.fuseSparkTimer = 0.045;
        ctx.spawnBurst(
          blk.body.position.x,
          blk.body.position.y - blk.h * 0.45,
          '#fef08a',
          2,
          'ember',
          3.4,
          { vx: blk.body.velocity.x * 0.35, vy: -1.8 },
        );
      }
      if (blk.fuseTimer <= 0) {
        blk.fuseTimer = undefined;
        blk.fuseDuration = undefined;
        this.destroyBlock(blk, true, ctx);
      }
    }
  }

  private primeFuse(blk: BlockEntity, duration: number, ctx: CollisionContext): void {
    if (blk.destroyed) return;
    if (blk.fuseTimer !== undefined && blk.fuseTimer <= duration) return;
    blk.fuseTimer = duration;
    blk.fuseDuration = duration;
    blk.fuseSparkTimer = 0;
    blk.damageStage = 2;
    blk.flashTimer = 0.16;
    Matter.Sleeping.set(blk.body, false);
    soundEngine.playFuseSizzle();
    ctx.spawnBurst(
      blk.body.position.x,
      blk.body.position.y - blk.h * 0.4,
      '#fb923c',
      5,
      'ember',
      4.2,
    );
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
      if (a.id === b.id) continue;
      const dvx = a.velocity.x - b.velocity.x;
      const dvy = a.velocity.y - b.velocity.y;
      const speedSq = dvx * dvx + dvy * dvy;
      if (speedSq <= MIN_COLLISION_SPEED_SQ) continue;

      const speed = Math.sqrt(speedSq);
      const col = pair.collision;
      let normalX = col?.normal?.x ?? 0;
      let normalY = col?.normal?.y ?? 0;
      const nLen = Math.hypot(normalX, normalY);
      if (nLen > 0.001) {
        normalX /= nLen;
        normalY /= nLen;
      } else {
        const dx = b.position.x - a.position.x;
        const dy = b.position.y - a.position.y;
        const dLen = Math.hypot(dx, dy);
        if (dLen > 0.001) {
          normalX = dx / dLen;
          normalY = dy / dLen;
        } else {
          normalX = 1;
          normalY = 0;
        }
      }
      const penetration = Math.max(0, col?.depth ?? 0);

      // Deduplicate identical body pairs within the same physics tick, keeping the strongest contact
      const key = pairKey(a.id, b.id);
      const existingIdx = this.pendingPairIndex.get(key);
      if (existingIdx !== undefined) {
        this.dedupedThisBatch++;
        const existing = this.pendingCollisions[existingIdx];
        if (existing && speed > existing.speed) {
          existing.a = a;
          existing.b = b;
          existing.speed = speed;
          existing.normalX = normalX;
          existing.normalY = normalY;
          existing.penetration = Math.max(existing.penetration, penetration);
        }
        continue;
      }

      const idx = this.pendingCollisionCount++;
      this.pendingPairIndex.set(key, idx);
      const slot = this.pendingCollisions[idx];
      if (slot) {
        slot.a = a;
        slot.b = b;
        slot.speed = speed;
        slot.normalX = normalX;
        slot.normalY = normalY;
        slot.penetration = penetration;
      } else {
        this.pendingCollisions.push({ a, b, speed, normalX, normalY, penetration });
      }
    }
  }

  /**
   * Flush queued collisions safely AFTER Matter.Engine.update() using a pooled double buffer.
   */
  public flush(ctx: CollisionContext): void {
    if (this.pendingCollisionCount <= 0) return;
    const t0 = nowMs();
    const tmp = this.pendingCollisions;
    this.pendingCollisions = this.processingCollisions;
    this.processingCollisions = tmp;
    const count = this.pendingCollisionCount;
    const deduped = this.dedupedThisBatch;
    this.pendingCollisionCount = 0;
    this.dedupedThisBatch = 0;
    this.pendingPairIndex.clear();

    for (let i = 0; i < count; i++) {
      const item = this.processingCollisions[i];
      this.processCollision(
        item.a,
        item.b,
        item.speed,
        ctx,
        item.normalX,
        item.normalY,
        item.penetration,
      );
    }

    const dtMs = Math.max(0, nowMs() - t0);
    this.lastFlushMs = dtMs;
    this.lastBatchCount = count;
    this.lastDedupedCount = deduped;
    this.totalProcessed += count;
    this.flushCount++;
    this.avgFlushMs = this.flushCount === 1 ? dtMs : this.avgFlushMs * 0.85 + dtMs * 0.15;
    if (dtMs > this.maxFlushMs) this.maxFlushMs = dtMs;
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
    normalX?: number,
    normalY?: number,
    penetration = 0,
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

      if (a.label === 'obstacle:bumper' || b.label === 'obstacle:bumper') {
        const obsBody = a.label === 'obstacle:bumper' ? a : b;
        ctx.onObstacleHit?.(obsBody, 'bumper', hitBird);
      } else if (a.label === 'obstacle:iron_pillar' || b.label === 'obstacle:iron_pillar') {
        const obsBody = a.label === 'obstacle:iron_pillar' ? a : b;
        ctx.onObstacleHit?.(obsBody, 'iron_pillar', hitBird);
      }
      if ((a.label === 'platform:bridge' || b.label === 'platform:bridge') && speed > 2.8) {
        const bridgeBody = a.label === 'platform:bridge' ? a : b;
        ctx.onBridgeHit?.(bridgeBody, speed);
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
        ctx.onImpactFlash?.(0.28, hitBird.type === 'silver' ? '#e0f2fe' : '#fde68a');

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
            this.damagePig(pig, (1 - dist / (slamRadius - 14)) * 32, ctx, 'slam', bx, by);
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
        if (speed > 3.1 && !hitBird.slamActive) {
          hitBird.impactTimer = Math.max(hitBird.impactTimer ?? 0, Math.min(0.85, 0.35 + speed * 0.05));
        }
        if (hitBird.type === 'bomb' && !hitBird.abilityUsed && hitBird.autoBoomTimer < 0) {
          hitBird.autoBoomTimer = 1.15;
        }
      }

      if (pigA || pigB) ctx.onShotEvent?.('pig');
      else if (
        blkA?.material === 'tnt' ||
        blkB?.material === 'tnt' ||
        blkA?.material === 'barrel' ||
        blkB?.material === 'barrel'
      ) {
        ctx.onShotEvent?.('tnt');
      } else if (blkA || blkB) ctx.onShotEvent?.('block');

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

    const materialBonusFor = (blk: BlockEntity): number => {
      if (!hitBird) return 1;
      if (hitBird.type === 'blues' && blk.material === 'glass') return 2.6;
      if (hitBird.type === 'chuck' && hitBird.abilityUsed && blk.material === 'wood') return 1.85;
      if (
        hitBird.type === 'hal' &&
        hitBird.boomerangUsed &&
        (blk.material === 'wood' || blk.material === 'glass')
      ) {
        return 1.7;
      }
      if (hitBird.type === 'red' && hitBird.abilityUsed && blk.material === 'glass') return 1.45;
      return 1;
    };

    const contactX = (a.position.x + b.position.x) * 0.5;
    const contactY = (a.position.y + b.position.y) * 0.5;
    const stoneCrushA =
      blkB?.material === 'stone' && !isBirdHit && blkB.body.speed > 1.8 ? 1.55 : 1;
    const stoneCrushB =
      blkA?.material === 'stone' && !isBirdHit && blkA.body.speed > 1.8 ? 1.55 : 1;
    const stoneCrushPig =
      ((blkA?.material === 'stone' && blkA.body.speed > 1.6) ||
        (blkB?.material === 'stone' && blkB.body.speed > 1.6)) &&
      !isBirdHit
        ? 1.65
        : 1;

    // Derive impact direction alignment (head-on vs glancing scrape) and contact intensity
    let normalAlignment = 1;
    if (normalX !== undefined && normalY !== undefined && speed > 0.001) {
      const dvx = a.velocity.x - b.velocity.x;
      const dvy = a.velocity.y - b.velocity.y;
      const relSpeed = Math.hypot(dvx, dvy);
      if (relSpeed > 0.001) {
        normalAlignment = Math.abs((dvx * normalX + dvy * normalY) / relSpeed);
      }
    }
    const contactIntensity = 1 + Math.min(0.25, Math.max(0, penetration) * 0.02);

    // Velocity-scaled impact punch on hard high-speed collisions
    if (isBirdHit && speed >= 11 && (blkA || blkB || pigA || pigB)) {
      ctx.addHitStop?.(Math.min(0.042, 0.02 + (speed - 11) * 0.002));
      ctx.addShake(Math.min(13, speed * 0.72));
      ctx.onImpactFlash?.(0.18, '#fef9c3');
    } else if (!isBirdHit && speed >= 6.5 && (blkA?.material === 'stone' || blkB?.material === 'stone')) {
      ctx.addShake(Math.min(5.5, speed * 0.35));
    }

    const impactMult = ctx.impactDamageMult ?? 1;
    if (blkA && !blkA.destroyed) {
      const dmg = computeImpactDamage({
        material: blkA.material,
        relativeSpeed: speed,
        normalAlignment,
        strikerMass: b.mass,
        targetMass: a.mass,
        isBirdHit,
        baseMult: baseMult * impactMult,
        materialBonus: materialBonusFor(blkA),
        stoneCrush: blkA.material === 'stone' ? 1 : stoneCrushA,
        contactIntensity,
      });
      if (dmg > 0) {
        this.damageBlock(blkA, dmg, ctx, contactX, contactY, normalX, normalY);
      }
    }
    if (blkB && !blkB.destroyed) {
      const dmg = computeImpactDamage({
        material: blkB.material,
        relativeSpeed: speed,
        normalAlignment,
        strikerMass: a.mass,
        targetMass: b.mass,
        isBirdHit,
        baseMult: baseMult * impactMult,
        materialBonus: materialBonusFor(blkB),
        stoneCrush: blkB.material === 'stone' ? 1 : stoneCrushB,
        contactIntensity,
      });
      if (dmg > 0) {
        this.damageBlock(blkB, dmg, ctx, contactX, contactY, normalX, normalY);
      }
    }
    const dirFactor = 0.65 + 0.35 * normalAlignment;
    if (pigA && !pigA.destroyed) {
      this.damagePig(
        pigA,
        speed * baseMult * 1.45 * stoneCrushPig * dirFactor,
        ctx,
        'impact',
        contactX,
        contactY,
      );
    }
    if (pigB && !pigB.destroyed) {
      this.damagePig(
        pigB,
        speed * baseMult * 1.45 * stoneCrushPig * dirFactor,
        ctx,
        'impact',
        contactX,
        contactY,
      );
    }
  }

  public damageBlock(
    block: BlockEntity,
    rawDmg: number,
    ctx: CollisionContext,
    contactX?: number,
    contactY?: number,
    normalX?: number,
    normalY?: number,
  ): void {
    if (block.destroyed || !Number.isFinite(rawDmg) || rawDmg <= 0) return;
    const spec = MATERIAL_PROPERTIES[block.material];
    block.hp -= rawDmg * spec.damageFactor;
    soundEngine.playImpact(block.material, Math.min(1, rawDmg / 18));

    if (block.hp <= 0) {
      this.destroyBlock(block, true, ctx);
      return;
    }

    const prevStage = block.damageStage;
    const ratio = block.hp / block.maxHp;
    if (ratio < 0.36) {
      block.damageStage = 2;
    } else if (ratio < 0.72) {
      block.damageStage = 1;
    }
    const stageAdvanced = block.damageStage > prevStage;

    if (rawDmg >= Math.max(3.2, spec.breakThreshold) || stageAdvanced) {
      block.flashTimer = Math.min(0.14, 0.08 + Math.min(0.06, rawDmg * 0.002));
      const fx = contactX ?? block.body.position.x;
      const fy = contactY ?? block.body.position.y;
      const bias =
        normalX !== undefined && normalY !== undefined
          ? { vx: normalX * 1.4, vy: normalY * 1.4 - 0.6 }
          : undefined;
      ctx.spawnBurst(
        fx,
        fy,
        spec.chipColor,
        stageAdvanced ? (block.material === 'stone' ? 5 : 6) : block.material === 'stone' ? 3 : 4,
        spec.chipShape,
        stageAdvanced ? 4.4 : 3.6,
        bias,
      );
      if (block.material === 'stone') {
        ctx.spawnBurst(fx, fy, spec.dustColor, stageAdvanced ? 4 : 2, 'dust', 2.4, bias);
      } else if (block.material === 'wood' && (rawDmg >= 6.5 || stageAdvanced)) {
        ctx.spawnBurst(fx, fy, spec.dustColor, stageAdvanced ? 3 : 2, 'dust', 2.2, bias);
      }
    }

    if (
      block.damageStage === 2 &&
      ctx.deferChainReactions &&
      (block.material === 'tnt' || block.material === 'barrel') &&
      block.fuseTimer === undefined &&
      this.chainDetonationsThisWave < EXPLOSION_LIMITS.MAX_CHAIN_DETONATIONS
    ) {
      this.primeFuse(block, 0.42, ctx);
    }
  }

  public destroyBlock(
    block: BlockEntity,
    awardScore: boolean,
    ctx: CollisionContext,
  ): void {
    if (block.destroyed) return;
    block.destroyed = true;
    block.fuseTimer = undefined;
    const x = block.body.position.x;
    const y = block.body.position.y;
    const bvx = block.body.velocity.x * 0.42;
    const bvy = block.body.velocity.y * 0.32;
    const hasBias = Math.abs(bvx) > 0.25 || Math.abs(bvy) > 0.25;
    const isLongBeam = block.w > 64 || block.h > 64;
    const cosA = Math.abs(Math.cos(block.body.angle));
    const sinA = Math.abs(Math.sin(block.body.angle));
    const spreadX = isLongBeam ? Math.max(8, (block.w * cosA + block.h * sinA) * 0.65) : 0;
    const spreadY = isLongBeam ? Math.max(8, (block.w * sinA + block.h * cosA) * 0.65) : 0;
    const debrisBias =
      hasBias || isLongBeam ? { vx: bvx, vy: bvy, spreadX, spreadY } : undefined;

    Matter.Composite.remove(ctx.world, block.body);
    ctx.bodyToBlock.delete(block.body.id);
    // Crucial: Matter.js does NOT wake sleeping bodies resting on top of a removed support!
    this.wakeAll(ctx);

    if (block.material === 'tnt' || block.material === 'barrel') {
      const isBarrel = block.material === 'barrel';
      const spec = MATERIAL_PROPERTIES[block.material];
      const radiusMult = ctx.blastRadiusMult ?? 1;
      const forceMult = ctx.blastForceMult ?? 1;
      const blastRadius = (spec.blastRadius ?? (isBarrel ? 215 : 185)) * radiusMult;
      const blastStrength = (spec.blastStrength ?? (isBarrel ? 0.31 : 0.26)) * forceMult;
      const baseBlast = spec.scoreValue;
      ctx.onShotEvent?.('tnt');
      this.chainCount++;
      this.chainTimer = 1.8;
      this.chainDetonationsThisWave++;
      const allowSecondaryBlast =
        this.chainDetonationsThisWave <= EXPLOSION_LIMITS.MAX_CHAIN_DETONATIONS;
      if (!allowSecondaryBlast) {
        ctx.spawnBurst(x, y, spec.chipColor, 5, spec.chipShape, 5.2, debrisBias);
        ctx.spawnBurst(x, y, spec.dustColor, 4, 'dust', 3.4, debrisBias);
        soundEngine.playBlockBreak('wood');
        return;
      }
      ctx.addHitStop?.(isBarrel ? 0.062 : 0.055);
      if (awardScore) {
        this.comboCount++;
        this.comboTimer = 1.65;
        const chainBonus = this.chainCount >= 2 ? Math.round((this.chainCount - 1) * 400) : 0;
        const totalPts = baseBlast + chainBonus;
        const prefix = this.chainCount >= 2 ? `CHAIN ×${this.chainCount} ` : '';
        const text = isBarrel
          ? `${prefix}BARREL BOOM! +${totalPts}`
          : `${prefix}BOOM! +${totalPts}`;
        ctx.addPopupScore(
          totalPts,
          x,
          y,
          text,
          isBarrel ? '#f97316' : '#fb923c',
          this.chainCount >= 2 ? 1.38 : isBarrel ? 1.32 : 1.28,
        );
      }
      if (isBarrel) {
        ctx.spawnBurst(x, y, '#991b1b', 7, 'shard', 7.4);
      }
      ctx.onBlast?.(x, y, blastRadius, isBarrel);
      this.triggerExplosion(x, y, blastRadius, blastStrength, true, ctx, isBarrel, block.body.id);
      return;
    }

    soundEngine.playBlockBreak(block.material);

    // Distinct material-specific debris & atmospheric dust/glint (lean counts for smooth FPS)
    if (block.material === 'glass') {
      ctx.spawnRing(x, y, 6, 46, 0.72, '#e0f2fe', { lineWidth: 3.2, growSpeed: 16 });
      if (debrisBias) {
        ctx.spawnBurst(x, y, '#7dd3fc', 8, 'glass_shard', 6.4, debrisBias);
        ctx.spawnBurst(x, y, '#f0f9ff', 5, 'glass_shard', 4.6, debrisBias);
      } else {
        ctx.spawnBurst(x, y, '#7dd3fc', 8, 'glass_shard', 6.4);
        ctx.spawnBurst(x, y, '#f0f9ff', 5, 'glass_shard', 4.6);
      }
    } else if (block.material === 'stone') {
      if (debrisBias) {
        ctx.spawnBurst(x, y, '#64748b', 7, 'rect', 5.2, debrisBias);
        ctx.spawnBurst(x, y, '#475569', 5, 'shard', 4.2, debrisBias);
        ctx.spawnBurst(x, y, '#cbd5e1', 5, 'dust', 3.8, debrisBias);
      } else {
        ctx.spawnBurst(x, y, '#64748b', 7, 'rect', 5.2);
        ctx.spawnBurst(x, y, '#475569', 5, 'shard', 4.2);
        ctx.spawnBurst(x, y, '#cbd5e1', 5, 'dust', 3.8);
      }
      ctx.addShake(3.6);
    } else {
      if (debrisBias) {
        ctx.spawnBurst(x, y, '#c98842', 7, 'splinter', 6.2, debrisBias);
        ctx.spawnBurst(x, y, '#92400e', 4, 'rect', 4.6, debrisBias);
        ctx.spawnBurst(x, y, '#e7c697', 4, 'dust', 2.8, debrisBias);
      } else {
        ctx.spawnBurst(x, y, '#c98842', 7, 'splinter', 6.2);
        ctx.spawnBurst(x, y, '#92400e', 4, 'rect', 4.6);
        ctx.spawnBurst(x, y, '#e7c697', 4, 'dust', 2.8);
      }
    }

    if (awardScore) {
      this.comboCount++;
      this.comboTimer = 1.65;
      const basePts = MATERIAL_PROPERTIES[block.material].scoreValue;
      const mult = this.comboCount >= 6 ? 2.5 : this.comboCount >= 4 ? 2 : this.comboCount >= 2 ? 1.5 : 1;
      const pts = Math.round(basePts * mult);
      const label =
        this.comboCount >= 4 && this.comboCount % 2 === 0
          ? `COLLAPSE ×${this.comboCount}! +${pts}`
          : `+${pts}`;
      const color =
        this.comboCount >= 4
          ? '#fb923c'
          : block.material === 'glass'
            ? '#7dd3fc'
            : '#fef08a';
      ctx.addPopupScore(pts, x, y, label, color, this.comboCount >= 4 ? 1.18 : 1);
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

  public damagePig(
    pig: PigEntity,
    dmg: number,
    ctx: CollisionContext,
    sourceKind: 'impact' | 'blast' | 'slam' = 'impact',
    hitX?: number,
    hitY?: number,
  ): void {
    if (pig.destroyed) return;
    const applied = ctx.transformPigDamage
      ? ctx.transformPigDamage(pig, dmg, sourceKind, hitX, hitY)
      : dmg;
    if (applied <= 0) return;
    pig.hp -= applied;
    if (applied >= 3) pig.flashTimer = 0.11;
    ctx.onPigDamaged?.(pig, applied);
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
    isBarrel = false,
    sourceBodyId?: number,
  ): void {
    if (this.explosionDepth >= EXPLOSION_LIMITS.MAX_DEPTH) return;
    if (sourceBodyId !== undefined && this.activeBlastBodyIds.has(sourceBodyId)) return;
    this.explosionDepth++;
    if (sourceBodyId !== undefined) this.activeBlastBodyIds.add(sourceBodyId);
    try {
      soundEngine.playExplosion(isBarrel, isBarrel ? 1.18 : isTnt ? 1.0 : 0.86);
      ctx.addShake(isBarrel ? 21 : isTnt ? 18 : 14);
      ctx.onImpactFlash?.(isBarrel ? 0.45 : isTnt ? 0.36 : 0.26, isBarrel ? '#fed7aa' : '#fef9c3');
      ctx.triggerSlowMo(1.0);

      // Inner hot white-gold blast core flash + shockwave rings + soot plume
      ctx.spawnRing(x, y, 4, radius * 0.52, 0.96, '#ffffff', {
        lineWidth: 4,
        fillColor: 'rgba(254, 249, 195, 0.52)',
        growSpeed: 20,
      });
      ctx.spawnRing(x, y, 14, radius * 1.18, 0.94, isTnt ? '#fb923c' : '#fde047', {
        lineWidth: 11,
        fillColor: 'rgba(251, 146, 60, 0.24)',
        growSpeed: 10,
      });
      ctx.spawnRing(x, y, 6, radius * 0.72, 0.88, '#fef08a', { lineWidth: 6, growSpeed: 15 });
      if (ctx.spawnStreak) {
        for (let s = 0; s < 6; s++) {
          ctx.spawnStreak(x, y, (s * Math.PI * 2) / 6 + 0.2, '#f8fafc', 1, 56);
        }
      }
      ctx.spawnBurst(x, y, '#1e293b', 9, 'dust', 4.8);
      ctx.spawnBurst(x, y, '#334155', 6, 'shard', 7.2);
      ctx.spawnBurst(x, y, '#f97316', 10, 'circle', 8.0);
      ctx.spawnBurst(x, y, '#fef08a', 9, 'ember', 7.4);

      // Wake every structure body so nothing stays frozen after a blast removes lower supports
      this.wakeAll(ctx);

      // Gather targets within blast radius and prioritize closest up to MAX_TARGETS_PER_BLAST
      const targets: Array<{ blk: BlockEntity; dx: number; dy: number; dist: number }> = [];
      for (let i = 0; i < ctx.blocks.length; i++) {
        const blk = ctx.blocks[i];
        if (blk.destroyed) continue;
        const dx = blk.body.position.x - x;
        const dy = blk.body.position.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist < radius * 1.45) {
          Matter.Sleeping.set(blk.body, false);
        }
        if (dist < radius && dist > 0.001) {
          targets.push({ blk, dx, dy, dist });
        }
      }

      if (targets.length > EXPLOSION_LIMITS.MAX_TARGETS_PER_BLAST) {
        targets.sort((a, b) => a.dist - b.dist);
        targets.length = EXPLOSION_LIMITS.MAX_TARGETS_PER_BLAST;
      }

      const blastSpec = isBarrel ? MATERIAL_PROPERTIES.barrel : MATERIAL_PROPERTIES.tnt;
      const coreBlockDmg = blastSpec.blastDamage ?? 64;
      const coreChainDmg = blastSpec.chainDamage ?? 46;

      for (let i = 0; i < targets.length; i++) {
        const { blk, dx, dy, dist } = targets[i];
        if (blk.destroyed) continue;
        const falloff = computeExplosionFalloff(dist, radius);
        const f = falloff * strength * Math.max(0.6, blk.body.mass * 0.25);
        // Slight off-center force application + spin impulse so beams cartwheel naturally
        Matter.Body.applyForce(blk.body, blk.body.position, {
          x: (dx / dist) * f,
          y: (dy / dist) * f - f * 0.38,
        });
        const clampedVel = clampVelocity(
          blk.body.velocity.x + (dx / dist) * falloff * 5.2,
          blk.body.velocity.y + (dy / dist) * falloff * 5.2 - falloff * 2.0,
        );
        Matter.Body.setVelocity(blk.body, clampedVel);
        const torqueDir = dx >= 0 ? 1 : -1;
        Matter.Body.setAngularVelocity(
          blk.body,
          Math.max(-0.55, Math.min(0.55, blk.body.angularVelocity + torqueDir * (0.08 + falloff * 0.16))),
        );

        const isExplosive = blk.material === 'tnt' || blk.material === 'barrel';
        if (ctx.deferChainReactions && isExplosive) {
          if (this.chainDetonationsThisWave < EXPLOSION_LIMITS.MAX_CHAIN_DETONATIONS) {
            this.primeFuse(blk, computeChainFuseDelay(dist, radius, blk.material === 'barrel'), ctx);
          }
        } else if (isExplosive && this.chainDetonationsThisWave >= EXPLOSION_LIMITS.MAX_CHAIN_DETONATIONS) {
          // Stop unbounded chain reactions cleanly while still blasting the crate away
          this.destroyBlock(blk, false, ctx);
        } else {
          this.damageBlock(
            blk,
            falloff * (isExplosive ? coreChainDmg : coreBlockDmg),
            ctx,
            blk.body.position.x,
            blk.body.position.y,
            dx / dist,
            dy / dist,
          );
        }
      }

      const pigRadius = radius * 1.2;
      for (let i = 0; i < ctx.pigs.length; i++) {
        const pig = ctx.pigs[i];
        if (pig.destroyed) continue;
        const dx = pig.body.position.x - x;
        const dy = pig.body.position.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist < pigRadius) {
          Matter.Sleeping.set(pig.body, false);
          const falloff = computeExplosionFalloff(dist, pigRadius);
          if (dist > 0.001 && pig.hp > 95 * falloff) {
            Matter.Body.applyForce(pig.body, pig.body.position, {
              x: (dx / dist) * falloff * 0.06,
              y: -falloff * 0.05,
            });
          }
          this.damagePig(pig, 95 * falloff, ctx, 'blast', x, y);
        }
      }
    } finally {
      if (sourceBodyId !== undefined) this.activeBlastBodyIds.delete(sourceBodyId);
      this.explosionDepth--;
    }
  }
}
