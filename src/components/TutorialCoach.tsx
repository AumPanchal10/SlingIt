import { CheckCircle2, Hand, Sparkles, Target, X } from 'lucide-react';
import { TUTORIAL_STEPS, type TutorialStep } from '../game/onboarding';

interface TutorialCoachProps {
  step: TutorialStep;
  isTouch?: boolean;
  onSkip: () => void;
}

const STEP_ORDER: TutorialStep[] = ['aim', 'release', 'ability'];

export function TutorialCoach({ step, isTouch = false, onSkip }: TutorialCoachProps) {
  const content = TUTORIAL_STEPS[step];
  const isDone = step === 'done';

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
              {content.title}
            </span>
          </div>
          <p className="mt-0.5 text-xs leading-snug text-slate-200">
            {isTouch ? content.touchBody : content.body}
          </p>

          {!isDone && (
            <div className="mt-2 flex items-center gap-1.5" aria-hidden="true">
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
