import { CheckCircle2, Hand, Sparkles, Target, X } from 'lucide-react';
import { TUTORIAL_STEPS, type TutorialStep } from '../game/onboarding';

interface TutorialCoachProps {
  step: TutorialStep;
  isTouch?: boolean;
  abilityUnavailable?: boolean;
  reducedMotion?: boolean;
  onSkip: () => void;
}

const STEP_ORDER: TutorialStep[] = ['aim', 'release', 'ability'];

export function TutorialCoach({
  step,
  isTouch = false,
  abilityUnavailable = false,
  reducedMotion = false,
  onSkip,
}: TutorialCoachProps) {
  const content = TUTORIAL_STEPS[step];
  const isDone = step === 'done';
  const showUnavailable = step === 'ability' && abilityUnavailable;
  const bodyCopy = showUnavailable
    ? 'No ability is available on this shot. Launch another bird to try one, or continue to finish the tutorial.'
    : isTouch
      ? content.touchBody
      : content.body;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-1/2 top-[4.5rem] sm:top-24 z-25 w-[calc(100vw-1.5rem)] max-w-md -translate-x-1/2 px-1"
    >
      <div
        className={`flex items-start gap-3 rounded-2xl border px-3.5 py-2.5 sm:px-4 sm:py-3 text-white shadow-2xl backdrop-blur-md transition-colors ${
          isDone
            ? 'border-emerald-300/60 bg-emerald-950/92'
            : 'border-amber-300/55 bg-slate-950/90'
        }`}
      >
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            isDone ? 'bg-emerald-400/20 text-emerald-300' : 'bg-amber-400/20 text-amber-300'
          }`}
        >
          {isDone ? (
            <CheckCircle2 className="h-5 w-5" />
          ) : step === 'aim' ? (
            <Hand className="h-5 w-5" />
          ) : step === 'release' ? (
            <Target className="h-5 w-5" />
          ) : (
            <Sparkles className="h-5 w-5" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {!isDone && (
              <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                Step {content.index}/{content.total}
              </span>
            )}
            <span className="font-display text-sm sm:text-base font-bold leading-tight text-white">
              {showUnavailable ? 'Ability unavailable' : content.title}
            </span>
          </div>
          <p className="mt-0.5 text-xs leading-snug text-slate-200">{bodyCopy}</p>

          {/* Animated gesture demonstration cue */}
          {!isDone && !showUnavailable && (
            <div
              aria-hidden="true"
              className="mt-2 flex h-9 w-full items-center justify-between rounded-xl border border-white/10 bg-slate-900/75 px-3 overflow-hidden"
            >
              {step === 'aim' && (
                <>
                  <span className="text-[10px] font-semibold text-amber-200/90">
                    {isTouch ? 'Drag back' : 'Pull back'}
                  </span>
                  <div className="relative flex h-6 w-24 items-center justify-center">
                    <div className="h-0.5 w-16 rounded-full bg-amber-300/35" />
                    <Hand
                      className={`absolute h-4 w-4 text-amber-300 drop-shadow ${
                        reducedMotion ? '' : 'animate-tutorial-pull'
                      }`}
                    />
                  </div>
                </>
              )}
              {step === 'release' && (
                <>
                  <span className="text-[10px] font-semibold text-sky-200/90">
                    {isTouch ? 'Lift to fire' : 'Release to fire'}
                  </span>
                  <div className="relative flex h-6 w-24 items-center justify-center">
                    <svg className="h-6 w-20" viewBox="0 0 80 24">
                      <path
                        d="M 8 20 Q 40 2 74 12"
                        fill="none"
                        stroke="#7dd3fc"
                        strokeWidth="1.75"
                        strokeDasharray="3 4"
                      />
                    </svg>
                    <span
                      className={`absolute h-3 w-3 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.8)] ${
                        reducedMotion ? '' : 'animate-tutorial-release'
                      }`}
                    />
                  </div>
                </>
              )}
              {step === 'ability' && (
                <>
                  <span className="text-[10px] font-semibold text-emerald-200/90">
                    {isTouch ? 'Tap mid-air' : 'Click or Space'}
                  </span>
                  <div className="relative flex h-7 w-16 items-center justify-center">
                    <span
                      className={`absolute h-6 w-6 rounded-full border-2 border-amber-300 ${
                        reducedMotion ? 'opacity-60' : 'animate-tutorial-tap'
                      }`}
                    />
                    <Hand className="relative h-3.5 w-3.5 text-white" />
                  </div>
                </>
              )}
            </div>
          )}

          {!isDone && (
            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {STEP_ORDER.map((key) => {
                  const idx = STEP_ORDER.indexOf(key);
                  const curIdx = STEP_ORDER.indexOf(step);
                  const complete = idx < curIdx;
                  const active = idx === curIdx;
                  return (
                    <span
                      key={key}
                      className={`h-1.5 rounded-full transition-all ${
                        active
                          ? 'w-6 bg-amber-300'
                          : complete
                            ? 'w-3 bg-emerald-400'
                            : 'w-3 bg-white/25'
                      }`}
                    />
                  );
                })}
              </div>

              {showUnavailable && (
                <button
                  type="button"
                  onClick={onSkip}
                  className="pointer-events-auto rounded-lg border border-amber-300/50 bg-amber-400/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-400 hover:text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Continue
                </button>
              )}
            </div>
          )}
        </div>

        {!isDone && (
          <button
            type="button"
            onClick={onSkip}
            aria-label="Skip tutorial"
            className="pointer-events-auto flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-white/15 bg-slate-900/90 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
