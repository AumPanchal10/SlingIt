import { describe, expect, it } from 'vitest';
import { generateEndlessWave } from './endless';

describe('endless wave generator', () => {
  it('cycles through all 5 structural blueprints and 3 biomes deterministically', () => {
    const templates = new Set<string>();
    const biomes = new Set<string>();

    for (let wave = 1; wave <= 10; wave++) {
      const spec = generateEndlessWave(wave, 1337);
      const repeat = generateEndlessWave(wave, 1337);
      expect(spec).toEqual(repeat);
      expect(spec.wave).toBe(wave);
      expect(spec.levelDef.blocks.length).toBeGreaterThan(4);
      expect(spec.levelDef.pigs.length).toBeGreaterThan(0);
      expect(spec.levelDef.birds.length).toBeGreaterThanOrEqual(4);
      expect(new Set(spec.levelDef.birds).size).toBe(spec.levelDef.birds.length);

      templates.add(spec.templateName);
      biomes.add(spec.biome);

      // Even waves attach an active gameplay mutator
      if (wave % 2 === 0) {
        expect(spec.mutator).not.toBeNull();
      } else {
        expect(spec.mutator).toBeNull();
      }
    }

    expect(templates.size).toBe(5);
    expect(biomes.size).toBe(3);
  });

  it('scales wave bonus and introduces king pigs in deeper waves', () => {
    const w1 = generateEndlessWave(1, 42);
    const w6 = generateEndlessWave(6, 42);
    expect(w6.waveBonus).toBeGreaterThan(w1.waveBonus);
    expect(w6.levelDef.difficulty).toBe('advanced');
    expect(w6.levelDef.birds.length).toBe(5);
  });
});
