import { describe, expect, it } from 'vitest';
import { ParticleSystem } from './ParticleSystem';

describe('ParticleSystem', () => {
  it('caps active particles at 240 and cleans up expired entries', () => {
    const system = new ParticleSystem();
    system.spawnBurst(100, 200, '#facc15', 300, 'circle', 5);
    expect(system.particles.length).toBe(240);

    // Advance well past max particle life (0.65..1.25s)
    system.update(2.0, 2.0, (x) => x, (y) => y);
    expect(system.particles.length).toBe(0);
  });

  it('tracks popup equality with rounded screen coordinates and expires popups cleanly', () => {
    const system = new ParticleSystem();
    system.addPopup(500, 300, '+500', '#fef08a', 1, 100.2, 200.4);
    const snap = system.snapshotPopups();
    expect(snap).toEqual([
      { id: 1, text: '+500', x: 100, y: 200, color: '#fef08a', scale: 1 },
    ]);
    expect(system.popupsEqual(snap)).toBe(true);

    system.update(0.016, 0.016, (wx) => wx + 10, (wy) => wy + 5);
    expect(system.popupsEqual(snap)).toBe(false);

    system.update(1.1, 1.1, (x) => x, (y) => y);
    expect(system.popups).toHaveLength(0);
  });

  it('spawns, updates, and expires directional speed streaks cleanly', () => {
    const system = new ParticleSystem();
    system.spawnStreak(200, 300, 0, '#7dd3fc', 6, 50);
    expect(system.streaks).toHaveLength(6);

    system.update(0.6, 0.6, (x) => x, (y) => y);
    expect(system.streaks).toHaveLength(0);
  });
});
