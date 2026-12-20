import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, ChevronDown, ChevronUp, Hand, RefreshCw } from 'lucide-react';
import type { CameraStatus, GestureKind } from '../game/types';

interface WebcamPreviewProps {
  status: CameraStatus;
  errorMessage: string;
  gesture: GestureKind;
  hasHand: boolean;
  onAttach: (video: HTMLVideoElement | null, overlay: HTMLCanvasElement | null) => void;
  onRetryCamera: () => void;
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
  onAttach,
  onRetryCamera,
}: WebcamPreviewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    onAttach(videoRef.current, canvasRef.current);
  }, [onAttach, collapsed]);

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="pointer-events-auto flex items-center gap-2 rounded-xl bg-slate-900/82 px-3 py-2 text-xs font-semibold text-white shadow-lg border border-white/15 hover:bg-slate-800/90 transition-colors whitespace-nowrap"
        aria-label="Show webcam preview"
      >
        <Camera className="h-4 w-4 text-sky-300" />
        <span>Hand Cam</span>
        <ChevronUp className="h-3.5 w-3.5 text-slate-300" />
      </button>
    );
  }

  return (
    <div className="pointer-events-auto w-48 overflow-hidden rounded-2xl bg-slate-950/84 text-white shadow-2xl border border-white/15">
      {/* Header row */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900/90 border-b border-white/10">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-100">
          {status === 'active' ? (
            <Hand className="h-3.5 w-3.5 text-emerald-300" />
          ) : (
            <CameraOff className="h-3.5 w-3.5 text-amber-300" />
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
                  : 'Mouse active'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="rounded-md p-0.5 text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          aria-label="Hide webcam preview"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Mirrored video + live MediaPipe landmarks canvas */}
      <div className="relative h-32 w-full bg-slate-900">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover -scale-x-100 ${status === 'active' || status === 'loading_model' ? 'opacity-100' : 'opacity-20'}`}
        />
        <canvas
          ref={canvasRef}
          width={240}
          height={180}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />

        {status !== 'active' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-3 text-center bg-slate-950/65">
            {status === 'requesting' || status === 'loading_model' ? (
              <span className="text-[11px] font-medium text-sky-200">
                {status === 'requesting'
                  ? 'Click Allow for webcam'
                  : 'Preparing MediaPipe...'}
              </span>
            ) : (
              <>
                <span className="text-[11px] leading-snug text-slate-200">
                  {errorMessage || 'Webcam off — drag with mouse'}
                </span>
                <button
                  type="button"
                  onClick={onRetryCamera}
                  className="mt-0.5 flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-400 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Enable Cam</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Quiet legend */}
      <div className="flex items-center justify-between px-2.5 py-1 text-[10px] text-slate-300 bg-slate-900/80 border-t border-white/10">
        <span>Pinch: Grab</span>
        <span>·</span>
        <span>Palm: Reset</span>
      </div>
    </div>
  );
}
