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

export type BirdType =
  | 'red'
  | 'chuck'
  | 'bomb'
  | 'blues'
  | 'matilda'
  | 'terence'
  | 'hal'
  | 'bubbles'
  | 'stella'
  | 'silver';

export type PigType = 'scout' | 'guard' | 'king';

export type BlockMaterial = 'wood' | 'glass' | 'stone' | 'tnt' | 'barrel';

export type BlockShape = 'rect' | 'triangle' | 'wedge_l' | 'wedge_r';

export type DifficultyTier = 'easy' | 'intermediate' | 'advanced';
export type LevelRank = 'S' | 'A' | 'B' | 'C';

export type PlatformKind =
  | 'island'
  | 'terrace'
  | 'moving'
  | 'suspended'
  | 'ice'
  | 'bridge'
  | 'rotating';

export type ObstacleKind = 'bumper' | 'iron_pillar';

export type BonusObjectiveType =
  | 'save_bird'
  | 'destruction_pct'
  | 'trigger_blast'
  | 'use_ability'
  | 'one_shot';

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
  shape?: BlockShape;
}

export interface PlatformMotion {
  axis: 'x' | 'y';
  amplitude: number;
  speed: number;
  phase?: number;
}

export interface PlatformDef {
  /** Optional stable identifier used by pressure switches and chain reactions */
  id?: string;
  /** Center X in 2D world pixels */
  x: number;
  /** Top surface Y in 2D world pixels */
  topY: number;
  w: number;
  h: number;
  kind: PlatformKind;
  motion?: PlatformMotion;
  /** Top anchor Y for suspended cables (defaults to 40) */
  anchorY?: number;
  /** Angular speed in rad/s for rotating beam platforms */
  angularSpeed?: number;
  /** Starting angle in radians for rotating beam platforms */
  initialAngle?: number;
  /** Impact hits required before a collapsing bridge gives way */
  maxHits?: number;
}

export type EnvironmentZoneKind = 'wind_tunnel' | 'gravity_zone';

export interface EnvironmentZoneDef {
  id: string;
  kind: EnvironmentZoneKind;
  /** Center X in 2D world pixels */
  x: number;
  /** Center Y in 2D world pixels */
  y: number;
  w: number;
  h: number;
  /** Directional force X per unit mass for wind tunnels */
  forceX?: number;
  /** Directional force Y per unit mass for wind tunnels */
  forceY?: number;
  /** Local gravity multiplier for gravity zones (0.25 = low-g, -0.3 = updraft, 1.8 = heavy) */
  gravityScale?: number;
  label?: string;
}

export type PressureSwitchAction = 'detonate' | 'collapse' | 'chain';

export interface PressureSwitchDef {
  id: string;
  /** Center X in 2D world pixels */
  x: number;
  /** Center Y in 2D world pixels */
  y: number;
  w: number;
  h: number;
  action: PressureSwitchAction;
  /** Optional target platform ID for 'collapse' actions */
  targetPlatformId?: string;
  /** Target world coordinates for 'detonate' actions (or visual cable anchor) */
  targetX?: number;
  targetY?: number;
  /** Blast radius when action is 'detonate' */
  blastRadius?: number;
  /** Chained switch IDs triggered when action is 'chain' */
  chainIds?: string[];
  label?: string;
}

export interface ObstacleDef {
  x: number;
  y: number;
  kind: ObstacleKind;
  r?: number;
  w?: number;
  h?: number;
}

export interface WindConfig {
  /** Base horizontal acceleration applied per fixed step (positive = right, negative = left) */
  forceX: number;
  gustAmp?: number;
  gustSpeed?: number;
}

export interface BonusObjectiveDef {
  id: string;
  type: BonusObjectiveType;
  target: number;
  label: string;
  reward: number;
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
  difficulty: DifficultyTier;
  mechanicTag: string;
  isChallenge?: boolean;
  /** Maximum mid-air ability activations allowed on this level (undefined = unlimited) */
  abilityLimit?: number;
  wind?: WindConfig;
  obstacles?: ObstacleDef[];
  bonusObjective?: BonusObjectiveDef;
  birds: BirdType[];
  platforms?: PlatformDef[];
  zones?: EnvironmentZoneDef[];
  switches?: PressureSwitchDef[];
  blocks: BlockDef[];
  pigs: PigDef[];
  starThresholds: [number, number, number];
}

export type ChallengeType =
  | 'classic'
  | 'one_bird'
  | 'limited_ability'
  | 'destruction'
  | 'accuracy'
  | 'score'
  | 'time_trial';

export interface ChallengeVariantDef {
  id?: string;
  type?: ChallengeType;
  label: string;
  restrictionText: string;
  birdLimit: number;
  abilityLimit: number;
  reward: number;
  targetPct?: number;
  targetScore?: number;
  timeLimitSec?: number;
}

export interface LevelChallengeRecord {
  completed: boolean;
  bestScore: number;
  bestValue?: number;
  attempts: number;
}

export interface CharacterMasteryStats {
  launches: number;
  abilitiesUsed: number;
  blocksDestroyed: number;
  pigsEliminated: number;
  bestScoreContribution: number;
}

export type CosmeticId =
  | 'classic'
  | 'meadow_gold'
  | 'canyon_ember'
  | 'alpine_frost'
  | 'star_crown'
  | 'master_trail';

export type AchievementId =
  | 'first_launch'
  | 'perfect_shot'
  | 'demolition_expert'
  | 'chain_master'
  | 'three_star_collector'
  | 'ability_specialist'
  | 'challenge_seeker'
  | 'speed_runner'
  | 'one_bird_wonder'
  | 'meadow_conqueror'
  | 'canyon_conqueror'
  | 'campaign_champion';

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

export interface BirdStats {
  power: number;
  speed: number;
  blast: number;
  weight: number;
}

export interface BirdMeta {
  type: BirdType;
  name: string;
  role: string;
  color: string;
  accent: string;
  abilityLabel: string;
  abilityDescription: string;
  bestAgainst: string;
  stats: BirdStats;
  density: number;
  radius: number;
}

export const BIRD_TYPES: BirdType[] = [
  'red',
  'chuck',
  'bomb',
  'blues',
  'matilda',
  'terence',
  'hal',
  'bubbles',
  'stella',
  'silver',
];

export const BIRD_META: Record<BirdType, BirdMeta> = {
  red: {
    type: 'red',
    name: 'Crimson',
    role: 'Flock Captain',
    color: '#ef4444',
    accent: '#fca5a5',
    abilityLabel: 'Battle cry',
    abilityDescription:
      'A bold red captain who unleashes a sonic battle cry mid-air, jolting nearby structures and cracking glass.',
    bestAgainst: 'Wood & Balanced Forts',
    stats: { power: 3, speed: 3, blast: 2, weight: 3 },
    density: 0.0046,
    radius: 22,
  },
  chuck: {
    type: 'chuck',
    name: 'Zip',
    role: 'Speedster',
    color: '#facc15',
    accent: '#fef08a',
    abilityLabel: 'Superspeed dash',
    abilityDescription:
      'A hyperactive golden flyer who rockets forward mid-air along a flatter path to slice straight through timber.',
    bestAgainst: 'Wood & Distant Towers',
    stats: { power: 3, speed: 5, blast: 1, weight: 2 },
    density: 0.0038,
    radius: 20,
  },
  bomb: {
    type: 'bomb',
    name: 'Cinder',
    role: 'Demolitionist',
    color: '#334155',
    accent: '#fb923c',
    abilityLabel: 'Shockwave blast',
    abilityDescription:
      'A calm charcoal spark-bird with explosive shockwaves that shatter heavy forts and ignite nearby TNT chains.',
    bestAgainst: 'Stone Clusters & TNT',
    stats: { power: 4, speed: 2, blast: 5, weight: 4 },
    density: 0.0056,
    radius: 25,
  },
  blues: {
    type: 'blues',
    name: 'Frost Trio',
    role: 'Ice Triplets',
    color: '#0ea5e9',
    accent: '#bae6fd',
    abilityLabel: 'Triple split',
    abilityDescription:
      'Pip, Kip, and Flip split into three agile sky-blue triplets mid-air to tear clean through ice and glass.',
    bestAgainst: 'Glass & Ice Vaults',
    stats: { power: 2, speed: 4, blast: 2, weight: 1 },
    density: 0.0036,
    radius: 16,
  },
  matilda: {
    type: 'matilda',
    name: 'Cloudia',
    role: 'Sky Bomber',
    color: '#f8fafc',
    accent: '#fde68a',
    abilityLabel: 'Egg drop',
    abilityDescription:
      'A cheerful cloud-white flyer who vaults upward mid-flight while dropping an explosive shell directly below.',
    bestAgainst: 'Roofs & Guarded Pits',
    stats: { power: 4, speed: 3, blast: 4, weight: 3 },
    density: 0.0044,
    radius: 23,
  },
  terence: {
    type: 'terence',
    name: 'Boulda',
    role: 'Heavy Powerhouse',
    color: '#991b1b',
    accent: '#fca5a5',
    abilityLabel: 'Heavy slam',
    abilityDescription:
      'A colossal, stoic powerhouse whose crushing slam sends out a wide shockwave dust ring and flattens stone.',
    bestAgainst: 'Thick Stone & Keeps',
    stats: { power: 5, speed: 1, blast: 3, weight: 5 },
    density: 0.0098,
    radius: 31,
  },
  hal: {
    type: 'hal',
    name: 'Arco',
    role: 'Boomerang',
    color: '#16a34a',
    accent: '#86efac',
    abilityLabel: 'Boomerang spin',
    abilityDescription:
      'A clever emerald flyer with a curved beak who spins backward mid-air to strike behind towering shields.',
    bestAgainst: 'Rear Weak Points',
    stats: { power: 3, speed: 4, blast: 2, weight: 3 },
    density: 0.0043,
    radius: 21,
  },
  bubbles: {
    type: 'bubbles',
    name: 'Puff',
    role: 'Expander',
    color: '#f97316',
    accent: '#fed7aa',
    abilityLabel: 'Mega inflate',
    abilityDescription:
      'A tiny amber flyer that puffs up to giant size mid-air, knocking cramped towers and debris apart.',
    bestAgainst: 'Tight Timber Frames',
    stats: { power: 4, speed: 3, blast: 4, weight: 4 },
    density: 0.004,
    radius: 17,
  },
  stella: {
    type: 'stella',
    name: 'Pippa',
    role: 'Bubble Striker',
    color: '#ec4899',
    accent: '#fbcfe8',
    abilityLabel: 'Bubble lift',
    abilityDescription:
      'An upbeat pink flyer whose shimmering bubbles lift blocks and targets skyward before dropping them.',
    bestAgainst: 'Stacked Columns',
    stats: { power: 3, speed: 4, blast: 3, weight: 2 },
    density: 0.004,
    radius: 19,
  },
  silver: {
    type: 'silver',
    name: 'Quill',
    role: 'Loop Tactician',
    color: '#94a3b8',
    accent: '#e2e8f0',
    abilityLabel: 'Loop dive',
    abilityDescription:
      'A sharp-witted silver ace who pulls a crisp swooping loop and dives straight down with crushing force.',
    bestAgainst: 'High Spires & Stone',
    stats: { power: 4, speed: 5, blast: 2, weight: 3 },
    density: 0.0052,
    radius: 20,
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

export type PredictedTarget =
  | 'none'
  | 'ground'
  | 'wood'
  | 'glass'
  | 'stone'
  | 'tnt'
  | 'barrel'
  | 'obstacle'
  | 'pig';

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
  blocksTotal?: number;
  blocksDestroyed?: number;
  birdsUsed?: number;
  birdsTotal?: number;
  abilitiesUsed?: number;
  predictedTarget?: PredictedTarget;
  shotFeedback?: string;
  abilityState?: 'none' | 'ready' | 'active' | 'used';
  abilityCallout?: string;
  abilityFeedbackPct?: number;
  precisionAim?: boolean;
  comboCount?: number;
  difficulty?: DifficultyTier;
  mechanicTag?: string;
  isChallenge?: boolean;
  abilityLimit?: number;
  windSpeed?: number;
  peakCombo?: number;
  blastsTriggered?: number;
  attempts?: number;
  bestDestructionPct?: number;
  bestAccuracyPct?: number;
  fewestBirdsUsed?: number;
  rank?: LevelRank;
  previousBest?: number;
  accuracyPct?: number;
  shotsHit?: number;
  shotsFired?: number;
  challengeMode?: boolean;
  challengeType?: ChallengeType;
  challengeLabel?: string;
  challengeTargetLabel?: string;
  challengeReward?: number;
  challengeComplete?: boolean;
  challengeObjectiveMet?: boolean;
  challengeFailedReason?: string;
  challengeTimeLeftSec?: number;
  playMode?: 'campaign' | 'daily' | 'weekly' | 'endless' | 'boss';
  mutatorId?: string | null;
  mutatorLabel?: string;
  mutatorDescription?: string;
  dailyDateKey?: string;
  dailyStreak?: number;
  weeklyWeekKey?: string;
  victoryAnim?: 'confetti' | 'fireworks' | 'aurora';
  endlessWave?: number;
  endlessBestWave?: number;
  endlessWaveBonus?: number;
  bossTheme?: ThemeId;
  bossName?: string;
  bossTitle?: string;
  bossHp?: number;
  bossMaxHp?: number;
  bossPhase?: 1 | 2 | 3;
  bossPhaseLabel?: string;
  bossWeakPointLabel?: string;
  bossAttackLabel?: string;
  bossAttackPct?: number;
  bossRewardScore?: number;
  runTimeSec?: number;
  bestTimeSec?: number;
  isNewSpeedrunBest?: boolean;
  hasShotReplay?: boolean;
  hasBestGhost?: boolean;
  ghostEnabled?: boolean;
  replayPlaying?: boolean;
  replayPaused?: boolean;
  replaySpeed?: 0.5 | 1 | 2;
  replayShotIndex?: number;
  replayShotTotal?: number;
  bestGhostScore?: number;
  leaderboardRank?: number;
  bonusObjective?: {
    label: string;
    achieved: boolean;
    reward: number;
    progressText?: string;
  };
}

export interface LevelProgress {
  stars: number;
  bestScore: number;
  completed?: boolean;
  bonusComplete?: boolean;
  bestDestructionPct?: number;
  bestAccuracyPct?: number;
  fewestBirdsUsed?: number;
  rank?: LevelRank;
  attempts?: number;
  challengeComplete?: boolean;
  challengeBestScore?: number;
  challenges?: Partial<Record<ChallengeType, LevelChallengeRecord>>;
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
  LAUNCH_SPEED_SCALE: 0.186,
  AIR_DRAG: 0.0014,
  TRAJECTORY_DOTS: 26,
};
