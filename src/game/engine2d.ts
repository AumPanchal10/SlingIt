import type Matter from 'matter-js';
import type { AchievementDef } from './achievements';
import { soundEngine } from './audio';
import { BirdAbilitySystem } from './BirdAbilitySystem';
import {
  computeBossHitMultiplier,
  getBossByTheme,
  getBossPhaseIndex,
  isWeakPointHit,
  type BossDef,
  type BossPhase,
} from './bosses';
import { evaluateChallengeOutcome } from './campaign';
import { ChallengeController } from './ChallengeController';
import { getDailyChallengeSpec, getLocalDateKey, type PlayMode } from './dailyChallenge';
import { generateEndlessWave } from './endless';
import {
  advanceRotatingAngle,
  computeZoneForces,
  isSwitchTriggeredByBody,
  resolveSwitchChain,
  shouldBridgeCollapse,
} from './environment';
import { getMutator, type GameplayMutator } from './mutators';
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
import { computeLevelRank, dedupeBirdSquad } from './levels';
import { computeBlockMaxHp } from './materials';
import { COSMETIC_REWARDS } from './mastery';
import {
  CHARACTER_SKINS,
  DEFAULT_LOADOUT,
  IMPACT_EFFECTS,
  LAUNCH_EFFECTS,
  SLINGSHOT_DESIGNS,
  sanitizeLoadout,
  type CustomizationLoadout,
} from './customization';
import { getLocalWeekKey, getWeeklyChallengeSpec } from './weeklyChallenge';
import {
  getBestRunReplay,
  loadSaveData,
  recordBirdShotProgress,
  recordBossResult,
  recordDailyChallengeResult,
  recordEndlessWaveResult,
  recordRunReplayAndCompetition,
  recordWeeklyChallengeResult,
  saveCampaignOrChallengeResult,
} from './persistence';
import {
  computeLeaderboardScopeKey,
  downsampleShotPoints,
  type ReplayPoint,
  type RunReplayDef,
  type ShotReplayDef,
} from './replays';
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
  type EnvironmentZoneDef,
  type GameHudSnapshot,
  type GamePhase,
  type HandInputState,
  type ObstacleDef,
  type LevelDef,
  type PigType,
  type PlatformDef,
  type PredictedTarget,
  type PressureSwitchDef,
} from './types';

export interface PlatformEntity extends PlatformDef {
  body: Matter.Body;
  baseX: number;
  baseTopY: number;
  curX: number;
  curTopY: number;
  detached?: boolean;
  detachTimer?: number;
  collapsed?: boolean;
  hitsTaken?: number;
  angle?: number;
}

export interface SwitchEntity extends PressureSwitchDef {
  triggered: boolean;
  flashTimer: number;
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
  private zones: EnvironmentZoneDef[] = [];
  private switches: SwitchEntity[] = [];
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
  private readonly challenge = new ChallengeController();
  private playMode: PlayMode = 'campaign';
  private activeMutator: GameplayMutator | null = null;
  private dailyDateKey = '';
  private dailyStreak = 0;
  private weeklyWeekKey = '';
  private loadout: CustomizationLoadout = { ...DEFAULT_LOADOUT };
  private endlessWave = 0;
  private endlessBestWave = 0;
  private endlessCumulativeScore = 0;
  private endlessWaveBonus = 0;
  private endlessSeed = 2026;
  private activeBossDef: BossDef | null = null;
  private bossEntity: PigEntity | null = null;
  private bossPhase: BossPhase = 1;
  private bossAttackTimer = 0;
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

  // Replay, best-run ghost & speedrun tracking
  private runElapsedSec = 0;
  private runShotsRecorded: ShotReplayDef[] = [];
  private currentShotSamples: ReplayPoint[] = [];
  private currentShotElapsedSec = 0;
  private currentShotSampleTimer = 0;
  private currentShotPowerPct = 0;
  private currentShotAngleDeg = 0;
  private currentShotFinalized = true;
  private bestRunReplay: RunReplayDef | null = null;
  private ghostEnabled = true;
  private replayPlaying = false;
  private replayPaused = false;
  private replaySpeed: 0.5 | 1 | 2 = 1;
  private replayShotIndex = 0;
  private replayTimerSec = 0;
  private lastLeaderboardRank: number | undefined = undefined;
  private isNewSpeedrunBest = false;
  private bestRunTimeSec: number | undefined = undefined;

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

  public setCustomizationLoadout(loadout: CustomizationLoadout): void {
    this.loadout = sanitizeLoadout(loadout);
    this.pushHud(true);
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

    if (kind !== 'ground' && this.loadout.impactEffect !== 'classic_dust' && this.activeBird) {
      const fx =
        IMPACT_EFFECTS.find((e) => e.id === this.loadout.impactEffect) ?? IMPACT_EFFECTS[0];
      this.particles.spawnBurst(
        this.activeBird.body.position.x,
        this.activeBird.body.position.y,
        fx.color,
        5,
        fx.shape,
        5.2,
      );
    }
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
      ...(this.activeMutator
        ? {
            impactDamageMult: this.activeMutator.impactDamageMult,
            blastRadiusMult: this.activeMutator.blastRadiusMult,
            blastForceMult: this.activeMutator.blastForceMult,
          }
        : {}),
      ...(this.activeBossDef && this.bossEntity
        ? {
            transformPigDamage: (pig, dmg, sourceKind, hitX, hitY) =>
              this.transformBossDamage(pig, dmg, sourceKind, hitX, hitY),
            onPigDamaged: (pig) => this.handleBossDamaged(pig),
          }
        : {}),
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
      onBridgeHit: this.handleBridgeHit,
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

  private handleBridgeHit = (bridgeBody: Matter.Body, speed: number): void => {
    const plat = this.platforms.find((p) => p.body.id === bridgeBody.id);
    if (!plat || plat.kind !== 'bridge' || plat.collapsed) return;
    plat.hitsTaken = (plat.hitsTaken ?? 0) + (speed > 8 ? 2 : 1);
    soundEngine.playImpact('wood', 0.78);
    this.particles.spawnBurst(plat.x, plat.topY + plat.h * 0.5, '#b45309', 6, 'rect', 3.8);
    if (shouldBridgeCollapse(plat.hitsTaken, plat.maxHits)) {
      this.collapseBridgePlatform(plat);
    }
  };

  private collapseBridgePlatform(plat: PlatformEntity): void {
    if (plat.collapsed) return;
    plat.collapsed = true;
    this.physics.removeBody(plat.body);
    this.collisions.wakeAll(this.getCollisionContext());
    soundEngine.playImpact('wood', 0.95);
    this.particles.spawnBurst(plat.x, plat.topY + plat.h * 0.5, '#d97706', 14, 'shard', 5.6);
    this.particles.spawnRing(plat.x, plat.topY + plat.h * 0.5, 10, 68, 0.78, '#fde68a', {
      lineWidth: 5,
      growSpeed: 12,
    });
    this.addShake(6.5);
    this.addPopupScore(400, plat.x, plat.topY - 26, 'BRIDGE COLLAPSED!', '#fbbf24', 1.15);
  }

  private triggerSwitchCascade(switchId: string): void {
    const chain = resolveSwitchChain(this.switches, switchId);
    if (chain.length === 0) return;

    for (const def of chain) {
      const entity = this.switches.find((s) => s.id === def.id);
      if (!entity || entity.triggered) continue;
      entity.triggered = true;
      entity.flashTimer = 0.5;
      soundEngine.playImpact('stone', 0.85);
      this.particles.spawnRing(entity.x, entity.y, 8, 56, 0.85, '#facc15', {
        lineWidth: 5,
        growSpeed: 15,
      });

      if (entity.action === 'collapse' && entity.targetPlatformId) {
        const target = this.platforms.find((p) => p.id === entity.targetPlatformId);
        if (target && !target.collapsed) {
          this.collapseBridgePlatform(target);
        }
      } else if (entity.action === 'detonate') {
        const tx = entity.targetX ?? entity.x;
        const ty = entity.targetY ?? entity.y;
        const radius = entity.blastRadius ?? 138;
        this.collisions.triggerExplosion(tx, ty, radius, 0.048, true, this.getCollisionContext());
        this.addPopupScore(500, entity.x, entity.y - 34, 'CHAIN TRIGGERED!', '#fb923c', 1.18);
      } else if (entity.action === 'chain') {
        if (entity.targetPlatformId) {
          const target = this.platforms.find((p) => p.id === entity.targetPlatformId);
          if (target && !target.collapsed) {
            this.collapseBridgePlatform(target);
          }
        }
        this.addPopupScore(250, entity.x, entity.y - 32, 'LINK ACTIVATED!', '#facc15', 1.08);
      }
    }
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
    this.zones = [];
    this.switches = [];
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
    this.playMode = 'campaign';
    this.activeMutator = null;
    this.activeBossDef = null;
    this.bossEntity = null;
    this.bossPhase = 1;
    this.bossAttackTimer = 0;
    this.dailyDateKey = '';
    this.endlessWave = 0;
    this.endlessWaveBonus = 0;
    const def = this.state.loadLevelState(levelId, targetPhase);
    this.selectedCosmetic = loadSaveData().selectedCosmetic;
    this.challenge.reset(challengeMode, challengeType);
    const maxBirds = this.challenge.getBirdLimit(def);
    this.applyLevelEntities(def, maxBirds, customBirds);
  }

  private applyLevelEntities(
    def: LevelDef,
    maxBirds: number,
    customBirds?: BirdType[] | null,
  ): void {
    this.shotBirdType = null;
    this.shotMasteryFlushed = true;
    this.physics.setGravity(0, this.activeMutator?.gravityScale ?? 1.0, WORLD_2D.GRAVITY_SCALE);
    soundEngine.setTheme(def.theme);
    soundEngine.setBossMode(this.playMode === 'boss');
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
    this.runElapsedSec = 0;
    this.runShotsRecorded = [];
    this.currentShotSamples = [];
    this.currentShotElapsedSec = 0;
    this.currentShotSampleTimer = 0;
    this.currentShotFinalized = true;
    this.replayPlaying = false;
    this.replayPaused = false;
    this.replayShotIndex = 0;
    this.replayTimerSec = 0;
    this.lastLeaderboardRank = undefined;
    this.isNewSpeedrunBest = false;
    const scopeKey = this.getCurrentScopeKey(def.id);
    const savedData = loadSaveData();
    this.selectedCosmetic = savedData.selectedCosmetic;
    this.loadout = sanitizeLoadout(savedData.customization);
    this.bestRunReplay = getBestRunReplay(scopeKey);
    this.bestRunTimeSec =
      this.playMode === 'campaign'
        ? savedData.speedrun?.fastestByLevel[def.id]
        : savedData.speedrun?.bestTimeSec;
    this.resetAim();

    if (def.platforms) {
      for (const pl of def.platforms) {
        this.spawnPlatform(pl);
      }
    }
    if (def.zones) {
      this.zones = def.zones.map((z) => ({ ...z }));
    }
    if (def.switches) {
      this.switches = def.switches.map((sw) => ({
        ...sw,
        triggered: false,
        flashTimer: 0,
      }));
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
      collapsed: false,
      hitsTaken: 0,
      angle: pl.initialAngle ?? 0,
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
    if (this.activeMutator && this.activeMutator.blockRestitutionMult !== 1) {
      body.restitution = Math.min(0.95, body.restitution * this.activeMutator.blockRestitutionMult);
    }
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
    const isBossKing = Boolean(this.activeBossDef && type === 'king' && !this.bossEntity);
    const hp = isBossKing && this.activeBossDef
      ? this.activeBossDef.maxHp
      : Math.round(stats.hp * (this.activeMutator?.pigHpMult ?? 1));
    const body = this.physics.createPigBody(x, y, type);
    if (this.activeMutator && this.activeMutator.blockRestitutionMult !== 1) {
      body.restitution = Math.min(0.9, body.restitution * this.activeMutator.blockRestitutionMult);
    }
    const entity: PigEntity = {
      id: this.nextEntityId++,
      type,
      body,
      hp,
      maxHp: hp,
      flashTimer: 0,
      destroyed: false,
      blinkTimer: 1.5 + Math.random() * 2.5,
      blinkDuration: 0,
    };
    if (isBossKing) {
      this.bossEntity = entity;
    }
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

  public startDailyChallenge(dateKey: string = getLocalDateKey()): void {
    soundEngine.unlock();
    this.clearLevel();
    const spec = getDailyChallengeSpec(dateKey);
    const save = loadSaveData();
    this.playMode = 'daily';
    this.activeMutator = getMutator(spec.mutatorId);
    this.dailyDateKey = spec.dateKey;
    this.dailyStreak = save.daily?.streak ?? 0;
    this.endlessWave = 0;
    this.endlessWaveBonus = 0;
    this.selectedCosmetic = save.selectedCosmetic;
    const prevBest = save.daily?.bestScoreByDate[spec.dateKey] ?? 0;
    this.state.loadCustomLevelState(spec.levelDef, 'aiming', prevBest);
    this.challenge.reset(true, spec.challengeType);
    this.applyLevelEntities(spec.levelDef, spec.birds.length, spec.birds);
    soundEngine.startMusic();
  }

  public startWeeklyChallenge(weekKey: string = getLocalWeekKey()): void {
    soundEngine.unlock();
    this.clearLevel();
    const spec = getWeeklyChallengeSpec(weekKey);
    const save = loadSaveData();
    this.playMode = 'weekly';
    this.activeMutator = getMutator(spec.mutatorId);
    this.dailyDateKey = '';
    this.weeklyWeekKey = spec.weekKey;
    this.endlessWave = 0;
    this.endlessWaveBonus = 0;
    this.selectedCosmetic = save.selectedCosmetic;
    this.loadout = sanitizeLoadout(save.customization);
    const prevBest = save.weekly?.bestScoreByWeek[spec.weekKey] ?? 0;
    this.state.loadCustomLevelState(spec.levelDef, 'aiming', prevBest);
    this.challenge.reset(true, spec.challengeType, spec.variant);
    this.applyLevelEntities(spec.levelDef, spec.birds.length, spec.birds);
    soundEngine.startMusic();
  }

  public startEndlessSiege(wave = 1, runSeed?: number): void {
    soundEngine.unlock();
    this.clearLevel();
    if (runSeed !== undefined) {
      this.endlessSeed = runSeed;
    } else if (wave === 1) {
      this.endlessSeed = Math.floor(Date.now() % 100000);
    }
    const spec = generateEndlessWave(wave, this.endlessSeed);
    this.endlessSeed = spec.runSeed;
    const save = loadSaveData();
    this.playMode = 'endless';
    this.activeMutator = spec.mutator;
    this.dailyDateKey = '';
    this.endlessWave = spec.wave;
    this.endlessBestWave = save.endless?.bestWave ?? 0;
    this.endlessWaveBonus = spec.waveBonus;
    if (wave === 1) {
      this.endlessCumulativeScore = 0;
    }
    this.selectedCosmetic = save.selectedCosmetic;
    this.state.loadCustomLevelState(spec.levelDef, 'aiming', save.endless?.bestScore ?? 0);
    this.challenge.reset(false, 'classic');
    this.applyLevelEntities(spec.levelDef, spec.levelDef.birds.length, null);
    soundEngine.startMusic();
  }

  public startBossBattle(theme: 'meadow' | 'canyon' | 'alpine'): void {
    soundEngine.unlock();
    this.clearLevel();
    const boss = getBossByTheme(theme);
    const save = loadSaveData();
    this.playMode = 'boss';
    this.activeMutator = null;
    this.activeBossDef = boss;
    this.bossEntity = null;
    this.bossPhase = 1;
    this.bossAttackTimer = 0;
    this.dailyDateKey = '';
    this.endlessWave = 0;
    this.endlessWaveBonus = 0;
    this.selectedCosmetic = save.selectedCosmetic;
    const prevBest = save.bosses?.[theme]?.bestScore ?? 0;
    this.state.loadCustomLevelState(boss.levelDef, 'aiming', prevBest);
    this.challenge.reset(false, 'classic');
    this.applyLevelEntities(boss.levelDef, boss.levelDef.birds.length, null);
    soundEngine.setBossMode(true);
    soundEngine.startMusic();
  }

  public restartLevel(): void {
    soundEngine.unlock();
    if (this.playMode === 'boss' && this.activeBossDef) {
      this.startBossBattle(this.activeBossDef.theme);
      return;
    }
    if (this.playMode === 'daily') {
      this.startDailyChallenge(this.dailyDateKey || getLocalDateKey());
      return;
    }
    if (this.playMode === 'weekly') {
      this.startWeeklyChallenge(this.weeklyWeekKey || getLocalWeekKey());
      return;
    }
    if (this.playMode === 'endless') {
      this.startEndlessSiege(Math.max(1, this.endlessWave), this.endlessSeed);
      return;
    }
    this.loadLevel(
      this.state.level.id,
      'aiming',
      this.activeSquadOverride,
      this.challenge.mode,
      this.challenge.type,
    );
    soundEngine.startMusic();
  }

  public nextLevel(): void {
    soundEngine.unlock();
    if (this.playMode === 'boss' && this.activeBossDef) {
      this.startBossBattle(this.activeBossDef.theme);
      return;
    }
    if (this.playMode === 'endless') {
      this.startEndlessSiege(Math.max(1, this.endlessWave) + 1, this.endlessSeed);
      return;
    }
    if (this.playMode === 'daily') {
      this.startDailyChallenge(this.dailyDateKey || getLocalDateKey());
      return;
    }
    if (this.playMode === 'weekly') {
      this.startWeeklyChallenge(this.weeklyWeekKey || getLocalWeekKey());
      return;
    }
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

  public toggleBestGhost(): boolean {
    this.ghostEnabled = !this.ghostEnabled;
    this.pushHud(true);
    return this.ghostEnabled;
  }

  public startShotReplay(): boolean {
    const shots = this.getReplaySourceShots();
    if (shots.length === 0) return false;
    this.replayPlaying = true;
    this.replayPaused = false;
    this.replayShotIndex = 0;
    this.replayTimerSec = 0;
    this.pushHud(true);
    return true;
  }

  public toggleReplayPause(): boolean {
    if (!this.replayPlaying) return false;
    this.replayPaused = !this.replayPaused;
    this.pushHud(true);
    return this.replayPaused;
  }

  public cycleReplaySpeed(): 0.5 | 1 | 2 {
    const order: (0.5 | 1 | 2)[] = [0.5, 1, 2];
    const nextIdx = (order.indexOf(this.replaySpeed) + 1) % order.length;
    this.replaySpeed = order[nextIdx];
    this.pushHud(true);
    return this.replaySpeed;
  }

  public stopShotReplay(): void {
    this.replayPlaying = false;
    this.replayPaused = false;
    this.replayShotIndex = 0;
    this.replayTimerSec = 0;
    this.pushHud(true);
  }

  private getCurrentScopeKey(levelId = this.state.level.id): string {
    return computeLeaderboardScopeKey(this.playMode, levelId, {
      dailyDateKey: this.dailyDateKey,
      weeklyWeekKey: this.weeklyWeekKey,
      bossTheme: this.activeBossDef?.theme,
      endlessWave: this.endlessWave,
      endlessSeed: this.endlessSeed,
    });
  }

  private getReplaySourceShots(): ShotReplayDef[] {
    if (this.runShotsRecorded.length > 0) return this.runShotsRecorded;
    if (this.bestRunReplay && this.bestRunReplay.shots.length > 0) return this.bestRunReplay.shots;
    return [];
  }

  private finalizeCurrentShotReplay(): void {
    if (this.currentShotFinalized || !this.shotBirdType) return;
    this.currentShotFinalized = true;
    if (this.currentShotSamples.length < 2) return;
    this.runShotsRecorded.push({
      bird: this.shotBirdType,
      shotIndex: this.runShotsRecorded.length,
      points: downsampleShotPoints(this.currentShotSamples, 36),
      scoreDelta: Math.max(0, this.state.score - this.shotScoreStart),
      hitPig: this.currentShotHitPig,
      hitTnt: this.currentShotHitTnt,
      powerPct: this.currentShotPowerPct,
      angleDeg: this.currentShotAngleDeg,
      durationSec: Math.round(this.currentShotElapsedSec * 100) / 100,
    });
    this.currentShotSamples = [];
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
    if (this.activeMutator && this.activeMutator.birdRestitutionMult !== 1) {
      body.restitution = Math.min(0.95, body.restitution * this.activeMutator.birdRestitutionMult);
    }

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
    this.currentShotSamples = [{ x: this.input.pouchX, y: this.input.pouchY, t: 0 }];
    this.currentShotElapsedSec = 0;
    this.currentShotSampleTimer = 0;
    this.currentShotPowerPct = this.input.powerPct;
    this.currentShotAngleDeg = this.input.pitchDeg;
    this.currentShotFinalized = false;
    this.replayPlaying = false;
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
      const launchFx =
        LAUNCH_EFFECTS.find((f) => f.id === this.loadout.launchEffect) ?? LAUNCH_EFFECTS[0];
      this.particles.spawnRing(
        WORLD_2D.SLING_X,
        WORLD_2D.POUCH_Y,
        10,
        46 + powerRatio * 28,
        0.58,
        launchFx.ringColor,
        { lineWidth: 4, growSpeed: 18 },
      );
      this.particles.spawnBurst(
        WORLD_2D.SLING_X,
        WORLD_2D.POUCH_Y,
        launchFx.burstColor,
        6,
        'dust',
        3.8,
      );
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
    return this.challenge.getAbilityLimit(this.state.level);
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
        } else if (pl.kind === 'rotating' && !pl.collapsed && (pl.angularSpeed ?? 0) !== 0) {
          const nextAngle = advanceRotatingAngle(
            pl.angle ?? pl.initialAngle ?? 0,
            pl.angularSpeed ?? 0,
            fixedSec,
          );
          pl.angle = nextAngle;
          this.physics.setBodyAngle(pl.body, nextAngle);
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

      // Apply localized wind tunnel & gravity zone forces
      if (this.zones.length > 0) {
        const gScale = WORLD_2D.GRAVITY_SCALE * (this.activeMutator?.gravityScale ?? 1.0);
        if (this.activeBird && this.activeBird.visible && this.state.phase === 'launched') {
          const zf = computeZoneForces(
            this.activeBird.body.position.x,
            this.activeBird.body.position.y,
            this.activeBird.body.mass,
            this.zones,
            gScale,
          );
          if (zf.inZone) {
            this.physics.applyForce(this.activeBird.body, zf.fx, zf.fy);
          }
        }
        for (let i = 0; i < this.extraBirds.length; i++) {
          const eb = this.extraBirds[i];
          if (!eb.visible) continue;
          const zf = computeZoneForces(eb.body.position.x, eb.body.position.y, eb.body.mass, this.zones, gScale);
          if (zf.inZone) {
            this.physics.applyForce(eb.body, zf.fx, zf.fy);
          }
        }
        for (let i = 0; i < this.blocks.length; i++) {
          const blk = this.blocks[i];
          if (blk.destroyed || blk.body.isSleeping) continue;
          const zf = computeZoneForces(blk.body.position.x, blk.body.position.y, blk.body.mass, this.zones, gScale);
          if (zf.inZone) {
            this.physics.applyForce(blk.body, zf.fx, zf.fy);
          }
        }
      }

      this.physics.step(WORLD_2D.STEP_MS);

      // Check pressure switches against airborne birds and moving debris
      if (this.switches.length > 0) {
        for (let sIdx = 0; sIdx < this.switches.length; sIdx++) {
          const sw = this.switches[sIdx];
          if (sw.triggered) continue;
          let hit = false;
          if (this.activeBird && this.activeBird.visible && this.state.phase === 'launched') {
            if (
              isSwitchTriggeredByBody(
                sw,
                this.activeBird.body.position.x,
                this.activeBird.body.position.y,
                BIRD_META[this.activeBird.type].radius,
              )
            ) {
              hit = true;
            }
          }
          if (!hit) {
            for (let eIdx = 0; eIdx < this.extraBirds.length; eIdx++) {
              const eb = this.extraBirds[eIdx];
              if (!eb.visible) continue;
              if (
                isSwitchTriggeredByBody(
                  sw,
                  eb.body.position.x,
                  eb.body.position.y,
                  eb.isEgg ? 14 : BIRD_META[eb.type].radius,
                )
              ) {
                hit = true;
                break;
              }
            }
          }
          if (!hit) {
            for (let bIdx = 0; bIdx < this.blocks.length; bIdx++) {
              const blk = this.blocks[bIdx];
              if (blk.destroyed || blk.body.speed < 1.2) continue;
              if (
                isSwitchTriggeredByBody(
                  sw,
                  blk.body.position.x,
                  blk.body.position.y,
                  Math.max(blk.w, blk.h) * 0.4,
                )
              ) {
                hit = true;
                break;
              }
            }
          }
          if (hit) {
            this.triggerSwitchCascade(sw.id);
          }
        }
      }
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

    // Track total clear time for speedrun statistics during active play
    if (
      this.state.phase === 'aiming' ||
      this.state.phase === 'launched' ||
      this.state.phase === 'settling'
    ) {
      this.runElapsedSec += rawDt;
    }

    // Advance animated shot replay playback when triggered (respecting pause & speed)
    if (this.replayPlaying && !this.replayPaused) {
      const replayShots = this.getReplaySourceShots();
      const activeShot = replayShots[this.replayShotIndex];
      if (!activeShot) {
        this.replayPlaying = false;
        this.replayPaused = false;
        this.pushHud(true);
      } else {
        this.replayTimerSec += rawDt * this.replaySpeed;
        const shotDuration = Math.max(0.4, activeShot.durationSec);
        if (this.replayTimerSec > shotDuration + 0.3) {
          this.replayTimerSec = 0;
          if (this.replayShotIndex + 1 < replayShots.length) {
            this.replayShotIndex += 1;
            this.pushHud(true);
          } else {
            this.replayPlaying = false;
            this.replayPaused = false;
            this.pushHud(true);
          }
        }
      }
    }

    // Airborne animation timers, styled trail & special ability updates
    if (this.activeBird && this.activeBird.visible) {
      const b = this.activeBird;
      if (!this.currentShotFinalized) {
        this.currentShotElapsedSec += simDt;
        this.currentShotSampleTimer += simDt;
        if (this.currentShotSampleTimer >= 0.08 && this.currentShotSamples.length < 96) {
          this.currentShotSampleTimer = 0;
          this.currentShotSamples.push({
            x: b.body.position.x,
            y: b.body.position.y,
            t: this.currentShotElapsedSec,
          });
        }
      }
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

    // Track active Time Trial challenge clock via ChallengeController
    const timerResult = this.challenge.tickTimeTrial(
      this.state.level,
      this.state.phase,
      rawDt,
      this.countAlivePigs(),
    );
    if (timerResult.expired) {
      this.flushShotMastery();
      if (timerResult.shouldRecordFailure) {
        saveCampaignOrChallengeResult(
          this.state.level.id,
          0,
          0,
          false,
          {},
          {
            type: this.challenge.type,
            completed: false,
            failed: true,
            metricValue: timerResult.limitSec,
          },
        );
      }
      this.saveLastShotGhost();
      this.evaluateShotFeedback(this.activeBird?.type ?? null);
      this.state.markFailed();
      soundEngine.playFail();
      soundEngine.playPigLaugh();
      this.pushHud(true);
      return;
    }

    // Active Biome Boss periodic attack pattern
    if (
      this.playMode === 'boss' &&
      this.activeBossDef &&
      this.bossEntity &&
      !this.bossEntity.destroyed &&
      (this.state.phase === 'launched' || this.state.phase === 'settling')
    ) {
      const interval =
        this.bossPhase === 3
          ? this.activeBossDef.attackIntervalSec * 0.72
          : this.activeBossDef.attackIntervalSec;
      this.bossAttackTimer += rawDt;
      if (this.bossAttackTimer >= interval) {
        this.bossAttackTimer = 0;
        this.triggerBossAttack(this.activeBossDef, this.bossEntity);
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
        if (this.playMode === 'boss' && this.activeBossDef) {
          recordBossResult(this.activeBossDef.theme, {
            defeated: false,
            score: this.state.score,
            birdsUsed: this.birdsUsed,
          });
        }
        this.state.markFailed();
        this.particles.spawnBurst(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y - 20, '#94a3b8', 10, 'circle', 3.2);
        soundEngine.playFail();
        soundEngine.playPigLaugh();
        this.pushHud(true);
      }
    }
  }

  private saveLastShotGhost(): void {
    this.finalizeCurrentShotReplay();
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
    const challengeReward = this.challenge.getReward(this.state.level);
    const destructionPct =
      this.blocks.length > 0
        ? Math.min(100, Math.round((this.countDestroyedBlocks() / this.blocks.length) * 100))
        : 0;
    const accuracyPct = this.birdsUsed > 0 ? this.getAccuracyPct() : undefined;

    let starsEarned = 0;
    if (
      this.playMode === 'daily' ||
      this.playMode === 'weekly' ||
      this.playMode === 'endless' ||
      this.playMode === 'boss'
    ) {
      if (this.state.phase === 'victory') return;
      const baseScore = this.state.score;
      this.state.phase = 'victory';
      this.state.bonusBirds = bonusBirds;
      this.state.score += bonusBirds * 3500;
      if (this.playMode === 'boss' && this.activeBossDef) {
        this.state.score += this.activeBossDef.rewardScore;
        const saved = recordBossResult(this.activeBossDef.theme, {
          defeated: true,
          score: this.state.score,
          birdsUsed: this.birdsUsed,
        });
        const best = saved.bosses?.[this.activeBossDef.theme]?.bestScore ?? this.state.score;
        this.state.isNewBest = this.state.score >= best && this.state.previousBest < best;
        this.state.bestScore = best;
      } else if (this.playMode === 'endless') {
        this.state.score += this.endlessWaveBonus;
        this.endlessCumulativeScore += this.state.score;
        const saved = recordEndlessWaveResult(this.endlessWave, this.endlessCumulativeScore);
        this.endlessBestWave = saved.endless?.bestWave ?? this.endlessWave;
        this.state.bestScore = saved.endless?.bestScore ?? this.endlessCumulativeScore;
        this.state.isNewBest = this.endlessCumulativeScore >= this.state.bestScore && this.state.score > 0;
      } else if (this.playMode === 'weekly') {
        const weeklyOutcome = evaluateChallengeOutcome(
          this.challenge.getActiveVariant(this.state.level),
          {
            birdsUsed: this.birdsUsed,
            abilitiesUsed: this.abilitiesUsed,
            destructionPct,
            accuracyPct: accuracyPct ?? 0,
            baseScore,
            elapsedSec: this.challenge.elapsedSec,
          },
        );
        if (weeklyOutcome.achieved) {
          this.state.score += challengeReward;
        }
        const saved = recordWeeklyChallengeResult(
          this.weeklyWeekKey,
          this.state.score,
          weeklyOutcome.achieved,
        );
        const weekBest = saved.weekly?.bestScoreByWeek[this.weeklyWeekKey] ?? 0;
        this.state.isNewBest =
          weeklyOutcome.achieved &&
          this.state.score >= weekBest &&
          this.state.previousBest < weekBest;
        this.state.bestScore = weekBest;
        this.challenge.setOutcome(weeklyOutcome.achieved, weeklyOutcome.reason ?? '');
      } else {
        this.state.score += challengeReward;
        const saved = recordDailyChallengeResult(this.dailyDateKey, this.state.score, true);
        this.dailyStreak = saved.daily?.streak ?? 1;
        const dateBest = saved.daily?.bestScoreByDate[this.dailyDateKey] ?? this.state.score;
        this.state.isNewBest = this.state.score >= dateBest && this.state.previousBest < dateBest;
        this.state.bestScore = dateBest;
        this.challenge.setOutcome(true, '');
      }
      const [t1, t2, t3] = this.state.level.starThresholds;
      starsEarned =
        this.state.score >= t3 ? 3 : this.state.score >= t2 ? 2 : this.state.score >= t1 ? 1 : 0;
      this.state.starsEarned = starsEarned;
      this.state.lastRank = computeLevelRank(
        starsEarned,
        false,
        destructionPct,
        accuracyPct ?? 0,
      );
    } else {
      const result = this.state.finishVictory(
        bonusBirds,
        bonusComplete,
        bonusReward,
        destructionPct,
        this.birdsUsed,
        {
          ...(accuracyPct !== undefined ? { accuracyPct } : {}),
          challengeMode: this.challenge.mode,
          challengeType: this.challenge.type,
          challengeReward,
          abilitiesUsed: this.abilitiesUsed,
          challengeElapsedSec: this.challenge.elapsedSec,
        },
      );
      if (result.alreadyVictory) return;

      starsEarned = result.starsEarned;
      this.challenge.setOutcome(result.challengeObjectiveMet, result.challengeFailedReason ?? '');
      if (result.newlyUnlockedAchievements.length > 0 && this.onAchievementsUnlocked) {
        this.onAchievementsUnlocked(result.newlyUnlockedAchievements);
      }
    }

    // Finalize the winning shot & persist best-run ghost, speedrun PB, and leaderboard entry
    this.finalizeCurrentShotReplay();
    const scopeKey = this.getCurrentScopeKey();
    const replayPayload: RunReplayDef = {
      levelId: this.state.level.id,
      mode: this.playMode,
      scopeKey,
      score: this.state.score,
      durationSec: Math.max(0.1, Math.round(this.runElapsedSec * 100) / 100),
      birdsUsed: this.birdsUsed,
      accuracyPct: accuracyPct ?? 0,
      destructionPct,
      rank: this.state.lastRank,
      recordedAt: Date.now(),
      shots: this.runShotsRecorded.slice(),
    };
    const compRes = recordRunReplayAndCompetition(replayPayload, starsEarned);
    if (compRes.isNewBestReplay) {
      this.bestRunReplay = replayPayload;
    }
    this.isNewSpeedrunBest = compRes.isNewSpeedrunBest;
    this.bestRunTimeSec = compRes.bestTimeSec;
    this.lastLeaderboardRank = compRes.scopeRank;

    // Celebratory particle burst + golden shockwave ring over the cleared fort
    const cx = 1020;
    const cy = 360;
    if (starsEarned >= 1) {
      if (this.loadout.victoryAnim === 'aurora') {
        this.particles.spawnRing(cx, cy, 18, 220, 1.0, '#38bdf8', {
          lineWidth: 10,
          fillColor: 'rgba(56, 189, 248, 0.14)',
          growSpeed: 8,
        });
        this.particles.spawnRing(cx - 80, cy - 20, 12, 160, 0.9, '#a78bfa', {
          lineWidth: 6,
          growSpeed: 7,
        });
        this.particles.spawnBurst(cx, cy, '#38bdf8', 14, 'star', 5.4);
        this.particles.spawnBurst(cx - 110, cy - 10, '#34d399', 12, 'circle', 4.8);
        this.particles.spawnBurst(cx + 110, cy - 10, '#a78bfa', 12, 'star', 5.1);
      } else if (this.loadout.victoryAnim === 'fireworks') {
        this.particles.spawnRing(cx - 150, cy - 45, 10, 120, 0.65, '#fb7185', {
          lineWidth: 5,
          growSpeed: 13,
        });
        this.particles.spawnRing(cx + 150, cy - 35, 10, 125, 0.68, '#facc15', {
          lineWidth: 5,
          growSpeed: 13,
        });
        this.particles.spawnBurst(cx - 150, cy - 45, '#fb7185', 16, 'ember', 8.2);
        this.particles.spawnBurst(cx + 150, cy - 35, '#facc15', 16, 'star', 8.0);
        this.particles.spawnBurst(cx, cy - 70, '#38bdf8', 14, 'ember', 7.6);
      } else {
        this.particles.spawnRing(cx, cy, 16, 175, 0.85, '#fde047', {
          lineWidth: 8,
          fillColor: 'rgba(250, 204, 21, 0.14)',
          growSpeed: 9,
        });
        this.particles.spawnBurst(cx, cy, '#facc15', 18, 'rect', 7.5);
        this.particles.spawnBurst(cx - 120, cy + 20, '#38bdf8', 12, 'rect', 6.5);
        this.particles.spawnBurst(cx + 120, cy + 20, '#4ade80', 12, 'rect', 6.5);
        this.particles.spawnBurst(cx, cy - 30, '#fef08a', 10, 'star', 6.2);
      }
    } else {
      this.particles.spawnBurst(cx, cy, '#e2e8f0', 14, 'circle', 5.2);
    }

    soundEngine.playVictory(starsEarned);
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
        zones: this.zones,
        switches: this.switches,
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
        ...(this.ghostEnabled && this.bestRunReplay && this.bestRunReplay.shots.length > 0
          ? { bestGhostShots: this.bestRunReplay.shots }
          : {}),
        ...(this.replayPlaying && this.getReplaySourceShots()[this.replayShotIndex]
          ? {
              activeReplay: {
                shot: this.getReplaySourceShots()[this.replayShotIndex],
                tSec: this.replayTimerSec,
              },
            }
          : {}),
        slingshotPalette: (
          SLINGSHOT_DESIGNS.find((d) => d.id === this.loadout.slingshot) ?? SLINGSHOT_DESIGNS[0]
        ).palette,
        skinAura: (() => {
          const sk = CHARACTER_SKINS.find((s) => s.id === this.loadout.skin);
          return sk && sk.id !== 'default'
            ? { haloColor: sk.haloColor, ringColor: sk.ringColor }
            : undefined;
        })(),
        precisionAim: this.precisionAim,
        slingRecoil: this.slingRecoil,
        graphicsQuality: this.settings.graphicsQuality,
        highContrastAim: this.settings.highContrastAim,
        touchDrag: this.input.touchDrag,
        showPullGuide: this.showPullGuide,
        reducedMotion: this.settings.reducedMotion,
        impactFlash: this.impactFlash,
        impactFlashColor: this.impactFlashColor,
        ...(this.activeBossDef && this.bossEntity && !this.bossEntity.destroyed
          ? {
              bossOverlay: {
                pigId: this.bossEntity.id,
                bodyScale: this.activeBossDef.bodyScale,
                phase: this.bossPhase,
                weakPointOffsetX: this.activeBossDef.weakPoint.offsetX,
                weakPointOffsetY: this.activeBossDef.weakPoint.offsetY,
                weakPointColor: this.activeBossDef.weakPoint.color,
                weakPointRadius: this.activeBossDef.weakPoint.hitRadius,
                attackPct: Math.min(
                  1,
                  this.bossAttackTimer /
                    Math.max(
                      1,
                      this.bossPhase === 3
                        ? this.activeBossDef.attackIntervalSec * 0.72
                        : this.activeBossDef.attackIntervalSec,
                    ),
                ),
              },
            }
          : {}),
      },
      this.particles,
    );
  }

  private transformBossDamage(
    pig: PigEntity,
    dmg: number,
    sourceKind: 'impact' | 'blast' | 'slam',
    hitX?: number,
    hitY?: number,
  ): number {
    if (!this.activeBossDef || !this.bossEntity || pig.id !== this.bossEntity.id) {
      return dmg;
    }
    const boss = this.activeBossDef;
    const isWeak =
      sourceKind === 'impact' &&
      hitX !== undefined &&
      hitY !== undefined &&
      isWeakPointHit(boss, hitX, hitY, pig.body.position.x, pig.body.position.y, pig.body.angle);

    const hitKind = isWeak ? 'weak_point' : sourceKind === 'blast' ? 'blast' : 'body';
    const mult = computeBossHitMultiplier(boss, this.bossPhase, hitKind);
    const out = dmg * mult;

    if (isWeak && out >= 6) {
      this.addHitStop(0.055);
      this.addShake(11);
      this.particles.spawnBurst(hitX, hitY, boss.weakPoint.color, 10, 'star', 6.8);
      this.addPopupScore(
        1000,
        hitX,
        hitY - 18,
        `WEAK POINT ×${mult.toFixed(1)}!`,
        boss.weakPoint.color,
        1.25,
      );
    }
    return out;
  }

  private handleBossDamaged(pig: PigEntity): void {
    if (!this.activeBossDef || !this.bossEntity || pig.id !== this.bossEntity.id) return;
    if (pig.hp <= 0) return;
    const boss = this.activeBossDef;
    const nextPhase = getBossPhaseIndex(pig.hp, pig.maxHp);
    if (nextPhase > this.bossPhase) {
      this.bossPhase = nextPhase;
      const bx = pig.body.position.x;
      const by = pig.body.position.y;
      this.addShake(16);
      this.addImpactFlash(0.32, nextPhase === 3 ? '#fb7185' : '#fde047');
      this.particles.spawnRing(bx, by, 18, 165, 0.9, nextPhase === 3 ? '#fb7185' : '#fb923c', {
        lineWidth: 8,
        growSpeed: 12,
      });
      this.addPopupScore(
        0,
        bx,
        by - 48,
        `PHASE ${nextPhase} · ${boss.phaseLabels[nextPhase - 1].toUpperCase()}`,
        nextPhase === 3 ? '#fda4af' : '#fde047',
        1.32,
      );
      // Distinct per-biome phase escalation mechanic
      if (boss.theme === 'meadow') {
        // Drop a volatile barrel nearby for explosive counterplay
        this.spawnBlock(bx - 120, Math.max(180, by - 170), 38, 46, 'barrel', 0, 'rect');
      } else if (boss.theme === 'canyon') {
        // Drop a fresh TNT payload + seismic shake
        this.spawnBlock(bx - 110, Math.max(180, by - 190), 48, 48, 'tnt', 0, 'rect');
      } else if (boss.theme === 'alpine') {
        // Reverse & amplify blizzard wind + spawn a brittle ice shield in front
        this.currentWindX = nextPhase === 3 ? 0.00034 : -0.0003;
        this.spawnBlock(bx - 135, Math.max(180, by - 110), 22, 92, 'glass', 0, 'rect');
      }
      this.pushHud(true);
    }
  }

  private triggerBossAttack(boss: BossDef, pig: PigEntity): void {
    const bx = pig.body.position.x;
    const by = pig.body.position.y;
    this.particles.spawnRing(bx, by, 20, 195, 0.82, boss.weakPoint.color, {
      lineWidth: 6,
      growSpeed: 11,
    });
    this.addShake(boss.attackKind === 'seismic_quake' ? 14 : 9);
    this.addPopupScore(0, bx, by - 54, `${boss.attackLabel.toUpperCase()}!`, '#fef08a', 1.2);

    if (boss.attackKind === 'thorn_pulse') {
      // Shakes nearby structures and nudges active bird slightly off-course
      if (this.activeBird && this.state.phase === 'launched') {
        this.activeBird.body.velocity.y -= 1.2;
      }
      this.spawnBlock(bx - 150, Math.max(200, by - 150), 22, 74, 'wood', 0, 'rect');
    } else if (boss.attackKind === 'seismic_quake') {
      // Strong tremor lifts loose blocks slightly and shakes the active bird
      if (this.activeBird && this.state.phase === 'launched') {
        this.activeBird.body.velocity.y -= 1.8;
      }
      for (const blk of this.blocks) {
        if (!blk.destroyed && blk.body.position.y > 380) {
          blk.body.velocity.y -= 0.9;
        }
      }
    } else {
      // Blizzard Gust reverses horizontal wind force across the arena
      this.currentWindX = this.currentWindX >= 0 ? -0.00032 : 0.00032;
    }
    this.pushHud(true);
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
    const challengeHud = this.challenge.toHudFields(this.state.level);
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
      prev.challengeMode === challengeHud.challengeMode &&
      prev.challengeType === challengeHud.challengeType &&
      prev.challengeReward === challengeHud.challengeReward &&
      prev.challengeComplete === this.state.challengeComplete &&
      prev.challengeObjectiveMet === challengeHud.challengeObjectiveMet &&
      prev.challengeFailedReason === challengeHud.challengeFailedReason &&
      prev.challengeTimeLeftSec === challengeHud.challengeTimeLeftSec &&
      prev.playMode === this.playMode &&
      prev.mutatorId === (this.activeMutator?.id ?? null) &&
      prev.endlessWave === (this.playMode === 'endless' ? this.endlessWave : undefined) &&
      prev.dailyStreak === (this.playMode === 'daily' ? this.dailyStreak : undefined) &&
      prev.bossHp === (this.bossEntity ? Math.max(0, Math.round(this.bossEntity.hp)) : undefined) &&
      prev.bossPhase === (this.playMode === 'boss' ? this.bossPhase : undefined) &&
      prev.bossAttackPct ===
        (this.playMode === 'boss' && this.activeBossDef
          ? Math.round(
              (this.bossAttackTimer / Math.max(1, this.activeBossDef.attackIntervalSec)) * 20,
            ) / 20
          : undefined) &&
      prev.ghostEnabled === this.ghostEnabled &&
      prev.replayPlaying === this.replayPlaying &&
      prev.replayPaused === this.replayPaused &&
      prev.replaySpeed === this.replaySpeed &&
      prev.replayShotIndex === this.replayShotIndex &&
      prev.replayShotTotal === this.getReplaySourceShots().length &&
      prev.bestGhostScore === this.bestRunReplay?.score &&
      prev.hasShotReplay === (this.getReplaySourceShots().length > 0) &&
      prev.hasBestGhost === Boolean(this.bestRunReplay && this.bestRunReplay.shots.length > 0) &&
      prev.leaderboardRank === this.lastLeaderboardRank &&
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
      challengeMode: challengeHud.challengeMode,
      challengeType: challengeHud.challengeType,
      challengeLabel: challengeHud.challengeLabel,
      challengeTargetLabel: challengeHud.challengeTargetLabel,
      challengeReward: challengeHud.challengeReward,
      challengeComplete: this.state.challengeComplete,
      challengeObjectiveMet: challengeHud.challengeObjectiveMet,
      challengeFailedReason: challengeHud.challengeFailedReason,
      challengeTimeLeftSec: challengeHud.challengeTimeLeftSec,
      playMode: this.playMode,
      mutatorId: this.activeMutator?.id ?? null,
      mutatorLabel: this.activeMutator?.shortLabel,
      mutatorDescription: this.activeMutator?.description,
      dailyDateKey: this.playMode === 'daily' ? this.dailyDateKey : undefined,
      dailyStreak: this.playMode === 'daily' ? this.dailyStreak : undefined,
      weeklyWeekKey: this.playMode === 'weekly' ? this.weeklyWeekKey : undefined,
      victoryAnim: this.loadout.victoryAnim,
      endlessWave: this.playMode === 'endless' ? this.endlessWave : undefined,
      endlessBestWave: this.playMode === 'endless' ? this.endlessBestWave : undefined,
      endlessWaveBonus: this.playMode === 'endless' ? this.endlessWaveBonus : undefined,
      bossTheme: this.playMode === 'boss' ? this.activeBossDef?.theme : undefined,
      bossName: this.playMode === 'boss' ? this.activeBossDef?.name : undefined,
      bossTitle: this.playMode === 'boss' ? this.activeBossDef?.title : undefined,
      bossHp:
        this.playMode === 'boss' && this.bossEntity
          ? Math.max(0, Math.round(this.bossEntity.hp))
          : undefined,
      bossMaxHp: this.playMode === 'boss' ? this.activeBossDef?.maxHp : undefined,
      bossPhase: this.playMode === 'boss' ? this.bossPhase : undefined,
      bossPhaseLabel:
        this.playMode === 'boss' && this.activeBossDef
          ? this.activeBossDef.phaseLabels[this.bossPhase - 1]
          : undefined,
      bossWeakPointLabel:
        this.playMode === 'boss' ? this.activeBossDef?.weakPoint.label : undefined,
      bossAttackLabel: this.playMode === 'boss' ? this.activeBossDef?.attackLabel : undefined,
      bossAttackPct:
        this.playMode === 'boss' && this.activeBossDef
          ? Math.min(
              1,
              Math.round(
                (this.bossAttackTimer /
                  Math.max(
                    1,
                    this.bossPhase === 3
                      ? this.activeBossDef.attackIntervalSec * 0.72
                      : this.activeBossDef.attackIntervalSec,
                  )) *
                  20,
              ) / 20,
            )
          : undefined,
      bossRewardScore: this.playMode === 'boss' ? this.activeBossDef?.rewardScore : undefined,
      runTimeSec: Math.round(this.runElapsedSec * 10) / 10,
      bestTimeSec: this.bestRunTimeSec,
      isNewSpeedrunBest: this.isNewSpeedrunBest,
      hasShotReplay: this.getReplaySourceShots().length > 0,
      hasBestGhost: Boolean(this.bestRunReplay && this.bestRunReplay.shots.length > 0),
      ghostEnabled: this.ghostEnabled,
      replayPlaying: this.replayPlaying,
      replayPaused: this.replayPaused,
      replaySpeed: this.replaySpeed,
      replayShotIndex: this.replayShotIndex,
      replayShotTotal: this.getReplaySourceShots().length,
      bestGhostScore: this.bestRunReplay?.score,
      leaderboardRank: this.lastLeaderboardRank,
      predictedTarget: this.predictedTarget,
      shotFeedback: this.shotFeedback,
      abilityState,
      abilityCallout: this.abilityCallout,
      abilityFeedbackPct,
      precisionAim: this.precisionAim,
      comboCount,
      difficulty: this.state.level.difficulty,
      mechanicTag: challengeHud.mechanicTag,
      isChallenge: challengeHud.isChallenge,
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
