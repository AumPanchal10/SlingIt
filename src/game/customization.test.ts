import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_LOADOUT,
  getUnlockedCustomization,
  sanitizeLoadout,
} from './customization';
import { loadSaveData, updateCustomizationLoadout } from './persistence';

describe('customization catalog & unlocks', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('unlocks only defaults for a fresh player', () => {
    const unlocks = getUnlockedCustomization([], 0, 0);
    expect(unlocks.slingshots).toEqual(['classic_oak']);
    expect(unlocks.skins).toEqual(['default']);
    expect(unlocks.launchEffects).toEqual(['classic_ring']);
    expect(unlocks.impactEffects).toEqual(['classic_dust']);
    expect(unlocks.victoryAnims).toEqual(['confetti']);
  });

  it('unlocks meadow, star, and boss cosmetics appropriately', () => {
    const meadowOnly = getUnlockedCustomization(['meadow_gold'], 0, 6);
    expect(meadowOnly.slingshots).toContain('gilded_meadow');
    expect(meadowOnly.launchEffects).toContain('solar_flare');
    expect(meadowOnly.skins).toContain('sunlit_gold');
    expect(meadowOnly.impactEffects).toContain('starlight');
    expect(meadowOnly.victoryAnims).not.toContain('fireworks');

    const withBoss = getUnlockedCustomization(['meadow_gold'], 1, 9);
    expect(withBoss.slingshots).toContain('volcanic_iron');
    expect(withBoss.skins).toContain('ember_crest');
    expect(withBoss.launchEffects).toContain('ember_burst');
    expect(withBoss.impactEffects).toContain('magma_sparks');
    expect(withBoss.victoryAnims).toContain('fireworks');
    expect(withBoss.victoryAnims).toContain('aurora');

    const alpineMaster = getUnlockedCustomization(['alpine_frost'], 0, 15);
    expect(alpineMaster.slingshots).toContain('frost_crystal');
    expect(alpineMaster.skins).toContain('frost_aura');
    expect(alpineMaster.launchEffects).toContain('frost_nova');
    expect(alpineMaster.impactEffects).toContain('ice_shards');
  });

  it('sanitizes invalid or missing loadout fields to safe defaults', () => {
    expect(sanitizeLoadout(null)).toEqual(DEFAULT_LOADOUT);
    expect(
      sanitizeLoadout({
        slingshot: 'not_real',
        skin: 'sunlit_gold',
        launchEffect: 123,
        impactEffect: 'ice_shards',
        victoryAnim: 'laser_show',
      }),
    ).toEqual({
      slingshot: 'classic_oak',
      skin: 'sunlit_gold',
      launchEffect: 'classic_ring',
      impactEffect: 'ice_shards',
      victoryAnim: 'confetti',
    });
  });

  it('persists customization loadout patches across reloads', () => {
    updateCustomizationLoadout({
      slingshot: 'volcanic_iron',
      victoryAnim: 'aurora',
    });
    updateCustomizationLoadout({
      launchEffect: 'ember_burst',
    });

    const loaded = loadSaveData();
    expect(loaded.customization).toEqual({
      slingshot: 'volcanic_iron',
      skin: 'default',
      launchEffect: 'ember_burst',
      impactEffect: 'classic_dust',
      victoryAnim: 'aurora',
    });
  });
});
