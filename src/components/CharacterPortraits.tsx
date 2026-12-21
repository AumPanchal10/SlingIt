import type { BirdType, PigType } from '../game/types';

interface BirdPortraitProps {
  type: BirdType;
  className?: string;
  title?: string;
}

export function BirdPortrait({ type, className = 'h-8 w-8', title }: BirdPortraitProps) {
  return (
    <svg
      viewBox="-44 -48 92 92"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <defs>
        <radialGradient id="ff-bird-ruby" cx="35%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#ff6b6b" />
          <stop offset="100%" stopColor="#c91d2b" />
        </radialGradient>
        <linearGradient id="ff-bird-zephyr" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <radialGradient id="ff-bird-boomer" cx="35%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#64748b" />
          <stop offset="100%" stopColor="#1e293b" />
        </radialGradient>
        <radialGradient id="ff-bird-boulder" cx="35%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#9a4408" />
        </radialGradient>
      </defs>

      {/* Tail feathers */}
      <g
        fill={
          type === 'boomer'
            ? '#1e293b'
            : type === 'zephyr'
              ? '#0369a1'
              : type === 'boulder'
                ? '#78350f'
                : '#7f1d1d'
        }
        stroke="#0f172a"
        strokeWidth="2.5"
      >
        <rect x="-36" y="-4" width="16" height="7" rx="3" transform="rotate(-16)" />
        <rect x="-37" y="-3.5" width="16" height="7" rx="3" />
        <rect x="-36" y="-3" width="16" height="7" rx="3" transform="rotate(16)" />
      </g>

      {/* Crest / Fuse / Plume */}
      {type === 'boomer' ? (
        <g>
          <path d="M 0 -22 Q 4 -36 -4 -40" fill="none" stroke="#78350f" strokeWidth="4" />
          <circle cx="-4" cy="-41" r="6" fill="#f97316" />
          <circle cx="-4" cy="-41" r="3" fill="#fef08a" />
        </g>
      ) : type === 'boulder' ? (
        <path
          d="M -4 -25 L 4 -40 L 11 -24 Z"
          fill="#eab308"
          stroke="#451a03"
          strokeWidth="2.4"
        />
      ) : (
        <g
          fill={type === 'zephyr' ? '#0ea5e9' : '#ef4444'}
          stroke="#0f172a"
          strokeWidth="2.4"
        >
          <ellipse cx="-4" cy="-26" rx="5.2" ry="10.5" transform="rotate(-20 -4 -26)" />
          <ellipse cx="4" cy="-22" rx="4.2" ry="8.5" transform="rotate(14 4 -22)" />
        </g>
      )}

      {/* Body */}
      {type === 'zephyr' ? (
        <path
          d="M 27 4 Q -6 -24 -21 15 Q 0 21 27 4 Z"
          fill="url(#ff-bird-zephyr)"
          stroke="#0f172a"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
      ) : (
        <circle
          cx="0"
          cy="0"
          r={type === 'boulder' ? 27 : type === 'boomer' ? 25 : 22}
          fill={
            type === 'boomer'
              ? 'url(#ff-bird-boomer)'
              : type === 'boulder'
                ? 'url(#ff-bird-boulder)'
                : 'url(#ff-bird-ruby)'
          }
          stroke="#0f172a"
          strokeWidth="3.2"
        />
      )}

      {/* Soft belly */}
      <ellipse
        cx="3"
        cy={type === 'boulder' ? 15 : 12.5}
        rx={type === 'boulder' ? 16 : 13}
        ry={type === 'boulder' ? 9.5 : 8}
        fill={type === 'boomer' ? '#64748b' : type === 'zephyr' ? '#e0f2fe' : '#fdecc8'}
      />

      {/* Boulder headband */}
      {type === 'boulder' && (
        <path
          d="M -20 -12 A 23 23 0 0 1 21 -9"
          fill="none"
          stroke="#92400e"
          strokeWidth="6"
          strokeLinecap="round"
        />
      )}

      {/* Eyes */}
      <g stroke="#0f172a" strokeWidth="2.2">
        <circle cx={type === 'zephyr' ? -3 : 1} cy="-3" r="5.6" fill="#ffffff" />
        <circle cx={type === 'zephyr' ? 9 : 13} cy="-3" r="5.6" fill="#ffffff" />
      </g>
      <circle cx={type === 'zephyr' ? -0.8 : 3.4} cy="-2.6" r="2.4" fill="#0f172a" />
      <circle cx={type === 'zephyr' ? 11.2 : 15.4} cy="-2.6" r="2.4" fill="#0f172a" />

      {/* Determined brows */}
      <path
        d={
          type === 'zephyr'
            ? 'M -9 -12 L 3 -7 L 15 -13'
            : 'M -5 -12 L 7 -7 L 19 -13'
        }
        fill="none"
        stroke={type === 'boulder' ? '#451a03' : '#0f172a'}
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Beak */}
      <path
        d={
          type === 'zephyr'
            ? 'M 9 0 L 31 5 L 9 13 Z'
            : 'M 14 0 L 35 5 L 14 13 Z'
        }
        fill="#f59e0b"
        stroke="#0f172a"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface PigPortraitProps {
  type?: PigType;
  className?: string;
  title?: string;
}

export function PigPortrait({ type = 'scout', className = 'h-7 w-7', title }: PigPortraitProps) {
  return (
    <svg
      viewBox="-36 -48 72 78"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <defs>
        <radialGradient id="ff-pig-green" cx="35%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#9be86a" />
          <stop offset="100%" stopColor="#4ea832" />
        </radialGradient>
        <radialGradient id="ff-pig-king" cx="35%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#86efac" />
          <stop offset="100%" stopColor="#22a34a" />
        </radialGradient>
      </defs>

      {/* Ears */}
      <circle cx="-13" cy="-18" r="6.8" fill="#6ad449" stroke="#14532d" strokeWidth="2.6" />
      <circle cx="13" cy="-18" r="6.8" fill="#6ad449" stroke="#14532d" strokeWidth="2.6" />

      {/* Body */}
      <circle
        cx="0"
        cy="0"
        r={type === 'king' ? 25 : 22}
        fill={type === 'king' ? 'url(#ff-pig-king)' : 'url(#ff-pig-green)'}
        stroke="#14532d"
        strokeWidth="3"
      />

      {/* Guard helmet */}
      {type === 'guard' && (
        <g fill="#64748b" stroke="#1e293b" strokeWidth="2.6" strokeLinejoin="round">
          <path d="M -23 -3 A 23 23 0 0 1 23 -3 Z" />
          <path d="M -5 -24 L 0 -37 L 5 -24 Z" />
        </g>
      )}

      {/* King crown */}
      {type === 'king' && (
        <path
          d="M -14 -20 L -18 -40 L -6 -28 L 0 -44 L 6 -28 L 18 -40 L 14 -20 Z"
          fill="#facc15"
          stroke="#854d0e"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      )}

      {/* Eyes */}
      <circle cx="-8" cy="-3" r="5" fill="#ffffff" stroke="#14532d" strokeWidth="2.2" />
      <circle cx="4" cy="-3" r="5" fill="#ffffff" stroke="#14532d" strokeWidth="2.2" />
      <circle cx="-9.8" cy="-2.5" r="2.2" fill="#14532d" />
      <circle cx="2.2" cy="-2.5" r="2.2" fill="#14532d" />

      {/* Snout */}
      <ellipse
        cx="-3.5"
        cy="5.5"
        rx="10"
        ry="7"
        fill="#bef287"
        stroke="#166534"
        strokeWidth="2.2"
      />
      <ellipse cx="-6.5" cy="5.2" rx="1.9" ry="2.6" fill="#14532d" />
      <ellipse cx="-0.5" cy="5.2" rx="1.9" ry="2.6" fill="#14532d" />

      {/* King mustache */}
      {type === 'king' && (
        <g fill="#3f2e1f">
          <ellipse cx="-9" cy="14" rx="9" ry="3.8" transform="rotate(-12 -9 14)" />
          <ellipse cx="3" cy="14" rx="9" ry="3.8" transform="rotate(12 3 14)" />
        </g>
      )}
    </svg>
  );
}
