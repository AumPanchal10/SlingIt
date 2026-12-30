import type { CosmeticId } from './types';

export type SlingshotDesignId = 'classic_oak' | 'gilded_meadow' | 'volcanic_iron' | 'frost_crystal';
export type CharacterSkinId = 'default' | 'sunlit_gold' | 'ember_crest' | 'frost_aura';
export type LaunchEffectId = 'classic_ring' | 'solar_flare' | 'ember_burst' | 'frost_nova';
export type ImpactEffectId = 'classic_dust' | 'starlight' | 'magma_sparks' | 'ice_shards';
export type VictoryAnimId = 'confetti' | 'fireworks' | 'aurora';

export interface CustomizationLoadout {
  slingshot: SlingshotDesignId;
  skin: CharacterSkinId;
  launchEffect: LaunchEffectId;
  impactEffect: ImpactEffectId;
  victoryAnim: VictoryAnimId;
}

export const DEFAULT_LOADOUT: CustomizationLoadout = {
  slingshot: 'classic_oak',
  skin: 'default',
  launchEffect: 'classic_ring',
  impactEffect: 'classic_dust',
  victoryAnim: 'confetti',
};

export interface SlingshotPalette {
  outer: string;
  inner: string;
  bandTip: string;
  pouch: string;
  band: string;
}

export interface SlingshotDesignDef {
  id: SlingshotDesignId;
  name: string;
  unlockRequirement: string;
  palette: SlingshotPalette;
}

export const SLINGSHOT_DESIGNS: SlingshotDesignDef[] = [
  {
    id: 'classic_oak',
    name: 'Classic Oak',
    unlockRequirement: 'Unlocked by default',
    palette: { outer: '#3b210e', inner: '#603519', bandTip: '#d4a04a', pouch: '#5c3317', band: '#2b190f' },
  },
  {
    id: 'gilded_meadow',
    name: 'Gilded Meadow',
    unlockRequirement: 'Clear Chapter 1 or earn Golden Meadow',
    palette: { outer: '#713f12', inner: '#ca8a04', bandTip: '#fde047', pouch: '#15803d', band: '#422006' },
  },
  {
    id: 'volcanic_iron',
    name: 'Volcanic Iron',
    unlockRequirement: 'Clear Chapter 2 or defeat 1 Boss',
    palette: { outer: '#1e293b', inner: '#475569', bandTip: '#fb923c', pouch: '#7c2d12', band: '#0f172a' },
  },
  {
    id: 'frost_crystal',
    name: 'Frost Crystal',
    unlockRequirement: 'Clear Chapter 3 or earn 15+ stars',
    palette: { outer: '#0c4a6e', inner: '#38bdf8', bandTip: '#e0f2fe', pouch: '#0284c7', band: '#082f49' },
  },
];

export interface CharacterSkinDef {
  id: CharacterSkinId;
  name: string;
  unlockRequirement: string;
  haloColor: string;
  ringColor: string;
}

export const CHARACTER_SKINS: CharacterSkinDef[] = [
  { id: 'default', name: 'Classic Plumage', unlockRequirement: 'Unlocked by default', haloColor: 'transparent', ringColor: 'transparent' },
  { id: 'sunlit_gold', name: 'Sunlit Crest', unlockRequirement: 'Earn 6+ campaign stars', haloColor: 'rgba(250, 204, 21, 0.25)', ringColor: '#fde047' },
  { id: 'ember_crest', name: 'Ember Coat', unlockRequirement: 'Defeat 1 Biome Boss', haloColor: 'rgba(251, 146, 60, 0.26)', ringColor: '#fb923c' },
  { id: 'frost_aura', name: 'Frost Aura', unlockRequirement: 'Clear Chapter 3 or earn 15+ stars', haloColor: 'rgba(56, 189, 248, 0.28)', ringColor: '#7dd3fc' },
];

export interface LaunchEffectDef {
  id: LaunchEffectId;
  name: string;
  unlockRequirement: string;
  ringColor: string;
  burstColor: string;
}

export const LAUNCH_EFFECTS: LaunchEffectDef[] = [
  { id: 'classic_ring', name: 'Wind Snap', unlockRequirement: 'Unlocked by default', ringColor: 'rgba(255, 255, 255, 0.85)', burstColor: '#fef3c7' },
  { id: 'solar_flare', name: 'Solar Flare', unlockRequirement: 'Earn Golden Meadow', ringColor: '#fde047', burstColor: '#f59e0b' },
  { id: 'ember_burst', name: 'Ember Burst', unlockRequirement: 'Defeat 1 Biome Boss', ringColor: '#fb923c', burstColor: '#ef4444' },
  { id: 'frost_nova', name: 'Frost Nova', unlockRequirement: 'Earn Alpine Frost or 15+ stars', ringColor: '#38bdf8', burstColor: '#e0f2fe' },
];

export interface ImpactEffectDef {
  id: ImpactEffectId;
  name: string;
  unlockRequirement: string;
  color: string;
  shape: 'circle' | 'star' | 'ember' | 'shard';
}

export const IMPACT_EFFECTS: ImpactEffectDef[] = [
  { id: 'classic_dust', name: 'Classic Puff', unlockRequirement: 'Unlocked by default', color: '#e2e8f0', shape: 'circle' },
  { id: 'starlight', name: 'Starlight Flash', unlockRequirement: 'Earn 6+ campaign stars', color: '#fde047', shape: 'star' },
  { id: 'magma_sparks', name: 'Magma Sparks', unlockRequirement: 'Defeat 1 Biome Boss', color: '#fb923c', shape: 'ember' },
  { id: 'ice_shards', name: 'Crystal Shards', unlockRequirement: 'Earn Alpine Frost or 15+ stars', color: '#7dd3fc', shape: 'shard' },
];

export interface VictoryAnimDef {
  id: VictoryAnimId;
  name: string;
  unlockRequirement: string;
  accentColor: string;
}

export const VICTORY_ANIMS: VictoryAnimDef[] = [
  { id: 'confetti', name: 'Festival Confetti', unlockRequirement: 'Unlocked by default', accentColor: '#facc15' },
  { id: 'fireworks', name: 'Sky Fireworks', unlockRequirement: 'Earn 9+ campaign stars', accentColor: '#fb7185' },
  { id: 'aurora', name: 'Aurora Glow', unlockRequirement: 'Defeat 1 Biome Boss or earn 15+ stars', accentColor: '#38bdf8' },
];

export interface CustomizationUnlocks {
  slingshots: SlingshotDesignId[];
  skins: CharacterSkinId[];
  launchEffects: LaunchEffectId[];
  impactEffects: ImpactEffectId[];
  victoryAnims: VictoryAnimId[];
}

export function getUnlockedCustomization(
  unlockedCosmetics: readonly CosmeticId[],
  bossesDefeated: number,
  totalStars: number,
): CustomizationUnlocks {
  const hasMeadow = unlockedCosmetics.includes('meadow_gold');
  const hasCanyon = unlockedCosmetics.includes('canyon_ember');
  const hasAlpine = unlockedCosmetics.includes('alpine_frost');

  const slingshots: SlingshotDesignId[] = ['classic_oak'];
  if (hasMeadow) slingshots.push('gilded_meadow');
  if (hasCanyon || bossesDefeated >= 1) slingshots.push('volcanic_iron');
  if (hasAlpine || totalStars >= 15) slingshots.push('frost_crystal');

  const skins: CharacterSkinId[] = ['default'];
  if (totalStars >= 6) skins.push('sunlit_gold');
  if (bossesDefeated >= 1) skins.push('ember_crest');
  if (hasAlpine || totalStars >= 15) skins.push('frost_aura');

  const launchEffects: LaunchEffectId[] = ['classic_ring'];
  if (hasMeadow) launchEffects.push('solar_flare');
  if (bossesDefeated >= 1) launchEffects.push('ember_burst');
  if (hasAlpine || totalStars >= 15) launchEffects.push('frost_nova');

  const impactEffects: ImpactEffectId[] = ['classic_dust'];
  if (totalStars >= 6) impactEffects.push('starlight');
  if (bossesDefeated >= 1) impactEffects.push('magma_sparks');
  if (hasAlpine || totalStars >= 15) impactEffects.push('ice_shards');

  const victoryAnims: VictoryAnimId[] = ['confetti'];
  if (totalStars >= 9) victoryAnims.push('fireworks');
  if (bossesDefeated >= 1 || totalStars >= 15) victoryAnims.push('aurora');

  return { slingshots, skins, launchEffects, impactEffects, victoryAnims };
}

export function sanitizeLoadout(raw: unknown): CustomizationLoadout {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const validSlings = new Set<string>(SLINGSHOT_DESIGNS.map((d) => d.id));
  const validSkins = new Set<string>(CHARACTER_SKINS.map((d) => d.id));
  const validLaunch = new Set<string>(LAUNCH_EFFECTS.map((d) => d.id));
  const validImpact = new Set<string>(IMPACT_EFFECTS.map((d) => d.id));
  const validVictory = new Set<string>(VICTORY_ANIMS.map((d) => d.id));

  return {
    slingshot: typeof obj.slingshot === 'string' && validSlings.has(obj.slingshot) ? (obj.slingshot as SlingshotDesignId) : DEFAULT_LOADOUT.slingshot,
    skin: typeof obj.skin === 'string' && validSkins.has(obj.skin) ? (obj.skin as CharacterSkinId) : DEFAULT_LOADOUT.skin,
    launchEffect: typeof obj.launchEffect === 'string' && validLaunch.has(obj.launchEffect) ? (obj.launchEffect as LaunchEffectId) : DEFAULT_LOADOUT.launchEffect,
    impactEffect: typeof obj.impactEffect === 'string' && validImpact.has(obj.impactEffect) ? (obj.impactEffect as ImpactEffectId) : DEFAULT_LOADOUT.impactEffect,
    victoryAnim: typeof obj.victoryAnim === 'string' && validVictory.has(obj.victoryAnim) ? (obj.victoryAnim as VictoryAnimId) : DEFAULT_LOADOUT.victoryAnim,
  };
}
