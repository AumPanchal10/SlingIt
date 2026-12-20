import Matter from 'matter-js';
import { soundEngine } from './audio';
import { LEVELS, loadProgress, saveLevelProgress } from './levels';
import {
  drawBird2D,
  drawBlock2D,
  drawPig2D,
  drawSkyBackdrop,
  drawSlingshotBack,
  drawSlingshotFront,
  drawWorldScenery,
} from './renderer2d';
import {
  BIRD_META,
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type BlockMaterial,
  type FloatingPopup,
  type GameHudSnapshot,
  type GamePhase,
  type HandInputState,
  type LevelDef,
  type PigType,
} from './types';

interface BlockEntity {
  id: number;
  material: BlockMaterial;
  body: Matter.Body;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  damaged: boolean;
  destroyed: boolean;
}

interface PigEntity {
  id: number;
  type: PigType;
  body: Matter.Body;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  blinkTimer: number;
  blinkDuration: number;
}

interface ActiveBirdEntity {
  type: BirdType;
  body: Matter.Body;
  abilityUsed: boolean;
  visible: boolean;
  autoBoomTimer: number;
}

interface Particle2D {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'rect' | 'circle' | 'shard';
  gravity: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

interface TrailDot {
  x: number;
  y: number;
  r: number;
}

export class FeatherFling2DEngine {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: GameHudSnapshot) => void;

  // Matter.js 2D physics
  private physics!: Matter.Engine;
  private bodyToBlock = new Map<number, BlockEntity>();
  private bodyToPig = new Map<number, PigEntity>();
  private pendingCollisions: Array<{
    a: Matter.Body;
    b: Matter.Body;
    speed: number;
  }> = [];

  // Entities
  private blocks: BlockEntity[] = [];
  private pigs: PigEntity[] = [];
  private activeBird: ActiveBirdEntity | null = null;
  private birdsQueue: BirdType[] = [];
  private loadedBirdType: BirdType | null = null;
  private particles: Particle2D[] = [];
  private rings: ShockwaveRing[] = [];
  private trailDots: TrailDot[] = [];
  private popups: Array<FloatingPopup & { wx: number; wy: number; age: number }> = [];
  private nextEntityId = 1;
  private nextPopupId = 1;

  // Game state
  private phase: GamePhase = 'menu';
  private level: LevelDef = LEVELS[0];
  private score = 0;
  private bestScore = 0;
  private starsEarned = 0;
  private bonusBirds = 0;

  // Slingshot aiming
  private isAiming = false;
  private aimSource: 'none' | 'mouse' | 'hand' = 'none';
  private pouchX = WORLD_2D.SLING_X;
  private pouchY = WORLD_2D.POUCH_Y;
  private launchVx = 0;
  private launchVy = 0;
  private powerPct = 0;
  private pitchDeg = 0;

  // Mouse & Hand input anchors
  private mouseDown = false;
  private mouseStartX = 0;
  private mouseStartY = 0;
  private handWasPinching = false;
  private handGrabX = 0;
  private handGrabY = 0;
  private handGrabScale = 0.2;
  private handCursor = { x: 0.5, y: 0.5, visible: false, pinching: false };
  private progressHint = '';

  // Camera framing (in logical world coords)
  private camX = 760;
  private camY = 390;
  private camZoom = 1;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;
  private shake = 0;

  // Timers
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private accumulator = 0;
  private introTimer = 0;
  private settleTimer = 0;
  private quietTimer = 0;
  private trailTimer = 0;
  private slowMoTimer = 0;
  private slowMoCooldown = 0;
  private lastHudPush = 0;
  private disposed = false;

  private cleanupListeners: () => void = () => {};

  constructor(container: HTMLElement, onHudUpdate: (snapshot: GameHudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'block h-full w-full touch-none';
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;

    this.container.innerHTML = '';
    this.container.appendChild(this.canvas);

    this.handleResize();
    this.initPhysics();
    this.loadLevel(1, 'menu');
    this.bindEvents();

    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private initPhysics(): void {
    this.physics = Matter.Engine.create({
      enableSleeping: true,
      positionIterations: 8,
      velocityIterations: 6,
    });
    this.physics.gravity.x = 0;
    this.physics.gravity.y = 1.0;
    this.physics.gravity.scale = WORLD_2D.GRAVITY_SCALE;

    // Ground slab (top edge exactly at WORLD_2D.GROUND_Y!)
    const ground = Matter.Bodies.rectangle(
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
    Matter.Composite.add(this.physics.world, ground);

    // Queue collisions safely — NEVER mutate world inside collisionStart!
    Matter.Events.on(this.physics, 'collisionStart', (event) => {
      if (this.phase === 'menu' || this.phase === 'intro' || this.phase === 'level_select') return;
      for (const pair of event.pairs) {
        const a = pair.bodyA;
        const b = pair.bodyB;
        const dvx = a.velocity.x - b.velocity.x;
        const dvy = a.velocity.y - b.velocity.y;
        const speed = Math.hypot(dvx, dvy);
        if (speed > 1.7) {
          this.pendingCollisions.push({ a, b, speed });
        }
      }
    });
  }

  private clearLevel(): void {
    for (const blk of this.blocks) {
      Matter.Composite.remove(this.physics.world, blk.body);
    }
    for (const pig of this.pigs) {
      Matter.Composite.remove(this.physics.world, pig.body);
    }
    if (this.activeBird) {
      Matter.Composite.remove(this.physics.world, this.activeBird.body);
      this.activeBird = null;
    }

    this.blocks = [];
    this.pigs = [];
    this.bodyToBlock.clear();
    this.bodyToPig.clear();
    this.pendingCollisions = [];
    this.particles = [];
    this.rings = [];
    this.trailDots = [];
    this.popups = [];
    this.slowMoTimer = 0;
    this.slowMoCooldown = 0;
    this.shake = 0;
  }

  public loadLevel(levelId: number, targetPhase: GamePhase = 'intro'): void {
    const def = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
    this.level = def;
    this.clearLevel();

    const progress = loadProgress();
    this.bestScore = progress[def.id]?.bestScore ?? 0;
    this.score = 0;
    this.starsEarned = 0;
    this.bonusBirds = 0;
    this.birdsQueue = [...def.birds];
    this.phase = targetPhase;
    this.introTimer = 0;
    this.settleTimer = 0;
    this.quietTimer = 0;
    this.resetAim();

    for (const bd of def.blocks) {
      this.spawnBlock(bd.x, bd.y, bd.w, bd.h, bd.material, bd.angle ?? 0);
    }
    for (const pd of def.pigs) {
      this.spawnPig(pd.x, pd.y, pd.type);
    }

    this.loadNextBird();
    this.pushHud(true);
  }

  private spawnBlock(
    x: number,
    y: number,
    w: number,
    h: number,
    material: BlockMaterial,
    angle: number,
  ): void {
    const densityMap: Record<BlockMaterial, number> = {
      wood: 0.0018,
      glass: 0.0011,
      stone: 0.0042,
      tnt: 0.0016,
    };
    const hpMap: Record<BlockMaterial, number> = {
      wood: 22,
      glass: 9,
      stone: 46,
      tnt: 7,
    };
    const areaScale = Math.max(0.85, Math.sqrt((w * h) / 2200));
    const maxHp = hpMap[material] * areaScale;

    const body = Matter.Bodies.rectangle(x, y, w, h, {
      angle,
      density: densityMap[material],
      friction: material === 'glass' ? 0.35 : 0.72,
      restitution: material === 'glass' ? 0.14 : 0.08,
      frictionAir: 0.012,
      sleepThreshold: 40,
      label: `block:${material}`,
    });
    Matter.Sleeping.set(body, true);

    const entity: BlockEntity = {
      id: this.nextEntityId++,
      material,
      body,
      w,
      h,
      hp: maxHp,
      maxHp,
      damaged: false,
      destroyed: false,
    };
    this.blocks.push(entity);
    this.bodyToBlock.set(body.id, entity);
    Matter.Composite.add(this.physics.world, body);
  }

  private spawnPig(x: number, y: number, type: PigType): void {
    const stats = PIG_STATS[type];
    const body = Matter.Bodies.circle(x, y, stats.radius, {
      density: stats.density,
      friction: 0.65,
      restitution: 0.22,
      frictionAir: 0.016,
      sleepThreshold: 38,
      label: `pig:${type}`,
    });
    Matter.Sleeping.set(body, true);

    const entity: PigEntity = {
      id: this.nextEntityId++,
      type,
      body,
      hp: stats.hp,
      maxHp: stats.hp,
      destroyed: false,
      blinkTimer: 1.5 + Math.random() * 2.5,
      blinkDuration: 0,
    };
    this.pigs.push(entity);
    this.bodyToPig.set(body.id, entity);
    Matter.Composite.add(this.physics.world, body);
  }

  private processCollision(a: Matter.Body, b: Matter.Body, speed: number): void {
    const blkA = this.bodyToBlock.get(a.id);
    const blkB = this.bodyToBlock.get(b.id);
    const pigA = this.bodyToPig.get(a.id);
    const pigB = this.bodyToPig.get(b.id);

    const isBirdHit =
      this.activeBird &&
      (a.id === this.activeBird.body.id || b.id === this.activeBird.body.id);

    if (isBirdHit && this.activeBird && speed > 2.2) {
      this.shake = Math.max(this.shake, Math.min(10, speed * 0.6));
      if (
        this.activeBird.type === 'boomer' &&
        !this.activeBird.abilityUsed &&
        this.activeBird.autoBoomTimer < 0
      ) {
        this.activeBird.autoBoomTimer = 1.15;
      }
    }

    const mult = isBirdHit ? (this.activeBird?.type === 'boulder' ? 3.8 : 2.5) : 1.7;

    if (blkA && !blkA.destroyed) this.damageBlock(blkA, speed * mult);
    if (blkB && !blkB.destroyed) this.damageBlock(blkB, speed * mult);
    if (pigA && !pigA.destroyed) this.damagePig(pigA, speed * mult * 1.45);
    if (pigB && !pigB.destroyed) this.damagePig(pigB, speed * mult * 1.45);
  }

  private damageBlock(block: BlockEntity, rawDmg: number): void {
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
      this.destroyBlock(block, true);
    } else if (!block.damaged && block.hp < block.maxHp * 0.6 && block.material !== 'tnt') {
      block.damaged = true;
    }
  }

  private destroyBlock(block: BlockEntity, awardScore: boolean): void {
    if (block.destroyed) return;
    block.destroyed = true;
    const x = block.body.position.x;
    const y = block.body.position.y;
    Matter.Composite.remove(this.physics.world, block.body);
    this.bodyToBlock.delete(block.body.id);

    if (block.material === 'tnt') {
      this.triggerExplosion(x, y, 175, 0.24, true);
      if (awardScore) this.addPopupScore(1500, x, y, 'BOOM! +1500', '#fb923c', 1.25);
      return;
    }

    const color =
      block.material === 'glass'
        ? '#7dd3fc'
        : block.material === 'stone'
          ? '#94a3b8'
          : '#c98842';
    this.spawnBurst(x, y, color, block.material === 'glass' ? 14 : 9, block.material === 'glass' ? 'shard' : 'rect', 5.5);

    if (awardScore) {
      const pts = block.material === 'stone' ? 600 : block.material === 'wood' ? 400 : 250;
      this.addPopupScore(pts, x, y, `+${pts}`, block.material === 'glass' ? '#7dd3fc' : '#fef08a');
    }

    // Dramatic slow motion when multiple blocks cascade rapidly
    const moving = this.blocks.filter((bl) => !bl.destroyed && bl.body.speed > 2.2).length;
    if (moving >= 4) {
      this.triggerSlowMo(0.95);
    }
  }

  private damagePig(pig: PigEntity, dmg: number): void {
    if (pig.destroyed) return;
    pig.hp -= dmg;
    if (pig.hp <= 0) {
      pig.destroyed = true;
      const x = pig.body.position.x;
      const y = pig.body.position.y;
      Matter.Composite.remove(this.physics.world, pig.body);
      this.bodyToPig.delete(pig.body.id);

      soundEngine.playPigPop();
      this.spawnBurst(x, y, '#86efac', 14, 'circle', 6.2);
      const pts = PIG_STATS[pig.type].score;
      this.addPopupScore(
        pts,
        x,
        y,
        pig.type === 'king' ? `KING +${pts}!` : `+${pts}`,
        '#86efac',
        pig.type === 'king' ? 1.35 : 1.08,
      );
      this.shake = Math.max(this.shake, pig.type === 'king' ? 13 : 6);

      const left = this.pigs.filter((p) => !p.destroyed).length;
      if (left === 0) {
        this.triggerSlowMo(1.5, true);
      }
    }
  }

  private triggerExplosion(x: number, y: number, radius: number, strength: number, isTnt: boolean): void {
    soundEngine.playExplosion();
    this.shake = Math.max(this.shake, isTnt ? 18 : 14);
    this.triggerSlowMo(1.0);

    this.rings.push({
      x,
      y,
      radius: 14,
      maxRadius: radius * 1.15,
      alpha: 0.9,
      color: isTnt ? '#fb923c' : '#fde047',
    });
    this.spawnBurst(x, y, '#f97316', 18, 'circle', 8.2);
    this.spawnBurst(x, y, '#475569', 12, 'circle', 4.6);

    for (const blk of this.blocks) {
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
        this.damageBlock(blk, (1 - dist / radius) * (blk.material === 'tnt' ? 40 : 62));
      }
    }

    for (const pig of this.pigs) {
      if (pig.destroyed) continue;
      const dx = pig.body.position.x - x;
      const dy = pig.body.position.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius * 1.15) {
        Matter.Sleeping.set(pig.body, false);
        const falloff = 1 - dist / (radius * 1.15);
        this.damagePig(pig, 95 * falloff);
      }
    }
  }

  private triggerSlowMo(duration: number, force = false): void {
    if (!force && this.slowMoCooldown > 0) return;
    if (this.slowMoTimer < duration * 0.5) {
      soundEngine.playSlowMo();
    }
    this.slowMoTimer = Math.max(this.slowMoTimer, duration);
    this.slowMoCooldown = 3.0;
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    shape: 'rect' | 'circle' | 'shard',
    speed: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.35 + Math.random() * 0.9) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 2.2,
        size: shape === 'shard' ? 5 + Math.random() * 7 : 5 + Math.random() * 8,
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.3,
        color,
        alpha: 1,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.6,
        shape,
        gravity: shape === 'circle' ? 0.14 : 0.28,
      });
    }
  }

  private addPopupScore(
    points: number,
    wx: number,
    wy: number,
    text: string,
    color: string,
    scale = 1,
  ): void {
    this.score += points;
    const sp = this.worldToScreen(wx, wy);
    this.popups.push({
      id: this.nextPopupId++,
      text,
      color,
      scale,
      x: sp.x,
      y: sp.y,
      wx,
      wy,
      age: 0,
    });
  }

  private loadNextBird(): void {
    this.loadedBirdType = this.birdsQueue.shift() ?? null;
    this.pouchX = WORLD_2D.SLING_X;
    this.pouchY = WORLD_2D.POUCH_Y;
  }

  public startGame(levelId?: number): void {
    soundEngine.unlock();
    this.loadLevel(levelId ?? this.level.id, 'intro');
  }

  public restartLevel(): void {
    soundEngine.unlock();
    this.loadLevel(this.level.id, 'aiming');
  }

  public nextLevel(): void {
    soundEngine.unlock();
    const nextId = this.level.id < LEVELS.length ? this.level.id + 1 : 1;
    this.loadLevel(nextId, 'intro');
  }

  public openMenu(): void {
    this.phase = 'menu';
    this.resetAim();
    this.pushHud(true);
  }

  public openLevelSelect(): void {
    this.phase = 'level_select';
    this.resetAim();
    this.pushHud(true);
  }

  public resetAim(): void {
    if (this.isAiming) {
      soundEngine.playCancel();
    }
    this.isAiming = false;
    this.aimSource = 'none';
    this.mouseDown = false;
    this.powerPct = 0;
    this.pitchDeg = 0;
    this.pouchX = WORLD_2D.SLING_X;
    this.pouchY = WORLD_2D.POUCH_Y;
    this.launchVx = 0;
    this.launchVy = 0;
  }

  private updateLaunchVector(): void {
    const dx = WORLD_2D.SLING_X - this.pouchX;
    const dy = WORLD_2D.POUCH_Y - this.pouchY;
    const pull = Math.hypot(dx, dy);
    this.powerPct = Math.round(Math.min(100, (pull / WORLD_2D.MAX_PULL) * 100));
    this.launchVx = dx * WORLD_2D.LAUNCH_SPEED_SCALE;
    this.launchVy = dy * WORLD_2D.LAUNCH_SPEED_SCALE;
    this.pitchDeg = Math.round((Math.atan2(-this.launchVy, Math.max(0.01, this.launchVx)) * 180) / Math.PI);
  }

  private launchBird(): void {
    if (!this.loadedBirdType) return;
    const pull = Math.hypot(WORLD_2D.SLING_X - this.pouchX, WORLD_2D.POUCH_Y - this.pouchY);
    if (pull < WORLD_2D.MIN_PULL) {
      this.resetAim();
      return;
    }

    this.updateLaunchVector();
    const type = this.loadedBirdType;
    const meta = BIRD_META[type];
    this.loadedBirdType = null;
    this.trailDots = [];

    const body = Matter.Bodies.circle(this.pouchX, this.pouchY, meta.radius, {
      density: meta.density,
      restitution: 0.42,
      friction: 0.45,
      frictionAir: WORLD_2D.AIR_DRAG,
      label: `bird:${type}`,
    });
    Matter.Body.setVelocity(body, { x: this.launchVx, y: this.launchVy });
    Matter.Composite.add(this.physics.world, body);

    this.activeBird = {
      type,
      body,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
    };

    soundEngine.playLaunch(Math.min(1, pull / WORLD_2D.MAX_PULL));

    this.pouchX = WORLD_2D.SLING_X;
    this.pouchY = WORLD_2D.POUCH_Y;
    this.isAiming = false;
    this.aimSource = 'none';
    this.powerPct = 0;
    this.settleTimer = 0;
    this.quietTimer = 0;
    this.trailTimer = 0;
    this.phase = 'launched';
    this.pushHud(true);
  }

  public triggerBirdAbility(): void {
    const bird = this.activeBird;
    if (!bird || bird.abilityUsed || !bird.visible || this.phase !== 'launched') return;
    const x = bird.body.position.x;
    const y = bird.body.position.y;

    if (bird.type === 'zephyr') {
      bird.abilityUsed = true;
      Matter.Body.setVelocity(bird.body, {
        x: Math.max(20, bird.body.velocity.x * 1.78),
        y: bird.body.velocity.y * 0.45,
      });
      soundEngine.playDash();
      this.spawnBurst(x, y, '#38bdf8', 12, 'circle', 5.2);
      this.addPopupScore(200, x, y, 'BOOST!', '#7dd3fc', 1.15);
    } else if (bird.type === 'boomer') {
      bird.abilityUsed = true;
      bird.visible = false;
      Matter.Composite.remove(this.physics.world, bird.body);
      this.triggerExplosion(x, y, 195, 0.28, false);
      this.addPopupScore(300, x, y, 'KA-BOOM!', '#fbbf24', 1.3);
    } else if (bird.type === 'boulder') {
      bird.abilityUsed = true;
      Matter.Body.setVelocity(bird.body, {
        x: bird.body.velocity.x * 0.4,
        y: 19,
      });
      soundEngine.playDash();
      this.addPopupScore(200, x, y, 'SLAM!', '#fde68a', 1.15);
    }
    this.pushHud(true);
  }

  public applyHandInput(input: HandInputState): void {
    this.handCursor = {
      x: input.cursorX,
      y: input.cursorY,
      visible: input.hasHand,
      pinching: input.gesture === 'pinch',
    };

    if (!input.hasHand) {
      if (this.handWasPinching && this.aimSource === 'hand' && this.isAiming) {
        this.launchBird();
      }
      this.handWasPinching = false;
      return;
    }

    if (input.openPalmReset && this.phase === 'aiming' && this.isAiming) {
      this.resetAim();
      this.progressHint = 'Aim reset';
      this.pushHud(true);
      return;
    }

    if (this.phase === 'launched' && input.gesture === 'pinch' && !this.handWasPinching) {
      this.triggerBirdAbility();
      this.handWasPinching = true;
      return;
    }

    if (this.phase !== 'aiming' || !this.loadedBirdType) {
      this.handWasPinching = input.gesture === 'pinch';
      return;
    }

    const pinching = input.gesture === 'pinch';

    if (pinching && !this.handWasPinching && !this.mouseDown) {
      this.isAiming = true;
      this.aimSource = 'hand';
      this.handGrabX = input.cursorX;
      this.handGrabY = input.cursorY;
      this.handGrabScale = input.handScale;
      soundEngine.playGrab();
    }

    if (pinching && this.aimSource === 'hand' && this.isAiming) {
      const dx = (input.cursorX - this.handGrabX) * 440;
      const dy = (input.cursorY - this.handGrabY) * 380;
      const depthPull = (this.handGrabScale - input.handScale) * 520;

      let pullX = dx - depthPull;
      let pullY = dy;
      const len = Math.hypot(pullX, pullY);
      if (len > WORLD_2D.MAX_PULL) {
        pullX = (pullX / len) * WORLD_2D.MAX_PULL;
        pullY = (pullY / len) * WORLD_2D.MAX_PULL;
      }

      const tx = Math.min(WORLD_2D.SLING_X - 8, WORLD_2D.SLING_X + pullX);
      const ty = Math.min(WORLD_2D.GROUND_Y - 26, Math.max(260, WORLD_2D.POUCH_Y + pullY));
      this.pouchX += (tx - this.pouchX) * 0.35;
      this.pouchY += (ty - this.pouchY) * 0.35;

      this.updateLaunchVector();
      soundEngine.playStretch(this.powerPct / 100);
    }

    if (!pinching && this.handWasPinching && this.aimSource === 'hand' && this.isAiming) {
      this.launchBird();
    }

    this.handWasPinching = pinching;
  }

  private worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: (wx - this.camX) * this.camZoom + this.viewW * 0.5,
      y: (wy - this.camY) * this.camZoom + this.viewH * 0.5,
    };
  }

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.viewW * 0.5) / this.camZoom + this.camX,
      y: (sy - this.viewH * 0.5) / this.camZoom + this.camY,
    };
  }

  private handleResize = (): void => {
    this.viewW = this.container.clientWidth || window.innerWidth;
    this.viewH = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
  };

  private bindEvents(): void {
    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 2) {
        this.resetAim();
        return;
      }
      soundEngine.unlock();

      if (this.phase === 'launched') {
        this.triggerBirdAbility();
        return;
      }
      if (this.phase !== 'aiming' || !this.loadedBirdType) return;

      this.mouseDown = true;
      this.isAiming = true;
      this.aimSource = 'mouse';
      this.mouseStartX = e.clientX;
      this.mouseStartY = e.clientY;
      soundEngine.playGrab();
      this.canvas.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.mouseDown || this.aimSource !== 'mouse' || this.phase !== 'aiming') return;
      const wStart = this.screenToWorld(this.mouseStartX, this.mouseStartY);
      const wCur = this.screenToWorld(e.clientX, e.clientY);
      let dx = wCur.x - wStart.x;
      let dy = wCur.y - wStart.y;
      const len = Math.hypot(dx, dy);
      if (len > WORLD_2D.MAX_PULL) {
        dx = (dx / len) * WORLD_2D.MAX_PULL;
        dy = (dy / len) * WORLD_2D.MAX_PULL;
      }
      this.pouchX = Math.min(WORLD_2D.SLING_X - 6, WORLD_2D.SLING_X + dx);
      this.pouchY = Math.min(WORLD_2D.GROUND_Y - 26, Math.max(250, WORLD_2D.POUCH_Y + dy));
      this.updateLaunchVector();
      soundEngine.playStretch(this.powerPct / 100);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!this.mouseDown) return;
      this.mouseDown = false;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (this.aimSource === 'mouse' && this.isAiming && this.phase === 'aiming') {
        this.launchBird();
      }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    this.canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    this.canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('resize', this.handleResize);

    this.cleanupListeners = () => {
      this.canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      this.canvas.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('resize', this.handleResize);
    };
  }

  private updateCamera(rawDt: number): void {
    const baseZoom = Math.min(this.viewW / 1460, this.viewH / 760) * 1.02;
    let tx = 770;
    let ty = 400;
    let tz = baseZoom;

    if (this.phase === 'menu' || this.phase === 'level_select') {
      tx = 760 + Math.sin(this.elapsed * 0.25) * 120;
      ty = 385;
      tz = baseZoom * 1.02;
    } else if (this.phase === 'intro') {
      this.introTimer += rawDt;
      if (this.introTimer < 1.15) {
        tx = 1040;
        ty = 415;
        tz = baseZoom * 1.14;
      } else if (this.introTimer < 2.25) {
        tx = 760;
        ty = 400;
        tz = baseZoom;
      } else {
        this.phase = 'aiming';
        this.pushHud(true);
      }
    } else if (this.phase === 'aiming') {
      tx = 760 - (this.isAiming ? (this.powerPct / 100) * 35 : 0);
      ty = 398;
      tz = baseZoom;
    } else if (this.phase === 'launched' && this.activeBird) {
      const bx = this.activeBird.body.position.x;
      const by = this.activeBird.body.position.y;
      tx = Math.max(660, Math.min(1060, bx + 120));
      ty = Math.max(320, Math.min(430, by + 40));
      tz = baseZoom * 1.08;
    } else if (this.phase === 'settling') {
      tx = 1020;
      ty = 410;
      tz = baseZoom * 1.1;
    } else if (this.phase === 'victory' || this.phase === 'failed') {
      tx = 1020;
      ty = 400;
      tz = baseZoom * 1.06;
    }

    const alpha = 1 - Math.exp(-4.2 * rawDt);
    this.camX += (tx - this.camX) * alpha;
    this.camY += (ty - this.camY) * alpha;
    this.camZoom += (tz - this.camZoom) * alpha;

    if (this.shake > 0.1) {
      this.shake *= Math.exp(-9 * rawDt);
    } else {
      this.shake = 0;
    }
  }

  private stepSimulation(simDt: number, rawDt: number): void {
    const fixedSec = WORLD_2D.STEP_MS / 1000;
    this.accumulator = Math.min(this.accumulator + simDt, fixedSec * 4);

    while (this.accumulator >= fixedSec) {
      this.accumulator -= fixedSec;
      Matter.Engine.update(this.physics, WORLD_2D.STEP_MS);

      // Flush queued collisions safely AFTER Matter.Engine.update()!
      if (this.pendingCollisions.length > 0) {
        const list = this.pendingCollisions;
        this.pendingCollisions = [];
        for (const item of list) {
          this.processCollision(item.a, item.b, item.speed);
        }
      }
    }

    // Off-screen bounds cleanup
    for (const blk of this.blocks) {
      if (!blk.destroyed && (blk.body.position.x > 1900 || blk.body.position.x < -300 || blk.body.position.y > 900)) {
        this.destroyBlock(blk, false);
      }
    }
    for (const pig of this.pigs) {
      if (pig.destroyed) continue;
      pig.blinkTimer -= rawDt;
      if (pig.blinkTimer <= 0) {
        pig.blinkDuration = 0.14;
        pig.blinkTimer = 2.2 + Math.random() * 2.8;
      } else if (pig.blinkDuration > 0) {
        pig.blinkDuration -= rawDt;
      }
      if (pig.body.position.x > 1900 || pig.body.position.x < -250 || pig.body.position.y > 850) {
        this.damagePig(pig, 999);
      }
    }

    // Airborne trail & Boomer auto-detonate timer
    if (this.activeBird && this.activeBird.visible) {
      const b = this.activeBird;
      this.trailTimer += simDt;
      if (this.trailTimer > 0.05 && b.body.speed > 3.2 && this.trailDots.length < 36) {
        this.trailTimer = 0;
        this.trailDots.push({
          x: b.body.position.x,
          y: b.body.position.y,
          r: 3.5 + (this.trailDots.length % 2) * 2.5,
        });
      }
      if (b.autoBoomTimer > 0 && !b.abilityUsed) {
        b.autoBoomTimer -= simDt;
        if (b.autoBoomTimer <= 0) {
          this.triggerBirdAbility();
        }
      }
    }

    // Particles & rings
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += simDt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * (simDt * 60);
      p.x += p.vx * (simDt * 60);
      p.y += p.vy * (simDt * 60);
      p.rot += p.vRot * (simDt * 60);
      p.alpha = 1 - p.life / p.maxLife;
      if (p.y > WORLD_2D.GROUND_Y - 4) {
        p.y = WORLD_2D.GROUND_Y - 4;
        p.vy *= -0.35;
        p.vx *= 0.72;
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.radius += (r.maxRadius - r.radius) * Math.min(1, simDt * 11);
      r.alpha -= simDt * 2.1;
      if (r.alpha <= 0) this.rings.splice(i, 1);
    }

    // Floating score popups tracking world positions
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.age += rawDt;
      if (pop.age > 0.98) {
        this.popups.splice(i, 1);
      } else {
        const sp = this.worldToScreen(pop.wx, pop.wy);
        pop.x = sp.x;
        pop.y = sp.y;
      }
    }

    // Win/Lose/Next-bird state transitions
    if (this.phase === 'launched' || this.phase === 'settling') {
      this.settleTimer += rawDt;
      const pigsAlive = this.pigs.filter((p) => !p.destroyed).length;
      if (pigsAlive === 0 && this.slowMoTimer <= 0.12) {
        this.finishVictory();
        return;
      }

      const birdSpeed = this.activeBird && this.activeBird.visible ? this.activeBird.body.speed : 0;
      const birdOut =
        !this.activeBird ||
        !this.activeBird.visible ||
        this.activeBird.body.position.x > 1680 ||
        this.activeBird.body.position.x < -120 ||
        this.activeBird.body.position.y > 760;

      const movingBlocks = this.blocks.some((bl) => !bl.destroyed && bl.body.speed > 0.75);
      const movingPigs = this.pigs.some((pg) => !pg.destroyed && pg.body.speed > 0.65);

      if ((birdSpeed < 0.85 || birdOut) && !movingBlocks && !movingPigs) {
        this.quietTimer += rawDt;
      } else {
        this.quietTimer = 0;
      }

      if (this.phase === 'launched' && (birdOut || birdSpeed < 1.1 || this.settleTimer > 4.2)) {
        this.phase = 'settling';
      }

      if (this.quietTimer > 0.8 || this.settleTimer > 6.2) {
        if (pigsAlive === 0) {
          this.finishVictory();
        } else if (this.birdsQueue.length > 0) {
          if (this.activeBird && this.activeBird.visible) {
            Matter.Composite.remove(this.physics.world, this.activeBird.body);
          }
          this.activeBird = null;
          this.loadNextBird();
          this.phase = 'aiming';
          this.pushHud(true);
        } else {
          this.phase = 'failed';
          soundEngine.playFail();
          this.pushHud(true);
        }
      }
    }
  }

  private finishVictory(): void {
    if (this.phase === 'victory') return;
    this.phase = 'victory';
    this.bonusBirds = this.birdsQueue.length + (this.loadedBirdType ? 1 : 0);
    this.score += this.bonusBirds * 3500;

    const [t1, t2, t3] = this.level.starThresholds;
    this.starsEarned = this.score >= t3 ? 3 : this.score >= t2 ? 2 : this.score >= t1 ? 1 : 1;

    const saved = saveLevelProgress(this.level.id, this.starsEarned, this.score);
    this.bestScore = saved[this.level.id]?.bestScore ?? this.score;
    soundEngine.playVictory(this.starsEarned);
    this.pushHud(true);
  }

  private drawTrajectory(ctx: CanvasRenderingContext2D): void {
    const pull = Math.hypot(WORLD_2D.SLING_X - this.pouchX, WORLD_2D.POUCH_Y - this.pouchY);
    if (!this.isAiming || pull < WORLD_2D.MIN_PULL) return;

    // Exact discrete Matter.js step prediction so dots match real flight!
    let x = this.pouchX;
    let y = this.pouchY;
    let vx = this.launchVx;
    let vy = this.launchVy;
    const gStep = WORLD_2D.GRAVITY_SCALE * WORLD_2D.STEP_MS * WORLD_2D.STEP_MS;
    const drag = 1 - WORLD_2D.AIR_DRAG;

    const powerRatio = Math.min(1, pull / WORLD_2D.MAX_PULL);
    const hue = Math.round(115 - powerRatio * 95);
    let landedX: number | null = null;

    for (let step = 1; step <= 98; step++) {
      vx *= drag;
      vy = vy * drag + gStep;
      x += vx;
      y += vy;

      if (y >= WORLD_2D.GROUND_Y - 10) {
        landedX = x;
        break;
      }

      if (step % 4 === 0) {
        const idx = step / 4;
        const alpha = Math.max(0.2, 0.96 - idx * 0.032);
        const r = Math.max(3.5, 7.2 - idx * 0.14);
        ctx.fillStyle = `hsla(${hue}, 95%, 65%, ${alpha})`;
        ctx.strokeStyle = `rgba(15, 23, 42, ${alpha * 0.6})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    if (landedX !== null) {
      const pulse = 1 + Math.sin(this.elapsed * 8) * 0.14;
      ctx.save();
      ctx.translate(landedX, WORLD_2D.GROUND_Y);
      ctx.scale(pulse, pulse * 0.35);
      ctx.strokeStyle = `hsl(${hue}, 95%, 62%)`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Parallax sky + sun + clouds
    drawSkyBackdrop(ctx, this.viewW, this.viewH, this.level.theme, this.elapsed, this.camX);

    // World camera transform + subtle impact screen shake
    const sx = this.shake > 0 ? Math.sin(this.elapsed * 62) * this.shake : 0;
    const sy = this.shake > 0 ? Math.cos(this.elapsed * 71) * this.shake * 0.7 : 0;

    ctx.save();
    ctx.translate(this.viewW * 0.5 + sx, this.viewH * 0.5 + sy);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    // Mountains, hills, windmill, trees, fence, turf
    drawWorldScenery(ctx, this.level.theme, this.elapsed, this.camX);

    // Queued birds waiting cheerfully behind the slingshot
    this.birdsQueue.forEach((bt, i) => {
      const r = BIRD_META[bt].radius;
      const bx = WORLD_2D.SLING_X - 78 - i * 52;
      const hop = Math.abs(Math.sin(this.elapsed * 3.2 + i * 1.15)) * 10;
      ctx.save();
      ctx.translate(bx, WORLD_2D.GROUND_Y - r - hop);
      ctx.fillStyle = 'rgba(15,23,42,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, r + hop + 2, r * 0.72, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      drawBird2D(ctx, bt, this.elapsed);
      ctx.restore();
    });

    // Trajectory dots behind active structures/bird
    this.drawTrajectory(ctx);

    // Slingshot BACK fork + BACK elastic band
    drawSlingshotBack(ctx, this.pouchX, this.pouchY);

    // Bird currently loaded in slingshot pouch
    if (this.loadedBirdType) {
      ctx.save();
      ctx.translate(this.pouchX, this.pouchY);
      if (this.isAiming) {
        const aimAngle = Math.atan2(this.launchVy, Math.max(0.1, this.launchVx));
        ctx.rotate(aimAngle * 0.55);
      }
      drawBird2D(ctx, this.loadedBirdType, this.elapsed);
      ctx.restore();
    }

    // Slingshot FRONT fork + FRONT elastic band + leather pouch
    drawSlingshotFront(ctx, this.pouchX, this.pouchY);

    // Destructible blocks
    for (const blk of this.blocks) {
      if (blk.destroyed) continue;
      ctx.save();
      ctx.translate(blk.body.position.x, blk.body.position.y);
      ctx.rotate(blk.body.angle);
      drawBlock2D(ctx, blk.w, blk.h, blk.material, blk.damaged);
      ctx.restore();
    }

    // Pigs
    for (const pig of this.pigs) {
      if (pig.destroyed) continue;
      ctx.save();
      ctx.translate(pig.body.position.x, pig.body.position.y);
      ctx.rotate(pig.body.angle);
      drawPig2D(ctx, pig.type, pig.blinkDuration > 0);
      ctx.restore();
    }

    // Flight trail puffs
    for (const dot of this.trailDots) {
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.strokeStyle = 'rgba(15,23,42,0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Active launched bird
    if (this.activeBird && this.activeBird.visible) {
      ctx.save();
      ctx.translate(this.activeBird.body.position.x, this.activeBird.body.position.y);
      ctx.rotate(this.activeBird.body.angle);
      drawBird2D(ctx, this.activeBird.type, this.elapsed);
      ctx.restore();
    }

    // Shockwave rings
    for (const r of this.rings) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.alpha);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Debris particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'shard') {
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.6, p.size * 0.7);
        ctx.lineTo(-p.size * 0.6, p.size * 0.4);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  private pushHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 55) return;
    this.lastHudPush = now;

    this.onHudUpdate({
      phase: this.phase,
      levelId: this.level.id,
      levelName: this.level.name,
      levelSubtitle: this.level.subtitle,
      theme: this.level.theme,
      score: this.score,
      bestScore: this.bestScore,
      pigsAlive: this.pigs.filter((p) => !p.destroyed).length,
      pigsTotal: this.pigs.length,
      birdsRemaining: [...this.birdsQueue],
      activeBird: this.phase === 'launched' ? (this.activeBird?.type ?? null) : this.loadedBirdType,
      abilityReady:
        this.phase === 'launched' &&
        !!this.activeBird &&
        this.activeBird.visible &&
        !this.activeBird.abilityUsed &&
        this.activeBird.type !== 'ruby',
      isAiming: this.isAiming,
      aimSource: this.aimSource,
      powerPct: this.powerPct,
      yawDeg: 0,
      pitchDeg: this.pitchDeg,
      slowMotion: this.slowMoTimer > 0.05,
      starsEarned: this.starsEarned,
      bonusBirds: this.bonusBirds,
      handCursor: { ...this.handCursor },
      popups: this.popups.map((p) => ({
        id: p.id,
        text: p.text,
        x: p.x,
        y: p.y,
        color: p.color,
        scale: p.scale,
      })),
      muted: soundEngine.isMuted(),
      progressHint: this.progressHint,
    });
  }

  private loop = (ts: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    if (this.slowMoTimer > 0) this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
    if (this.slowMoCooldown > 0) this.slowMoCooldown = Math.max(0, this.slowMoCooldown - rawDt);
    const timeScale = this.slowMoTimer > 0 ? 0.28 : 1.0;
    const simDt = rawDt * timeScale;
    this.elapsed += simDt;

    this.stepSimulation(simDt, rawDt);
    this.updateCamera(rawDt);
    this.render();
    this.pushHud(false);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.cleanupListeners();
    this.clearLevel();
    Matter.Engine.clear(this.physics);
  }
}
