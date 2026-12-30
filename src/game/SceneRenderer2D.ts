import type { ActiveBirdEntity, BlockEntity, PigEntity } from './CollisionSystem';
import type { ParticleSystem } from './ParticleSystem';
import type { GraphicsQuality } from './settings';
import {
  drawBird2D,
  drawBlock2D,
  drawObstacle2D,
  drawPig2D,
  drawSkyBackdrop,
  drawSlingshotBack,
  drawSlingshotFront,
  drawTerrainPlatform2D,
  drawWindStreaks,
  drawWorldScenery,
} from './renderer2d';
import { sampleReplayPositionAtTime, type ShotReplayDef } from './replays';
import {
  BIRD_META,
  PIG_STATS,
  WORLD_2D,
  type BirdType,
  type EnvironmentZoneDef,
  type GamePhase,
  type ObstacleDef,
  type PlatformDef,
  type PredictedTarget,
  type PressureSwitchDef,
  type ThemeId,
} from './types';

export interface SceneRenderInput {
  dpr: number;
  viewW: number;
  viewH: number;
  camX: number;
  camY: number;
  camZoom: number;
  shake: number;
  elapsed: number;
  phase: GamePhase;
  theme: ThemeId;
  platforms: Array<
    PlatformDef & {
      detached?: boolean;
      collapsed?: boolean;
      hitsTaken?: number;
      angle?: number;
    }
  >;
  zones?: EnvironmentZoneDef[];
  switches?: Array<PressureSwitchDef & { triggered?: boolean; flashTimer?: number }>;
  obstacles?: Array<ObstacleDef & { bounceTimer?: number }>;
  windX?: number;
  blocks: BlockEntity[];
  pigs: PigEntity[];
  birdsQueue: BirdType[];
  loadedBirdType: BirdType | null;
  activeBird: ActiveBirdEntity | null;
  extraBirds: ActiveBirdEntity[];
  isAiming: boolean;
  aimSource: 'none' | 'mouse' | 'hand';
  pouchX: number;
  pouchY: number;
  launchVx: number;
  launchVy: number;
  powerPct: number;
  lastShotTrail: Array<{ x: number; y: number }>;
  bestGhostShots?: ShotReplayDef[];
  activeReplay?: { shot: ShotReplayDef; tSec: number };
  slingshotPalette?: { outer: string; inner: string; bandTip: string; pouch: string; band: string };
  skinAura?: { haloColor: string; ringColor: string };
  precisionAim?: boolean;
  slingRecoil?: number;
  graphicsQuality?: GraphicsQuality;
  highContrastAim?: boolean;
  touchDrag?: {
    active: boolean;
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    tooShort: boolean;
  };
  showPullGuide?: boolean;
  reducedMotion?: boolean;
  impactFlash?: number;
  impactFlashColor?: string;
  bossOverlay?: {
    pigId: number;
    bodyScale: number;
    phase: 1 | 2 | 3;
    weakPointOffsetX: number;
    weakPointOffsetY: number;
    weakPointColor: string;
    weakPointRadius: number;
    attackPct: number;
  };
}

/**
 * Coordinates Canvas 2D scene composition, trajectory prediction, and impact reticles
 * on top of the low-level drawing primitives in `renderer2d.ts`.
 */
export class Renderer2D {
  public detectTrajectoryHit(
    x: number,
    y: number,
    birdRadius: number,
    pigs: PigEntity[],
    blocks: BlockEntity[],
    platforms: Array<PlatformDef & { collapsed?: boolean; angle?: number }>,
    obstacles: ObstacleDef[] = [],
  ): PredictedTarget | null {
    // 1. Living pigs (circle vs circle)
    for (let i = 0; i < pigs.length; i++) {
      const pig = pigs[i];
      if (pig.destroyed) continue;
      const pr = PIG_STATS[pig.type].radius + birdRadius * 0.72;
      const dx = x - pig.body.position.x;
      const dy = y - pig.body.position.y;
      if (dx * dx + dy * dy <= pr * pr) return 'pig';
    }

    // 2. Undestroyed blocks (rotated local-box check with forgiving bird radius pad)
    const pad = birdRadius * 0.65;
    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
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

    // 3. Special environmental obstacles
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      if (ob.kind === 'bumper') {
        const r = (ob.r ?? 24) + birdRadius * 0.65;
        const dx = x - ob.x;
        const dy = y - ob.y;
        if (dx * dx + dy * dy <= r * r) return 'obstacle';
      } else {
        const hw = (ob.w ?? 24) * 0.5 + pad;
        const hh = (ob.h ?? 150) * 0.5 + pad;
        if (Math.abs(x - ob.x) <= hw && Math.abs(y - ob.y) <= hh) return 'obstacle';
      }
    }

    // 4. Static floating islands, terraces, moving lifts, suspended, ice, bridges, & rotating beams
    for (let i = 0; i < platforms.length; i++) {
      const pl = platforms[i];
      if (pl.collapsed) continue;
      if (pl.kind === 'rotating') {
        const cx = pl.x;
        const cy = pl.topY + pl.h * 0.5;
        const ang = -(pl.angle ?? pl.initialAngle ?? 0);
        const dx = x - cx;
        const dy = y - cy;
        const lx = dx * Math.cos(ang) - dy * Math.sin(ang);
        const ly = dx * Math.sin(ang) + dy * Math.cos(ang);
        if (Math.abs(lx) <= pl.w * 0.5 + pad && Math.abs(ly) <= pl.h * 0.5 + pad) {
          return 'ground';
        }
        continue;
      }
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

  public drawTrajectory(ctx: CanvasRenderingContext2D, input: SceneRenderInput): PredictedTarget {
    // Saved best-run ghost arcs (cyan translucent curves so players can race their PR)
    if (
      input.bestGhostShots &&
      input.bestGhostShots.length > 0 &&
      input.phase === 'aiming'
    ) {
      ctx.save();
      for (let s = 0; s < input.bestGhostShots.length; s++) {
        const pts = input.bestGhostShots[s].points;
        if (pts.length < 2) continue;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 7]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();
        const end = pts[pts.length - 1];
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(125, 211, 252, 0.48)';
        ctx.beginPath();
        ctx.arc(end.x, end.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Subtle previous-shot ghost arc so players can dial in their next shot (skipped on low quality)
    if (
      input.graphicsQuality !== 'low' &&
      input.phase === 'aiming' &&
      input.lastShotTrail.length > 1
    ) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 8]);
      ctx.beginPath();
      ctx.moveTo(input.lastShotTrail[0].x, input.lastShotTrail[0].y);
      for (let i = 1; i < input.lastShotTrail.length; i++) {
        ctx.lineTo(input.lastShotTrail[i].x, input.lastShotTrail[i].y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      const last = input.lastShotTrail[input.lastShotTrail.length - 1];
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(last.x, last.y, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const pull = Math.hypot(WORLD_2D.SLING_X - input.pouchX, WORLD_2D.POUCH_Y - input.pouchY);
    if (!input.isAiming || pull < WORLD_2D.MIN_PULL) {
      return 'none';
    }

    // Exact discrete Matter.js step prediction so dots match real flight!
    let x = input.pouchX;
    let y = input.pouchY;
    let vx = input.launchVx;
    let vy = input.launchVy;
    const gStep = WORLD_2D.GRAVITY_SCALE * WORLD_2D.STEP_MS * WORLD_2D.STEP_MS;
    const windStep = (input.windX ?? 0) * 0.35 * WORLD_2D.STEP_MS * WORLD_2D.STEP_MS;
    const drag = 1 - WORLD_2D.AIR_DRAG;
    const birdRadius = input.loadedBirdType ? BIRD_META[input.loadedBirdType].radius : 20;

    const birdType = input.loadedBirdType ?? 'red';
    const powerRatio = Math.min(1, pull / WORLD_2D.MAX_PULL);
    const hue = Math.round(115 - powerRatio * 95);
    const precision = Boolean(input.precisionAim);
    const maxSteps = precision ? 168 : 112;
    const dotEvery = precision ? 3 : 4;

    // First pass: simulate exact Matter.js trajectory (+ wind drift) so dots dynamically recolor!
    const arcPts: Array<{ x: number; y: number; step: number; vx: number; vy: number }> = [];
    let impactX: number | null = null;
    let impactY: number | null = null;
    let impactKind: PredictedTarget = 'none';
    let postImpactDots = 0;

    for (let step = 1; step <= maxSteps; step++) {
      vx = vx * drag + windStep;
      vy = vy * drag + gStep;
      x += vx;
      y += vy;

      if (impactKind === 'none') {
        const hit = this.detectTrajectoryHit(
          x,
          y,
          birdRadius,
          input.pigs,
          input.blocks,
          input.platforms,
          input.obstacles ?? [],
        );
        if (hit !== null) {
          impactKind = hit;
          impactX = x;
          impactY = hit === 'ground' ? WORLD_2D.GROUND_Y : y;
          arcPts.push({ x, y, step, vx, vy });
          if (hit === 'ground') break;
        } else {
          arcPts.push({ x, y, step, vx, vy });
        }
      } else {
        if (step % dotEvery === 0) {
          postImpactDots++;
          if (postImpactDots > 4) break;
        }
        arcPts.push({ x, y, step, vx, vy });
      }
    }

    const targetColor =
      impactKind === 'pig'
        ? '#4ade80'
        : impactKind === 'tnt' || impactKind === 'barrel'
          ? '#fb923c'
          : impactKind === 'obstacle'
            ? '#f472b6'
            : impactKind === 'glass'
              ? '#38bdf8'
              : impactKind === 'stone'
                ? '#e2e8f0'
                : impactKind === 'wood'
                  ? '#fbbf24'
                  : null;

    // Pull-strength arc around slingshot + optional fine precision compass
    ctx.save();
    const arcRadius = input.aimSource === 'hand' ? 68 : precision ? 64 : 56;
    const startA = Math.PI * 0.65;
    const spanA = Math.PI * 0.8;
    if (input.aimSource === 'hand') {
      ctx.strokeStyle = targetColor ?? `hsla(${hue}, 95%, 62%, 0.45)`;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(input.pouchX, input.pouchY);
      ctx.lineTo(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.36)';
    ctx.lineWidth = input.aimSource === 'hand' ? 8 : 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y, arcRadius, startA, startA + spanA);
    ctx.stroke();

    ctx.strokeStyle = targetColor ?? BIRD_META[birdType].accent;
    ctx.lineWidth = input.aimSource === 'hand' ? 5 : 4;
    ctx.beginPath();
    ctx.arc(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y, arcRadius, startA, startA + powerRatio * spanA);
    ctx.stroke();

    // Calibration ticks (finer ticks in Precision Mode)
    ctx.strokeStyle = precision ? 'rgba(56, 189, 248, 0.72)' : 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = precision ? 1.4 : 1.6;
    const tickCount = precision ? 8 : 2;
    for (let t = 1; t <= tickCount; t++) {
      const frac = precision ? t / (tickCount + 1) : t === 1 ? 0.33 : 0.66;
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

    if (precision) {
      // Fine aim-axis crosshair through slingshot anchor
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y, arcRadius + 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // Character-specific ability trajectory adjustment / ghost preview cue
    if (arcPts.length >= 16) {
      const midPt = arcPts[Math.min(arcPts.length - 1, Math.floor(arcPts.length * 0.56))];
      const moveA = Math.atan2(midPt.vy, Math.max(0.1, midPt.vx));
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = BIRD_META[birdType].accent;
      ctx.globalAlpha = 0.58;
      if (birdType === 'blues') {
        for (const offsetA of [-0.24, 0.24]) {
          ctx.beginPath();
          ctx.moveTo(midPt.x, midPt.y);
          ctx.lineTo(midPt.x + Math.cos(moveA + offsetA) * 92, midPt.y + Math.sin(moveA + offsetA) * 92);
          ctx.stroke();
        }
      } else if (birdType === 'chuck') {
        ctx.beginPath();
        ctx.moveTo(midPt.x, midPt.y);
        ctx.lineTo(midPt.x + Math.cos(moveA) * 145, midPt.y + Math.sin(moveA) * 60);
        ctx.stroke();
      } else if (birdType === 'matilda') {
        ctx.beginPath();
        ctx.moveTo(midPt.x, midPt.y);
        ctx.lineTo(midPt.x + 10, Math.min(WORLD_2D.GROUND_Y, midPt.y + 150));
        ctx.stroke();
      } else if (birdType === 'terence' || birdType === 'silver') {
        ctx.beginPath();
        if (birdType === 'silver') {
          ctx.arc(midPt.x + 16, midPt.y - 16, 18, Math.PI * 0.85, -Math.PI * 0.1, true);
        } else {
          ctx.moveTo(midPt.x, midPt.y);
        }
        ctx.lineTo(midPt.x + 16, Math.min(WORLD_2D.GROUND_Y, midPt.y + 145));
        ctx.stroke();
      } else if (birdType === 'hal') {
        ctx.beginPath();
        ctx.arc(midPt.x - 16, midPt.y - 18, 34, 0.2, Math.PI * 1.15);
        ctx.stroke();
      } else if (birdType === 'red') {
        ctx.beginPath();
        ctx.arc(midPt.x, midPt.y, 44, -0.7, 0.7);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Second pass: draw dynamic target-colored trajectory dots
    let passedImpact = false;
    for (let i = 0; i < arcPts.length; i++) {
      const pt = arcPts[i];
      if (impactX !== null && pt.x === impactX && pt.y === impactY) passedImpact = true;
      if (pt.step % dotEvery !== 0) continue;

      if (passedImpact) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const idx = pt.step / dotEvery;
        const alpha = Math.max(0.32, 0.96 - idx * 0.018);
        const highContrast = Boolean(input.highContrastAim);
        const r = Math.max(
          precision ? 3.2 : highContrast ? 5 : 4,
          (input.aimSource === 'hand' ? 8.2 : precision ? 5.6 : highContrast ? 8.4 : 7.2) -
            idx * 0.09,
        );
        ctx.fillStyle = highContrast
          ? targetColor ?? '#fde047'
          : targetColor ?? `hsla(${hue}, 95%, 65%, ${alpha})`;
        ctx.globalAlpha = highContrast ? 1 : alpha;
        ctx.strokeStyle = highContrast ? '#020617' : `rgba(15, 23, 42, ${alpha * 0.65})`;
        ctx.lineWidth = highContrast ? 2.6 : precision ? 1.2 : 1.6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // Color-coded predicted impact reticle + ability blast/lift preview ring
    if (impactX !== null && impactY !== null) {
      const pulse = 1 + Math.sin(input.elapsed * 9) * 0.16;
      ctx.save();
      ctx.translate(impactX, impactY);

      if (birdType === 'bomb' || birdType === 'bubbles' || birdType === 'stella' || impactKind === 'tnt') {
        const previewR = birdType === 'bomb' ? 115 : birdType === 'stella' ? 92 : birdType === 'bubbles' ? 84 : 96;
        const previewCol =
          birdType === 'stella'
            ? 'rgba(244, 114, 182, 0.45)'
            : birdType === 'bubbles'
              ? 'rgba(251, 146, 60, 0.45)'
              : 'rgba(251, 146, 60, 0.48)';
        ctx.save();
        ctx.strokeStyle = previewCol;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, previewR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      if (impactKind === 'ground') {
        ctx.scale(pulse, pulse * 0.35);
        ctx.strokeStyle = `hsl(${hue}, 95%, 62%)`;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const c = targetColor ?? '#fbbf24';
        ctx.strokeStyle = c;
        ctx.lineWidth = impactKind === 'tnt' || impactKind === 'pig' ? 3.6 : 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, (precision ? 15 : 18) * pulse, 0, Math.PI * 2);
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

        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();

        // Matchup effectiveness micro-callout above predicted impact
        const badge =
          impactKind === 'tnt' || impactKind === 'barrel'
            ? 'BOOM!'
            : impactKind === 'pig'
              ? 'HIT!'
              : impactKind === 'obstacle'
                ? 'BANK!'
                : birdType === 'blues' && impactKind === 'glass'
                  ? 'STRONG!'
                  : birdType === 'chuck' && impactKind === 'wood'
                    ? 'SLICE!'
                    : birdType === 'terence' && impactKind === 'stone'
                      ? 'CRUSH!'
                      : null;
        if (badge) {
          ctx.font = 'bold 12px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.beginPath();
          ctx.roundRect(-28, -46, 56, 18, 6);
          ctx.fill();
          ctx.fillStyle = c;
          ctx.fillText(badge, 0, -33);
        }
      }
      ctx.restore();
    }

    return impactKind;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    input: SceneRenderInput,
    particles: ParticleSystem,
  ): PredictedTarget {
    ctx.setTransform(input.dpr, 0, 0, input.dpr, 0, 0);

    drawSkyBackdrop(ctx, input.viewW, input.viewH, input.theme, input.elapsed, input.camX);

    const sx = input.shake > 0 ? Math.sin(input.elapsed * 62) * input.shake : 0;
    const sy = input.shake > 0 ? Math.cos(input.elapsed * 71) * input.shake * 0.7 : 0;

    ctx.save();
    ctx.translate(input.viewW * 0.5 + sx, input.viewH * 0.5 + sy);
    ctx.scale(input.camZoom, input.camZoom);
    ctx.translate(-input.camX, -input.camY);

    drawWorldScenery(ctx, input.theme, input.elapsed, input.camX);
    if (input.windX && input.graphicsQuality !== 'low') {
      drawWindStreaks(ctx, input.windX, input.elapsed);
    }

    // Wind tunnels & localized gravity zones (drawn behind platforms and characters)
    if (input.zones && input.zones.length > 0) {
      for (let i = 0; i < input.zones.length; i++) {
        const z = input.zones[i];
        ctx.save();
        ctx.translate(z.x, z.y);
        const hw = z.w * 0.5;
        const hh = z.h * 0.5;
        if (z.kind === 'wind_tunnel') {
          const grad = ctx.createLinearGradient(-hw, 0, hw, 0);
          grad.addColorStop(0, 'rgba(125, 211, 252, 0.08)');
          grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.22)');
          grad.addColorStop(1, 'rgba(125, 211, 252, 0.08)');
          ctx.fillStyle = grad;
          ctx.fillRect(-hw, -hh, z.w, z.h);
          ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 6]);
          ctx.strokeRect(-hw, -hh, z.w, z.h);
          ctx.setLineDash([]);

          // Animated airflow chevrons pointing in the tunnel force direction
          const fx = z.forceX ?? 0;
          const fy = z.forceY ?? 0;
          const dirAngle = Math.atan2(fy, fx || 1);
          const flowSign = Math.hypot(fx, fy) > 0.00001 ? 1 : 0;
          const speed = 64 * (flowSign || 1);
          const chevCount = Math.max(3, Math.floor(z.w / 62));
          ctx.strokeStyle = 'rgba(224, 242, 254, 0.8)';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          for (let c = 0; c < chevCount; c++) {
            const phase = ((input.elapsed * speed) / z.w + c / chevCount) % 1;
            const cx = -hw + 20 + phase * (z.w - 40);
            ctx.save();
            ctx.translate(cx, Math.sin(input.elapsed * 3 + c) * (hh * 0.22));
            ctx.rotate(dirAngle);
            ctx.beginPath();
            ctx.moveTo(-7, -9);
            ctx.lineTo(6, 0);
            ctx.lineTo(-7, 9);
            ctx.stroke();
            ctx.restore();
          }
        } else {
          const isLow = (z.gravityScale ?? 0.35) < 1;
          const baseColor = isLow ? '167, 139, 250' : '249, 115, 22';
          const grad = ctx.createLinearGradient(0, hh, 0, -hh);
          grad.addColorStop(0, `rgba(${baseColor}, 0.08)`);
          grad.addColorStop(0.5, `rgba(${baseColor}, 0.22)`);
          grad.addColorStop(1, `rgba(${baseColor}, 0.08)`);
          ctx.fillStyle = grad;
          ctx.fillRect(-hw, -hh, z.w, z.h);
          ctx.strokeStyle = `rgba(${baseColor}, 0.65)`;
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.strokeRect(-hw, -hh, z.w, z.h);
          ctx.setLineDash([]);

          // Floating directional wave lines indicating low-G lift or heavy-G pull
          const waveCount = 3;
          ctx.strokeStyle = `rgba(${isLow ? '221, 214, 254' : '254, 215, 170'}, 0.72)`;
          ctx.lineWidth = 2;
          for (let w = 0; w < waveCount; w++) {
            const prog = ((input.elapsed * (isLow ? 0.55 : -0.65) + w / waveCount) % 1 + 1) % 1;
            const wy = hh - prog * z.h;
            ctx.beginPath();
            ctx.moveTo(-hw + 18, wy);
            ctx.lineTo(0, wy + (isLow ? -8 : 8));
            ctx.lineTo(hw - 18, wy);
            ctx.stroke();
          }
          ctx.fillStyle = `rgba(${isLow ? '237, 233, 254' : '255, 237, 213'}, 0.9)`;
          ctx.font = 'bold 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(z.label ?? (isLow ? 'LOW-G' : 'HEAVY-G'), 0, -hh + 15);
        }
        ctx.restore();
      }
    }

    // Signal cables connecting pressure switches to linked targets (drawn under platforms)
    if (input.switches && input.switches.length > 0) {
      for (let i = 0; i < input.switches.length; i++) {
        const sw = input.switches[i];
        let tx = sw.targetX;
        let ty = sw.targetY;
        if ((tx === undefined || ty === undefined) && sw.targetPlatformId) {
          const targetPlat = input.platforms.find((p) => p.id === sw.targetPlatformId);
          if (targetPlat) {
            tx = targetPlat.x;
            ty = targetPlat.topY + targetPlat.h * 0.5;
          }
        }
        if (tx !== undefined && ty !== undefined) {
          ctx.save();
          ctx.strokeStyle = sw.triggered
            ? 'rgba(148, 163, 184, 0.35)'
            : 'rgba(250, 204, 21, 0.72)';
          ctx.lineWidth = sw.triggered ? 2 : 2.6;
          ctx.setLineDash([7, 6]);
          ctx.beginPath();
          ctx.moveTo(sw.x, sw.y);
          ctx.quadraticCurveTo((sw.x + tx) * 0.5, Math.min(sw.y, ty) + 28, tx, ty);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }
    }

    // Floating islands, terraces, moving lifts, suspended, ice, bridges, & rotating beams
    for (let i = 0; i < input.platforms.length; i++) {
      const pl = input.platforms[i];
      if (pl.collapsed) continue;
      ctx.save();
      ctx.translate(pl.x, pl.topY + pl.h / 2);
      if (pl.kind === 'rotating') {
        ctx.rotate(pl.angle ?? pl.initialAngle ?? 0);
        const hw = pl.w * 0.5;
        const hh = pl.h * 0.5;
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, pl.w, pl.h, 8);
        ctx.fill();
        ctx.stroke();
        // Caution stripes along the spinning blade
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-hw + 14, -hh + 4, 20, pl.h - 8);
        ctx.fillRect(hw - 34, -hh + 4, 20, pl.h - 8);
        // Central pivot hub
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(11, hh + 3), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (pl.kind === 'ice') {
        const hw = pl.w * 0.5;
        const hh = pl.h * 0.5;
        const grad = ctx.createLinearGradient(0, -hh, 0, hh);
        grad.addColorStop(0, '#e0f2fe');
        grad.addColorStop(0.35, '#7dd3fc');
        grad.addColorStop(1, '#0284c7');
        ctx.fillStyle = grad;
        ctx.strokeStyle = '#f0f9ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, pl.w, pl.h, 6);
        ctx.fill();
        ctx.stroke();
        // Glossy diagonal sheen
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.beginPath();
        ctx.moveTo(-hw + 22, -hh + 2);
        ctx.lineTo(-hw + 52, -hh + 2);
        ctx.lineTo(-hw + 32, hh - 2);
        ctx.lineTo(-hw + 12, hh - 2);
        ctx.closePath();
        ctx.fill();
        // Subtle underside icicles
        ctx.fillStyle = '#bae6fd';
        for (let ix = -hw + 24; ix < hw - 20; ix += 46) {
          ctx.beginPath();
          ctx.moveTo(ix - 5, hh - 1);
          ctx.lineTo(ix + 5, hh - 1);
          ctx.lineTo(ix, hh + 9);
          ctx.closePath();
          ctx.fill();
        }
      } else if (pl.kind === 'bridge') {
        const hw = pl.w * 0.5;
        const hh = pl.h * 0.5;
        const damaged = (pl.hitsTaken ?? 0) > 0;
        ctx.fillStyle = damaged ? '#9a3412' : '#b45309';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, pl.w, pl.h, 4);
        ctx.fill();
        ctx.stroke();
        // Plank seams & rivets
        ctx.strokeStyle = 'rgba(69, 26, 3, 0.55)';
        ctx.lineWidth = 1.5;
        for (let px = -hw + 28; px < hw - 14; px += 28) {
          ctx.beginPath();
          ctx.moveTo(px, -hh);
          ctx.lineTo(px, hh);
          ctx.stroke();
        }
        // Cracks appear once struck
        if (damaged) {
          ctx.strokeStyle = '#fde68a';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-18, -hh + 1);
          ctx.lineTo(-6, 0);
          ctx.lineTo(8, -2);
          ctx.lineTo(20, hh - 1);
          ctx.stroke();
        }
      } else {
        drawTerrainPlatform2D(ctx, pl.w, pl.h, pl.kind, input.theme, {
          detached: pl.detached,
          anchorY: pl.anchorY,
          topY: pl.topY,
          time: input.elapsed,
          motionAxis: pl.motion?.axis,
        });
      }
      ctx.restore();
    }

    // Pressure switches (glowing trigger pads linked to bridges & explosive chains)
    if (input.switches && input.switches.length > 0) {
      for (let i = 0; i < input.switches.length; i++) {
        const sw = input.switches[i];
        ctx.save();
        ctx.translate(sw.x, sw.y);
        const hw = sw.w * 0.5;
        const hh = sw.h * 0.5;
        const triggered = Boolean(sw.triggered);
        const pulse = triggered ? 0 : 0.75 + Math.sin(input.elapsed * 5.2) * 0.25;
        // Metal housing
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = triggered ? '#475569' : '#facc15';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, sw.w, sw.h, 5);
        ctx.fill();
        ctx.stroke();
        // Glowing trigger button cap
        const capH = triggered ? 4 : 8;
        ctx.fillStyle = triggered
          ? '#64748b'
          : sw.action === 'detonate'
            ? '#ef4444'
            : '#f59e0b';
        ctx.globalAlpha = triggered ? 0.65 : pulse;
        ctx.beginPath();
        ctx.roundRect(-hw + 5, -hh - capH * 0.5 + 2, sw.w - 10, capH, 3);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.restore();
      }
    }

    // Environmental obstacles (bouncy bumpers & iron deflector pillars)
    if (input.obstacles) {
      for (let i = 0; i < input.obstacles.length; i++) {
        const ob = input.obstacles[i];
        ctx.save();
        ctx.translate(ob.x, ob.y);
        drawObstacle2D(ctx, ob.kind, {
          r: ob.r,
          w: ob.w,
          h: ob.h,
          bounceTimer: ob.bounceTimer,
        });
        ctx.restore();
      }
    }

    const isVictory = input.phase === 'victory';

    // Queued birds waiting behind the slingshot with character-specific idle animations
    for (let i = 0; i < input.birdsQueue.length; i++) {
      const bt = input.birdsQueue[i];
      const r = BIRD_META[bt].radius;
      const bx = WORLD_2D.SLING_X - 78 - i * 52;
      const t = input.elapsed + i * 0.9;
      let hop = 0;
      let squash = 0;
      let tilt = 0;

      if (isVictory) {
        const cheer = Math.abs(Math.sin(t * 7.5));
        hop = cheer * 22;
        squash = cheer < 0.14 ? 0.18 : -cheer * 0.12;
        tilt = Math.sin(t * 7.5) * 0.16;
      } else if (bt === 'chuck') {
        const burst = Math.pow(Math.abs(Math.sin(t * 6.4)), 0.7);
        hop = burst * 14;
        squash = burst < 0.18 ? 0.18 : -burst * 0.1;
        tilt = Math.sin(t * 14) * 0.08;
      } else if (bt === 'terence') {
        const thump = Math.max(0, Math.sin(t * 2.1));
        hop = thump > 0.7 ? (thump - 0.7) * 14 : 0;
        squash = thump < 0.25 ? 0.08 : -0.02;
      } else if (bt === 'stella') {
        hop = 6 + Math.sin(t * 3.8) * 6;
        tilt = Math.sin(t * 2.9) * 0.12;
      } else if (bt === 'bomb') {
        hop = Math.max(0, Math.sin(t * 2.2)) * 4;
        tilt = Math.sin(t * 1.8) * 0.07;
      } else if (bt === 'blues') {
        const bounce = Math.abs(Math.sin(t * 5.8));
        hop = bounce * 15;
        squash = bounce < 0.16 ? 0.16 : -bounce * 0.1;
      } else if (bt === 'matilda') {
        hop = Math.abs(Math.sin(t * 2.5)) * 5;
        squash = Math.sin(t * 2.5) * 0.06;
      } else if (bt === 'hal') {
        hop = Math.abs(Math.sin(t * 3.6)) * 10;
        tilt = Math.sin(t * 3.6) * 0.14;
      } else if (bt === 'bubbles') {
        const puff = Math.abs(Math.sin(t * 4.9));
        hop = puff * 11;
        squash = Math.sin(t * 4.9) * 0.12;
      } else if (bt === 'silver') {
        const spring = Math.pow(Math.abs(Math.sin(t * 4.5)), 0.85);
        hop = spring * 12;
        tilt = Math.sin(t * 4.5) * 0.09;
      } else {
        // Red: determined rhythmic leader hop
        const hopPhase = Math.abs(Math.sin(t * 3.4));
        hop = hopPhase * 10;
        squash = hopPhase < 0.16 ? 0.14 : -hopPhase * 0.08;
      }

      ctx.save();
      const isDefeat = input.phase === 'failed';
      const defeatDrop = isDefeat ? 3 : 0;
      ctx.translate(bx, WORLD_2D.GROUND_Y - r - (isDefeat ? 0 : hop) + defeatDrop);
      ctx.fillStyle = 'rgba(15,23,42,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, r + (isDefeat ? 0 : hop) + 2 - defeatDrop, r * (0.72 - (isDefeat ? 0 : hop) * 0.01), 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(isDefeat ? -0.14 + Math.sin(input.elapsed * 2 + i) * 0.04 : tilt);
      ctx.scale(1 + (isDefeat ? 0.08 : squash), 1 - (isDefeat ? 0.08 : squash));
      drawBird2D(ctx, bt, input.elapsed + i * 0.7, {
        expression: isVictory ? 'victory' : isDefeat ? 'defeat' : 'idle',
      });
      ctx.restore();
    }

    const isDefeat = input.phase === 'failed';
    const predictedTarget = this.drawTrajectory(ctx, input);
    const pullRatio = input.isAiming ? Math.min(1, input.powerPct / 100) : 0;
    const recoil = !input.isAiming && (input.slingRecoil ?? 0) > 0 ? (input.slingRecoil ?? 0) : 0;
    const recoilT = 1 - recoil;
    const springOsc =
      recoil > 0 ? Math.exp(-recoilT * 4.4) * Math.sin(recoilT * Math.PI * 6.5) : 0;
    const flexX = input.isAiming
      ? -pullRatio * 8.5
      : recoil > 0
        ? springOsc * 9.5
        : 0;
    const bandWave = recoil > 0 ? Math.sin(recoilT * Math.PI * 10) * 14 * recoil : 0;
    const bandPouchX = input.pouchX + (recoil > 0 ? springOsc * 26 : 0);
    const bandPouchY =
      input.pouchY + (recoil > 0 ? Math.cos(recoilT * Math.PI * 7.5) * 6.5 * recoil : 0);

    drawSlingshotBack(
      ctx,
      bandPouchX,
      bandPouchY,
      pullRatio,
      flexX,
      bandWave,
      input.slingshotPalette,
    );

    if (input.loadedBirdType) {
      ctx.save();
      const loadedIdleBob =
        !input.isAiming && !isVictory && !isDefeat
          ? Math.sin(input.elapsed * 4.2) * 2.5
          : isVictory
            ? -Math.abs(Math.sin(input.elapsed * 7)) * 14
            : 0;
      const strainJitter =
        input.isAiming && pullRatio > 0.82 ? Math.sin(input.elapsed * 65) * 1.4 : 0;
      ctx.translate(input.pouchX + strainJitter, input.pouchY + loadedIdleBob);
      if (input.skinAura && input.skinAura.haloColor !== 'transparent') {
        const auraR = BIRD_META[input.loadedBirdType].radius + 10;
        ctx.fillStyle = input.skinAura.haloColor;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = input.skinAura.ringColor;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      const aimPower = input.isAiming ? input.powerPct / 100 : 0;
      if (input.isAiming) {
        const aimAngle = Math.atan2(input.launchVy, Math.max(0.1, input.launchVx));
        ctx.rotate(aimAngle * 0.55);
      } else if (isVictory) {
        ctx.rotate(Math.sin(input.elapsed * 7) * 0.16);
      } else if (isDefeat) {
        ctx.rotate(-0.18);
      }
      drawBird2D(ctx, input.loadedBirdType, input.elapsed, {
        aimPower,
        expression: isVictory
          ? 'victory'
          : isDefeat
            ? 'defeat'
            : input.isAiming
              ? 'aiming'
              : 'idle',
      });
      ctx.restore();
    }

    drawSlingshotFront(
      ctx,
      bandPouchX,
      bandPouchY,
      pullRatio,
      flexX,
      bandWave,
      input.slingshotPalette,
    );

    for (let i = 0; i < input.blocks.length; i++) {
      const blk = input.blocks[i];
      if (blk.destroyed) continue;
      ctx.save();
      ctx.translate(blk.body.position.x, blk.body.position.y);
      ctx.rotate(blk.body.angle);
      const fuseUrgency =
        blk.fuseTimer !== undefined && blk.fuseDuration
          ? Math.max(0.05, Math.min(1, 1 - blk.fuseTimer / blk.fuseDuration))
          : 0;
      if (fuseUrgency > 0) {
        const swell = 1 + Math.sin(input.elapsed * 48) * 0.05 + fuseUrgency * 0.09;
        ctx.scale(swell, swell);
      }
      drawBlock2D(
        ctx,
        blk.w,
        blk.h,
        blk.material,
        blk.damageStage,
        blk.flashTimer,
        input.elapsed,
        blk.shape ?? 'rect',
        fuseUrgency,
      );
      ctx.restore();
    }

    const pigsScared =
      input.phase === 'launched' ||
      (input.phase === 'aiming' && input.isAiming && input.powerPct > 45);
    for (let i = 0; i < input.pigs.length; i++) {
      const pig = input.pigs[i];
      if (pig.destroyed) continue;
      const laughBounce = isDefeat ? Math.abs(Math.sin(input.elapsed * 6.5 + pig.id)) * 9 : 0;
      const isBossPig = input.bossOverlay && pig.id === input.bossOverlay.pigId;
      ctx.save();
      ctx.translate(pig.body.position.x, pig.body.position.y - laughBounce);
      if (isBossPig && input.bossOverlay) {
        const bo = input.bossOverlay;
        const auraColor =
          bo.phase === 3
            ? 'rgba(244, 63, 94, 0.48)'
            : bo.phase === 2
              ? 'rgba(251, 146, 60, 0.36)'
              : 'rgba(250, 204, 21, 0.25)';
        const pulse = 1 + Math.sin(input.elapsed * (bo.phase === 3 ? 9 : 4.5)) * 0.08;
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, 38 * bo.bodyScale * pulse, 0, Math.PI * 2);
        ctx.fillStyle = auraColor;
        ctx.fill();
        // Attack telegraph ring filling clockwise as boss attack nears trigger
        if (bo.attackPct > 0.02) {
          ctx.beginPath();
          ctx.arc(
            0,
            0,
            43 * bo.bodyScale,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * Math.min(1, bo.attackPct),
          );
          ctx.strokeStyle = bo.attackPct > 0.78 ? '#fb7185' : '#fde047';
          ctx.lineWidth = bo.attackPct > 0.78 ? 5 : 3;
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.rotate(pig.body.angle);
      if (isBossPig && input.bossOverlay) {
        ctx.scale(input.bossOverlay.bodyScale, input.bossOverlay.bodyScale);
      }
      drawPig2D(
        ctx,
        pig.type,
        pig.blinkDuration > 0,
        pig.hp / pig.maxHp,
        input.elapsed,
        pigsScared && !isDefeat,
        pig.flashTimer,
        pig.id * 1.1,
        isDefeat,
      );
      if (isBossPig && input.bossOverlay) {
        const bo = input.bossOverlay;
        // Draw glowing weak-point reticle in local body space (unscaled)
        ctx.scale(1 / bo.bodyScale, 1 / bo.bodyScale);
        const wpPulse = 1 + Math.sin(input.elapsed * 7.5) * 0.16;
        ctx.save();
        ctx.translate(bo.weakPointOffsetX, bo.weakPointOffsetY);
        ctx.beginPath();
        ctx.arc(0, 0, 12 * wpPulse, 0, Math.PI * 2);
        ctx.fillStyle = bo.weakPointColor;
        ctx.globalAlpha = 0.28;
        ctx.fill();
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = bo.weakPointColor;
        ctx.beginPath();
        ctx.arc(0, 0, 11 * wpPulse, 0, Math.PI * 2);
        ctx.stroke();
        // Crisp center diamond glint
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(6, 0);
        ctx.lineTo(0, 6);
        ctx.lineTo(-6, 0);
        ctx.closePath();
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    particles.renderTrail(ctx);

    if (input.activeBird && input.activeBird.visible) {
      const ab = input.activeBird;
      ctx.save();
      ctx.translate(ab.body.position.x, ab.body.position.y);
      if (input.skinAura && input.skinAura.haloColor !== 'transparent') {
        const auraR = BIRD_META[ab.type].radius * (ab.inflated ? 1.55 : 1) + 10;
        ctx.fillStyle = input.skinAura.haloColor;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = input.skinAura.ringColor;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      const flightAngle =
        ab.autoBoomTimer < 0 && ab.body.speed > 2.5
          ? Math.atan2(ab.body.velocity.y, ab.body.velocity.x)
          : ab.body.angle;
      ctx.rotate(flightAngle);
      const expr = isVictory
        ? 'victory'
        : (ab.impactTimer ?? 0) > 0
          ? 'hurt'
          : (ab.abilityAnimTimer ?? 0) > 0
            ? 'ability'
            : 'flying';
      drawBird2D(ctx, ab.type, input.elapsed, {
        flying: true,
        abilityReady: !ab.abilityUsed,
        abilityUsed: ab.abilityUsed,
        fuseUrgent: ab.type === 'bomb' && ab.autoBoomTimer > 0 && !ab.abilityUsed,
        inflated: ab.inflated,
        expression: expr,
        launchStretch: Math.max(0, Math.min(1, (ab.launchAnimTimer ?? 0) / 0.34)),
        abilityPulse: Math.max(0, Math.min(1, (ab.abilityAnimTimer ?? 0) / 0.5)),
      });
      ctx.restore();
    }

    // Extra split birds (The Blues triplets) & Matilda's egg bomb
    for (let i = 0; i < input.extraBirds.length; i++) {
      const eb = input.extraBirds[i];
      if (!eb.visible) continue;
      ctx.save();
      ctx.translate(eb.body.position.x, eb.body.position.y);
      const angle = eb.isEgg
        ? eb.body.angle
        : eb.body.speed > 2.2
          ? Math.atan2(eb.body.velocity.y, eb.body.velocity.x)
          : eb.body.angle;
      ctx.rotate(angle);
      drawBird2D(ctx, eb.type, input.elapsed + i * 0.4, {
        flying: true,
        abilityUsed: true,
        isEgg: eb.isEgg,
        expression: isVictory
          ? 'victory'
          : isDefeat
            ? 'defeat'
            : (eb.impactTimer ?? 0) > 0
              ? 'hurt'
              : 'flying',
      });
      ctx.restore();
    }

    particles.renderRings(ctx);
    particles.renderParticles(ctx);

    // Animated shot replay marker & luminous recorded trail
    if (input.activeReplay) {
      const { shot, tSec } = input.activeReplay;
      const pts = shot.points;
      const pos = sampleReplayPositionAtTime(pts, tSec);
      if (pos && pts.length > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
        ctx.lineWidth = 3.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Glowing replay halo & bird token
        ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = BIRD_META[shot.bird].color;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Subtle first-time pull-back ghost arrow directly on the slingshot
    if (input.showPullGuide && input.phase === 'aiming' && !input.isAiming && input.loadedBirdType) {
      const cycle = input.reducedMotion ? 0.55 : (input.elapsed * 0.9) % 1;
      const pullDist = 20 + cycle * 66;
      const alpha = input.reducedMotion ? 0.72 : Math.sin(cycle * Math.PI) * 0.85;
      const gx = WORLD_2D.SLING_X - pullDist * 0.92;
      const gy = WORLD_2D.POUCH_Y + pullDist * 0.34;

      ctx.save();
      ctx.globalAlpha = Math.max(0.18, alpha);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(WORLD_2D.SLING_X, WORLD_2D.POUCH_Y);
      ctx.lineTo(gx, gy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ghost thumb ring at drag target
      ctx.fillStyle = 'rgba(253, 224, 71, 0.24)';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(gx, gy, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(gx, gy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Touch anchor ring & tether while dragging on mobile so thumb position feels responsive
    if (input.touchDrag?.active && input.phase === 'aiming' && input.isAiming) {
      const td = input.touchDrag;
      const ringColor = td.tooShort ? 'rgba(203, 213, 225, 0.75)' : '#fde047';
      ctx.save();
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(td.startX, td.startY);
      ctx.lineTo(td.currentX, td.currentY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Start anchor dot
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(td.startX, td.startY, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Active thumb halo
      ctx.fillStyle = td.tooShort ? 'rgba(226, 232, 240, 0.16)' : 'rgba(253, 224, 71, 0.22)';
      ctx.beginPath();
      ctx.arc(td.currentX, td.currentY, td.tooShort ? 20 : 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (td.tooShort) {
        ctx.font = 'bold 13px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.beginPath();
        ctx.roundRect(td.currentX - 42, td.currentY - 52, 84, 22, 8);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.fillText('Pull farther', td.currentX, td.currentY - 36);
      }
      ctx.restore();
    }

    ctx.restore();

    // Subtle emotional mood vignette on Victory / Defeat
    if (isVictory || isDefeat) {
      const grad = ctx.createRadialGradient(
        input.viewW * 0.5,
        input.viewH * 0.45,
        input.viewW * 0.18,
        input.viewW * 0.5,
        input.viewH * 0.5,
        input.viewW * 0.72,
      );
      if (isVictory) {
        grad.addColorStop(0, 'rgba(254, 240, 138, 0.08)');
        grad.addColorStop(1, 'rgba(245, 158, 11, 0.16)');
      } else {
        grad.addColorStop(0, 'rgba(15, 23, 42, 0.06)');
        grad.addColorStop(1, 'rgba(15, 23, 42, 0.36)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, input.viewW, input.viewH);
    }

    // Brief tactile impact flash on explosions & heavy slams (disabled on low quality / reduced motion)
    if (
      (input.impactFlash ?? 0) > 0.01 &&
      !input.reducedMotion &&
      input.graphicsQuality !== 'low'
    ) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.45, input.impactFlash ?? 0);
      ctx.fillStyle = input.impactFlashColor ?? '#fef9c3';
      ctx.fillRect(0, 0, input.viewW, input.viewH);
      ctx.restore();
    }

    return predictedTarget;
  }
}
