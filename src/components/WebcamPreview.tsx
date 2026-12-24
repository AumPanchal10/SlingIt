import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Hand,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import type { CameraStatus, GestureKind } from '../game/types';

interface WebcamPreviewProps {
  status: CameraStatus;
  errorMessage: string;
  gesture: GestureKind;
  hasHand: boolean;
  isPulling?: boolean;
  showOverlay: boolean;
  onAttach: (video: HTMLVideoElement | null, overlay: HTMLCanvasElement | null) => void;
  onRetryCamera: () => void;
  onDisableCamera: () => void;
  onToggleOverlay: () => void;
}

const GESTURE_LABELS: Record<GestureKind, string> = {
  none: 'Show hand',
  point: 'Point to aim',
  pinch: 'Pinching',
  pull: 'Pulling back',
  open_palm: 'Open palm · Reset',
};

export function WebcamPreview({
  status,
  errorMessage,
  gesture,
  hasHand,
  isPulling = false,
  showOverlay,
  onAttach,
  onRetryCamera,
  onDisableCamera,
  onToggleOverlay,
}: WebcamPreviewProps) {
  const isLoading = status === 'requesting' || status === 'loading_model';
  const canDisableCamera = status === 'active' || isLoading;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [collapsed, setCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  useEffect(() => {
    onAttach(videoRef.current, canvasRef.current);
    return () => {
      onAttach(null, null);
    };
  }, [onAttach]);

  const isPinchActive = status === 'active' && hasHand && gesture === 'pinch' && !isPulling;
  const isPullActive = status === 'active' && hasHand && (gesture === 'pull' || isPulling);
  const isPalmActive = status === 'active' && hasHand && gesture === 'open_palm';

  return (
    <>
      {collapsed && (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className={`pointer-events-auto flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-950/84 px-3 py-2 text-xs font-semibold text-white shadow-lg border hover:bg-slate-800/90 transition-colors cursor-pointer whitespace-nowrap backdrop-blur-sm ${
            status === 'active' ? 'border-emerald-400/45' : 'border-white/15'
          }`}
          aria-label={
            status === 'active'
              ? 'Show webcam preview (hand tracking active)'
              : isLoading
                ? 'Show webcam preview (starting camera)'
                : 'Show webcam preview'
          }
        >
          {status === 'active' ? (
            <Hand className="h-4 w-4 text-emerald-300 shrink-0" />
          ) : isLoading ? (
            <Loader2 className="h-4 w-4 text-sky-300 animate-spin shrink-0" />
          ) : (
            <Camera className="h-4 w-4 text-sky-300 shrink-0" />
          )}
          <span>Hand Cam</span>
          {status === 'active' && (
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                hasHand
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]'
                  : 'bg-emerald-500/75'
              }`}
              aria-hidden="true"
            />
          )}
          <ChevronUp className="h-3.5 w-3.5 text-slate-300 shrink-0 sm:rotate-0 rotate-180" />
        </button>
      )}

      {/* Keep video & canvas mounted while collapsed so tracking never pauses or disconnects */}
      <div
        aria-hidden={collapsed}
        inert={collapsed}
        className={
          collapsed
            ? 'pointer-events-none fixed -left-[9999px] top-0 w-52 h-40 opacity-0 overflow-hidden'
            : 'pointer-events-auto w-52 sm:w-56 overflow-hidden rounded-2xl bg-slate-950/86 text-white shadow-2xl border border-white/15 backdrop-blur-sm'
        }
      >
        {/* Header row with status & camera controls */}
        <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-slate-900/90 border-b border-white/10">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-100">
            {status === 'active' ? (
              <Hand className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
            ) : isLoading ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-300" />
            ) : (
              <CameraOff className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            )}
            <span className="truncate">
              {status === 'active'
                ? hasHand
                  ? GESTURE_LABELS[gesture]
                  : 'No hand seen'
                : status === 'loading_model'
                  ? 'Loading tracker'
                  : status === 'requesting'
                    ? 'Allow camera'
                    : status === 'denied'
                      ? 'Cam blocked'
                      : status === 'unavailable'
                        ? 'No camera'
                        : status === 'error'
                          ? 'Tracker error'
                          : 'Camera off'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            {status === 'active' && (
              <button
                type="button"
                onClick={onToggleOverlay}
                tabIndex={collapsed ? -1 : undefined}
                aria-pressed={showOverlay}
                className={`flex min-h-[34px] min-w-[34px] sm:h-8 sm:w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  showOverlay
                    ? 'text-sky-300 hover:bg-white/10'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
                aria-label={showOverlay ? 'Hide hand skeleton overlay' : 'Show hand skeleton overlay'}
                title={showOverlay ? 'Hide skeleton' : 'Show skeleton'}
              >
                {showOverlay ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
            )}

            {canDisableCamera && (
              <button
                type="button"
                onClick={onDisableCamera}
                tabIndex={collapsed ? -1 : undefined}
                className="flex min-h-[34px] min-w-[34px] sm:h-8 sm:w-8 items-center justify-center rounded-md text-slate-200 hover:bg-rose-500/20 hover:text-rose-200 transition-colors cursor-pointer"
                aria-label={isLoading ? 'Cancel camera setup' : 'Turn off camera'}
                title={isLoading ? 'Cancel' : 'Turn off camera'}
              >
                {isLoading ? <X className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => setCollapsed(true)}
              tabIndex={collapsed ? -1 : undefined}
              className="flex min-h-[34px] min-w-[34px] sm:h-8 sm:w-8 items-center justify-center rounded-md text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              aria-label="Hide webcam preview"
              title="Minimize"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Mirrored video + live MediaPipe landmarks canvas */}
        <div className="relative h-32 sm:h-36 w-full bg-slate-900">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover -scale-x-100 transition-opacity duration-200 ${
              status === 'active' || status === 'loading_model' ? 'opacity-100' : 'opacity-20'
            }`}
          />
          <canvas
            ref={canvasRef}
            width={240}
            height={180}
            className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-150 ${
              showOverlay ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {status !== 'active' && (
            <div
              role="status"
              aria-live="polite"
              className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-2.5 py-2 text-center bg-slate-950/84"
            >
              {isLoading ? (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-wide text-amber-300">
                    {status === 'requesting' ? 'Step 1 of 2' : 'Step 2 of 2'}
                  </span>
                  <span className="text-[11px] font-medium text-sky-100 leading-snug">
                    {status === 'requesting'
                      ? 'Allow camera access in your browser prompt'
                      : 'Loading hand tracker model...'}
                  </span>
                  <div className="my-0.5 h-1.5 w-32 overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-300 transition-all duration-300 ${
                        status === 'requesting' ? 'w-2/5 animate-pulse' : 'w-4/5 animate-pulse'
                      }`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={onDisableCamera}
                    tabIndex={collapsed ? -1 : undefined}
                    className="flex min-h-[36px] items-center gap-1 rounded-lg bg-slate-800 px-3 py-1 text-[11px] font-semibold text-slate-100 border border-white/15 hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <X className="h-3 w-3" />
                    <span>Cancel</span>
                  </button>
                </>
              ) : (
                <>
                  <span className="text-[11px] font-medium leading-snug text-slate-100">
                    {errorMessage || 'Camera off — mouse & touch active'}
                  </span>
                  {status === 'denied' && (
                    <span className="text-[10px] leading-tight text-amber-200">
                      Tip: Open the address bar site icon, allow Camera, then retry.
                    </span>
                  )}
                  {status === 'unavailable' && (
                    <span className="text-[10px] leading-tight text-slate-300">
                      Connect a webcam or keep playing with mouse or touch.
                    </span>
                  )}
                  {status === 'error' && (
                    <span className="text-[10px] leading-tight text-amber-200">
                      Check your internet connection and retry.
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={onRetryCamera}
                    tabIndex={collapsed ? -1 : undefined}
                    className="mt-0.5 flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1 text-[11px] font-bold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Enable Camera</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Live gesture highlight legend */}
        <div className="flex items-center justify-between px-2.5 py-1.5 text-[10px] font-semibold bg-slate-900/92 border-t border-white/10">
          <span className={isPinchActive ? 'text-amber-300' : 'text-slate-300'}>
            Pinch: Grab
          </span>
          <span aria-hidden="true" className="text-white/25">
            ·
          </span>
          <span className={isPullActive ? 'text-emerald-300' : 'text-slate-300'}>
            Pull: Aim
          </span>
          <span aria-hidden="true" className="text-white/25">
            ·
          </span>
          <span className={isPalmActive ? 'text-sky-300' : 'text-slate-300'}>
            Palm: Reset
          </span>
        </div>
      </div>
    </>
  );
}
