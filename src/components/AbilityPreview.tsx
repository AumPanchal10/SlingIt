import { BIRD_META, type BirdType } from '../game/types';
import { BirdPortrait } from './CharacterPortraits';

interface AbilityPreviewProps {
  bird: BirdType;
  reducedMotion?: boolean;
  compact?: boolean;
}

/**
 * Lightweight pure-CSS animated preview illustrating each bird's signature mid-air ability.
 * Respects reduced-motion preferences and uses zero requestAnimationFrame loops.
 */
export function AbilityPreview({
  bird,
  reducedMotion = false,
  compact = false,
}: AbilityPreviewProps) {
  const meta = BIRD_META[bird];
  const heightClass = compact ? 'h-16' : 'h-20';
  const portraitClass = compact ? 'h-7 w-7' : 'h-9 w-9';

  const anim = (cls: string) => (reducedMotion ? '' : cls);

  return (
    <div
      role="img"
      aria-label={`${meta.name} ability preview: ${meta.abilityLabel}`}
      className={`relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-white/12 bg-slate-950/75 ${heightClass}`}
      style={{
        background: `radial-gradient(circle at 50% 55%, ${meta.color}2e 0%, rgba(15,23,42,0.92) 72%)`,
      }}
    >
      {/* Subtle dashed trajectory cue */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-35"
        viewBox="0 0 220 72"
        preserveAspectRatio="none"
      >
        {bird === 'hal' ? (
          <path
            d="M 38 42 Q 150 6 168 38 Q 148 64 56 54"
            fill="none"
            stroke="#86efac"
            strokeWidth="2"
            strokeDasharray="4 5"
          />
        ) : bird === 'silver' ? (
          <path
            d="M 34 42 C 95 10, 145 8, 138 30 C 132 48, 114 38, 128 24 C 142 10, 148 44, 148 66"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="2"
            strokeDasharray="4 5"
          />
        ) : bird === 'terence' ? (
          <path
            d="M 110 12 L 110 60"
            fill="none"
            stroke="#fca5a5"
            strokeWidth="2"
            strokeDasharray="4 4"
          />
        ) : (
          <path
            d="M 28 46 Q 110 18 192 40"
            fill="none"
            stroke={meta.accent}
            strokeWidth="2"
            strokeDasharray="4 5"
          />
        )}
      </svg>

      {/* Signature move effects */}
      {bird === 'red' && (
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className={`absolute h-10 w-10 rounded-full border-2 border-rose-300 ${anim('animate-preview-wave')}`}
          />
          <span
            aria-hidden="true"
            className={`absolute h-14 w-14 rounded-full border border-rose-200/70 ${anim('animate-preview-wave')}`}
            style={{ animationDelay: '0.2s' }}
          />
          <div className={anim('animate-preview-fly')}>
            <BirdPortrait type={bird} className={portraitClass} />
          </div>
        </div>
      )}

      {bird === 'chuck' && (
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className={`absolute -left-10 h-1 w-10 rounded-full bg-yellow-300/80 ${anim('animate-preview-dash')}`}
          />
          <span
            aria-hidden="true"
            className={`absolute -left-8 -top-1.5 h-0.5 w-7 rounded-full bg-amber-200/70 ${anim('animate-preview-dash')}`}
          />
          <div className={anim('animate-preview-dash')}>
            <BirdPortrait type={bird} className={portraitClass} />
          </div>
        </div>
      )}

      {bird === 'bomb' && (
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className={`absolute h-12 w-12 rounded-full border-2 border-orange-400 bg-orange-400/20 ${anim('animate-preview-wave')}`}
          />
          <span
            aria-hidden="true"
            className={`absolute h-16 w-16 rounded-full border border-amber-300/70 ${anim('animate-preview-wave')}`}
            style={{ animationDelay: '0.16s' }}
          />
          <div className={anim('animate-showcase-bomb')}>
            <BirdPortrait type={bird} className={portraitClass} />
          </div>
        </div>
      )}

      {bird === 'blues' && (
        <div className="relative flex items-center justify-center">
          <div className={`absolute ${anim('animate-preview-split-top')}`}>
            <BirdPortrait type="blues" className="h-6 w-6 opacity-90" />
          </div>
          <div className={`absolute ${anim('animate-preview-split-bot')}`}>
            <BirdPortrait type="blues" className="h-6 w-6 opacity-90" />
          </div>
          <div className={anim('animate-preview-fly')}>
            <BirdPortrait type="blues" className={portraitClass} />
          </div>
        </div>
      )}

      {bird === 'matilda' && (
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className={`absolute h-4 w-3 rounded-full bg-amber-100 border border-amber-300 ${anim('animate-preview-egg')}`}
          />
          <div className={anim('animate-showcase-matilda')}>
            <BirdPortrait type={bird} className={portraitClass} />
          </div>
        </div>
      )}

      {bird === 'terence' && (
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className={`absolute bottom-0 h-3 w-16 rounded-full bg-red-400/35 blur-[2px] ${anim('animate-preview-wave')}`}
          />
          <div className={anim('animate-preview-slam')}>
            <BirdPortrait type={bird} className={portraitClass} />
          </div>
        </div>
      )}

      {bird === 'hal' && (
        <div className={anim('animate-preview-boomerang')}>
          <BirdPortrait type={bird} className={portraitClass} />
        </div>
      )}

      {bird === 'bubbles' && (
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className={`absolute h-12 w-12 rounded-full border border-orange-300/60 ${anim('animate-preview-wave')}`}
          />
          <div className={anim('animate-preview-inflate')}>
            <BirdPortrait type={bird} className={portraitClass} />
          </div>
        </div>
      )}

      {bird === 'stella' && (
        <div className="relative flex items-center justify-center gap-1">
          <span
            aria-hidden="true"
            className={`absolute -left-6 h-4 w-4 rounded-full border border-pink-200 bg-pink-300/25 ${anim('animate-preview-bubble')}`}
          />
          <span
            aria-hidden="true"
            className={`absolute left-7 top-1 h-5 w-5 rounded-full border border-pink-200 bg-pink-300/25 ${anim('animate-preview-bubble')}`}
            style={{ animationDelay: '0.28s' }}
          />
          <div className={anim('animate-showcase-stella')}>
            <BirdPortrait type={bird} className={portraitClass} />
          </div>
        </div>
      )}

      {bird === 'silver' && (
        <div className={anim('animate-preview-loop')}>
          <BirdPortrait type={bird} className={portraitClass} />
        </div>
      )}

      <span className="pointer-events-none absolute right-2 top-1.5 text-[10px] font-semibold tracking-wide text-slate-300/90">
        {meta.abilityLabel}
      </span>
    </div>
  );
}
