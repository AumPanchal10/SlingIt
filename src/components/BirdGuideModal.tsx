import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, BookOpen, Sparkles, Target, X } from 'lucide-react';
import { BIRD_GUIDE_TIPS, type BirdGuideTip } from '../game/onboarding';
import { BIRD_META, BIRD_TYPES, type BirdType } from '../game/types';
import { AbilityPreview } from './AbilityPreview';
import { BirdPortrait } from './CharacterPortraits';

interface BirdGuideModalProps {
  initialBird?: BirdType | null;
  reducedMotion?: boolean;
  onClose: () => void;
}

type GuideFilter = 'all' | BirdGuideTip['category'];

const GUIDE_FILTERS: Array<{ value: GuideFilter; label: string }> = [
  { value: 'all', label: `All (${BIRD_TYPES.length})` },
  { value: 'wood', label: 'Wood' },
  { value: 'glass', label: 'Glass' },
  { value: 'stone', label: 'Stone' },
  { value: 'blast', label: 'Blast' },
  { value: 'precision', label: 'Precision' },
];

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SHOWCASE_ANIMATION: Record<BirdType, string> = {
  red: 'animate-showcase-red',
  chuck: 'animate-showcase-chuck',
  bomb: 'animate-showcase-bomb',
  blues: 'animate-showcase-blues',
  matilda: 'animate-showcase-matilda',
  terence: 'animate-showcase-terence',
  hal: 'animate-showcase-hal',
  bubbles: 'animate-showcase-bubbles',
  stella: 'animate-showcase-stella',
  silver: 'animate-showcase-silver',
};

const STAT_ROWS: Array<{
  key: 'power' | 'speed' | 'blast' | 'weight';
  label: string;
  barClass: string;
}> = [
  { key: 'power', label: 'Power', barClass: 'bg-rose-400' },
  { key: 'speed', label: 'Speed', barClass: 'bg-sky-400' },
  { key: 'blast', label: 'Blast', barClass: 'bg-amber-400' },
  { key: 'weight', label: 'Weight', barClass: 'bg-emerald-400' },
];

export function BirdGuideModal({
  initialBird = null,
  reducedMotion = false,
  onClose,
}: BirdGuideModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  const [filter, setFilter] = useState<GuideFilter>('all');
  const [selected, setSelected] = useState<BirdType>(initialBird ?? 'red');
  const [comparing, setComparing] = useState(false);
  const [compareBird, setCompareBird] = useState<BirdType>(
    (initialBird ?? 'red') === 'bomb' ? 'chuck' : 'bomb',
  );
  const [prevInitialBird, setPrevInitialBird] = useState<BirdType | null>(initialBird);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (prevInitialBird !== initialBird) {
    setPrevInitialBird(initialBird);
    if (initialBird) {
      setSelected(initialBird);
      if (compareBird === initialBird) {
        setCompareBird(initialBird === 'bomb' ? 'chuck' : 'bomb');
      }
      if (filter !== 'all' && BIRD_GUIDE_TIPS[initialBird].category !== filter) {
        setFilter('all');
      }
    }
  }

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (e.key !== 'Tab') return;
      const container = dialogRef.current;
      if (!container) return;
      const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const inside = active !== null && container.contains(active);

      if (e.shiftKey) {
        if (!inside || active === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (opener && opener.isConnected) {
        opener.focus();
      }
    };
  }, []);

  const filteredBirds = useMemo(
    () =>
      filter === 'all'
        ? BIRD_TYPES
        : BIRD_TYPES.filter((type) => BIRD_GUIDE_TIPS[type].category === filter),
    [filter],
  );

  const meta = BIRD_META[selected];
  const tip = BIRD_GUIDE_TIPS[selected];

  return (
    <div
      className="pointer-events-auto animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/76 p-3 sm:p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-modal-in flex max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-950/96 text-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="h-5 w-5 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h2 id={titleId} className="font-display text-xl sm:text-2xl font-bold leading-tight">
                Flock Ability Guide
              </h2>
              <p className="text-xs text-slate-300">
                Select any bird to see its mid-air move and best timing.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setComparing((prev) => {
                  const next = !prev;
                  if (next && compareBird === selected) {
                    setCompareBird(selected === 'bomb' ? 'chuck' : 'bomb');
                  }
                  return next;
                });
              }}
              aria-pressed={comparing}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                comparing
                  ? 'border-sky-300 bg-sky-500/90 text-slate-950'
                  : 'border-white/15 bg-slate-900 text-sky-200 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <ArrowLeftRight className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Compare</span>
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close bird guide"
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          {/* Spotlight Card or Side-by-Side Comparison */}
          {comparing ? (
            <div className="rounded-2xl border border-sky-400/35 bg-slate-900/90 p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-sky-300">
                  <ArrowLeftRight className="h-4 w-4" />
                  <span>Side-by-Side Comparison</span>
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-300">
                  <span>Compare with</span>
                  <select
                    aria-label="Compare second bird"
                    value={compareBird}
                    onChange={(e) => setCompareBird(e.target.value as BirdType)}
                    className="rounded-lg border border-white/20 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    {BIRD_TYPES.filter((t) => t !== selected).map((t) => (
                      <option key={t} value={t}>
                        {BIRD_META[t].name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[selected, compareBird].map((birdId, colIdx) => {
                  const bMeta = BIRD_META[birdId];
                  const bTip = BIRD_GUIDE_TIPS[birdId];
                  const otherMeta = BIRD_META[colIdx === 0 ? compareBird : selected];
                  return (
                    <div
                      key={`${colIdx}-${birdId}`}
                      className="flex flex-col gap-3 rounded-xl border border-white/12 bg-slate-950/65 p-3.5"
                    >
                      <div className="flex items-center gap-3">
                        <BirdPortrait type={birdId} className="h-11 w-11 shrink-0" title={bMeta.name} />
                        <div className="min-w-0">
                          <div className="text-[10px] font-semibold text-amber-300">
                            {bMeta.role} · {bTip.categoryLabel}
                          </div>
                          <h3 className="font-display text-lg font-bold text-white leading-tight truncate">
                            {bMeta.name}
                          </h3>
                        </div>
                      </div>
                      <AbilityPreview bird={birdId} reducedMotion={reducedMotion} compact />
                      <div className="text-[11px] leading-snug text-slate-300">{bTip.whenToTap}</div>
                      <div className="space-y-1.5 border-t border-white/10 pt-2.5">
                        {STAT_ROWS.map((row) => {
                          const val = bMeta.stats[row.key];
                          const otherVal = otherMeta.stats[row.key];
                          const leads = val > otherVal;
                          return (
                            <div key={row.key} className="flex flex-col gap-0.5">
                              <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums">
                                <span className="text-slate-300">{row.label}</span>
                                <span className={leads ? 'text-emerald-300' : 'text-white'}>
                                  {val}/5{leads ? ' ▲' : ''}
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className={`h-full rounded-full ${row.barClass}`}
                                  style={{ width: `${(val / 5) * 100}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/15 bg-slate-900/90 p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div
                  className="flex h-24 w-24 sm:h-28 sm:w-28 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-slate-950/80 overflow-hidden"
                  style={{
                    background: `radial-gradient(circle at 50% 45%, ${meta.color}48 0%, rgba(15,23,42,0.92) 74%)`,
                  }}
                >
                  <div className={reducedMotion ? '' : SHOWCASE_ANIMATION[selected]}>
                    <BirdPortrait type={selected} className="h-18 w-18 sm:h-20 sm:w-20" title={meta.name} />
                  </div>
                </div>

                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-semibold">
                    <span className="text-amber-300">{meta.role}</span>
                    <span aria-hidden="true" className="text-white/30">
                      ·
                    </span>
                    <span className="text-sky-300">{tip.categoryLabel}</span>
                  </div>
                  <h3 className="mt-0.5 font-display text-2xl sm:text-3xl font-bold text-white leading-tight">
                    {meta.name}
                  </h3>
                  <div className="mt-1.5 flex items-center justify-center sm:justify-start gap-1.5 text-sm font-bold text-sky-200">
                    <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
                    <span>{meta.abilityLabel}</span>
                  </div>
                  <p className="mt-1 text-xs sm:text-sm leading-relaxed text-slate-200">
                    {meta.abilityDescription}
                  </p>
                </div>
              </div>

              <div className="mt-3.5">
                <AbilityPreview bird={selected} reducedMotion={reducedMotion} />
              </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-white/10 pt-3.5">
              <div className="flex items-start gap-2 rounded-xl bg-slate-950/70 px-3 py-2.5 border border-white/10">
                <Target className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                <div className="text-xs leading-snug">
                  <div className="font-bold text-emerald-300">When to trigger</div>
                  <div className="mt-0.5 text-slate-200">{tip.whenToTap}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 px-1">
                {STAT_ROWS.map((row) => {
                  const val = meta.stats[row.key];
                  return (
                    <div key={row.key} className="flex flex-col gap-0.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums">
                        <span className="text-slate-300">{row.label}</span>
                        <span className="text-white">{val}/5</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${row.barClass}`}
                          style={{ width: `${(val / 5) * 100}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-2.5 text-xs font-medium text-slate-300">
              Best against: <span className="font-semibold text-amber-200">{meta.bestAgainst}</span>
            </div>
          </div>
          )}

          {/* Filter strip */}
          <div
            role="tablist"
            aria-label="Filter birds by specialty"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            {GUIDE_FILTERS.map((opt, idx) => {
              const active = filter === opt.value;
              const selectFilter = (nextVal: GuideFilter) => {
                setFilter(nextVal);
                const nextList =
                  nextVal === 'all'
                    ? BIRD_TYPES
                    : BIRD_TYPES.filter((t) => BIRD_GUIDE_TIPS[t].category === nextVal);
                if (nextList.length > 0 && !nextList.includes(selected)) {
                  setSelected(nextList[0]);
                }
              };
              return (
                <button
                  key={opt.value}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectFilter(opt.value)}
                  onKeyDown={(e) => {
                    let nextIdx: number | null = null;
                    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % GUIDE_FILTERS.length;
                    else if (e.key === 'ArrowLeft')
                      nextIdx = (idx - 1 + GUIDE_FILTERS.length) % GUIDE_FILTERS.length;
                    else if (e.key === 'Home') nextIdx = 0;
                    else if (e.key === 'End') nextIdx = GUIDE_FILTERS.length - 1;
                    if (nextIdx !== null) {
                      e.preventDefault();
                      selectFilter(GUIDE_FILTERS[nextIdx].value);
                      tabRefs.current[nextIdx]?.focus();
                    }
                  }}
                  className={`min-h-[38px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900 text-slate-200 border border-white/12 hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Bird selector grid */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {filteredBirds.map((type) => {
              const info = BIRD_META[type];
              const active = type === selected;
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelected(type)}
                  className={`flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 text-center transition-colors cursor-pointer ${
                    active
                      ? 'border-amber-300 bg-slate-800 text-white shadow-[0_0_16px_rgba(251,191,36,0.22)]'
                      : 'border-white/12 bg-slate-900/85 text-slate-200 hover:border-white/30 hover:bg-slate-800/70'
                  }`}
                >
                  <BirdPortrait type={type} className="h-9 w-9 shrink-0" />
                  <span className="font-display text-xs font-bold leading-tight">{info.name}</span>
                  <span className="text-[10px] font-medium text-slate-300 line-clamp-1">
                    {info.abilityLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-slate-900/70 px-5 py-3.5 sm:px-6">
          <span className="text-xs text-slate-300">
            Tip: Tap anywhere or press <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-amber-200 border border-white/15">Space</kbd> mid-air.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="font-display flex min-h-[44px] items-center justify-center rounded-xl border-b-4 border-orange-700 bg-gradient-to-b from-amber-300 to-orange-500 px-6 py-2 text-sm font-bold text-slate-950 hover:brightness-105 active:translate-y-0.5 transition-all cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
