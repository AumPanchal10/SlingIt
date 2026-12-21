import Matter from 'matter-js';
import { soundEngine } from './audio';
import type { ActiveBirdEntity } from './CollisionSystem';
import type { ParticleShape } from './ParticleSystem';
import { BIRD_META, type BirdType, type GamePhase } from './types';

export interface BirdAbilityContext {
  world: Matter.World;
  addShake: (amount: number) => void;
  addHitStop?: (duration: number) => void;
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
  spawnStreak?: (
    x: number,
    y: number,
    angle: number,
    color: string,
    count?: number,
    length?: number,
  ) => void;
  triggerExplosion: (
    x: number,
    y: number,
    radius: number,
    strength: number,
    isTnt: boolean,
  ) => void;
  spawnExtraBird?: (type: BirdType, x: number, y: number, vx: number, vy: number) => void;
  spawnEgg?: (x: number, y: number, vx: number, vy: number) => void;
  applyRadialPush?: (
    x: number,
    y: number,
    radius: number,
    forceX: number,
    forceY: number,
    damage?: number,
    liftMode?: boolean,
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

export class BirdAbilitySystem {
  public isAbilityReady(phase: GamePhase, bird: ActiveBirdEntity | null): boolean {
    return (
      phase === 'launched' &&
      bird !== null &&
      bird.visible &&
      !bird.abilityUsed &&
      !bird.isEgg &&
      bird.type !== 'red'
    );
  }

  public tryActivate(
    phase: GamePhase,
    bird: ActiveBirdEntity | null,
    ctx: BirdAbilityContext,
  ): boolean {
    if (!bird || bird.abilityUsed || !bird.visible || bird.isEgg || phase !== 'launched') {
      return false;
    }

    const x = bird.body.position.x;
    const y = bird.body.position.y;
    const vx = bird.body.velocity.x;
    const vy = bird.body.velocity.y;

    if (bird.type === 'chuck') {
      bird.abilityUsed = true;
      const nvx = Math.max(21, vx * 1.8);
      const nvy = vy * 0.42;
      Matter.Body.setVelocity(bird.body, { x: nvx, y: nvy });
      const angle = Math.atan2(nvy, nvx);
      soundEngine.playDash();
      ctx.spawnRing(x, y, 12, 102, 0.92, '#facc15', { lineWidth: 7, growSpeed: 13 });
      ctx.spawnRing(x, y, 6, 58, 0.78, '#fef9c3', { lineWidth: 4, growSpeed: 16 });
      ctx.spawnStreak?.(x, y, angle, '#fde047', 9, 68);
      ctx.spawnStreak?.(x, y, angle, '#ffffff', 4, 46);
      ctx.spawnBurst(x, y, '#fef08a', 14, 'shard', 6.4);
      ctx.addPopupScore(200, x, y, 'ZOOM!', '#fde047', 1.2);
      return true;
    }

    if (bird.type === 'bomb') {
      bird.abilityUsed = true;
      bird.visible = false;
      Matter.Composite.remove(ctx.world, bird.body);
      ctx.addHitStop?.(0.055);
      ctx.spawnRing(x, y, 18, 225, 0.95, '#fb923c', {
        lineWidth: 12,
        fillColor: 'rgba(254, 240, 138, 0.25)',
        growSpeed: 10,
      });
      ctx.spawnRing(x, y, 8, 145, 0.9, '#fef08a', { lineWidth: 6, growSpeed: 14 });
      ctx.triggerExplosion(x, y, 195, 0.28, false);
      ctx.spawnBurst(x, y, '#fef08a', 14, 'ember', 7.2);
      ctx.spawnBurst(x, y, '#cbd5e1', 10, 'dust', 3.4);
      ctx.addPopupScore(300, x, y, 'KA-BOOM!', '#fbbf24', 1.32);
      return true;
    }

    if (bird.type === 'blues') {
      bird.abilityUsed = true;
      soundEngine.playDash();
      ctx.spawnRing(x, y, 8, 76, 0.9, '#38bdf8', { lineWidth: 5, growSpeed: 14 });
      ctx.spawnStreak?.(x, y, Math.atan2(vy - 3.6, vx * 1.08), '#7dd3fc', 5, 44);
      ctx.spawnStreak?.(x, y, Math.atan2(vy + 3.6, vx * 1.08), '#7dd3fc', 5, 44);
      ctx.spawnBurst(x, y, '#bae6fd', 12, 'shard', 5.8);
      const baseVx = Math.max(8, vx * 1.08);
      ctx.spawnExtraBird?.('blues', x, y - 24, baseVx, vy - 3.6);
      ctx.spawnExtraBird?.('blues', x, y + 24, baseVx, vy + 3.6);
      ctx.addPopupScore(200, x, y, 'TRIPLE!', '#7dd3fc', 1.18);
      return true;
    }

    if (bird.type === 'matilda') {
      bird.abilityUsed = true;
      soundEngine.playDash();
      Matter.Body.setVelocity(bird.body, { x: Math.max(8, vx * 0.85), y: -9.5 });
      ctx.spawnRing(x, y + 18, 8, 68, 0.86, '#fef3c7', { lineWidth: 5, growSpeed: 13 });
      ctx.spawnBurst(x, y, '#ffffff', 12, 'circle', 4.6);
      ctx.spawnBurst(x, y + 10, '#fde68a', 6, 'dust', 3.4);
      ctx.spawnEgg?.(x, y + 26, vx * 0.12, 13.5);
      ctx.addPopupScore(220, x, y, 'EGG DROP!', '#fef3c7', 1.2);
      return true;
    }

    if (bird.type === 'terence') {
      bird.abilityUsed = true;
      bird.slamActive = true;
      Matter.Body.setVelocity(bird.body, {
        x: vx * 0.38,
        y: 21,
      });
      soundEngine.playDash();
      ctx.spawnRing(x, y, 10, 88, 0.88, '#f87171', { lineWidth: 7 });
      ctx.spawnStreak?.(x, y, Math.PI / 2, '#fde68a', 8, 60);
      ctx.spawnBurst(x, y, '#fca5a5', 10, 'rect', 5.2);
      ctx.addShake(8);
      ctx.addPopupScore(200, x, y, 'SLAM!', '#fde68a', 1.24);
      return true;
    }

    if (bird.type === 'hal') {
      bird.abilityUsed = true;
      bird.boomerangUsed = true;
      const nvx = -Math.max(15, Math.abs(vx) * 1.25);
      const nvy = -3.2;
      Matter.Body.setVelocity(bird.body, { x: nvx, y: nvy });
      Matter.Body.setAngularVelocity(bird.body, -0.45);
      soundEngine.playDash();
      ctx.spawnRing(x, y, 12, 84, 0.9, '#4ade80', { lineWidth: 6, growSpeed: 13 });
      ctx.spawnStreak?.(x, y, Math.PI, '#86efac', 7, 54);
      ctx.spawnBurst(x, y, '#86efac', 12, 'splinter', 5.4);
      ctx.addPopupScore(200, x, y, 'SPIN BACK!', '#86efac', 1.18);
      return true;
    }

    if (bird.type === 'bubbles') {
      bird.abilityUsed = true;
      bird.inflated = true;
      const scaleFactor = 2.2;
      Matter.Body.scale(bird.body, scaleFactor, scaleFactor);
      Matter.Body.setMass(bird.body, bird.body.mass * 1.9);
      soundEngine.playExplosion();
      ctx.addShake(11);
      ctx.addHitStop?.(0.032);
      ctx.spawnRing(x, y, 16, 155, 0.92, '#fb923c', {
        lineWidth: 9,
        fillColor: 'rgba(253, 186, 116, 0.22)',
        growSpeed: 13,
      });
      ctx.spawnRing(x, y, 10, 96, 0.85, '#fef08a', { lineWidth: 5, growSpeed: 16 });
      ctx.spawnBurst(x, y, '#fdba74', 14, 'circle', 6.4);
      ctx.applyRadialPush?.(x, y, 148, 0.2, 0.14, 24, false);
      ctx.addPopupScore(220, x, y, 'PUFF!', '#fdba74', 1.24);
      return true;
    }

    if (bird.type === 'stella') {
      bird.abilityUsed = true;
      soundEngine.playDash();
      ctx.spawnRing(x, y, 12, 168, 0.92, '#f472b6', {
        lineWidth: 6,
        fillColor: 'rgba(251, 207, 232, 0.2)',
        growSpeed: 10,
      });
      ctx.spawnRing(x, y, 8, 102, 0.85, '#fbcfe8', { lineWidth: 4, growSpeed: 14 });
      ctx.spawnBurst(x, y, '#f9a8d4', 16, 'circle', 5.2);
      ctx.applyRadialPush?.(x, y, 168, 0.06, -0.22, 18, true);
      ctx.addPopupScore(220, x, y, 'BUBBLES!', '#f9a8d4', 1.2);
      return true;
    }

    if (bird.type === 'silver') {
      bird.abilityUsed = true;
      bird.slamActive = true;
      Matter.Body.setVelocity(bird.body, {
        x: vx * 0.18,
        y: 22,
      });
      Matter.Body.setAngularVelocity(bird.body, 0.55);
      soundEngine.playDash();
      ctx.spawnRing(x, y, 12, 92, 0.92, '#cbd5e1', { lineWidth: 6, growSpeed: 14 });
      ctx.spawnRing(x, y, 6, 56, 0.82, '#38bdf8', { lineWidth: 3.5, growSpeed: 17 });
      ctx.spawnStreak?.(x, y, Math.PI / 2, '#e2e8f0', 8, 64);
      ctx.spawnBurst(x, y, '#e2e8f0', 12, 'shard', 5.6);
      ctx.addShake(7);
      ctx.addPopupScore(220, x, y, 'LOOP DIVE!', '#e2e8f0', 1.2);
      return true;
    }

    return false;
  }

  public tickAutoBoom(bird: ActiveBirdEntity, simDt: number, onDetonate: () => void): void {
    if (bird.autoBoomTimer > 0 && !bird.abilityUsed) {
      bird.autoBoomTimer -= simDt;
      if (bird.autoBoomTimer <= 0) {
        onDetonate();
      }
    }
  }

  public getTrailInterval(bird: ActiveBirdEntity): number {
    if (bird.abilityUsed && (bird.type === 'chuck' || bird.type === 'silver')) return 0.018;
    if (bird.abilityUsed && (bird.type === 'terence' || bird.type === 'hal')) return 0.026;
    if (bird.isEgg) return 0.024;
    return 0.048;
  }

  public getTrailColor(bird: ActiveBirdEntity): string | undefined {
    if (bird.isEgg) return 'rgba(254, 243, 199, 0.92)';
    if (bird.type === 'chuck' && bird.abilityUsed) return 'rgba(253, 224, 71, 0.92)';
    if (bird.type === 'terence' && bird.abilityUsed) return 'rgba(252, 165, 165, 0.9)';
    if (bird.type === 'silver' && bird.abilityUsed) return 'rgba(226, 232, 240, 0.92)';
    if (bird.type === 'hal' && bird.abilityUsed) return 'rgba(134, 239, 172, 0.9)';
    if (bird.type === 'stella' && bird.abilityUsed) return 'rgba(249, 168, 212, 0.9)';
    if (bird.type === 'bubbles' && bird.abilityUsed) return 'rgba(253, 186, 116, 0.92)';
    if (bird.type === 'blues' && bird.abilityUsed) return 'rgba(125, 211, 252, 0.92)';
    if (bird.type === 'matilda' && bird.abilityUsed) return 'rgba(248, 250, 252, 0.92)';
    if (bird.type === 'bomb' && bird.autoBoomTimer > 0) return 'rgba(251, 146, 60, 0.88)';
    if (bird.type === 'red') return 'rgba(252, 165, 165, 0.72)';
    return BIRD_META[bird.type].accent;
  }
}
