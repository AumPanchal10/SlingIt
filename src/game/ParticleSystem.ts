import { WORLD_2D, type FloatingPopup } from './types';

export type ParticleShape = 'rect' | 'circle' | 'shard' | 'splinter' | 'ember' | 'dust';

export interface Particle2D {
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
  shape: ParticleShape;
  gravity: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
  lineWidth?: number;
  scaleY?: number;
  fillColor?: string;
  growSpeed?: number;
}

export interface SpeedStreak {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
}

export interface TrailDot {
  x: number;
  y: number;
  r: number;
  color?: string;
}

export type WorldPopup = FloatingPopup & { wx: number; wy: number; age: number };

const MAX_PARTICLES = 240;
const MAX_STREAKS = 42;

export class ParticleSystem {
  public readonly particles: Particle2D[] = [];
  public readonly rings: ShockwaveRing[] = [];
  public readonly streaks: SpeedStreak[] = [];
  public readonly trailDots: TrailDot[] = [];
  public readonly popups: WorldPopup[] = [];
  private nextPopupId = 1;

  public clear(): void {
    this.particles.length = 0;
    this.rings.length = 0;
    this.streaks.length = 0;
    this.trailDots.length = 0;
    this.popups.length = 0;
  }

  public clearTrail(): void {
    this.trailDots.length = 0;
  }

  public spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    shape: ParticleShape,
    speed: number,
  ): void {
    const available = MAX_PARTICLES - this.particles.length;
    const spawnCount = available < count ? Math.max(0, available) : count;
    for (let i = 0; i < spawnCount; i++) {
      const a =
        shape === 'dust'
          ? Math.PI + (Math.random() - 0.5) * 0.4 // spread sideways/up
          : Math.random() * Math.PI * 2;
      const vxDir = shape === 'dust' ? (Math.random() > 0.5 ? 1 : -1) * Math.abs(Math.cos(a)) : Math.cos(a);
      const sp = (0.35 + Math.random() * 0.9) * speed;
      const gravity =
        shape === 'ember'
          ? -0.04
          : shape === 'dust'
            ? -0.03
            : shape === 'circle'
              ? 0.14
              : shape === 'splinter'
                ? 0.31
                : 0.28;
      const size =
        shape === 'dust'
          ? 9 + Math.random() * 10
          : shape === 'splinter'
            ? 8 + Math.random() * 9
            : shape === 'ember'
              ? 3.5 + Math.random() * 4.5
              : shape === 'shard'
                ? 5 + Math.random() * 7.5
                : 5 + Math.random() * 8;
      const maxLife =
        shape === 'dust'
          ? 0.55 + Math.random() * 0.45
          : shape === 'ember'
            ? 0.45 + Math.random() * 0.45
            : 0.65 + Math.random() * 0.6;
      this.particles.push({
        x,
        y,
        vx: vxDir * sp,
        vy: shape === 'dust' ? -0.6 - Math.random() * 1.6 : Math.sin(a) * sp - 2.2,
        size,
        rot: Math.random() * Math.PI,
        vRot: shape === 'dust' ? 0 : (Math.random() - 0.5) * (shape === 'splinter' ? 0.42 : 0.3),
        color,
        alpha: shape === 'dust' ? 0.68 : 1,
        life: 0,
        maxLife,
        shape,
        gravity,
      });
    }
  }

  public spawnRing(
    x: number,
    y: number,
    radius: number,
    maxRadius: number,
    alpha: number,
    color: string,
    opts?: { lineWidth?: number; scaleY?: number; fillColor?: string; growSpeed?: number },
  ): void {
    this.rings.push({
      x,
      y,
      radius,
      maxRadius,
      alpha,
      color,
      lineWidth: opts?.lineWidth ?? 8,
      scaleY: opts?.scaleY ?? 1,
      fillColor: opts?.fillColor,
      growSpeed: opts?.growSpeed ?? 11,
    });
  }

  public spawnStreak(
    x: number,
    y: number,
    angle: number,
    color: string,
    count = 5,
    length = 46,
  ): void {
    const available = MAX_STREAKS - this.streaks.length;
    const spawnCount = available < count ? Math.max(0, available) : count;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const perpX = -sin;
    const perpY = cos;
    for (let i = 0; i < spawnCount; i++) {
      const spread = (i - (spawnCount - 1) * 0.5) * 14 + (Math.random() - 0.5) * 6;
      const lag = Math.random() * 24;
      this.streaks.push({
        x: x + perpX * spread - cos * lag,
        y: y + perpY * spread - sin * lag,
        angle,
        length: length * (0.7 + Math.random() * 0.65),
        width: 2.5 + Math.random() * 2.5,
        color,
        alpha: 0.95,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.16,
        vx: -cos * (1.2 + Math.random() * 1.6),
        vy: -sin * (1.2 + Math.random() * 1.6),
      });
    }
  }

  public pushTrailDot(x: number, y: number, r: number, color?: string): void {
    if (this.trailDots.length >= 48) return;
    this.trailDots.push({ x, y, r, color });
  }

  public addPopup(
    wx: number,
    wy: number,
    text: string,
    color: string,
    scale: number,
    screenX: number,
    screenY: number,
  ): void {
    this.popups.push({
      id: this.nextPopupId++,
      text,
      color,
      scale,
      x: screenX,
      y: screenY,
      wx,
      wy,
      age: 0,
    });
  }

  public update(
    simDt: number,
    rawDt: number,
    worldToScreenX: (wx: number) => number,
    worldToScreenY: (wy: number) => number,
  ): void {
    // Particles (swap-and-pop removal avoids O(n^2) shifting)
    const simScale = simDt * 60;
    const particles = this.particles;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += simDt;
      if (p.life >= p.maxLife) {
        const lastIdx = particles.length - 1;
        if (i !== lastIdx) particles[i] = particles[lastIdx];
        particles.pop();
        continue;
      }
      p.vy += p.gravity * simScale;
      p.x += p.vx * simScale;
      p.y += p.vy * simScale;
      p.rot += p.vRot * simScale;
      if (p.shape === 'dust') {
        p.vx *= 0.94;
        p.size += simDt * 18;
        p.alpha = 0.65 * (1 - p.life / p.maxLife);
      } else {
        p.alpha = 1 - p.life / p.maxLife;
      }
      if (p.y > WORLD_2D.GROUND_Y - 4 && p.shape !== 'ember' && p.shape !== 'dust') {
        p.y = WORLD_2D.GROUND_Y - 4;
        p.vy *= -0.35;
        p.vx *= 0.72;
      }
    }

    // Shockwave rings
    const rings = this.rings;
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      const ringLerp = Math.min(1, simDt * (r.growSpeed ?? 11));
      r.radius += (r.maxRadius - r.radius) * ringLerp;
      r.alpha -= simDt * (r.scaleY && r.scaleY < 1 ? 1.55 : 2.1);
      if (r.alpha <= 0) {
        const lastIdx = rings.length - 1;
        if (i !== lastIdx) rings[i] = rings[lastIdx];
        rings.pop();
      }
    }

    // Directional speed streaks
    const streaks = this.streaks;
    for (let i = streaks.length - 1; i >= 0; i--) {
      const st = streaks[i];
      st.life += simDt;
      if (st.life >= st.maxLife) {
        const lastIdx = streaks.length - 1;
        if (i !== lastIdx) streaks[i] = streaks[lastIdx];
        streaks.pop();
        continue;
      }
      st.x += st.vx * simScale;
      st.y += st.vy * simScale;
      st.alpha = 1 - st.life / st.maxLife;
    }

    // Floating score popups tracking world positions (zero object allocation)
    const popups = this.popups;
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.age += rawDt;
      if (pop.age > 0.98) {
        popups.splice(i, 1);
      } else {
        pop.x = worldToScreenX(pop.wx);
        pop.y = worldToScreenY(pop.wy);
      }
    }
  }

  public renderTrail(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.trailDots.length; i++) {
      const dot = this.trailDots[i];
      ctx.fillStyle = dot.color ?? 'rgba(255,255,255,0.78)';
      ctx.strokeStyle = 'rgba(15,23,42,0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  public renderRings(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, r.alpha);
      ctx.translate(r.x, r.y);
      const sy = r.scaleY ?? 1;
      if (sy !== 1) ctx.scale(1, sy);
      if (r.fillColor) {
        ctx.fillStyle = r.fillColor;
        ctx.beginPath();
        ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(2, (r.lineWidth ?? 8) * Math.max(0.25, r.alpha));
      ctx.beginPath();
      ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Directional speed streaks
    for (let i = 0; i < this.streaks.length; i++) {
      const st = this.streaks[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, st.alpha);
      ctx.translate(st.x, st.y);
      ctx.rotate(st.angle);
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-st.length, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  public renderParticles(ctx: CanvasRenderingContext2D): void {
    const particles = this.particles;
    if (particles.length === 0) return;

    let lastColor = '';
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const a = p.alpha > 0 ? p.alpha : 0;
      ctx.globalAlpha = a;
      if (p.color !== lastColor) {
        ctx.fillStyle = p.color;
        lastColor = p.color;
      }
      if (p.shape === 'circle' || p.shape === 'dust' || p.shape === 'ember') {
        ctx.beginPath();
        ctx.arc(
          p.x,
          p.y,
          p.shape === 'ember' ? p.size * 0.55 : p.shape === 'dust' ? p.size * 0.9 : p.size * 0.65,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.shape === 'shard') {
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.6, p.size * 0.7);
          ctx.lineTo(-p.size * 0.6, p.size * 0.4);
          ctx.closePath();
          ctx.fill();
        } else if (p.shape === 'splinter') {
          ctx.fillRect(-p.size * 0.95, -p.size * 0.16, p.size * 1.9, p.size * 0.32);
        } else {
          ctx.fillRect(-p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7);
        }
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  public popupsEqual(prev: FloatingPopup[]): boolean {
    if (prev.length !== this.popups.length) return false;
    for (let i = 0; i < prev.length; i++) {
      const a = prev[i];
      const b = this.popups[i];
      if (
        a.id !== b.id ||
        Math.round(a.x) !== Math.round(b.x) ||
        Math.round(a.y) !== Math.round(b.y)
      ) {
        return false;
      }
    }
    return true;
  }

  public snapshotPopups(): FloatingPopup[] {
    return this.popups.map((p) => ({
      id: p.id,
      text: p.text,
      x: Math.round(p.x),
      y: Math.round(p.y),
      color: p.color,
      scale: p.scale,
    }));
  }
}
