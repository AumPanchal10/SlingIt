import { PIG_STATS, WORLD_2D, type LevelDef, type ThemeId } from '../game/types';

const PREVIEW_PALETTES: Record<
  ThemeId,
  { skyTop: string; skyBot: string; sun: string; mtn: string; hill: string; grass: string; dirt: string }
> = {
  meadow: {
    skyTop: '#248ae8',
    skyBot: '#cceeff',
    sun: '#fff5b8',
    mtn: '#6b94ad',
    hill: '#5fa835',
    grass: '#71c636',
    dirt: '#8c5830',
  },
  canyon: {
    skyTop: '#4c5ba0',
    skyBot: '#ffd29d',
    sun: '#ffe082',
    mtn: '#994e3a',
    hill: '#c8723d',
    grass: '#d7934c',
    dirt: '#7c3f21',
  },
  alpine: {
    skyTop: '#1f4f88',
    skyBot: '#d8eeff',
    sun: '#fffbe0',
    mtn: '#516e8a',
    hill: '#3d744d',
    grass: '#5ca86a',
    dirt: '#64564a',
  },
};

const BLOCK_FILL: Record<string, { fill: string; stroke: string }> = {
  wood: { fill: '#c9843e', stroke: '#5c3412' },
  glass: { fill: '#7dd3fc', stroke: '#0284c7' },
  stone: { fill: '#94a3b8', stroke: '#334155' },
  tnt: { fill: '#dc2626', stroke: '#1f2937' },
};

interface LevelPreviewSvgProps {
  level: LevelDef;
  locked?: boolean;
  className?: string;
}

export function LevelPreviewSvg({
  level,
  locked = false,
  className = 'h-24 w-full',
}: LevelPreviewSvgProps) {
  const pal = PREVIEW_PALETTES[level.theme];
  const gY = WORLD_2D.GROUND_Y;
  const gradId = `lvl-sky-${level.id}`;

  return (
    <svg
      viewBox="700 180 720 490"
      preserveAspectRatio="xMidYMax slice"
      className={`${className} ${locked ? 'grayscale opacity-50' : ''}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={pal.skyTop} />
          <stop offset="100%" stopColor={pal.skyBot} />
        </linearGradient>
      </defs>

      {/* Sky */}
      <rect x="680" y="160" width="760" height="530" fill={`url(#${gradId})`} />

      {/* Sun */}
      <circle cx="1300" cy="275" r="46" fill={pal.sun} opacity="0.32" />
      <circle cx="1300" cy="275" r="26" fill={pal.sun} />

      {/* Clouds */}
      <g fill="#ffffff" opacity="0.72">
        <circle cx="810" cy="270" r="22" />
        <circle cx="838" cy="262" r="26" />
        <circle cx="868" cy="270" r="20" />
        <circle cx="1110" cy="242" r="18" />
        <circle cx="1132" cy="236" r="22" />
        <circle cx="1156" cy="242" r="16" />
      </g>

      {/* Distant mountains */}
      <polygon points="690,620 880,365 1070,620" fill={pal.mtn} opacity="0.58" />
      <polygon points="990,620 1200,325 1430,620" fill={pal.mtn} opacity="0.65" />

      {/* Rolling hill */}
      <path d="M 680 620 Q 920 510 1160 560 Q 1320 590 1440 530 L 1440 620 Z" fill={pal.hill} />

      {/* Ground */}
      <rect x="680" y={gY} width="760" height="80" fill={pal.dirt} />
      <rect x="680" y={gY - 4} width="760" height="14" fill={pal.grass} />

      {/* Actual blocks from level definition */}
      {level.blocks.map((blk, i) => {
        const style = BLOCK_FILL[blk.material] ?? BLOCK_FILL.wood;
        const deg = blk.angle ? (blk.angle * 180) / Math.PI : 0;
        return (
          <g
            key={i}
            transform={`translate(${blk.x} ${blk.y})${deg ? ` rotate(${deg})` : ''}`}
          >
            <rect
              x={-blk.w / 2}
              y={-blk.h / 2}
              width={blk.w}
              height={blk.h}
              rx="3"
              fill={style.fill}
              stroke={style.stroke}
              strokeWidth="4"
            />
            {blk.material === 'tnt' && (
              <rect
                x={-blk.w / 2 + 4}
                y={-9}
                width={blk.w - 8}
                height={18}
                fill="#fef3c7"
              />
            )}
          </g>
        );
      })}

      {/* Actual pigs from level definition */}
      {level.pigs.map((pig, i) => {
        const r = PIG_STATS[pig.type].radius;
        return (
          <g key={i} transform={`translate(${pig.x} ${pig.y})`}>
            <circle
              cx="0"
              cy="0"
              r={r}
              fill={pig.type === 'king' ? '#4ade80' : '#7ae055'}
              stroke="#14532d"
              strokeWidth="4"
            />
            {pig.type === 'king' && (
              <path
                d={`M ${-r * 0.5} ${-r + 3} L ${-r * 0.65} ${-r - 16} L 0 ${-r - 10} L ${r * 0.65} ${-r - 16} L ${r * 0.5} ${-r + 3} Z`}
                fill="#facc15"
                stroke="#854d0e"
                strokeWidth="3"
              />
            )}
            {pig.type === 'guard' && (
              <path
                d={`M ${-r} -2 A ${r} ${r} 0 0 1 ${r} -2 Z`}
                fill="#64748b"
                stroke="#1e293b"
                strokeWidth="3"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
