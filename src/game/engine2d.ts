import type Matter from 'matter-js';
import type { AchievementDef } from './achievements';
import { soundEngine } from './audio';
import { BirdAbilitySystem } from './BirdAbilitySystem';
import { getChallengeByType } from './campaign';
import {
  CollisionSystem,
  type ActiveBirdEntity,
  type BlockEntity,
  type CollisionContext,
  type PigEntity,
} from './CollisionSystem';
import { GameStateManager } from './GameStateManager';
import { InputController } from './InputController';
import { ParticleSystem, type ParticlePoolStats } from './ParticleSystem';
import { PhysicsController } from './PhysicsController';
import { dedupeBirdSquad } from './levels';
import { computeBlockMaxHp } from './materials';
import { COSMETIC_REWARDS } from './mastery';
import { loadSaveData, recordBirdShotProgress } from './persistence';
import { Renderer2D } from './SceneRenderer2D';
import {
  GRAPHICS_CONFIG,
  SHAKE_MULTIPLIERS,
  TOUCH_SENSITIVITY_MULTIPLIERS,
  createDefaultSettings,
  type GameSettings,
} from './settings';
import {
  BIRD_META,
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type BlockMaterial,
  type BlockShape,
  type ChallengeType,
  type CosmeticId,
  type GameHudSnapshot,
  type GamePhase,
  type HandInputState,
  type ObstacleDef,
  type PigType,
  type PlatformDef,
  type PredictedTarget,
} from './types';

export interface PlatformEntity extends PlatformDef {
  body: Matter.Body;
  baseX: number;
  baseTopY: number;
  curX: number;
  curTopY: number;
  detached?: boolean;
  detachTimer?: number;
}

export interface ObstacleEntity extends ObstacleDef {
  body: Matter.Body;
  bounceTimer: number;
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
  private readonly renderer = new Renderer2D();
  private readonly input: InputController;
  private readonly physics: PhysicsController;

  // Entity lookup maps
  private bodyToBlock = new Map<number, BlockEntity>();
  private bodyToPig = new Map<number, PigEntity>();

  // Entities
  private platforms: PlatformEntity[] = [];
  private obstacles: ObstacleEntity[] = [];
  private blocks: BlockEntity[] = [];
  private pigs: PigEntity[] = [];
  private activeBird: ActiveBirdEntity | null = null;
  private extraBirds: ActiveBirdEntity[] = [];
  private birdsQueue: BirdType[] = [];
  private activeSquadOverride: BirdType[] | null = null;
  private loadedBirdType: BirdType | null = null;
  private nextEntityId = 1;

  // Adaptive frame-time tracking (for automatic particle scaling)
  private emaFrameMs = 16.6;
  private adaptiveFactor = 1.0;

  // Camera framing (in logical world coords)
  private camX = 760;
  private camY = 390;
  private camZoom = 1;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;
  private shake = 0;
  private hitStopTimer = 0;
  private impactFlash = 0;
  private impactFlashColor = '#fef9c3';

  // Aiming feedback & shot diagnostics
  private predictedTarget: PredictedTarget = 'none';
  private lastShotTrail: Array<{ x: number; y: number }> = [];
  private birdsTotal = 0;
  private birdsUsed = 0;
  private abilitiesUsed = 0;
  private blastsTriggered = 0;
  private peakCombo = 0;
  private currentWindX = 0;
  private currentShotHitPig = false;
  private currentShotHitBlock = false;
  private currentShotHitTnt = false;
  private currentShotAbilityUsed = false;
  private currentShotCounted = false;
  private shotsHit = 0;
  private challengeMode = false;
  private challengeType: ChallengeType = 'classic';
  private challengeElapsedSec = 0;
  private challengeObjectiveMet: boolean | undefined = undefined;
  private challengeFailedReason = '';
  private shotBirdType: BirdType | null = null;
  private shotBlocksStart = 0;
  private shotPigsStart = 0;
  private shotBlastsStart = 0;
  private shotScoreStart = 0;
  private shotMasteryFlushed = true;
  private selectedCosmetic: CosmeticId = 'classic';
  private onAchievementsUnlocked: ((items: AchievementDef[]) => void) | null = null;
  private currentShotMaxX = 0;
  private shotFeedback = '';
  private abilityFeedbackTimer = 0;
  private abilityCallout = '';
  private precisionAim = false;
  private slingRecoil = 0;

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
  private showPullGuide = false;
  private settings: GameSettings = createDefaultSettings();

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

    this.input = new InputController({
      canvas: this.canvas,
      getPhase: () => this.state.phase,
      hasLoadedBird: () => this.loadedBirdType !== null,
      isPrecisionAim: () => this.precisionAim,
      getViewportWidth: () => this.viewW,
      getTouchSensitivity: () => TOUCH_SENSITIVITY_MULTIPLIERS[this.settings.touchSensitivity],
      getHandSensitivity: () => this.settings.handSensitivity,
      isHapticsEnabled: () => this.settings.hapticsEnabled,
      screenToWorld: (sx, sy) => this.screenToWorld(sx, sy),
      onTriggerAbility: () => this.triggerBirdAbility(),
      onLaunchBird: () => this.launchBird(),
      onAimResetHint: (msg) => {
        this.state.setHint(msg);
        this.pushHud(true);
      },
      onResize: this.handleResize,
      onVisibilityChange: this.handleVisibilityChange,
    });

    this.handleResize();
    this.physics = new PhysicsController({
      onCollisionStart: (pairs) => {
        if (
          this.state.phase === 'menu' ||
          this.state.phase === 'intro' ||
          this.state.phase === 'level_select'
        ) {
          return;
        }
        this.collisions.enqueuePairs(pairs);
      },
    });
    this.loadLevel(1, 'menu');
    this.input.bind();

    this.lastTs = performance.now();
    if (!this.tabHidden) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  // oxlint-disable-next-line no-unused-private-class-members -- accessed in engine/integration tests
  private get score(): number {
    return this.state.score;
  }

  private set score(value: number) {
    this.state.score = value;
  }

  private addShake = (amount: number): void => {
    const mult = this.settings.reducedMotion ? 0 : SHAKE_MULTIPLIERS[this.settings.shakeIntensity];
    if (mult <= 0) {
      this.shake = 0;
      return;
    }
    this.shake = Math.max(this.shake, amount * mult);
  };

  public getPerformanceSnapshot(): {
    emaFrameMs: number;
    adaptiveFactor: number;
    dpr: number;
    blocks: number;
    pigs: number;
    pool: ParticlePoolStats;
    collisions: ReturnType<CollisionSystem['getProfileSnapshot']>;
    inputBound: boolean;
  } {
    return {
      emaFrameMs: this.emaFrameMs,
      adaptiveFactor: this.adaptiveFactor,
      dpr: this.dpr,
      blocks: this.blocks.length,
      pigs: this.pigs.length,
      pool: this.particles.getPoolStats(),
      collisions: this.collisions.getProfileSnapshot(),
      inputBound: this.input.isBound(),
    };
  }

  public applySettings(settings: GameSettings): void {
    this.settings = { ...settings };
    soundEngine.syncSettings(settings);
    const preset = GRAPHICS_CONFIG[settings.graphicsQuality];
    this.particles.setMaxParticles(preset.maxParticles);
    if (settings.graphicsQuality === 'low') {
      this.adaptiveFactor = 1.0;
      this.particles.setAdaptiveFactor(1.0);
    }
    if (settings.reducedMotion || SHAKE_MULTIPLIERS[settings.shakeIntensity] === 0) {
      this.shake = 0;
    }
    this.handleResize();
    this.pushHud(true);
  }

  public setShowPullGuide(show: boolean): void {
    this.showPullGuide = show;
  }

  public setOnAchievementsUnlocked(cb: ((items: AchievementDef[]) => void) | null): void {
    this.onAchievementsUnlocked = cb;
  }

  public setSelectedCosmetic(cosmeticId: CosmeticId): void {
    this.selectedCosmetic = cosmeticId;
  }

  private pulseHaptic(durationMs: number): void {
    if (!this.settings.hapticsEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(durationMs);
      } catch {
        // Ignore browsers blocking vibration without gesture
      }
    }
  }

  private addHitStop = (duration: number): void => {
    if (this.settings.reducedMotion) return;
    this.hitStopTimer = Math.max(this.hitStopTimer, duration);
  };

  private addImpactFlash = (intensity: number, color: string): void => {
    if (this.settings.reducedMotion || this.settings.graphicsQuality === 'low') return;
    this.impactFlash = Math.max(this.impactFlash, Math.min(0.45, intensity));
    this.impactFlashColor = color;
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
    const quality = this.settings.graphicsQuality;
    const burstScale = quality === 'low' ? 0.55 : quality === 'medium' ? 0.8 : 1.0;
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
      deferChainReactions: true,
      onShotEvent: this.onShotEvent,
      onImpactFlash: this.addImpactFlash,
      spawnBurst: (x, y, color, count, shape, speed, bias) => {
        const scaledCount = count > 0 ? Math.max(1, Math.round(count * burstScale)) : 0;
        if (scaledCount <= 0) return;
        this.particles.spawnBurst(x, y, color, scaledCount, shape, speed, bias);
      },
      spawnRing: (x, y, radius, maxRadius, alpha, color, opts) =>
        this.particles.spawnRing(x, y, radius, maxRadius, alpha, color, opts),
      spawnStreak: (x, y, angle, color, count, length) => {
        if (quality === 'low') return;
        this.particles.spawnStreak(x, y, angle, color, count, length);
      },
      onBlast: this.handleBlast,
      onObstacleHit: this.handleObstacleHit,
      addPopupScore: this.addPopupScore,
    };
  }

  private handleBlast = (x: number, y: number, radius: number, _isBarrel: boolean): void => {
    this.blastsTriggered++;
    // Snap any suspended platforms caught inside the blast radius
    for (let i = 0; i < this.platforms.length; i++) {
      const plat = this.platforms[i];
      if (plat.kind !== 'suspended' || plat.detached) continue;
      const dist = Math.hypot(plat.body.position.x - x, plat.body.position.y - y);
      if (dist < radius * 1.15) {
        this.detachSuspendedPlatform(plat);
      }
    }
  };

  private handleObstacleHit = (
    obsBody: Matter.Body,
    kind: 'bumper' | 'iron_pillar',
    bird: ActiveBirdEntity | null,
  ): void => {
    const obs = this.obstacles.find((o) => o.body.id === obsBody.id);
    if (!obs) return;
    obs.bounceTimer = 0.28;
    const ox = obsBody.position.x;
    const oy = obsBody.position.y;
    if (kind === 'bumper') {
      soundEngine.playImpact('glass', 0.85);
      this.particles.spawnRing(ox, oy, (obs.r ?? 24) * 0.7, (obs.r ?? 24) * 2.4, 0.9, '#f472b6', {
        lineWidth: 6,
        growSpeed: 15,
      });
      this.particles.spawnBurst(ox, oy, '#fbcfe8', 8, 'circle', 5.4);
      this.addShake(5);
      if (bird && bird.visible) {
        const dx = bird.body.position.x - ox;
        const dy = bird.body.position.y - oy;
        const d = Math.max(0.01, Math.hypot(dx, dy));
        const spd = Math.max(12, bird.body.speed * 1.15);
        this.physics.setVelocity(bird.body, (dx / d) * spd + 1.5, (dy / d) * spd - 1.2);
      }
    } else {
      const ix = bird ? bird.body.position.x : ox;
      const iy = bird ? bird.body.position.y : oy;
      soundEngine.playImpact('stone', 0.9);
      this.particles.spawnRing(ix, iy, 6, 48, 0.85, '#fde047', { lineWidth: 4, growSpeed: 18 });
      this.particles.spawnBurst(ix, iy, '#fde047', 6, 'ember', 5.8);
      this.addShake(6.5);
      this.addHitStop(0.025);
    }
  };

  private detachSuspendedPlatform(plat: PlatformEntity): void {
    if (plat.detached) return;
    plat.detached = true;
    plat.detachTimer = 0.6;
    this.physics.releaseSuspendedBody(plat.body);
    this.collisions.wakeAll(this.getCollisionContext());
    soundEngine.playImpact('wood', 0.9);
    this.particles.spawnBurst(plat.body.position.x, plat.body.position.y - plat.h * 0.5, '#cbd5e1', 8, 'shard', 4.5);
    this.addShake(5);
    this.addPopupScore(300, plat.body.position.x, plat.body.position.y - 36, 'SNAPPED!', '#fde047', 1.12);
  }

  private clearLevel(): void {
    for (const plat of this.platforms) {
      this.physics.removeBody(plat.body);
    }
    for (const obs of this.obstacles) {
      this.physics.removeBody(obs.body);
    }
    for (const blk of this.blocks) {
      this.physics.removeBody(blk.body);
    }
    for (const pig of this.pigs) {
      this.physics.removeBody(pig.body);
    }
    if (this.activeBird) {
      this.physics.removeBody(this.activeBird.body);
      this.activeBird = null;
    }
    for (const eb of this.extraBirds) {
      if (eb.visible) {
        this.physics.removeBody(eb.body);
      }
    }

    this.platforms = [];
    this.obstacles = [];
    this.blocks = [];
    this.pigs = [];
    this.extraBirds = [];
    this.bodyToBlock.clear();
    this.bodyToPig.clear();
    this.collisions.resetQueue();
    this.collisions.resetCombo();
    this.particles.clear();
    this.shake = 0;
    this.hitStopTimer = 0;
    this.impactFlash = 0;
    this.slingRecoil = 0;
    this.lastShotTrail = [];
    this.predictedTarget = 'none';
  }

  public loadLevel(
    levelId: number,
    targetPhase: GamePhase = 'intro',
    customBirds?: BirdType[] | null,
    challengeMode = false,
    challengeType: ChallengeType = 'classic',
  ): void {
    this.clearLevel();
    const def = this.state.loadLevelState(levelId, targetPhase);
    this.selectedCosmetic = loadSaveData().selectedCosmetic;
    this.challengeMode = challengeMode;
    this.challengeType = challengeMode ? challengeType : 'classic';
    this.challengeElapsedSec = 0;
    this.challengeObjectiveMet = undefined;
    this.challengeFailedReason = '';
    this.shotBirdType = null;
    this.shotMasteryFlushed = true;
    const challenge = getChallengeByType(def, this.challengeType);
    const maxBirds = challengeMode ? challenge.birdLimit : def.birds.length;
    soundEngine.setTheme(def.theme);
    if (customBirds && customBirds.length > 0) {
      const sanitized = dedupeBirdSquad(customBirds, maxBirds);
      this.activeSquadOverride = sanitized.slice();
      this.birdsQueue = sanitized.slice();
    } else if (customBirds === null) {
      this.activeSquadOverride = null;
      this.birdsQueue = dedupeBirdSquad(def.birds, maxBirds);
    } else {
      this.birdsQueue = dedupeBirdSquad(def.birds, maxBirds);
    }
    this.birdsTotal = this.birdsQueue.length;
    this.birdsUsed = 0;
    this.shotsHit = 0;
    this.currentShotCounted = false;
    this.abilitiesUsed = 0;
    this.blastsTriggered = 0;
    this.peakCombo = 0;
    this.currentWindX = def.wind?.forceX ?? 0;
    this.shotFeedback = '';
    this.resetAim();

    if (def.platforms) {
      for (const pl of def.platforms) {
        this.spawnPlatform(pl);
      }
    }
    if (def.obstacles) {
      for (const ob of def.obstacles) {
        this.spawnObstacle(ob);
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
    const body = this.physics.createPlatformBody(pl);
    this.platforms.push({
      ...pl,
      body,
      baseX: pl.x,
      baseTopY: pl.topY,
      curX: pl.x,
      curTopY: pl.topY,
      detached: false,
      detachTimer: 0,
    });
  }

  private spawnObstacle(ob: ObstacleDef): void {
    const body = this.physics.createObstacleBody(ob);
    this.obstacles.push({ ...ob, body, bounceTimer: 0 });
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
    const maxHp = computeBlockMaxHp(material, w, h);

    const body = this.physics.createBlockBody(x, y, w, h, material, angle);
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
  }

  private spawnPig(x: number, y: number, type: PigType): void {
    const stats = PIG_STATS[type];
    const body = this.physics.createPigBody(x, y, type);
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
    this.input.centerPouch();
  }

  public startGame(
    levelId?: number,
    customBirds?: BirdType[],
    challengeMode = false,
    challengeType: ChallengeType = 'classic',
  ): void {
    soundEngine.unlock();
    this.loadLevel(
      levelId ?? this.state.level.id,
      'intro',
      customBirds ?? null,
      challengeMode,
      challengeType,
    );
    soundEngine.startMusic();
  }

  public startChallengeLevel(levelId?: number, challengeType: ChallengeType = 'classic'): void {
    soundEngine.unlock();
    this.loadLevel(levelId ?? this.state.level.id, 'aiming', null, true, challengeType);
    soundEngine.startMusic();
  }

  public restartLevel(): void {
    soundEngine.unlock();
    this.loadLevel(
      this.state.level.id,
      'aiming',
      this.activeSquadOverride,
      this.challengeMode,
      this.challengeType,
    );
    soundEngine.startMusic();
  }

  public nextLevel(): void {
    soundEngine.unlock();
    this.loadLevel(this.state.getNextLevelId(), 'intro', null, false, 'classic');
    soundEngine.startMusic();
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
    this.input.resetAim();
    this.predictedTarget = 'none';
  }

  public togglePrecisionAim(): boolean {
    this.precisionAim = !this.precisionAim;
    this.pushHud(true);
    return this.precisionAim;
  }

  private launchBird(): void {
    if (!this.loadedBirdType) return;
    const pull = Math.hypot(
      WORLD_2D.SLING_X - this.input.pouchX,
      WORLD_2D.POUCH_Y - this.input.pouchY,
    );
    if (pull < WORLD_2D.MIN_PULL) {
      this.resetAim();
      return;
    }

    this.input.updateLaunchVector();
    const type = this.loadedBirdType;
    this.loadedBirdType = null;
    this.particles.clearTrail();

    const body = this.physics.createBirdBody(
      this.input.pouchX,
      this.input.pouchY,
      this.input.launchVx,
      this.input.launchVy,
      type,
    );

    this.activeBird = {
      type,
      body,
      abilityUsed: false,
      visible: true,
      autoBoomTimer: -1,
      slamActive: false,
      slamLanded: false,
      redFlareDone: false,
      launchAnimTimer: 0.34,
      abilityAnimTimer: 0,
      impactTimer: 0,
    };

    this.birdsUsed++;
    this.currentShotHitPig = false;
    this.currentShotHitBlock = false;
    this.currentShotHitTnt = false;
    this.currentShotAbilityUsed = false;
    this.currentShotCounted = false;
    this.shotBirdType = type;
    this.shotBlocksStart = this.countDestroyedBlocks();
    this.shotPigsStart = this.pigs.length - this.countAlivePigs();
    this.shotBlastsStart = this.blastsTriggered;
    this.shotScoreStart = this.state.score;
    this.shotMasteryFlushed = false;
    this.currentShotMaxX = this.input.pouchX;
    this.predictedTarget = 'none';
    this.abilityFeedbackTimer = 0;
    this.abilityCallout = '';
    this.slingRecoil = 1;
    this.collisions.resetCombo();

    const powerRatio = Math.min(1, pull / WORLD_2D.MAX_PULL);
    this.pulseHaptic(22);
    soundEngine.playSlingSnap(powerRatio);
    soundEngine.playLaunch(powerRatio, type);
    if (powerRatio >= 0.4) {
      this.particles.spawnRing(
        WORLD_2D.SLING_X,
        WORLD_2D.POUCH_Y,
        10,
        46 + powerRatio * 28,
        0.52,
        'rgba(255, 255, 255, 0.85)',
        { lineWidth: 3.5, growSpeed: 18 },
      );
      this.particles.spawnBurst(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y, '#fef3c7', 4, 'dust', 3.4);
    }
    this.abilities.spawnLaunchFX(
      type,
      this.input.pouchX,
      this.input.pouchY,
      this.input.launchVx,
      this.input.launchVy,
      powerRatio,
      {
        spawnBurst: (x, y, color, count, shape, speed) =>
          this.particles.spawnBurst(x, y, color, count, shape, speed),
        spawnRing: (x, y, radius, maxRadius, alpha, color, opts) =>
          this.particles.spawnRing(x, y, radius, maxRadius, alpha, color, opts),
        spawnStreak: (x, y, angle, color, count, length) =>
          this.particles.spawnStreak(x, y, angle, color, count, length),
      },
    );

    this.input.resetAfterLaunch();
    this.state.resetShotTimers();
    this.trailTimer = 0;
    this.state.phase = 'launched';
    this.pushHud(true);
  }

  private getActiveAbilityLimit(): number | undefined {
    if (this.challengeMode) {
      return getChallengeByType(this.state.level, this.challengeType).abilityLimit;
    }
    return this.state.level.abilityLimit;
  }

  private flushShotMastery(): void {
    if (this.shotMasteryFlushed || !this.shotBirdType) return;
    this.shotMasteryFlushed = true;
    const blocksDestroyed = Math.max(0, this.countDestroyedBlocks() - this.shotBlocksStart);
    const pigsEliminated = Math.max(
      0,
      this.pigs.length - this.countAlivePigs() - this.shotPigsStart,
    );
    const blasts = Math.max(0, this.blastsTriggered - this.shotBlastsStart);
    const scoreContrib = Math.max(0, this.state.score - this.shotScoreStart);
    const { newlyUnlocked } = recordBirdShotProgress(
      this.shotBirdType,
      {
        launches: 1,
        abilitiesUsed: this.currentShotAbilityUsed ? 1 : 0,
        blocksDestroyed,
        pigsEliminated,
        bestScoreContribution: scoreContrib,
      },
      { blasts, peakCombo: this.peakCombo },
    );
    if (newlyUnlocked.length > 0 && this.onAchievementsUnlocked) {
      this.onAchievementsUnlocked(newlyUnlocked);
    }
  }

  private recordCurrentShotAccuracy(): void {
    if (this.currentShotCounted || this.birdsUsed === 0) return;
    this.currentShotCounted = true;
    if (this.currentShotHitPig || this.currentShotHitBlock || this.currentShotHitTnt) {
      this.shotsHit++;
    }
  }

  private getAccuracyPct(): number {
    if (this.birdsUsed <= 0) return 0;
    return Math.min(100, Math.round((this.shotsHit / this.birdsUsed) * 100));
  }

  public triggerBirdAbility(): void {
    const abilityLimit = this.getActiveAbilityLimit();
    if (
      abilityLimit !== undefined &&
      this.abilitiesUsed >= abilityLimit &&
      this.state.phase === 'launched' &&
      this.activeBird &&
      !this.activeBird.abilityUsed
    ) {
      this.state.setHint(
        abilityLimit === 0 ? 'No abilities allowed' : `Ability limit reached (${abilityLimit})`,
        1.4,
      );
      this.pushHud(true);
      return;
    }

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
        const body = this.physics.createBirdBody(x, y, vx, vy, type, true);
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
        const body = this.physics.createEggBody(x, y, vx, vy);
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
        this.physics.applyRadialPush(
          x,
          y,
          radius,
          forceX,
          forceY,
          this.blocks,
          this.pigs,
          damage,
          liftMode,
          (blk, amount) => this.collisions.damageBlock(blk, amount, colCtx),
          (pig, amount) => this.collisions.damagePig(pig, amount, colCtx),
        );
      },
      addPopupScore: this.addPopupScore,
    });
    if (activated && this.activeBird) {
      this.abilitiesUsed++;
      this.currentShotAbilityUsed = true;
      this.abilityFeedbackTimer = 0.9;
      this.abilityCallout = this.abilities.getAbilityCallout(this.activeBird.type);
      this.pulseHaptic(18);
      this.pushHud(true);
    }
  }

  public applyHandInput(input: HandInputState): void {
    this.input.applyHandInput(input);
  }

  private worldToScreenX = (wx: number): number => {
    return (wx - this.camX) * this.camZoom + this.viewW * 0.5;
  };

  private worldToScreenY = (wy: number): number => {
    return (wy - this.camY) * this.camZoom + this.viewH * 0.5;
  };

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.viewW * 0.5) / this.camZoom + this.camX,
      y: (sy - this.viewH * 0.5) / this.camZoom + this.camY,
    };
  }

  private handleResize = (): void => {
    this.viewW = this.container.clientWidth || window.innerWidth;
    this.viewH = Math.max(1, this.container.clientHeight || window.innerHeight);
    const dprCap = GRAPHICS_CONFIG[this.settings.graphicsQuality].dprCap;
    this.dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
  };

  private handleVisibilityChange = (hidden: boolean): void => {
    this.tabHidden = hidden;
    if (this.tabHidden) {
      soundEngine.pauseMusic();
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else if (!this.disposed && !this.rafId) {
      soundEngine.resumeMusic();
      this.lastTs = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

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
      tx = 760 - (this.input.isAiming ? (this.input.powerPct / 100) * 35 : 0);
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

    if (this.impactFlash > 0.01) {
      this.impactFlash = Math.max(0, this.impactFlash - rawDt * 3.2);
    } else {
      this.impactFlash = 0;
    }
  }

  private stepSimulation(simDt: number, rawDt: number): void {
    const fixedSec = WORLD_2D.STEP_MS / 1000;
    const windCfg = this.state.level.wind;
    if (windCfg) {
      this.currentWindX =
        windCfg.forceX + Math.sin(this.elapsed * (windCfg.gustSpeed ?? 1)) * (windCfg.gustAmp ?? 0);
    } else {
      this.currentWindX = 0;
    }

    this.accumulator = Math.min(this.accumulator + simDt, fixedSec * 4);

    while (this.accumulator >= fixedSec) {
      this.accumulator -= fixedSec;

      // Update moving platforms smoothly and carry resting bodies with them
      for (let i = 0; i < this.platforms.length; i++) {
        const pl = this.platforms[i];
        if (pl.kind === 'moving' && pl.motion) {
          const offset =
            Math.sin(this.elapsed * pl.motion.speed + (pl.motion.phase ?? 0)) * pl.motion.amplitude;
          const nextX = pl.motion.axis === 'x' ? pl.baseX + offset : pl.baseX;
          const nextTopY = pl.motion.axis === 'y' ? pl.baseTopY + offset : pl.baseTopY;
          const dx = nextX - pl.curX;
          const dy = nextTopY - pl.curTopY;
          if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
            const halfW = pl.w * 0.5 + 10;
            const prevTop = pl.curTopY;
            this.physics.moveKinematicBody(pl.body, nextX, nextTopY + pl.h / 2, dx, dy);
            pl.curX = nextX;
            pl.curTopY = nextTopY;
            pl.x = nextX;
            pl.topY = nextTopY;

            // Carry blocks & pigs seated on top of the moving deck
            for (let bIdx = 0; bIdx < this.blocks.length; bIdx++) {
              const blk = this.blocks[bIdx];
              if (blk.destroyed) continue;
              const bx = blk.body.position.x;
              const bBot = blk.body.position.y + blk.h * 0.5;
              if (Math.abs(bx - nextX) <= halfW && bBot >= prevTop - 16 && bBot <= prevTop + 26) {
                this.physics.carryBody(blk.body, dx, dy);
              }
            }
            for (let pIdx = 0; pIdx < this.pigs.length; pIdx++) {
              const pig = this.pigs[pIdx];
              if (pig.destroyed) continue;
              const pr = PIG_STATS[pig.type].radius;
              const px = pig.body.position.x;
              const pBot = pig.body.position.y + pr;
              if (Math.abs(px - nextX) <= halfW && pBot >= prevTop - 16 && pBot <= prevTop + 26) {
                this.physics.carryBody(pig.body, dx, dy);
              }
            }
          }
        }
      }

      // Apply wind force to airborne birds during active flight
      if (this.currentWindX !== 0 && this.state.phase === 'launched') {
        if (this.activeBird && this.activeBird.visible) {
          this.physics.applyWindForce(this.activeBird.body, this.currentWindX);
        }
        for (let i = 0; i < this.extraBirds.length; i++) {
          const eb = this.extraBirds[i];
          if (!eb.visible || eb.isEgg) continue;
          this.physics.applyWindForce(eb.body, this.currentWindX);
        }
      }

      this.physics.step(WORLD_2D.STEP_MS);
      this.collisions.flush(this.getCollisionContext());
      const comboNow = this.collisions.getComboCount();
      if (comboNow > this.peakCombo) {
        this.peakCombo = comboNow;
      }
    }

    // Check if an airborne bird snaps a suspended platform's overhead cable
    if (this.state.phase === 'launched' && this.activeBird && this.activeBird.visible) {
      const bx = this.activeBird.body.position.x;
      const by = this.activeBird.body.position.y;
      const br = BIRD_META[this.activeBird.type].radius;
      for (let i = 0; i < this.platforms.length; i++) {
        const pl = this.platforms[i];
        if (pl.kind !== 'suspended' || pl.detached) continue;
        const anchorY = pl.anchorY ?? 40;
        const nearDeck =
          Math.abs(bx - pl.body.position.x) <= pl.w * 0.5 + br &&
          by >= pl.topY - br &&
          by <= pl.topY + pl.h + br;
        const nearCableLeft =
          Math.abs(bx - (pl.x - pl.w * 0.34)) <= br + 6 && by >= anchorY && by <= pl.topY;
        const nearCableRight =
          Math.abs(bx - (pl.x + pl.w * 0.34)) <= br + 6 && by >= anchorY && by <= pl.topY;
        if (nearDeck || nearCableLeft || nearCableRight) {
          this.detachSuspendedPlatform(pl);
        }
      }
    }

    // Update suspended platform visual positions once detached
    for (let i = 0; i < this.platforms.length; i++) {
      const pl = this.platforms[i];
      if (pl.detached) {
        pl.x = pl.body.position.x;
        pl.topY = pl.body.position.y - pl.h * 0.5;
        if (pl.detachTimer && pl.detachTimer > 0) {
          pl.detachTimer = Math.max(0, pl.detachTimer - rawDt);
        }
      }
    }
    for (let i = 0; i < this.obstacles.length; i++) {
      if (this.obstacles[i].bounceTimer > 0) {
        this.obstacles[i].bounceTimer = Math.max(0, this.obstacles[i].bounceTimer - rawDt);
      }
    }

    this.state.tickHint(rawDt);
    this.collisions.tickCombo(rawDt);
    if (this.slingRecoil > 0) {
      this.slingRecoil = Math.max(0, this.slingRecoil - rawDt * 2.1);
    }

    // Off-screen bounds cleanup, primed explosive fuses & impact flash timers
    const colCtx = this.getCollisionContext();
    this.collisions.tickBlockFuses(simDt, colCtx);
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

    if (this.abilityFeedbackTimer > 0) {
      this.abilityFeedbackTimer = Math.max(0, this.abilityFeedbackTimer - rawDt);
    }

    // Airborne animation timers, styled trail & special ability updates
    if (this.activeBird && this.activeBird.visible) {
      const b = this.activeBird;
      if ((b.launchAnimTimer ?? 0) > 0) {
        b.launchAnimTimer = Math.max(0, (b.launchAnimTimer ?? 0) - rawDt);
      }
      if ((b.abilityAnimTimer ?? 0) > 0) {
        b.abilityAnimTimer = Math.max(0, (b.abilityAnimTimer ?? 0) - rawDt);
      }
      if ((b.impactTimer ?? 0) > 0) {
        b.impactTimer = Math.max(0, (b.impactTimer ?? 0) - rawDt);
      }
      this.abilities.tickLoopDive(b, simDt, {
        spawnStreak: (x, y, angle, color, count, length) =>
          this.particles.spawnStreak(x, y, angle, color, count, length),
        spawnRing: (x, y, radius, maxRadius, alpha, color, opts) =>
          this.particles.spawnRing(x, y, radius, maxRadius, alpha, color, opts),
        addShake: this.addShake,
      });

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
        const moveAngle = Math.atan2(b.body.velocity.y, b.body.velocity.x);
        const cosmeticDef =
          this.selectedCosmetic !== 'classic'
            ? COSMETIC_REWARDS.find((c) => c.id === this.selectedCosmetic)
            : undefined;
        const dotColor = cosmeticDef
          ? this.particles.trailDots.length % 2 === 0
            ? cosmeticDef.accentColor
            : cosmeticDef.secondaryColor
          : this.abilities.getTrailColor(b);
        this.particles.pushTrailDot(
          b.body.position.x,
          b.body.position.y,
          r,
          dotColor,
          this.abilities.getTrailStyle(b),
          moveAngle,
        );
      }
      this.abilities.tickAutoBoom(b, simDt, () => this.triggerBirdAbility());
    }

    for (let i = 0; i < this.extraBirds.length; i++) {
      const eb = this.extraBirds[i];
      if ((eb.impactTimer ?? 0) > 0) {
        eb.impactTimer = Math.max(0, (eb.impactTimer ?? 0) - rawDt);
      }
    }

    this.particles.update(simDt, rawDt, this.worldToScreenX, this.worldToScreenY);

    // Track active Time Trial challenge clock
    if (
      this.challengeMode &&
      this.challengeType === 'time_trial' &&
      (this.state.phase === 'aiming' ||
        this.state.phase === 'launched' ||
        this.state.phase === 'settling')
    ) {
      const challengeDef = getChallengeByType(this.state.level, 'time_trial');
      const limitSec = challengeDef.timeLimitSec ?? 45;
      this.challengeElapsedSec += rawDt;
      if (this.challengeElapsedSec >= limitSec && this.countAlivePigs() > 0) {
        this.challengeElapsedSec = limitSec;
        this.challengeObjectiveMet = false;
        this.challengeFailedReason = `Time limit expired (${limitSec}s)`;
        this.flushShotMastery();
        this.saveLastShotGhost();
        this.evaluateShotFeedback(this.activeBird?.type ?? null);
        this.state.markFailed();
        soundEngine.playFail();
        soundEngine.playPigLaugh();
        this.pushHud(true);
        return;
      }
    }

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
        this.flushShotMastery();
        this.saveLastShotGhost();
        this.evaluateShotFeedback(this.activeBird?.type ?? null);
        if (this.activeBird && this.activeBird.visible) {
          this.physics.removeBody(this.activeBird.body);
        }
        for (const eb of this.extraBirds) {
          if (eb.visible) this.physics.removeBody(eb.body);
        }
        this.extraBirds = [];
        this.activeBird = null;
        this.loadNextBird();
        this.state.phase = 'aiming';
        this.pushHud(true);
      } else if (outcome === 'failed') {
        this.flushShotMastery();
        this.saveLastShotGhost();
        this.evaluateShotFeedback(this.activeBird?.type ?? null);
        this.state.markFailed();
        this.particles.spawnBurst(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y - 20, '#94a3b8', 10, 'circle', 3.2);
        soundEngine.playFail();
        soundEngine.playPigLaugh();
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
    this.recordCurrentShotAccuracy();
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

  private evaluateBonusObjective(bonusBirdsOverride?: number): {
    label: string;
    achieved: boolean;
    reward: number;
    progressText?: string;
  } | undefined {
    const obj = this.state.level.bonusObjective;
    if (!obj) return undefined;
    const blocksTotal = this.blocks.length;
    const blocksDestroyed = this.countDestroyedBlocks();
    const destructionPct = blocksTotal > 0 ? Math.round((blocksDestroyed / blocksTotal) * 100) : 0;
    const remaining =
      bonusBirdsOverride ?? this.birdsQueue.length + (this.loadedBirdType ? 1 : 0);

    let achieved = false;
    let progressText = '';
    if (obj.type === 'save_bird') {
      achieved = remaining >= obj.target;
      progressText = `${remaining} left`;
    } else if (obj.type === 'destruction_pct') {
      achieved = destructionPct >= obj.target;
      progressText = `${destructionPct}%/${obj.target}%`;
    } else if (obj.type === 'trigger_blast') {
      achieved = this.blastsTriggered >= obj.target;
      progressText = `${this.blastsTriggered}/${obj.target}`;
    } else if (obj.type === 'use_ability') {
      achieved = this.abilitiesUsed >= obj.target;
      progressText = `${this.abilitiesUsed}/${obj.target}`;
    } else if (obj.type === 'one_shot') {
      achieved = this.birdsUsed <= 1;
      progressText = `${this.birdsUsed} used`;
    }

    return {
      label: obj.label,
      achieved,
      reward: obj.reward,
      progressText,
    };
  }

  private finishVictory(): void {
    this.recordCurrentShotAccuracy();
    this.flushShotMastery();
    const bonusBirds = this.birdsQueue.length + (this.loadedBirdType ? 1 : 0);
    const bonusStatus = this.evaluateBonusObjective(bonusBirds);
    const bonusComplete = Boolean(bonusStatus?.achieved);
    const bonusReward = bonusComplete ? (bonusStatus?.reward ?? 0) : 0;
    const challenge = getChallengeByType(this.state.level, this.challengeType);
    const challengeReward = this.challengeMode ? challenge.reward : 0;
    const destructionPct =
      this.blocks.length > 0
        ? Math.min(100, Math.round((this.countDestroyedBlocks() / this.blocks.length) * 100))
        : 0;
    const accuracyPct = this.birdsUsed > 0 ? this.getAccuracyPct() : undefined;
    const result = this.state.finishVictory(
      bonusBirds,
      bonusComplete,
      bonusReward,
      destructionPct,
      this.birdsUsed,
      {
        ...(accuracyPct !== undefined ? { accuracyPct } : {}),
        challengeMode: this.challengeMode,
        challengeType: this.challengeType,
        challengeReward,
        abilitiesUsed: this.abilitiesUsed,
        challengeElapsedSec: this.challengeElapsedSec,
      },
    );
    if (result.alreadyVictory) return;

    this.challengeObjectiveMet = result.challengeObjectiveMet;
    this.challengeFailedReason = result.challengeFailedReason ?? '';
    if (result.newlyUnlockedAchievements.length > 0 && this.onAchievementsUnlocked) {
      this.onAchievementsUnlocked(result.newlyUnlockedAchievements);
    }

    // Celebratory particle burst + golden shockwave ring over the cleared fort
    const cx = 1020;
    const cy = 360;
    if (result.starsEarned >= 1) {
      this.particles.spawnRing(cx, cy, 16, 175, 0.85, '#fde047', {
        lineWidth: 8,
        fillColor: 'rgba(250, 204, 21, 0.14)',
        growSpeed: 9,
      });
      this.particles.spawnBurst(cx, cy, '#facc15', 18, 'rect', 7.5);
      this.particles.spawnBurst(cx - 120, cy + 20, '#38bdf8', 12, 'rect', 6.5);
      this.particles.spawnBurst(cx + 120, cy + 20, '#4ade80', 12, 'rect', 6.5);
      this.particles.spawnBurst(cx, cy - 30, '#fef08a', 10, 'star', 6.2);
    } else {
      this.particles.spawnBurst(cx, cy, '#e2e8f0', 14, 'circle', 5.2);
    }

    soundEngine.playVictory(result.starsEarned);
    this.pushHud(true);
  }

  private render(): void {
    this.predictedTarget = this.renderer.render(
      this.ctx,
      {
        dpr: this.dpr,
        viewW: this.viewW,
        viewH: this.viewH,
        camX: this.camX,
        camY: this.camY,
        camZoom: this.camZoom,
        shake: this.shake,
        elapsed: this.elapsed,
        phase: this.state.phase,
        theme: this.state.level.theme,
        platforms: this.platforms,
        obstacles: this.obstacles,
        windX: this.currentWindX,
        blocks: this.blocks,
        pigs: this.pigs,
        birdsQueue: this.birdsQueue,
        loadedBirdType: this.loadedBirdType,
        activeBird: this.activeBird,
        extraBirds: this.extraBirds,
        isAiming: this.input.isAiming,
        aimSource: this.input.aimSource,
        pouchX: this.input.pouchX,
        pouchY: this.input.pouchY,
        launchVx: this.input.launchVx,
        launchVy: this.input.launchVy,
        powerPct: this.input.powerPct,
        lastShotTrail: this.lastShotTrail,
        precisionAim: this.precisionAim,
        slingRecoil: this.slingRecoil,
        graphicsQuality: this.settings.graphicsQuality,
        highContrastAim: this.settings.highContrastAim,
        touchDrag: this.input.touchDrag,
        showPullGuide: this.showPullGuide,
        reducedMotion: this.settings.reducedMotion,
        impactFlash: this.impactFlash,
        impactFlashColor: this.impactFlashColor,
      },
      this.particles,
    );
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
    const abilityLimit = this.getActiveAbilityLimit();
    const challenge = getChallengeByType(this.state.level, this.challengeType);
    const challengeReward = this.challengeMode ? challenge.reward : 0;
    const challengeTimeLeftSec =
      this.challengeMode && this.challengeType === 'time_trial'
        ? Math.max(0, Math.ceil((challenge.timeLimitSec ?? 45) - this.challengeElapsedSec))
        : undefined;
    const accuracyPct = this.getAccuracyPct();
    const abilityLimitReached = abilityLimit !== undefined && this.abilitiesUsed >= abilityLimit;
    const abilityReady =
      !abilityLimitReached && this.abilities.isAbilityReady(this.state.phase, this.activeBird);
    const slowMotion = this.state.isSlowMotionActive();
    const muted = soundEngine.isMuted();

    const blocksTotal = this.blocks.length;
    const blocksDestroyed = this.countDestroyedBlocks();

    const abilityState: 'none' | 'ready' | 'active' | 'used' =
      this.state.phase !== 'launched' || !this.activeBird || this.activeBird.isEgg
        ? 'none'
        : abilityReady
          ? 'ready'
          : this.abilityFeedbackTimer > 0
            ? 'active'
            : this.currentShotAbilityUsed
              ? 'used'
              : 'none';
    const abilityFeedbackPct =
      this.abilityFeedbackTimer > 0 ? Math.round((this.abilityFeedbackTimer / 0.9) * 100) : 0;
    const comboCount = this.collisions.getComboCount();
    const windSpeed = Math.round(this.currentWindX * 28000);
    const bonusObjective = this.evaluateBonusObjective();
    const curHand = this.input.handCursor;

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
      prev.abilityState === abilityState &&
      prev.abilityCallout === this.abilityCallout &&
      prev.abilityFeedbackPct === abilityFeedbackPct &&
      prev.isAiming === this.input.isAiming &&
      prev.aimSource === this.input.aimSource &&
      prev.powerPct === this.input.powerPct &&
      prev.pitchDeg === this.input.pitchDeg &&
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
      prev.abilityLimit === abilityLimit &&
      prev.peakCombo === this.peakCombo &&
      prev.blastsTriggered === this.blastsTriggered &&
      prev.attempts === this.state.attempts &&
      prev.bestDestructionPct === this.state.bestDestructionPct &&
      prev.bestAccuracyPct === this.state.bestAccuracyPct &&
      prev.fewestBirdsUsed === this.state.fewestBirdsUsed &&
      prev.rank === this.state.lastRank &&
      prev.previousBest === this.state.previousBest &&
      prev.accuracyPct === accuracyPct &&
      prev.shotsHit === this.shotsHit &&
      prev.shotsFired === this.birdsUsed &&
      prev.challengeMode === this.challengeMode &&
      prev.challengeType === this.challengeType &&
      prev.challengeReward === challengeReward &&
      prev.challengeComplete === this.state.challengeComplete &&
      prev.challengeObjectiveMet === this.challengeObjectiveMet &&
      prev.challengeFailedReason === this.challengeFailedReason &&
      prev.challengeTimeLeftSec === challengeTimeLeftSec &&
      prev.predictedTarget === this.predictedTarget &&
      prev.shotFeedback === this.shotFeedback &&
      prev.precisionAim === this.precisionAim &&
      prev.comboCount === comboCount &&
      prev.windSpeed === windSpeed &&
      prev.bonusObjective?.achieved === bonusObjective?.achieved &&
      prev.bonusObjective?.progressText === bonusObjective?.progressText &&
      prev.handCursor.x === curHand.x &&
      prev.handCursor.y === curHand.y &&
      prev.handCursor.visible === curHand.visible &&
      prev.handCursor.pinching === curHand.pinching &&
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
      prev.handCursor.x === curHand.x &&
      prev.handCursor.y === curHand.y &&
      prev.handCursor.visible === curHand.visible &&
      prev.handCursor.pinching === curHand.pinching
        ? prev.handCursor
        : {
            x: curHand.x,
            y: curHand.y,
            visible: curHand.visible,
            pinching: curHand.pinching,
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
      isAiming: this.input.isAiming,
      aimSource: this.input.aimSource,
      powerPct: this.input.powerPct,
      yawDeg: 0,
      pitchDeg: this.input.pitchDeg,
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
      abilityLimit,
      peakCombo: this.peakCombo,
      blastsTriggered: this.blastsTriggered,
      attempts: this.state.attempts,
      bestDestructionPct: this.state.bestDestructionPct,
      bestAccuracyPct: this.state.bestAccuracyPct,
      fewestBirdsUsed: this.state.fewestBirdsUsed,
      rank: this.state.lastRank,
      previousBest: this.state.previousBest,
      accuracyPct,
      shotsHit: this.shotsHit,
      shotsFired: this.birdsUsed,
      challengeMode: this.challengeMode,
      challengeType: this.challengeType,
      challengeLabel: challenge.label,
      challengeTargetLabel: challenge.restrictionText,
      challengeReward,
      challengeComplete: this.state.challengeComplete,
      challengeObjectiveMet: this.challengeObjectiveMet,
      challengeFailedReason: this.challengeFailedReason || undefined,
      challengeTimeLeftSec,
      predictedTarget: this.predictedTarget,
      shotFeedback: this.shotFeedback,
      abilityState,
      abilityCallout: this.abilityCallout,
      abilityFeedbackPct,
      precisionAim: this.precisionAim,
      comboCount,
      difficulty: this.state.level.difficulty,
      mechanicTag: this.challengeMode ? `Challenge · ${challenge.label}` : this.state.level.mechanicTag,
      isChallenge: this.challengeMode || this.state.level.isChallenge,
      windSpeed,
      bonusObjective,
    };
    this.lastHudSnapshot = snapshot;
    this.onHudUpdate(snapshot);
  }

  private updateAdaptiveBudget(frameMs: number): void {
    this.emaFrameMs = this.emaFrameMs * 0.92 + frameMs * 0.08;
    if (this.emaFrameMs > 24 && this.adaptiveFactor > 0.5) {
      this.adaptiveFactor = Math.max(0.5, this.adaptiveFactor - 0.02);
      this.particles.setAdaptiveFactor(this.adaptiveFactor);
    } else if (this.emaFrameMs < 17.5 && this.adaptiveFactor < 1.0) {
      this.adaptiveFactor = Math.min(1.0, this.adaptiveFactor + 0.01);
      this.particles.setAdaptiveFactor(this.adaptiveFactor);
    }
  }

  private loop = (ts: number): void => {
    if (this.disposed || this.tabHidden) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);

    const deltaMs = ts - this.lastTs;
    const rawDt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    this.lastTs = ts;
    if (deltaMs > 0 && deltaMs < 120) {
      this.updateAdaptiveBudget(deltaMs);
    }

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
    soundEngine.stopMusic();
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.input.dispose();
    this.clearLevel();
    this.collisions.resetProfile();
    this.physics.dispose();
  }
}
