import Matter from 'matter-js';
import { soundEngine } from './audio';
import { BirdAbilitySystem } from './BirdAbilitySystem';
import {
  CollisionSystem,
  type ActiveBirdEntity,
  type BlockEntity,
  type CollisionContext,
  type PigEntity,
} from './CollisionSystem';
import { GameStateManager } from './GameStateManager';
import { ParticleSystem } from './ParticleSystem';
import { dedupeBirdSquad } from './levels';
import {
  drawBird2D,
  drawBlock2D,
  drawPig2D,
  drawSkyBackdrop,
  drawSlingshotBack,
  drawSlingshotFront,
  drawTerrainPlatform2D,
  drawWorldScenery,
} from './renderer2d';
import {
  BIRD_META,
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type BlockMaterial,
  type BlockShape,
  type GameHudSnapshot,
  type GamePhase,
  type HandInputState,
  type PigType,
  type PlatformDef,
  type PredictedTarget,
} from './types';

interface PlatformEntity extends PlatformDef {
  body: Matter.Body;
}

export class FeatherFling2DEngine {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: GameHudSnapshot) => void;

  // Extracted subsystems
  private readonly particles = new ParticleSystem();
  private readonly collisions = new CollisionSystem();
  private readonly abilities = new BirdAbilitySystem();
  private readonly state = new GameStateManager();

  // Matter.js 2D physics
  private physics!: Matter.Engine;
  private bodyToBlock = new Map<number, BlockEntity>();
  private bodyToPig = new Map<number, PigEntity>();

  // Entities
  private platforms: PlatformEntity[] = [];
  private blocks: BlockEntity[] = [];
  private pigs: PigEntity[] = [];
  private activeBird: ActiveBirdEntity | null = null;
  private extraBirds: ActiveBirdEntity[] = [];
  private birdsQueue: BirdType[] = [];
  private activeSquadOverride: BirdType[] | null = null;
  private loadedBirdType: BirdType | null = null;
  private nextEntityId = 1;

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

  // Camera framing (in logical world coords)
  private camX = 760;
  private camY = 390;
  private camZoom = 1;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;
  private shake = 0;
  private hitStopTimer = 0;

  // Aiming feedback & shot diagnostics
  private predictedTarget: PredictedTarget = 'none';
  private lastShotTrail: Array<{ x: number; y: number }> = [];
  private birdsTotal = 0;
  private birdsUsed = 0;
  private abilitiesUsed = 0;
  private currentShotHitPig = false;
  private currentShotHitBlock = false;
  private currentShotHitTnt = false;
  private currentShotAbilityUsed = false;
  private currentShotMaxX = 0;
  private shotFeedback = '';

  // Loop & HUD throttling
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private accumulator = 0;
  private trailTimer = 0;
  private lastHudPush = 0;
  private lastHudSnapshot: GameHudSnapshot | null = null;
  private tabHidden = typeof document !== 'undefined' ? document.hidden : false;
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
    if (!this.tabHidden) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  private get score(): number {
    return this.state.score;
  }

  private set score(value: number) {
    this.state.score = value;
  }

  private addShake = (amount: number): void => {
    this.shake = Math.max(this.shake, amount);
  };

  private addHitStop = (duration: number): void => {
    this.hitStopTimer = Math.max(this.hitStopTimer, duration);
  };

  private onShotEvent = (kind: 'pig' | 'block' | 'tnt' | 'ground'): void => {
    if (kind === 'pig') this.currentShotHitPig = true;
    else if (kind === 'tnt') this.currentShotHitTnt = true;
    else if (kind === 'block') this.currentShotHitBlock = true;
  };

  private triggerSlowMo = (duration: number, force = false): void => {
    if (this.state.triggerSlowMo(duration, force)) {
      soundEngine.playSlowMo();
    }
  };

  private addPopupScore = (
    points: number,
    wx: number,
    wy: number,
    text: string,
    color: string,
    scale = 1,
  ): void => {
    this.state.addScore(points);
    this.particles.addPopup(
      wx,
      wy,
      text,
      color,
      scale,
      this.worldToScreenX(wx),
      this.worldToScreenY(wy),
    );
  };

  private getCollisionContext(): CollisionContext {
    return {
      world: this.physics.world,
      blocks: this.blocks,
      pigs: this.pigs,
      bodyToBlock: this.bodyToBlock,
      bodyToPig: this.bodyToPig,
      activeBird: this.activeBird,
      extraBirds: this.extraBirds,
      countAlivePigs: this.countAlivePigs,
      addShake: this.addShake,
      addHitStop: this.addHitStop,
      triggerSlowMo: this.triggerSlowMo,
      onShotEvent: this.onShotEvent,
      spawnBurst: (x, y, color, count, shape, speed) =>
        this.particles.spawnBurst(x, y, color, count, shape, speed),
      spawnRing: (x, y, radius, maxRadius, alpha, color, opts) =>
        this.particles.spawnRing(x, y, radius, maxRadius, alpha, color, opts),
      addPopupScore: this.addPopupScore,
    };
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
      if (
        this.state.phase === 'menu' ||
        this.state.phase === 'intro' ||
        this.state.phase === 'level_select'
      ) {
        return;
      }
      this.collisions.enqueuePairs(event.pairs);
    });
  }

  private clearLevel(): void {
    for (const plat of this.platforms) {
      Matter.Composite.remove(this.physics.world, plat.body);
    }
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
    for (const eb of this.extraBirds) {
      if (eb.visible) {
        Matter.Composite.remove(this.physics.world, eb.body);
      }
    }

    this.platforms = [];
    this.blocks = [];
    this.pigs = [];
    this.extraBirds = [];
    this.bodyToBlock.clear();
    this.bodyToPig.clear();
    this.collisions.resetQueue();
    this.particles.clear();
    this.shake = 0;
    this.hitStopTimer = 0;
    this.lastShotTrail = [];
    this.predictedTarget = 'none';
  }

  public loadLevel(
    levelId: number,
    targetPhase: GamePhase = 'intro',
    customBirds?: BirdType[] | null,
  ): void {
    this.clearLevel();
    const def = this.state.loadLevelState(levelId, targetPhase);
    if (customBirds && customBirds.length > 0) {
      const sanitized = dedupeBirdSquad(customBirds, def.birds.length);
      this.activeSquadOverride = sanitized.slice();
      this.birdsQueue = sanitized.slice();
    } else if (customBirds === null) {
      this.activeSquadOverride = null;
      this.birdsQueue = dedupeBirdSquad(def.birds, def.birds.length);
    } else {
      this.birdsQueue = dedupeBirdSquad(def.birds, def.birds.length);
    }
    this.birdsTotal = this.birdsQueue.length;
    this.birdsUsed = 0;
    this.abilitiesUsed = 0;
    this.shotFeedback = '';
    this.resetAim();

    if (def.platforms) {
      for (const pl of def.platforms) {
        this.spawnPlatform(pl);
      }
    }
    for (const bd of def.blocks) {
      this.spawnBlock(bd.x, bd.y, bd.w, bd.h, bd.material, bd.angle ?? 0, bd.shape ?? 'rect');
    }
    for (const pd of def.pigs) {
      this.spawnPig(pd.x, pd.y, pd.type);
    }

    this.loadNextBird();
    this.pushHud(true);
  }

  private spawnPlatform(pl: PlatformDef): void {
    const body = Matter.Bodies.rectangle(pl.x, pl.topY + pl.h / 2, pl.w, pl.h, {
      isStatic: true,
      friction: 0.85,
      restitution: 0.2,
      label: 'ground',
    });
    this.platforms.push({ ...pl, body });
    Matter.Composite.add(this.physics.world, body);
  }

  private spawnBlock(
    x: number,
    y: number,
    w: number,
    h: number,
    material: BlockMaterial,
    angle: number,
    shape: BlockShape = 'rect',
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
      sleepThreshold: 75,
      label: `block:${material}`,
    });
    Matter.Sleeping.set(body, true);

    const entity: BlockEntity = {
      id: this.nextEntityId++,
      material,
      shape,
      body,
      w,
      h,
      hp: maxHp,
      maxHp,
      damageStage: 0,
      flashTimer: 0,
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
      sleepThreshold: 75,
      label: `pig:${type}`,
    });
    Matter.Sleeping.set(body, true);

    const entity: PigEntity = {
      id: this.nextEntityId++,
      type,
      body,
      hp: stats.hp,
      maxHp: stats.hp,
      flashTimer: 0,
      destroyed: false,
      blinkTimer: 1.5 + Math.random() * 2.5,
      blinkDuration: 0,
    };
    this.pigs.push(entity);
    this.bodyToPig.set(body.id, entity);
    Matter.Composite.add(this.physics.world, body);
  }

  private countAlivePigs = (): number => {
    let alive = 0;
    for (let i = 0; i < this.pigs.length; i++) {
      if (!this.pigs[i].destroyed) alive++;
    }
    return alive;
  };

  private loadNextBird(): void {
    this.loadedBirdType = this.birdsQueue.shift() ?? null;
    this.pouchX = WORLD_2D.SLING_X;
    this.pouchY = WORLD_2D.POUCH_Y;
  }

  public startGame(levelId?: number, customBirds?: BirdType[]): void {
    soundEngine.unlock();
    this.loadLevel(levelId ?? this.state.level.id, 'intro', customBirds ?? null);
  }

  public restartLevel(): void {
    soundEngine.unlock();
    this.loadLevel(this.state.level.id, 'aiming', this.activeSquadOverride);
  }

  public nextLevel(): void {
    soundEngine.unlock();
    this.loadLevel(this.state.getNextLevelId(), 'intro', null);
  }

  public openMenu(): void {
    this.state.phase = 'menu';
    this.resetAim();
    this.pushHud(true);
  }

  public openLevelSelect(): void {
    this.state.phase = 'level_select';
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
    this.predictedTarget = 'none';
  }

  private updateLaunchVector(): void {
    const dx = WORLD_2D.SLING_X - this.pouchX;
    const dy = WORLD_2D.POUCH_Y - this.pouchY;
    const pull = Math.hypot(dx, dy);
    this.powerPct = Math.round(Math.min(100, (pull / WORLD_2D.MAX_PULL) * 100));
    this.launchVx = dx * WORLD_2D.LAUNCH_SPEED_SCALE;
    this.launchVy = dy * WORLD_2D.LAUNCH_SPEED_SCALE;
    this.pitchDeg = Math.round(
      (Math.atan2(-this.launchVy, Math.max(0.01, this.launchVx)) * 180) / Math.PI,
    );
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
    this.particles.clearTrail();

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
      slamActive: false,
      slamLanded: false,
      redFlareDone: false,
    };

    this.birdsUsed++;
    this.currentShotHitPig = false;
    this.currentShotHitBlock = false;
    this.currentShotHitTnt = false;
    this.currentShotAbilityUsed = false;
    this.currentShotMaxX = this.pouchX;
    this.predictedTarget = 'none';

    soundEngine.playLaunch(Math.min(1, pull / WORLD_2D.MAX_PULL));

    this.pouchX = WORLD_2D.SLING_X;
    this.pouchY = WORLD_2D.POUCH_Y;
    this.isAiming = false;
    this.aimSource = 'none';
    this.powerPct = 0;
    this.state.resetShotTimers();
    this.trailTimer = 0;
    this.state.phase = 'launched';
    this.pushHud(true);
  }

  public triggerBirdAbility(): void {
    const activated = this.abilities.tryActivate(this.state.phase, this.activeBird, {
      world: this.physics.world,
      addShake: this.addShake,
      addHitStop: this.addHitStop,
      spawnBurst: (x, y, color, count, shape, speed) =>
        this.particles.spawnBurst(x, y, color, count, shape, speed),
      spawnRing: (x, y, radius, maxRadius, alpha, color, opts) =>
        this.particles.spawnRing(x, y, radius, maxRadius, alpha, color, opts),
      spawnStreak: (x, y, angle, color, count, length) =>
        this.particles.spawnStreak(x, y, angle, color, count, length),
      triggerExplosion: (x, y, radius, strength, isTnt) =>
        this.collisions.triggerExplosion(
          x,
          y,
          radius,
          strength,
          isTnt,
          this.getCollisionContext(),
        ),
      spawnExtraBird: (type, x, y, vx, vy) => {
        const meta = BIRD_META[type];
        const body = Matter.Bodies.circle(x, y, meta.radius, {
          density: meta.density,
          restitution: 0.42,
          friction: 0.45,
          frictionAir: WORLD_2D.AIR_DRAG,
          label: `bird:${type}:extra`,
        });
        Matter.Body.setVelocity(body, { x: vx, y: vy });
        Matter.Composite.add(this.physics.world, body);
        this.extraBirds.push({
          type,
          body,
          abilityUsed: true,
          visible: true,
          autoBoomTimer: -1,
          spawnIndex: this.extraBirds.length + 1,
        });
      },
      spawnEgg: (x, y, vx, vy) => {
        const body = Matter.Bodies.circle(x, y, 14, {
          density: 0.0052,
          restitution: 0.2,
          friction: 0.4,
          frictionAir: 0.001,
          label: 'bird:egg',
        });
        Matter.Body.setVelocity(body, { x: vx, y: vy });
        Matter.Composite.add(this.physics.world, body);
        this.extraBirds.push({
          type: 'matilda',
          body,
          abilityUsed: true,
          visible: true,
          autoBoomTimer: -1,
          isEgg: true,
        });
      },
      applyRadialPush: (x, y, radius, forceX, forceY, damage = 0, liftMode = false) => {
        const colCtx = this.getCollisionContext();
        this.collisions.wakeAll(colCtx);
        for (const blk of this.blocks) {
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
            if (damage > 0) this.collisions.damageBlock(blk, damage * falloff, colCtx);
          }
        }
        for (const pig of this.pigs) {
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
            if (damage > 0) this.collisions.damagePig(pig, damage * falloff, colCtx);
          }
        }
      },
      addPopupScore: this.addPopupScore,
    });
    if (activated) {
      this.abilitiesUsed++;
      this.currentShotAbilityUsed = true;
      this.pushHud(true);
    }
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

    if (input.openPalmReset && this.state.phase === 'aiming' && this.isAiming) {
      this.resetAim();
      this.state.setHint('Aim reset');
      this.pushHud(true);
      return;
    }

    if (this.state.phase === 'launched' && input.gesture === 'pinch' && !this.handWasPinching) {
      this.triggerBirdAbility();
      this.handWasPinching = true;
      return;
    }

    if (this.state.phase !== 'aiming' || !this.loadedBirdType) {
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

  private worldToScreenX = (wx: number): number => {
    return (wx - this.camX) * this.camZoom + this.viewW * 0.5;
  };

  private worldToScreenY = (wy: number): number => {
    return (wy - this.camY) * this.camZoom + this.viewH * 0.5;
  };

  private worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: this.worldToScreenX(wx),
      y: this.worldToScreenY(wy),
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

      if (this.state.phase === 'launched') {
        this.triggerBirdAbility();
        return;
      }
      if (this.state.phase !== 'aiming' || !this.loadedBirdType) return;

      this.mouseDown = true;
      this.isAiming = true;
      this.aimSource = 'mouse';
      this.mouseStartX = e.clientX;
      this.mouseStartY = e.clientY;
      soundEngine.playGrab();
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer is not actively tracked (e.g., synthetic pointer events)
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.mouseDown || this.aimSource !== 'mouse' || this.state.phase !== 'aiming') return;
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
      if (this.aimSource === 'mouse' && this.isAiming && this.state.phase === 'aiming') {
        this.launchBird();
      }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onVisibilityChange = () => {
      this.tabHidden = document.hidden;
      if (this.tabHidden) {
        if (this.rafId) {
          cancelAnimationFrame(this.rafId);
          this.rafId = 0;
        }
      } else if (!this.disposed && !this.rafId) {
        this.lastTs = performance.now();
        this.rafId = requestAnimationFrame(this.loop);
      }
    };

    this.canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    this.canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', onVisibilityChange);

    this.cleanupListeners = () => {
      this.canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      this.canvas.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('resize', this.handleResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }

  private updateCamera(rawDt: number): void {
    const baseZoom = Math.min(this.viewW / 1460, this.viewH / 760) * 1.02;
    let tx = 770;
    let ty = 400;
    let tz = baseZoom;

    if (this.state.phase === 'menu' || this.state.phase === 'level_select') {
      tx = 760 + Math.sin(this.elapsed * 0.25) * 120;
      ty = 385;
      tz = baseZoom * 1.02;
    } else if (this.state.phase === 'intro') {
      const stage = this.state.tickIntro(rawDt);
      if (stage === 'pan_fort') {
        tx = 1040;
        ty = 415;
        tz = baseZoom * 1.14;
      } else if (stage === 'pan_back') {
        tx = 760;
        ty = 400;
        tz = baseZoom;
      } else {
        this.pushHud(true);
      }
    } else if (this.state.phase === 'aiming') {
      tx = 760 - (this.isAiming ? (this.powerPct / 100) * 35 : 0);
      ty = 398;
      tz = baseZoom;
    } else if (this.state.phase === 'launched' && this.activeBird) {
      const bx = this.activeBird.body.position.x;
      const by = this.activeBird.body.position.y;
      tx = Math.max(660, Math.min(1060, bx + 120));
      ty = Math.max(320, Math.min(430, by + 40));
      tz = baseZoom * 1.08;
    } else if (this.state.phase === 'settling') {
      tx = 1020;
      ty = 410;
      tz = baseZoom * 1.1;
    } else if (this.state.phase === 'victory' || this.state.phase === 'failed') {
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
      this.collisions.flush(this.getCollisionContext());
    }

    this.state.tickHint(rawDt);

    // Off-screen bounds cleanup & impact flash timers
    const colCtx = this.getCollisionContext();
    for (let i = 0; i < this.blocks.length; i++) {
      const blk = this.blocks[i];
      if (blk.destroyed) continue;
      if (blk.flashTimer > 0) blk.flashTimer = Math.max(0, blk.flashTimer - rawDt);
      if (blk.body.position.x > 1900 || blk.body.position.x < -300 || blk.body.position.y > 900) {
        this.collisions.destroyBlock(blk, false, colCtx);
      }
    }
    for (let i = 0; i < this.pigs.length; i++) {
      const pig = this.pigs[i];
      if (pig.destroyed) continue;
      if (pig.flashTimer > 0) pig.flashTimer = Math.max(0, pig.flashTimer - rawDt);
      pig.blinkTimer -= rawDt;
      if (pig.blinkTimer <= 0) {
        pig.blinkDuration = 0.14;
        pig.blinkTimer = 2.2 + Math.random() * 2.8;
      } else if (pig.blinkDuration > 0) {
        pig.blinkDuration -= rawDt;
      }
      if (pig.body.position.x > 1900 || pig.body.position.x < -250 || pig.body.position.y > 850) {
        this.collisions.damagePig(pig, 999, colCtx);
      }
    }

    // Airborne trail & Boomer auto-detonate timer
    if (this.activeBird && this.activeBird.visible) {
      const b = this.activeBird;
      if (b.body.position.x > this.currentShotMaxX) {
        this.currentShotMaxX = b.body.position.x;
      }
      this.trailTimer += simDt;
      const trailGap = this.abilities.getTrailInterval(b);
      if (this.trailTimer > trailGap && b.body.speed > 3.2) {
        this.trailTimer = 0;
        const r =
          (b.type === 'terence' && b.abilityUsed ? 6 : 3.5) +
          (this.particles.trailDots.length % 2) * 2.5;
        this.particles.pushTrailDot(
          b.body.position.x,
          b.body.position.y,
          r,
          this.abilities.getTrailColor(b),
        );
      }
      this.abilities.tickAutoBoom(b, simDt, () => this.triggerBirdAbility());
    }

    this.particles.update(simDt, rawDt, this.worldToScreenX, this.worldToScreenY);

    // Win/Lose/Next-bird state transitions
    if (this.state.phase === 'launched' || this.state.phase === 'settling') {
      const pigsAlive = this.countAlivePigs();
      const birdSpeed = this.activeBird && this.activeBird.visible ? this.activeBird.body.speed : 0;
      const activeEggFalling = this.extraBirds.some(
        (eb) => eb.visible && eb.isEgg && eb.body.position.y < 760,
      );
      const birdOut =
        !activeEggFalling &&
        (!this.activeBird ||
          !this.activeBird.visible ||
          this.activeBird.body.position.x > 1680 ||
          this.activeBird.body.position.x < -120 ||
          this.activeBird.body.position.y > 760);

      let movingBlocks = false;
      for (let i = 0; i < this.blocks.length; i++) {
        const bl = this.blocks[i];
        if (!bl.destroyed && bl.body.speed > 0.75) {
          movingBlocks = true;
          break;
        }
      }
      let movingPigs = false;
      if (!movingBlocks) {
        for (let i = 0; i < this.pigs.length; i++) {
          const pg = this.pigs[i];
          if (!pg.destroyed && pg.body.speed > 0.65) {
            movingPigs = true;
            break;
          }
        }
      }

      const outcome = this.state.evaluateShotEnd(
        rawDt,
        pigsAlive,
        birdSpeed,
        birdOut,
        movingBlocks,
        movingPigs,
        this.birdsQueue.length,
      );

      if (outcome === 'victory') {
        this.finishVictory();
      } else if (outcome === 'next_bird') {
        this.saveLastShotGhost();
        this.evaluateShotFeedback(this.activeBird?.type ?? null);
        if (this.activeBird && this.activeBird.visible) {
          Matter.Composite.remove(this.physics.world, this.activeBird.body);
        }
        for (const eb of this.extraBirds) {
          if (eb.visible) Matter.Composite.remove(this.physics.world, eb.body);
        }
        this.extraBirds = [];
        this.activeBird = null;
        this.loadNextBird();
        this.state.phase = 'aiming';
        this.pushHud(true);
      } else if (outcome === 'failed') {
        this.saveLastShotGhost();
        this.evaluateShotFeedback(this.activeBird?.type ?? null);
        this.state.markFailed();
        this.particles.spawnBurst(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y - 20, '#94a3b8', 10, 'circle', 3.2);
        soundEngine.playFail();
        this.pushHud(true);
      }
    }
  }

  private saveLastShotGhost(): void {
    const dots = this.particles.trailDots;
    if (dots.length < 2) return;
    const saved: Array<{ x: number; y: number }> = [];
    const stride = dots.length > 26 ? 2 : 1;
    for (let i = 0; i < dots.length; i += stride) {
      saved.push({ x: dots[i].x, y: dots[i].y });
    }
    this.lastShotTrail = saved;
  }

  private getFortBounds(): { minX: number; maxX: number } {
    let minX = 1400;
    let maxX = 800;
    for (let i = 0; i < this.blocks.length; i++) {
      const bl = this.blocks[i];
      if (bl.destroyed) continue;
      if (bl.body.position.x < minX) minX = bl.body.position.x;
      if (bl.body.position.x > maxX) maxX = bl.body.position.x;
    }
    for (let i = 0; i < this.pigs.length; i++) {
      const pg = this.pigs[i];
      if (pg.destroyed) continue;
      if (pg.body.position.x < minX) minX = pg.body.position.x;
      if (pg.body.position.x > maxX) maxX = pg.body.position.x;
    }
    return { minX, maxX };
  }

  private evaluateShotFeedback(birdType: BirdType | null): void {
    const { minX, maxX } = this.getFortBounds();
    let msg = '';
    if (this.currentShotHitTnt) {
      msg = 'TNT triggered — huge chain reaction!';
    } else if (this.currentShotHitPig) {
      msg = 'Direct hit on a pig!';
    } else if (!this.currentShotHitBlock) {
      if (this.currentShotMaxX < minX - 45) {
        msg = 'Too short — pull back farther or aim higher';
      } else if (this.currentShotMaxX > maxX + 80) {
        msg = 'Overshot — ease up on power or lower your arc';
      } else {
        msg = 'Narrow miss — compare against the dashed arc';
      }
    } else if (birdType && birdType !== 'red' && !this.currentShotAbilityUsed) {
      msg = `Tip: tap mid-air for ${BIRD_META[birdType].name}'s ${BIRD_META[birdType].abilityLabel}`;
    } else {
      msg = 'Solid strike — follow your dashed arc to finish';
    }
    this.shotFeedback = msg;
    this.state.setHint(msg, 2.2);
  }

  private countDestroyedBlocks(): number {
    let n = 0;
    for (let i = 0; i < this.blocks.length; i++) {
      if (this.blocks[i].destroyed) n++;
    }
    return n;
  }

  private finishVictory(): void {
    const bonusBirds = this.birdsQueue.length + (this.loadedBirdType ? 1 : 0);
    const result = this.state.finishVictory(bonusBirds);
    if (result.alreadyVictory) return;

    // Celebratory particle burst over the cleared fort
    const cx = 1020;
    const cy = 360;
    if (result.starsEarned >= 1) {
      this.particles.spawnBurst(cx, cy, '#facc15', 18, 'rect', 7.5);
      this.particles.spawnBurst(cx - 120, cy + 20, '#38bdf8', 12, 'rect', 6.5);
      this.particles.spawnBurst(cx + 120, cy + 20, '#4ade80', 12, 'rect', 6.5);
    } else {
      this.particles.spawnBurst(cx, cy, '#e2e8f0', 14, 'circle', 5.2);
    }

    soundEngine.playVictory(result.starsEarned);
    this.pushHud(true);
  }

  private detectTrajectoryHit(
    x: number,
    y: number,
    birdRadius: number,
  ): PredictedTarget | null {
    // 1. Living pigs (circle vs circle)
    for (let i = 0; i < this.pigs.length; i++) {
      const pig = this.pigs[i];
      if (pig.destroyed) continue;
      const pr = PIG_STATS[pig.type].radius + birdRadius * 0.72;
      const dx = x - pig.body.position.x;
      const dy = y - pig.body.position.y;
      if (dx * dx + dy * dy <= pr * pr) return 'pig';
    }

    // 2. Undestroyed blocks (rotated local-box check with forgiving bird radius pad)
    const pad = birdRadius * 0.65;
    for (let i = 0; i < this.blocks.length; i++) {
      const blk = this.blocks[i];
      if (blk.destroyed) continue;
      const dx = x - blk.body.position.x;
      const dy = y - blk.body.position.y;
      const cos = Math.cos(-blk.body.angle);
      const sin = Math.sin(-blk.body.angle);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      if (Math.abs(lx) <= blk.w * 0.5 + pad && Math.abs(ly) <= blk.h * 0.5 + pad) {
        return blk.material;
      }
    }

    // 3. Static floating islands & earth terraces
    for (let i = 0; i < this.platforms.length; i++) {
      const pl = this.platforms[i];
      if (
        x >= pl.x - pl.w * 0.5 - pad &&
        x <= pl.x + pl.w * 0.5 + pad &&
        y >= pl.topY - pad &&
        y <= pl.topY + pl.h + pad
      ) {
        return 'ground';
      }
    }

    if (y >= WORLD_2D.GROUND_Y - Math.max(10, birdRadius * 0.7)) {
      return 'ground';
    }
    return null;
  }

  private drawTrajectory(ctx: CanvasRenderingContext2D): void {
    // Subtle previous-shot ghost arc so players can dial in their next shot
    if (this.state.phase === 'aiming' && this.lastShotTrail.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 8]);
      ctx.beginPath();
      ctx.moveTo(this.lastShotTrail[0].x, this.lastShotTrail[0].y);
      for (let i = 1; i < this.lastShotTrail.length; i++) {
        ctx.lineTo(this.lastShotTrail[i].x, this.lastShotTrail[i].y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const last = this.lastShotTrail[this.lastShotTrail.length - 1];
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(last.x, last.y, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const pull = Math.hypot(WORLD_2D.SLING_X - this.pouchX, WORLD_2D.POUCH_Y - this.pouchY);
    if (!this.isAiming || pull < WORLD_2D.MIN_PULL) {
      this.predictedTarget = 'none';
      return;
    }

    // Exact discrete Matter.js step prediction so dots match real flight!
    let x = this.pouchX;
    let y = this.pouchY;
    let vx = this.launchVx;
    let vy = this.launchVy;
    const gStep = WORLD_2D.GRAVITY_SCALE * WORLD_2D.STEP_MS * WORLD_2D.STEP_MS;
    const drag = 1 - WORLD_2D.AIR_DRAG;
    const birdRadius = this.loadedBirdType ? BIRD_META[this.loadedBirdType].radius : 20;

    const powerRatio = Math.min(1, pull / WORLD_2D.MAX_PULL);
    const hue = Math.round(115 - powerRatio * 95);
    let impactX: number | null = null;
    let impactY: number | null = null;
    let impactKind: PredictedTarget = 'none';

    // Pull-strength arc around slingshot (larger & bolder for webcam controls)
    ctx.save();
    const arcRadius = this.aimSource === 'hand' ? 68 : 56;
    const startA = Math.PI * 0.65;
    const spanA = Math.PI * 0.8;
    if (this.aimSource === 'hand') {
      ctx.strokeStyle = `hsla(${hue}, 95%, 62%, 0.45)`;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(this.pouchX, this.pouchY);
      ctx.lineTo(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.lineWidth = this.aimSource === 'hand' ? 8 : 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y, arcRadius, startA, startA + spanA);
    ctx.stroke();

    ctx.strokeStyle = `hsl(${hue}, 95%, 58%)`;
    ctx.lineWidth = this.aimSource === 'hand' ? 5 : 4;
    ctx.beginPath();
    ctx.arc(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y, arcRadius, startA, startA + powerRatio * spanA);
    ctx.stroke();

    // Subtle 33% / 66% power calibration ticks
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.6;
    for (const frac of [0.33, 0.66]) {
      const ta = startA + frac * spanA;
      ctx.beginPath();
      ctx.moveTo(
        WORLD_2D.SLING_X + Math.cos(ta) * (arcRadius - 5),
        WORLD_2D.POUCH_Y + Math.sin(ta) * (arcRadius - 5),
      );
      ctx.lineTo(
        WORLD_2D.SLING_X + Math.cos(ta) * (arcRadius + 5),
        WORLD_2D.POUCH_Y + Math.sin(ta) * (arcRadius + 5),
      );
      ctx.stroke();
    }
    ctx.restore();

    let postImpactDots = 0;
    for (let step = 1; step <= 112; step++) {
      vx *= drag;
      vy = vy * drag + gStep;
      x += vx;
      y += vy;

      if (impactKind === 'none') {
        const hit = this.detectTrajectoryHit(x, y, birdRadius);
        if (hit !== null) {
          impactKind = hit;
          impactX = x;
          impactY = hit === 'ground' ? WORLD_2D.GROUND_Y : y;
          if (hit === 'ground') break;
        }
      }

      if (step % 4 === 0) {
        if (impactKind !== 'none') {
          postImpactDots++;
          if (postImpactDots > 4) break;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
          ctx.beginPath();
          ctx.arc(x, y, 3.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const idx = step / 4;
          const alpha = Math.max(0.28, 0.96 - idx * 0.025);
          const r = Math.max(4, (this.aimSource === 'hand' ? 8.2 : 7.2) - idx * 0.13);
          ctx.fillStyle = `hsla(${hue}, 95%, 65%, ${alpha})`;
          ctx.strokeStyle = `rgba(15, 23, 42, ${alpha * 0.65})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    this.predictedTarget = impactKind;

    // Color-coded predicted impact reticle
    if (impactX !== null && impactY !== null) {
      const pulse = 1 + Math.sin(this.elapsed * 9) * 0.16;
      ctx.save();
      ctx.translate(impactX, impactY);
      if (impactKind === 'ground') {
        ctx.scale(pulse, pulse * 0.35);
        ctx.strokeStyle = `hsl(${hue}, 95%, 62%)`;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const targetColor =
          impactKind === 'pig'
            ? '#4ade80'
            : impactKind === 'tnt'
              ? '#fb923c'
              : impactKind === 'glass'
                ? '#7dd3fc'
                : impactKind === 'stone'
                  ? '#e2e8f0'
                  : '#fbbf24';
        ctx.strokeStyle = targetColor;
        ctx.lineWidth = impactKind === 'tnt' || impactKind === 'pig' ? 3.5 : 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, 18 * pulse, 0, Math.PI * 2);
        ctx.stroke();

        // Crisp crosshair ticks for direct target hits
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-25, 0);
        ctx.lineTo(-10, 0);
        ctx.moveTo(10, 0);
        ctx.lineTo(25, 0);
        ctx.moveTo(0, -25);
        ctx.lineTo(0, -10);
        ctx.moveTo(0, 10);
        ctx.lineTo(0, 25);
        ctx.stroke();

        ctx.fillStyle = targetColor;
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    drawSkyBackdrop(ctx, this.viewW, this.viewH, this.state.level.theme, this.elapsed, this.camX);

    const sx = this.shake > 0 ? Math.sin(this.elapsed * 62) * this.shake : 0;
    const sy = this.shake > 0 ? Math.cos(this.elapsed * 71) * this.shake * 0.7 : 0;

    ctx.save();
    ctx.translate(this.viewW * 0.5 + sx, this.viewH * 0.5 + sy);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    drawWorldScenery(ctx, this.state.level.theme, this.elapsed, this.camX);

    // Floating islands & stepped earth terraces
    for (let i = 0; i < this.platforms.length; i++) {
      const pl = this.platforms[i];
      ctx.save();
      ctx.translate(pl.x, pl.topY + pl.h / 2);
      drawTerrainPlatform2D(ctx, pl.w, pl.h, pl.kind, this.state.level.theme);
      ctx.restore();
    }

    // Queued birds waiting behind the slingshot
    for (let i = 0; i < this.birdsQueue.length; i++) {
      const bt = this.birdsQueue[i];
      const r = BIRD_META[bt].radius;
      const bx = WORLD_2D.SLING_X - 78 - i * 52;
      const hopPhase = Math.abs(Math.sin(this.elapsed * 3.2 + i * 1.15));
      const hop = hopPhase * 10;
      const squash = hopPhase < 0.16 ? 0.14 : -hopPhase * 0.08;
      ctx.save();
      ctx.translate(bx, WORLD_2D.GROUND_Y - r - hop);
      ctx.fillStyle = 'rgba(15,23,42,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, r + hop + 2, r * (0.72 + hopPhase * 0.08), 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.scale(1 + squash, 1 - squash);
      drawBird2D(ctx, bt, this.elapsed + i * 0.7);
      ctx.restore();
    }

    this.drawTrajectory(ctx);
    drawSlingshotBack(ctx, this.pouchX, this.pouchY);

    if (this.loadedBirdType) {
      ctx.save();
      ctx.translate(this.pouchX, this.pouchY);
      const aimPower = this.isAiming ? this.powerPct / 100 : 0;
      if (this.isAiming) {
        const aimAngle = Math.atan2(this.launchVy, Math.max(0.1, this.launchVx));
        ctx.rotate(aimAngle * 0.55);
      }
      drawBird2D(ctx, this.loadedBirdType, this.elapsed, { aimPower });
      ctx.restore();
    }

    drawSlingshotFront(ctx, this.pouchX, this.pouchY);

    for (let i = 0; i < this.blocks.length; i++) {
      const blk = this.blocks[i];
      if (blk.destroyed) continue;
      ctx.save();
      ctx.translate(blk.body.position.x, blk.body.position.y);
      ctx.rotate(blk.body.angle);
      drawBlock2D(
        ctx,
        blk.w,
        blk.h,
        blk.material,
        blk.damageStage,
        blk.flashTimer,
        this.elapsed,
        blk.shape ?? 'rect',
      );
      ctx.restore();
    }

    const pigsScared =
      this.state.phase === 'launched' ||
      (this.state.phase === 'aiming' && this.isAiming && this.powerPct > 45);
    for (let i = 0; i < this.pigs.length; i++) {
      const pig = this.pigs[i];
      if (pig.destroyed) continue;
      ctx.save();
      ctx.translate(pig.body.position.x, pig.body.position.y);
      ctx.rotate(pig.body.angle);
      drawPig2D(
        ctx,
        pig.type,
        pig.blinkDuration > 0,
        pig.hp / pig.maxHp,
        this.elapsed,
        pigsScared,
        pig.flashTimer,
        pig.id * 1.1,
      );
      ctx.restore();
    }

    this.particles.renderTrail(ctx);

    if (this.activeBird && this.activeBird.visible) {
      const ab = this.activeBird;
      ctx.save();
      ctx.translate(ab.body.position.x, ab.body.position.y);
      const flightAngle =
        ab.autoBoomTimer < 0 && ab.body.speed > 2.5
          ? Math.atan2(ab.body.velocity.y, ab.body.velocity.x)
          : ab.body.angle;
      ctx.rotate(flightAngle);
      drawBird2D(ctx, ab.type, this.elapsed, {
        flying: true,
        abilityReady: !ab.abilityUsed && ab.type !== 'red',
        abilityUsed: ab.abilityUsed,
        fuseUrgent: ab.type === 'bomb' && ab.autoBoomTimer > 0 && !ab.abilityUsed,
        inflated: ab.inflated,
      });
      ctx.restore();
    }

    // Extra split birds (The Blues triplets) & Matilda's egg bomb
    for (let i = 0; i < this.extraBirds.length; i++) {
      const eb = this.extraBirds[i];
      if (!eb.visible) continue;
      ctx.save();
      ctx.translate(eb.body.position.x, eb.body.position.y);
      const angle = eb.isEgg
        ? eb.body.angle
        : eb.body.speed > 2.2
          ? Math.atan2(eb.body.velocity.y, eb.body.velocity.x)
          : eb.body.angle;
      ctx.rotate(angle);
      drawBird2D(ctx, eb.type, this.elapsed + i * 0.4, {
        flying: true,
        abilityUsed: true,
        isEgg: eb.isEgg,
      });
      ctx.restore();
    }

    this.particles.renderRings(ctx);
    this.particles.renderParticles(ctx);

    ctx.restore();
  }

  private birdsQueueEquals(prev: BirdType[]): boolean {
    if (prev.length !== this.birdsQueue.length) return false;
    for (let i = 0; i < prev.length; i++) {
      if (prev[i] !== this.birdsQueue[i]) return false;
    }
    return true;
  }

  private pushHud(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 55) return;

    const pigsAlive = this.countAlivePigs();
    const pigsTotal = this.pigs.length;
    const activeBird =
      this.state.phase === 'launched' ? (this.activeBird?.type ?? null) : this.loadedBirdType;
    const abilityReady = this.abilities.isAbilityReady(this.state.phase, this.activeBird);
    const slowMotion = this.state.isSlowMotionActive();
    const muted = soundEngine.isMuted();

    const blocksTotal = this.blocks.length;
    const blocksDestroyed = this.countDestroyedBlocks();

    const prev = this.lastHudSnapshot;
    if (
      prev !== null &&
      prev.phase === this.state.phase &&
      prev.levelId === this.state.level.id &&
      prev.levelName === this.state.level.name &&
      prev.levelSubtitle === this.state.level.subtitle &&
      prev.theme === this.state.level.theme &&
      prev.score === this.state.score &&
      prev.bestScore === this.state.bestScore &&
      prev.pigsAlive === pigsAlive &&
      prev.pigsTotal === pigsTotal &&
      prev.activeBird === activeBird &&
      prev.abilityReady === abilityReady &&
      prev.isAiming === this.isAiming &&
      prev.aimSource === this.aimSource &&
      prev.powerPct === this.powerPct &&
      prev.pitchDeg === this.pitchDeg &&
      prev.slowMotion === slowMotion &&
      prev.starsEarned === this.state.starsEarned &&
      prev.bonusBirds === this.state.bonusBirds &&
      prev.isNewBest === this.state.isNewBest &&
      prev.muted === muted &&
      prev.progressHint === this.state.progressHint &&
      prev.blocksTotal === blocksTotal &&
      prev.blocksDestroyed === blocksDestroyed &&
      prev.birdsUsed === this.birdsUsed &&
      prev.birdsTotal === this.birdsTotal &&
      prev.abilitiesUsed === this.abilitiesUsed &&
      prev.predictedTarget === this.predictedTarget &&
      prev.shotFeedback === this.shotFeedback &&
      prev.handCursor.x === this.handCursor.x &&
      prev.handCursor.y === this.handCursor.y &&
      prev.handCursor.visible === this.handCursor.visible &&
      prev.handCursor.pinching === this.handCursor.pinching &&
      this.birdsQueueEquals(prev.birdsRemaining) &&
      this.particles.popupsEqual(prev.popups)
    ) {
      this.lastHudPush = now;
      return;
    }

    this.lastHudPush = now;

    const birdsRemaining =
      prev !== null && this.birdsQueueEquals(prev.birdsRemaining)
        ? prev.birdsRemaining
        : this.birdsQueue.slice();

    const popups =
      prev !== null && this.particles.popupsEqual(prev.popups)
        ? prev.popups
        : this.particles.snapshotPopups();

    const handCursor =
      prev !== null &&
      prev.handCursor.x === this.handCursor.x &&
      prev.handCursor.y === this.handCursor.y &&
      prev.handCursor.visible === this.handCursor.visible &&
      prev.handCursor.pinching === this.handCursor.pinching
        ? prev.handCursor
        : {
            x: this.handCursor.x,
            y: this.handCursor.y,
            visible: this.handCursor.visible,
            pinching: this.handCursor.pinching,
          };

    const snapshot: GameHudSnapshot = {
      phase: this.state.phase,
      levelId: this.state.level.id,
      levelName: this.state.level.name,
      levelSubtitle: this.state.level.subtitle,
      theme: this.state.level.theme,
      score: this.state.score,
      bestScore: this.state.bestScore,
      pigsAlive,
      pigsTotal,
      birdsRemaining,
      activeBird,
      abilityReady,
      isAiming: this.isAiming,
      aimSource: this.aimSource,
      powerPct: this.powerPct,
      yawDeg: 0,
      pitchDeg: this.pitchDeg,
      slowMotion,
      starsEarned: this.state.starsEarned,
      bonusBirds: this.state.bonusBirds,
      isNewBest: this.state.isNewBest,
      handCursor,
      popups,
      muted,
      progressHint: this.state.progressHint,
      blocksTotal,
      blocksDestroyed,
      birdsUsed: this.birdsUsed,
      birdsTotal: this.birdsTotal,
      abilitiesUsed: this.abilitiesUsed,
      predictedTarget: this.predictedTarget,
      shotFeedback: this.shotFeedback,
    };
    this.lastHudSnapshot = snapshot;
    this.onHudUpdate(snapshot);
  }

  private loop = (ts: number): void => {
    if (this.disposed || this.tabHidden) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    // Brief hit-stop freeze-frame on heavy impacts for tactile punch
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      this.render();
      return;
    }

    const timeScale = this.state.tickSlowMo(rawDt);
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
