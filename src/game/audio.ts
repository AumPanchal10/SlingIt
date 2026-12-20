import type { BlockMaterial } from './types';

/**
 * 100% procedural Web Audio API sound synthesizer.
 * Zero external audio assets needed.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastImpactAt = 0;
  private lastStretchAt = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) return null;
    if (this.ctx.state === 'suspended') return null;
    return this.ctx;
  }

  public playStretch(power: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastStretchAt < 0.09) return;
    this.lastStretchAt = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 95 + power * 130;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, now + 0.055);
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playLaunch(power: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Elastic snap
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160 + power * 110, now);
    osc.frequency.exponentialRampToValueAtTime(520 + power * 240, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.28);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);

    // Air whoosh
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(500, now);
      filter.frequency.exponentialRampToValueAtTime(2200, now + 0.14);
      filter.frequency.exponentialRampToValueAtTime(350, now + 0.36);
      filter.Q.value = 1.8;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.12 * Math.max(0.4, power), now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      noise.connect(filter).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.38);
    }

    // Playful bird chirp
    const chirp = ctx.createOscillator();
    const cg = ctx.createGain();
    chirp.type = 'sine';
    chirp.frequency.setValueAtTime(680, now + 0.03);
    chirp.frequency.exponentialRampToValueAtTime(1180, now + 0.11);
    chirp.frequency.exponentialRampToValueAtTime(840, now + 0.18);
    cg.gain.setValueAtTime(0.08, now + 0.03);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    chirp.connect(cg).connect(ctx.destination);
    chirp.start(now + 0.03);
    chirp.stop(now + 0.22);
  }

  public playGrab(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.06);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playCancel(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.14);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playImpact(material: BlockMaterial, intensity: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastImpactAt < 0.035) return;
    this.lastImpactAt = now;

    const vol = Math.min(0.24, Math.max(0.03, intensity * 0.2));

    if (material === 'glass') {
      // Bright crystalline tinkle
      for (let i = 0; i < 3; i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const f = 1400 + Math.random() * 1900;
        osc.frequency.setValueAtTime(f, now + i * 0.015);
        osc.frequency.exponentialRampToValueAtTime(f * 0.78, now + 0.14 + i * 0.02);
        g.gain.setValueAtTime(vol * 0.45, now + i * 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18 + i * 0.02);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + i * 0.015);
        osc.stop(now + 0.22 + i * 0.02);
      }
      return;
    }

    if (material === 'stone') {
      // Deep rocky thud
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115 + Math.random() * 35, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
      g.gain.setValueAtTime(vol * 1.15, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
      return;
    }

    // Wood / TNT hollow clack
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620 + Math.random() * 240;
    osc.frequency.setValueAtTime(190 + Math.random() * 80, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.09);
    g.gain.setValueAtTime(vol * 0.65, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(filter).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playPigPop(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Squeaky oink -> pop!
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.12);
    filter.Q.value = 3.2;

    osc.frequency.setValueAtTime(240 + Math.random() * 40, now);
    osc.frequency.exponentialRampToValueAtTime(490, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(filter).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);

    // Pop bubble
    const pop = ctx.createOscillator();
    const pg = ctx.createGain();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(320, now + 0.08);
    pop.frequency.exponentialRampToValueAtTime(860, now + 0.13);
    pg.gain.setValueAtTime(0.14, now + 0.08);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    pop.connect(pg).connect(ctx.destination);
    pop.start(now + 0.08);
    pop.stop(now + 0.17);
  }

  public playExplosion(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep sub boom
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.58);
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.65);

    // Filtered debris roar
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.7);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.32, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.74);
      noise.connect(filter).connect(ng).connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.78);
    }
  }

  public playDash(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.15);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.3);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playSlowMo(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.45);
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playVictory(stars: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.1;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });

    for (let s = 0; s < stars; s++) {
      const t = now + 0.48 + s * 0.24;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880 + s * 176, t);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.5);
    }
  }

  public playFail(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [330, 311, 293, 246];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.18;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}

export const soundEngine = new SoundEngine();
