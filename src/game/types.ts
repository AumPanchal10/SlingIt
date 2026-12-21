export type GamePhase =
  | 'menu'
  | 'level_select'
  | 'intro'
  | 'aiming'
  | 'launched'
  | 'settling'
  | 'victory'
  | 'failed';

export type ThemeId = 'meadow' | 'canyon' | 'alpine';

export type BirdType = 'ruby' | 'zephyr' | 'boomer' | 'boulder';

export type PigType = 'scout' | 'guard' | 'king';

export type BlockMaterial = 'wood' | 'glass' | 'stone' | 'tnt';

export type GestureKind = 'none' | 'point' | 'pinch' | 'pull' | 'open_palm';

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'loading_model'
  | 'active'
  | 'denied'
  | 'unavailable'
  | 'error';

export interface BlockDef {
  /** Center X in 2D world pixels */
  x: number;
  /** Center Y in 2D world pixels (smaller Y is higher up) */
  y: number;
  w: number;
  h: number;
  material: BlockMaterial;
  angle?: number;
}

export interface PigDef {
  x: number;
  y: number;
  type: PigType;
}

export interface LevelDef {
  id: number;
  name: string;
  subtitle: string;
  theme: ThemeId;
  birds: BirdType[];
  blocks: BlockDef[];
  pigs: PigDef[];
  starThresholds: [number, number, number];
}

export interface HandInputState {
  hasHand: boolean;
  gesture: GestureKind;
  cursorX: number;
  cursorY: number;
  handScale: number;
  pinchDistance: number;
  openPalmReset: boolean;
}

export interface FloatingPopup {
  id: number;
  text: string;
  x: number;
  y: number;
  color: string;
  scale?: number;
}

export interface BirdMeta {
  type: BirdType;
  name: string;
  color: string;
  accent: string;
  abilityLabel: string;
  density: number;
  radius: number;
}

export const BIRD_META: Record<BirdType, BirdMeta> = {
  ruby: {
    type: 'ruby',
    name: 'Ruby',
    color: '#ef4444',
    accent: '#fca5a5',
    abilityLabel: 'Balanced shot',
    density: 0.0046,
    radius: 22,
  },
  zephyr: {
    type: 'zephyr',
    name: 'Zephyr',
    color: '#0ea5e9',
    accent: '#7dd3fc',
    abilityLabel: 'Dash boost',
    density: 0.0038,
    radius: 19,
  },
  boomer: {
    type: 'boomer',
    name: 'Boomer',
    color: '#334155',
    accent: '#f59e0b',
    abilityLabel: 'Shockwave blast',
    density: 0.0056,
    radius: 25,
  },
  boulder: {
    type: 'boulder',
    name: 'Boulder',
    color: '#d97706',
    accent: '#fde68a',
    abilityLabel: 'Heavy slam',
    density: 0.0092,
    radius: 28,
  },
};

export interface PigStats {
  radius: number;
  hp: number;
  score: number;
  density: number;
}

export const PIG_STATS: Record<PigType, PigStats> = {
  scout: { radius: 21, hp: 20, score: 3000, density: 0.0024 },
  guard: { radius: 23, hp: 38, score: 4500, density: 0.003 },
  king: { radius: 30, hp: 64, score: 8000, density: 0.0038 },
};

export interface GameHudSnapshot {
  phase: GamePhase;
  levelId: number;
  levelName: string;
  levelSubtitle: string;
  theme: ThemeId;
  score: number;
  bestScore: number;
  pigsAlive: number;
  pigsTotal: number;
  birdsRemaining: BirdType[];
  activeBird: BirdType | null;
  abilityReady: boolean;
  isAiming: boolean;
  aimSource: 'none' | 'mouse' | 'hand';
  powerPct: number;
  yawDeg: number;
  pitchDeg: number;
  slowMotion: boolean;
  starsEarned: number;
  bonusBirds: number;
  isNewBest?: boolean;
  handCursor: { x: number; y: number; visible: boolean; pinching: boolean };
  popups: FloatingPopup[];
  muted: boolean;
  progressHint: string;
}

export interface LevelProgress {
  stars: number;
  bestScore: number;
  completed?: boolean;
}

export const WORLD_2D = {
  WIDTH: 1520,
  GROUND_Y: 620,
  SLING_X: 250,
  POUCH_Y: 486,
  MAX_PULL: 118,
  MIN_PULL: 18,
  /** Fixed Matter.js step size in ms */
  STEP_MS: 1000 / 60,
  /** Gravity scale matching Matter.js default (y=1, scale=0.001) */
  GRAVITY_SCALE: 0.001,
  /** Max launch velocity in px per fixed step */
  LAUNCH_SPEED_SCALE: 0.162, // 118 * 0.162 = 19.1 px/step
  AIR_DRAG: 0.002,
  TRAJECTORY_DOTS: 26,
};
