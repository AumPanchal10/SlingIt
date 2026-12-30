import { BIRD_TYPES, type BirdType, type LevelRank } from './types';

export interface ReplayPoint {
  x: number;
  y: number;
  /** Seconds elapsed since shot launch */
  t: number;
}

export interface ShotReplayDef {
  bird: BirdType;
  shotIndex: number;
  points: ReplayPoint[];
  scoreDelta: number;
  hitPig: boolean;
  hitTnt: boolean;
  powerPct: number;
  angleDeg: number;
  durationSec: number;
}

export type CompetitionMode = 'campaign' | 'daily' | 'weekly' | 'endless' | 'boss';

export interface RunReplayDef {
  levelId: number;
  mode: CompetitionMode;
  scopeKey: string;
  score: number;
  durationSec: number;
  birdsUsed: number;
  accuracyPct: number;
  destructionPct: number;
  rank: LevelRank;
  recordedAt: number;
  shots: ShotReplayDef[];
}

export interface SpeedrunStats {
  bestTimeSec?: number;
  lastRunTimeSec?: number;
  totalClearedRuns: number;
  totalClearTimeSec: number;
  averageTimeSec?: number;
  fastestByLevel: Record<number, number>;
}

export interface LeaderboardEntry {
  id: string;
  levelId: number;
  mode: CompetitionMode;
  scopeKey: string;
  score: number;
  rank: LevelRank;
  stars: number;
  birdsUsed: number;
  accuracyPct: number;
  destructionPct: number;
  clearTimeSec: number;
  recordedAt: number;
  playerTag: string;
}

export interface LeaderboardExportPayload {
  schemaVersion: 1;
  exportedAt: number;
  entries: LeaderboardEntry[];
}

const VALID_BIRD_SET = new Set<string>(BIRD_TYPES);
const VALID_RANKS = new Set<string>(['S', 'A', 'B', 'C']);
const VALID_MODES = new Set<string>(['campaign', 'daily', 'weekly', 'endless', 'boss']);

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Produces a stable scope key separating campaign levels, daily dates, weekly keys, bosses,
 * and endless waves (scoped by layout seed so ghosts only replay on identical fortresses).
 */
export function computeLeaderboardScopeKey(
  mode: CompetitionMode,
  levelId: number,
  extra?: {
    dailyDateKey?: string;
    weeklyWeekKey?: string;
    bossTheme?: string;
    endlessWave?: number;
    endlessSeed?: number;
  },
): string {
  if (mode === 'daily') return `daily:${extra?.dailyDateKey || 'unknown'}`;
  if (mode === 'weekly') return `weekly:${extra?.weeklyWeekKey || 'unknown'}`;
  if (mode === 'boss') return `boss:${extra?.bossTheme || 'meadow'}`;
  if (mode === 'endless') {
    const wave = Math.max(1, Math.floor(extra?.endlessWave || 1));
    const seed =
      typeof extra?.endlessSeed === 'number' && Number.isFinite(extra.endlessSeed)
        ? Math.max(0, Math.floor(extra.endlessSeed))
        : undefined;
    return seed !== undefined ? `endless:s${seed}:w${wave}` : `endless:w${wave}`;
  }
  return `campaign:${levelId}`;
}

/**
 * Downsamples recorded shot points evenly while preserving exact start and end samples.
 */
export function downsampleShotPoints(
  raw: readonly ReplayPoint[],
  maxPoints = 36,
): ReplayPoint[] {
  if (raw.length === 0) return [];
  const cap = Math.max(2, Math.floor(maxPoints));
  if (raw.length <= cap) {
    return raw.map((p) => ({ x: round1(p.x), y: round1(p.y), t: round2(Math.max(0, p.t)) }));
  }

  const out: ReplayPoint[] = [];
  const lastIdx = raw.length - 1;
  for (let i = 0; i < cap; i++) {
    const idx = Math.round((i / (cap - 1)) * lastIdx);
    const pt = raw[idx];
    out.push({ x: round1(pt.x), y: round1(pt.y), t: round2(Math.max(0, pt.t)) });
  }
  return out;
}

/**
 * Linearly interpolates a shot's world position at elapsed time `tSec` for smooth replay playback.
 */
export function sampleReplayPositionAtTime(
  points: readonly ReplayPoint[],
  tSec: number,
): { x: number; y: number; done: boolean } | null {
  if (points.length === 0) return null;
  if (points.length === 1 || tSec <= points[0].t) {
    return { x: points[0].x, y: points[0].y, done: points.length === 1 };
  }
  const last = points[points.length - 1];
  if (tSec >= last.t) {
    return { x: last.x, y: last.y, done: true };
  }

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (tSec <= curr.t) {
      const span = Math.max(0.0001, curr.t - prev.t);
      const frac = Math.min(1, Math.max(0, (tSec - prev.t) / span));
      return {
        x: prev.x + (curr.x - prev.x) * frac,
        y: prev.y + (curr.y - prev.y) * frac,
        done: false,
      };
    }
  }
  return { x: last.x, y: last.y, done: true };
}

/**
 * Formats speedrun clear time compactly (`12.4s` under 60s, `1:04.2` at/over 60s).
 */
export function formatSpeedrunTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  if (safe < 60) {
    return `${safe.toFixed(1)}s`;
  }
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${mins}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function createEmptySpeedrunStats(): SpeedrunStats {
  return {
    totalClearedRuns: 0,
    totalClearTimeSec: 0,
    fastestByLevel: {},
  };
}

/**
 * Updates speedrun aggregate and per-level best clear time immutably.
 */
export function applySpeedrunResult(
  prev: SpeedrunStats | undefined,
  levelId: number,
  durationSec: number,
  mode: CompetitionMode,
): { stats: SpeedrunStats; isNewBest: boolean } {
  const base = prev
    ? {
        ...prev,
        fastestByLevel: { ...prev.fastestByLevel },
      }
    : createEmptySpeedrunStats();

  const cleanTime = Math.max(0.1, round2(Number.isFinite(durationSec) ? durationSec : 0));
  base.lastRunTimeSec = cleanTime;
  base.totalClearedRuns += 1;
  base.totalClearTimeSec = round2(base.totalClearTimeSec + cleanTime);
  base.averageTimeSec = round2(base.totalClearTimeSec / base.totalClearedRuns);

  let isNewBest = false;
  if (mode === 'campaign') {
    const prevLevelBest = base.fastestByLevel[levelId];
    if (prevLevelBest === undefined || cleanTime < prevLevelBest) {
      base.fastestByLevel[levelId] = cleanTime;
      isNewBest = true;
    }
    if (base.bestTimeSec === undefined || cleanTime < base.bestTimeSec) {
      base.bestTimeSec = cleanTime;
    }
  } else if (base.bestTimeSec === undefined || cleanTime < base.bestTimeSec) {
    base.bestTimeSec = cleanTime;
    isNewBest = true;
  }

  return { stats: base, isNewBest };
}

/**
 * Compares two leaderboard entries deterministically:
 * highest score -> fastest clear time -> fewest birds -> earliest record.
 */
export function compareLeaderboardEntries(a: LeaderboardEntry, b: LeaderboardEntry): number {
  if (b.score !== a.score) return b.score - a.score;
  if (a.clearTimeSec !== b.clearTimeSec) return a.clearTimeSec - b.clearTimeSec;
  if (a.birdsUsed !== b.birdsUsed) return a.birdsUsed - b.birdsUsed;
  return a.recordedAt - b.recordedAt;
}

/**
 * Inserts a new score entry into the leaderboard and trims each scopeKey to `maxPerScope`.
 */
export function mergeLeaderboardEntries(
  existing: readonly LeaderboardEntry[],
  incoming: LeaderboardEntry,
  maxPerScope = 5,
): { entries: LeaderboardEntry[]; scopeRank: number } {
  const byScope = new Map<string, LeaderboardEntry[]>();
  for (const item of existing) {
    const list = byScope.get(item.scopeKey) ?? [];
    list.push(item);
    byScope.set(item.scopeKey, list);
  }
  const target = byScope.get(incoming.scopeKey) ?? [];
  target.push(incoming);
  target.sort(compareLeaderboardEntries);
  const rankIdx = target.findIndex((e) => e.id === incoming.id);
  byScope.set(incoming.scopeKey, target.slice(0, Math.max(1, maxPerScope)));

  const merged: LeaderboardEntry[] = [];
  for (const list of byScope.values()) {
    merged.push(...list);
  }
  merged.sort(compareLeaderboardEntries);
  return {
    entries: merged,
    scopeRank: rankIdx >= 0 ? rankIdx + 1 : 1,
  };
}

/**
 * Wraps local leaderboard entries in a versioned, backend-ready JSON export payload.
 */
export function buildLeaderboardExport(
  entries: readonly LeaderboardEntry[],
  exportedAt = Date.now(),
): LeaderboardExportPayload {
  return {
    schemaVersion: 1,
    exportedAt,
    entries: [...entries].sort(compareLeaderboardEntries),
  };
}

export function shouldReplaceBestReplay(
  existing: RunReplayDef | undefined,
  candidate: RunReplayDef,
): boolean {
  if (!existing) return true;
  if (candidate.score > existing.score) return true;
  if (candidate.score === existing.score && candidate.durationSec < existing.durationSec) {
    return true;
  }
  return false;
}

export function sanitizeRunReplay(raw: unknown): RunReplayDef | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.levelId !== 'number' || !Number.isFinite(raw.levelId)) return null;
  if (typeof raw.scopeKey !== 'string' || raw.scopeKey.length === 0) return null;
  if (!VALID_MODES.has(String(raw.mode))) return null;
  if (!VALID_RANKS.has(String(raw.rank))) return null;
  if (!Array.isArray(raw.shots)) return null;

  const shots: ShotReplayDef[] = [];
  for (const s of raw.shots) {
    if (!isPlainObject(s) || !VALID_BIRD_SET.has(String(s.bird)) || !Array.isArray(s.points)) {
      continue;
    }
    const pts: ReplayPoint[] = [];
    for (const p of s.points) {
      if (
        isPlainObject(p) &&
        typeof p.x === 'number' &&
        Number.isFinite(p.x) &&
        typeof p.y === 'number' &&
        Number.isFinite(p.y) &&
        typeof p.t === 'number' &&
        Number.isFinite(p.t)
      ) {
        pts.push({ x: round1(p.x), y: round1(p.y), t: round2(Math.max(0, p.t)) });
      }
    }
    if (pts.length < 2) continue;
    shots.push({
      bird: s.bird as BirdType,
      shotIndex: typeof s.shotIndex === 'number' && Number.isFinite(s.shotIndex) ? Math.max(0, Math.floor(s.shotIndex)) : shots.length,
      points: downsampleShotPoints(pts, 36),
      scoreDelta: typeof s.scoreDelta === 'number' && Number.isFinite(s.scoreDelta) ? Math.max(0, Math.floor(s.scoreDelta)) : 0,
      hitPig: Boolean(s.hitPig),
      hitTnt: Boolean(s.hitTnt),
      powerPct: typeof s.powerPct === 'number' && Number.isFinite(s.powerPct) ? Math.min(100, Math.max(0, Math.round(s.powerPct))) : 0,
      angleDeg: typeof s.angleDeg === 'number' && Number.isFinite(s.angleDeg) ? Math.round(s.angleDeg) : 0,
      durationSec: typeof s.durationSec === 'number' && Number.isFinite(s.durationSec) ? round2(Math.max(0, s.durationSec)) : pts[pts.length - 1].t,
    });
  }

  return {
    levelId: Math.floor(raw.levelId),
    mode: raw.mode as CompetitionMode,
    scopeKey: raw.scopeKey,
    score: typeof raw.score === 'number' && Number.isFinite(raw.score) ? Math.max(0, Math.floor(raw.score)) : 0,
    durationSec: typeof raw.durationSec === 'number' && Number.isFinite(raw.durationSec) ? round2(Math.max(0, raw.durationSec)) : 0,
    birdsUsed: typeof raw.birdsUsed === 'number' && Number.isFinite(raw.birdsUsed) ? Math.max(0, Math.floor(raw.birdsUsed)) : 0,
    accuracyPct: typeof raw.accuracyPct === 'number' && Number.isFinite(raw.accuracyPct) ? Math.min(100, Math.max(0, Math.round(raw.accuracyPct))) : 0,
    destructionPct: typeof raw.destructionPct === 'number' && Number.isFinite(raw.destructionPct) ? Math.min(100, Math.max(0, Math.round(raw.destructionPct))) : 0,
    rank: raw.rank as LevelRank,
    recordedAt: typeof raw.recordedAt === 'number' && Number.isFinite(raw.recordedAt) ? Math.floor(raw.recordedAt) : Date.now(),
    shots,
  };
}

export function sanitizeSpeedrunStats(raw: unknown): SpeedrunStats | undefined {
  if (!isPlainObject(raw)) return undefined;
  const fastestByLevel: Record<number, number> = {};
  if (isPlainObject(raw.fastestByLevel)) {
    for (const [k, v] of Object.entries(raw.fastestByLevel)) {
      if (/^\d+$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
        fastestByLevel[Number(k)] = round2(v);
      }
    }
  }
  const totalClearedRuns =
    typeof raw.totalClearedRuns === 'number' && Number.isFinite(raw.totalClearedRuns)
      ? Math.max(0, Math.floor(raw.totalClearedRuns))
      : 0;
  const totalClearTimeSec =
    typeof raw.totalClearTimeSec === 'number' && Number.isFinite(raw.totalClearTimeSec)
      ? round2(Math.max(0, raw.totalClearTimeSec))
      : 0;
  return {
    totalClearedRuns,
    totalClearTimeSec,
    ...(typeof raw.bestTimeSec === 'number' && Number.isFinite(raw.bestTimeSec) && raw.bestTimeSec > 0
      ? { bestTimeSec: round2(raw.bestTimeSec) }
      : {}),
    ...(typeof raw.lastRunTimeSec === 'number' && Number.isFinite(raw.lastRunTimeSec) && raw.lastRunTimeSec > 0
      ? { lastRunTimeSec: round2(raw.lastRunTimeSec) }
      : {}),
    ...(totalClearedRuns > 0 ? { averageTimeSec: round2(totalClearTimeSec / totalClearedRuns) } : {}),
    fastestByLevel,
  };
}

export function sanitizeLeaderboardEntry(raw: unknown): LeaderboardEntry | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.length === 0) return null;
  if (typeof raw.scopeKey !== 'string' || raw.scopeKey.length === 0) return null;
  if (typeof raw.levelId !== 'number' || !Number.isFinite(raw.levelId)) return null;
  if (!VALID_MODES.has(String(raw.mode)) || !VALID_RANKS.has(String(raw.rank))) return null;
  return {
    id: raw.id,
    levelId: Math.floor(raw.levelId),
    mode: raw.mode as CompetitionMode,
    scopeKey: raw.scopeKey,
    score: typeof raw.score === 'number' && Number.isFinite(raw.score) ? Math.max(0, Math.floor(raw.score)) : 0,
    rank: raw.rank as LevelRank,
    stars: typeof raw.stars === 'number' && Number.isFinite(raw.stars) ? Math.min(3, Math.max(0, Math.trunc(raw.stars))) : 0,
    birdsUsed: typeof raw.birdsUsed === 'number' && Number.isFinite(raw.birdsUsed) ? Math.max(0, Math.floor(raw.birdsUsed)) : 0,
    accuracyPct: typeof raw.accuracyPct === 'number' && Number.isFinite(raw.accuracyPct) ? Math.min(100, Math.max(0, Math.round(raw.accuracyPct))) : 0,
    destructionPct: typeof raw.destructionPct === 'number' && Number.isFinite(raw.destructionPct) ? Math.min(100, Math.max(0, Math.round(raw.destructionPct))) : 0,
    clearTimeSec: typeof raw.clearTimeSec === 'number' && Number.isFinite(raw.clearTimeSec) ? round2(Math.max(0, raw.clearTimeSec)) : 0,
    recordedAt: typeof raw.recordedAt === 'number' && Number.isFinite(raw.recordedAt) ? Math.floor(raw.recordedAt) : Date.now(),
    playerTag: typeof raw.playerTag === 'string' && raw.playerTag.trim().length > 0 ? raw.playerTag.trim().slice(0, 20) : 'You',
  };
}
