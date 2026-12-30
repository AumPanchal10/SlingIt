import { useEffect } from 'react';
import { Trophy, X } from 'lucide-react';
import type { AchievementDef } from '../game/achievements';

interface AchievementToastProps {
  achievement: AchievementDef | null;
  reducedMotion?: boolean;
  onDismiss: () => void;
}

export function AchievementToast({
  achievement,
  reducedMotion = false,
  onDismiss,
}: AchievementToastProps) {
  useEffect(() => {
    if (!achievement) return;
    const timer = window.setTimeout(onDismiss, 4200);
    return () => window.clearTimeout(timer);
  }, [achievement, onDismiss]);

  if (!achievement) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 right-4 z-50 flex max-w-xs items-center gap-3 rounded-2xl border border-amber-300/60 bg-slate-950/95 px-4 py-3 text-white shadow-2xl ${
        reducedMotion ? '' : 'animate-modal-in'
      }`}
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300 border border-amber-300/40">
        <Trophy className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
          Achievement Unlocked
        </div>
        <div className="font-display truncate text-sm font-bold text-white">
          {achievement.name}
        </div>
        <div className="truncate text-[11px] text-slate-300">
          Reward: {achievement.rewardLabel}
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss achievement notification"
        className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
