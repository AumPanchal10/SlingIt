export type GraphicsQuality = 'low' | 'medium' | 'high';
export type ShakeIntensity = 'off' | 'low' | 'normal' | 'high';
export type TouchSensitivity = 'low' | 'normal' | 'high';
export type PinchCalibration = 'easy' | 'normal' | 'firm';

export interface GameSettings {
  masterMuted: boolean;
  musicMuted: boolean;
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
  graphicsQuality: GraphicsQuality;
  shakeIntensity: ShakeIntensity;
  reducedMotion: boolean;
  highContrastAim: boolean;
  touchSensitivity: TouchSensitivity;
  hapticsEnabled: boolean;
  handSensitivity: number; // 0.6..1.6
  pinchCalibration: PinchCalibration;
}

export const SETTINGS_STORAGE_KEY = 'featherfling2d_settings_v1';

export const SHAKE_MULTIPLIERS: Record<ShakeIntensity, number> = {
  off: 0,
  low: 0.45,
  normal: 1.0,
  high: 1.4,
};

export const TOUCH_SENSITIVITY_MULTIPLIERS: Record<TouchSensitivity, number> = {
  low: 0.85,
  normal: 1.0,
  high: 1.25,
};

export const PINCH_THRESHOLDS: Record<PinchCalibration, { grab: number; release: number }> = {
  easy: { grab: 0.5, release: 0.68 },
  normal: { grab: 0.42, release: 0.62 },
  firm: { grab: 0.34, release: 0.54 },
};

export interface GraphicsPreset {
  dprCap: number;
  maxParticles: number;
  showWindStreaks: boolean;
}

export const GRAPHICS_CONFIG: Record<GraphicsQuality, GraphicsPreset> = {
  low: {
    dprCap: 1,
    maxParticles: 120,
    showWindStreaks: false,
  },
  medium: {
    dprCap: 1.5,
    maxParticles: 200,
    showWindStreaks: true,
  },
  high: {
    dprCap: 2,
    maxParticles: 280,
    showWindStreaks: true,
  },
};

function detectPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function detectLowPerfDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 4) {
    return true;
  }
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 4) {
    return true;
  }
  return false;
}

export function createDefaultSettings(): GameSettings {
  return {
    masterMuted: false,
    musicMuted: false,
    sfxVolume: 0.85,
    musicVolume: 0.35,
    graphicsQuality: detectLowPerfDevice() ? 'low' : 'high',
    shakeIntensity: 'normal',
    reducedMotion: detectPrefersReducedMotion(),
    highContrastAim: false,
    touchSensitivity: 'normal',
    hapticsEnabled: true,
    handSensitivity: 1.0,
    pinchCalibration: 'normal',
  };
}

export const DEFAULT_SETTINGS: Readonly<GameSettings> = Object.freeze({
  masterMuted: false,
  musicMuted: false,
  sfxVolume: 0.85,
  musicVolume: 0.35,
  graphicsQuality: 'high',
  shakeIntensity: 'normal',
  reducedMotion: false,
  highContrastAim: false,
  touchSensitivity: 'normal',
  hapticsEnabled: true,
  handSensitivity: 1.0,
  pinchCalibration: 'normal',
});

function clampUnit(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function clampRange(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function isGraphicsQuality(value: unknown): value is GraphicsQuality {
  return value === 'low' || value === 'medium' || value === 'high';
}

function isShakeIntensity(value: unknown): value is ShakeIntensity {
  return value === 'off' || value === 'low' || value === 'normal' || value === 'high';
}

function isTouchSensitivity(value: unknown): value is TouchSensitivity {
  return value === 'low' || value === 'normal' || value === 'high';
}

function isPinchCalibration(value: unknown): value is PinchCalibration {
  return value === 'easy' || value === 'normal' || value === 'firm';
}

export function validateSettings(raw: unknown): GameSettings {
  const defaults = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  return {
    masterMuted: typeof obj.masterMuted === 'boolean' ? obj.masterMuted : defaults.masterMuted,
    musicMuted: typeof obj.musicMuted === 'boolean' ? obj.musicMuted : defaults.musicMuted,
    sfxVolume: clampUnit(obj.sfxVolume, defaults.sfxVolume),
    musicVolume: clampUnit(obj.musicVolume, defaults.musicVolume),
    graphicsQuality: isGraphicsQuality(obj.graphicsQuality)
      ? obj.graphicsQuality
      : defaults.graphicsQuality,
    shakeIntensity: isShakeIntensity(obj.shakeIntensity)
      ? obj.shakeIntensity
      : defaults.shakeIntensity,
    reducedMotion: typeof obj.reducedMotion === 'boolean' ? obj.reducedMotion : defaults.reducedMotion,
    highContrastAim:
      typeof obj.highContrastAim === 'boolean' ? obj.highContrastAim : defaults.highContrastAim,
    touchSensitivity: isTouchSensitivity(obj.touchSensitivity)
      ? obj.touchSensitivity
      : defaults.touchSensitivity,
    hapticsEnabled:
      typeof obj.hapticsEnabled === 'boolean' ? obj.hapticsEnabled : defaults.hapticsEnabled,
    handSensitivity: clampRange(obj.handSensitivity, 0.6, 1.6, defaults.handSensitivity),
    pinchCalibration: isPinchCalibration(obj.pinchCalibration)
      ? obj.pinchCalibration
      : defaults.pinchCalibration,
  };
}

export function loadSettings(): GameSettings {
  if (typeof window === 'undefined') return createDefaultSettings();
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return createDefaultSettings();
    return validateSettings(JSON.parse(raw));
  } catch {
    return createDefaultSettings();
  }
}

export function saveSettings(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(validateSettings(settings)));
  } catch {
    // ignore storage quota errors
  }
}

export function resetSettings(): GameSettings {
  const fresh = createDefaultSettings();
  saveSettings(fresh);
  return fresh;
}
