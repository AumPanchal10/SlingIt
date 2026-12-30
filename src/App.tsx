import { useCallback, useEffect, useRef, useState } from 'react';
import { AchievementToast } from './components/AchievementToast';
import { BirdGuideModal } from './components/BirdGuideModal';
import { CharacterSelect } from './components/CharacterSelect';
import { GameHud } from './components/GameHud';
import { ProgressHubModal } from './components/ProgressHubModal';
import { SettingsModal } from './components/SettingsModal';
import { StartMenu } from './components/StartMenu';
import { TutorialCoach } from './components/TutorialCoach';
import { WebcamPreview } from './components/WebcamPreview';
import type { AchievementDef } from './game/achievements';
import { soundEngine } from './game/audio';
import type { CustomizationLoadout } from './game/customization';
import { getDailyChallengeSpec, getLocalDateKey } from './game/dailyChallenge';
import { FeatherFling2DEngine } from './game/engine2d';
import { HandTracker } from './game/handTracker';
import {
  hasCompletedTutorial,
  markTutorialCompleted,
  resetTutorial,
  type TutorialStep,
} from './game/onboarding';
import {
  loadSaveData,
  selectActiveCosmetic,
  syncAchievementsFromCurrentSave,
  updateCustomizationLoadout,
  updatePlayerProfileTag,
  type SaveDataV2,
} from './game/persistence';
import { getLocalWeekKey, getWeeklyChallengeSpec } from './game/weeklyChallenge';
import {
  loadSettings,
  resetSettings,
  saveSettings,
  type GameSettings,
} from './game/settings';
import type {
  BirdType,
  CameraStatus,
  ChallengeType,
  CosmeticId,
  GameHudSnapshot,
  GestureKind,
} from './game/types';

const INITIAL_HUD: GameHudSnapshot = {
  phase: 'menu',
  levelId: 1,
  levelName: 'Meadow Outpost',
  levelSubtitle: 'Topple your first timber shelter',
  theme: 'meadow',
  score: 0,
  bestScore: 0,
  pigsAlive: 2,
  pigsTotal: 2,
  birdsRemaining: ['chuck', 'blues'],
  activeBird: 'red',
  abilityReady: false,
  isAiming: false,
  aimSource: 'none',
  powerPct: 0,
  yawDeg: 0,
  pitchDeg: 0,
  slowMotion: false,
  starsEarned: 0,
  bonusBirds: 0,
  isNewBest: false,
  handCursor: { x: 0.5, y: 0.5, visible: false, pinching: false },
  popups: [],
  muted: false,
  progressHint: '',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FeatherFling2DEngine | null>(null);
  const trackerRef = useRef<HandTracker | null>(null);
  const cameraDisabledByUserRef = useRef(false);

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [saveData, setSaveData] = useState<SaveDataV2>(
    () => syncAchievementsFromCurrentSave().save,
  );
  const progress = saveData.levels;
  const unlockedAchievementCount = Object.keys(saveData.achievements).length;
  const [progressOpen, setProgressOpen] = useState(false);
  const [achievementQueue, setAchievementQueue] = useState<AchievementDef[]>([]);
  const [camStatus, setCamStatus] = useState<CameraStatus>('idle');
  const [camError, setCamError] = useState('');
  const [gesture, setGesture] = useState<GestureKind>('none');
  const [hasHand, setHasHand] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [customizingLevelId, setCustomizingLevelId] = useState<number | null>(null);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideBird, setGuideBird] = useState<BirdType | null | 'closed'>('closed');
  const [tutorialStep, setTutorialStep] = useState<TutorialStep | null>(() =>
    hasCompletedTutorial() ? null : 'aim',
  );
  const tutorialStepRef = useRef<TutorialStep | null>(tutorialStep);
  const [isTouchDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    try {
      return window.matchMedia('(pointer: coarse)').matches;
    } catch {
      return false;
    }
  });
  const [characterSelectReturnTo, setCharacterSelectReturnTo] = useState<'menu' | 'level_select'>(
    'menu',
  );

  // Initialize FeatherFling2DEngine (Canvas 2D + Matter.js) & MediaPipe HandTracker once
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new FeatherFling2DEngine(mount, (snapshot) => {
      setHud(snapshot);
      if (snapshot.phase === 'victory' || snapshot.phase === 'failed') {
        setSaveData(loadSaveData());
      }
      const curStep = tutorialStepRef.current;
      if (curStep !== null && snapshot.levelId === 1) {
        if (
          curStep === 'aim' &&
          snapshot.phase === 'aiming' &&
          snapshot.isAiming &&
          snapshot.powerPct >= 15
        ) {
          tutorialStepRef.current = 'release';
          setTutorialStep('release');
        } else if (curStep === 'release' && snapshot.phase === 'launched') {
          tutorialStepRef.current = 'ability';
          setTutorialStep('ability');
        } else if (curStep === 'ability' && snapshot.abilityState === 'used') {
          markTutorialCompleted();
          tutorialStepRef.current = 'done';
          setTutorialStep('done');
        }
      }
    });
    engine.setOnAchievementsUnlocked?.((items) => {
      setSaveData(loadSaveData());
      setAchievementQueue((prev) => [...prev, ...items]);
    });
    engine.applySettings(loadSettings());
    engine.setSelectedCosmetic?.(loadSaveData().selectedCosmetic);
    engineRef.current = engine;

    const tracker = new HandTracker({
      onStatus: (status, msg) => {
        setCamStatus(status);
        setCamError(msg);
      },
      onHand: (state) => {
        setHasHand(state.hasHand);
        setGesture(state.gesture);
        engineRef.current?.applyHandInput(state);
      },
    });
    trackerRef.current = tracker;

    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);

    const onKeyDown = (e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (e.code === 'Space') {
        e.preventDefault();
        eng.triggerBirdAbility();
      } else if (e.key === 'r' || e.key === 'R') {
        eng.restartLevel();
      } else if (e.key === 'm' || e.key === 'M') {
        const nextMuted = soundEngine.toggleMute();
        setSettings((prev) => {
          const updated = { ...prev, masterMuted: nextMuted };
          saveSettings(updated);
          return updated;
        });
      } else if (e.key === 'p' || e.key === 'P') {
        eng.togglePrecisionAim();
      } else if (e.key === 'Escape') {
        eng.resetAim();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      tracker.dispose();
      trackerRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keep engine, audio, hand tracker calibration, and reduced-motion DOM attribute synchronized with settings
  useEffect(() => {
    document.documentElement.dataset.reducedMotion = settings.reducedMotion ? 'true' : 'false';
    engineRef.current?.applySettings(settings);
    trackerRef.current?.setPinchCalibration?.(settings.pinchCalibration);
    saveSettings(settings);
  }, [settings]);

  // Keep tutorial ref & canvas pull-back ghost cue synchronized
  useEffect(() => {
    tutorialStepRef.current = tutorialStep;
    const showPullGuide =
      tutorialStep === 'aim' && hud.levelId === 1 && hud.phase === 'aiming' && !hud.isAiming;
    engineRef.current?.setShowPullGuide?.(showPullGuide);
  }, [tutorialStep, hud.levelId, hud.phase, hud.isAiming]);

  useEffect(() => {
    if (tutorialStep !== 'done') return;
    const timer = window.setTimeout(() => {
      tutorialStepRef.current = null;
      setTutorialStep(null);
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [tutorialStep]);

  const handleAttachWebcam = useCallback(
    (video: HTMLVideoElement | null, overlay: HTMLCanvasElement | null) => {
      trackerRef.current?.attachElements(video, overlay);
    },
    [],
  );

  const handleStart = useCallback(() => {
    setCustomizingLevelId(null);
    soundEngine.unlock();
    engineRef.current?.startGame(1);
    // Request webcam permission smoothly on Start press (falls back cleanly to mouse if denied)
    if (!cameraDisabledByUserRef.current) {
      void trackerRef.current?.start();
    }
  }, []);

  const handleSelectLevel = useCallback((levelId: number) => {
    setCustomizingLevelId(null);
    soundEngine.unlock();
    engineRef.current?.startGame(levelId);
    if (
      !cameraDisabledByUserRef.current &&
      trackerRef.current &&
      trackerRef.current.getStatus() === 'idle'
    ) {
      void trackerRef.current.start();
    }
  }, []);

  const handleOpenCharacterSelect = useCallback(
    (levelId: number, returnTo: 'menu' | 'level_select') => {
      setCharacterSelectReturnTo(returnTo);
      setCustomizingLevelId(levelId);
    },
    [],
  );

  const handleLaunchCustomSquad = useCallback(
    (
      levelId: number,
      squad: BirdType[],
      challengeMode?: boolean,
      challengeType?: ChallengeType,
    ) => {
      setCustomizingLevelId(null);
      soundEngine.unlock();
      engineRef.current?.startGame(levelId, squad, challengeMode, challengeType);
      if (
        !cameraDisabledByUserRef.current &&
        trackerRef.current &&
        trackerRef.current.getStatus() === 'idle'
      ) {
        void trackerRef.current.start();
      }
    },
    [],
  );

  const handleSelectCosmetic = useCallback((cosmeticId: CosmeticId) => {
    const updated = selectActiveCosmetic(cosmeticId);
    setSaveData(updated);
    engineRef.current?.setSelectedCosmetic?.(updated.selectedCosmetic);
  }, []);

  const handleUpdateLoadout = useCallback((patch: Partial<CustomizationLoadout>) => {
    const updated = updateCustomizationLoadout(patch);
    setSaveData(updated);
    if (updated.customization) {
      engineRef.current?.setCustomizationLoadout?.(updated.customization);
    }
  }, []);

  const handleUpdatePlayerTag = useCallback((tag: string) => {
    const updated = updatePlayerProfileTag(tag);
    setSaveData(updated);
  }, []);

  const handleDismissAchievement = useCallback(() => {
    setAchievementQueue((prev) => prev.slice(1));
  }, []);

  const handleRetryCamera = useCallback(() => {
    cameraDisabledByUserRef.current = false;
    void trackerRef.current?.start();
  }, []);

  const handleDisableCamera = useCallback(() => {
    cameraDisabledByUserRef.current = true;
    trackerRef.current?.stop();
  }, []);

  const handleToggleOverlay = useCallback(() => {
    setShowOverlay((prev) => {
      const next = !prev;
      trackerRef.current?.setShowOverlay(next);
      return next;
    });
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    soundEngine.unlock();
    const muted = soundEngine.toggleMute();
    setSettings((prev) => ({ ...prev, masterMuted: muted }));
    setHud((prev) => ({ ...prev, muted }));
  }, []);

  const handleResetSettings = useCallback(() => {
    const fresh = resetSettings();
    setSettings(fresh);
  }, []);

  const handleSkipTutorial = useCallback(() => {
    markTutorialCompleted();
    tutorialStepRef.current = null;
    setTutorialStep(null);
    engineRef.current?.setShowPullGuide?.(false);
  }, []);

  const handleReplayTutorial = useCallback(() => {
    resetTutorial();
    tutorialStepRef.current = 'aim';
    setTutorialStep('aim');
    setSettingsOpen(false);
    setCustomizingLevelId(null);
    engineRef.current?.startGame(1);
  }, []);

  const showMenu = hud.phase === 'menu' || hud.phase === 'level_select';
  const showTutorial =
    !showMenu &&
    tutorialStep !== null &&
    hud.levelId === 1 &&
    hud.phase !== 'intro' &&
    hud.phase !== 'victory' &&
    hud.phase !== 'failed';
  const tutorialAbilityUnavailable =
    tutorialStep === 'ability' &&
    (hud.abilityLimit === 0 ||
      (hud.abilityLimit !== undefined && (hud.abilitiesUsed ?? 0) >= hud.abilityLimit) ||
      hud.phase === 'settling' ||
      (hud.phase === 'launched' && !hud.abilityReady && hud.abilityState === 'none'));

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-sky-200 select-none">
      {/* Isolated 2D Canvas container with clean cold-load fallback */}
      <div
        ref={mountRef}
        className="flex h-full w-full items-center justify-center bg-gradient-to-b from-sky-300 via-sky-200 to-emerald-200 cursor-grab active:cursor-grabbing"
      >
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl bg-slate-950/70 px-5 py-3 text-sm font-semibold text-white shadow-lg"
        >
          Loading FeatherFling 2D...
        </div>
      </div>

      {/* Start Menu, Level Select & Character Select */}
      {showMenu && customizingLevelId !== null && (
        <CharacterSelect
          key={customizingLevelId}
          levelId={customizingLevelId}
          progress={progress}
          onBack={() => {
            setCustomizingLevelId(null);
            if (characterSelectReturnTo === 'level_select') {
              engineRef.current?.openLevelSelect();
            } else {
              engineRef.current?.openMenu();
            }
          }}
          onLaunch={handleLaunchCustomSquad}
          reducedMotion={settings.reducedMotion}
        />
      )}

      {showMenu && customizingLevelId === null && (
        <StartMenu
          mode={hud.phase === 'level_select' ? 'level_select' : 'menu'}
          progress={progress}
          isFullscreen={isFullscreen}
          onStart={handleStart}
          onSelectLevel={handleSelectLevel}
          onOpenLevelSelect={() => {
            setSaveData(loadSaveData());
            engineRef.current?.openLevelSelect();
          }}
          onOpenCharacterSelect={(levelId) => handleOpenCharacterSelect(levelId, 'menu')}
          onCustomizeLevel={(levelId) => handleOpenCharacterSelect(levelId, 'level_select')}
          onBackToMenu={() => engineRef.current?.openMenu()}
          onToggleFullscreen={handleToggleFullscreen}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenGuide={() => setGuideBird('red')}
          onOpenProgress={() => {
            setSaveData(loadSaveData());
            setProgressOpen(true);
          }}
          unlockedAchievementCount={unlockedAchievementCount}
          onStartDaily={() => {
            setCustomizingLevelId(null);
            engineRef.current?.startDailyChallenge();
          }}
          onStartWeekly={() => {
            setCustomizingLevelId(null);
            engineRef.current?.startWeeklyChallenge();
          }}
          onStartEndless={() => {
            setCustomizingLevelId(null);
            engineRef.current?.startEndlessSiege(1);
          }}
          dailyCompletedToday={Boolean(saveData.daily?.bestScoreByDate[getLocalDateKey()])}
          dailyStreak={saveData.daily?.streak ?? 0}
          dailyMutatorName={getDailyChallengeSpec(getLocalDateKey()).mutator.shortLabel}
          weeklyCompleted={Boolean(saveData.weekly?.bestScoreByWeek[getLocalWeekKey()])}
          weeklyMutatorName={getWeeklyChallengeSpec(getLocalWeekKey()).mutator.shortLabel}
          endlessBestWave={saveData.endless?.bestWave ?? 0}
          endlessBestScore={saveData.endless?.bestScore ?? 0}
          bosses={saveData.bosses}
          onStartBoss={(theme) => {
            setCustomizingLevelId(null);
            engineRef.current?.startBossBattle(theme);
          }}
        />
      )}

      {/* Active Gameplay HUD */}
      {!showMenu && (
        <>
          <GameHud
            hud={hud}
            isFullscreen={isFullscreen}
            onRestart={() => engineRef.current?.restartLevel()}
            onOpenLevels={() => {
              setSaveData(loadSaveData());
              engineRef.current?.openLevelSelect();
            }}
            onNextLevel={() => engineRef.current?.nextLevel()}
            onTriggerAbility={() => engineRef.current?.triggerBirdAbility()}
            onToggleMute={handleToggleMute}
            onToggleFullscreen={handleToggleFullscreen}
            onTogglePrecisionAim={() => engineRef.current?.togglePrecisionAim()}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenBirdGuide={(bird) => setGuideBird(bird ?? 'red')}
            onStartChallenge={() => engineRef.current?.startChallengeLevel?.()}
            onToggleGhost={() => engineRef.current?.toggleBestGhost?.()}
            onWatchReplay={() => engineRef.current?.startShotReplay?.()}
            onToggleReplayPause={() => engineRef.current?.toggleReplayPause?.()}
            onCycleReplaySpeed={() => engineRef.current?.cycleReplaySpeed?.()}
            onStopReplay={() => engineRef.current?.stopShotReplay?.()}
            reducedMotion={settings.reducedMotion}
          />

          {/* Interactive non-blocking first-time tutorial coach (Level 1) */}
          {showTutorial && (
            <TutorialCoach
              step={tutorialStep}
              isTouch={isTouchDevice}
              abilityUnavailable={tutorialAbilityUnavailable}
              reducedMotion={settings.reducedMotion}
              onSkip={handleSkipTutorial}
            />
          )}

          {/* Compact Webcam Hand Tracking Preview (tucked beneath top bar on phones) */}
          <div className="pointer-events-none fixed top-[4.5rem] left-2.5 sm:top-auto sm:bottom-4 sm:left-4 z-20">
            <WebcamPreview
              status={camStatus}
              errorMessage={camError}
              gesture={gesture}
              hasHand={hasHand}
              isPulling={hud.isAiming && hud.aimSource === 'hand'}
              showOverlay={showOverlay}
              onAttach={handleAttachWebcam}
              onRetryCamera={handleRetryCamera}
              onDisableCamera={handleDisableCamera}
              onToggleOverlay={handleToggleOverlay}
            />
          </div>
        </>
      )}

      {/* Flock Ability Guide Modal */}
      {guideBird !== 'closed' && (
        <BirdGuideModal
          initialBird={guideBird}
          reducedMotion={settings.reducedMotion}
          onClose={() => setGuideBird('closed')}
        />
      )}

      {/* Campaign Progress, Mastery, Achievements & Rewards Modal */}
      {progressOpen && (
        <ProgressHubModal
          saveData={saveData}
          onSelectCosmetic={handleSelectCosmetic}
          onUpdateLoadout={handleUpdateLoadout}
          onUpdatePlayerTag={handleUpdatePlayerTag}
          onClose={() => setProgressOpen(false)}
        />
      )}

      {/* Achievement unlock notification queue */}
      <AchievementToast
        achievement={achievementQueue[0] ?? null}
        reducedMotion={settings.reducedMotion}
        onDismiss={handleDismissAchievement}
      />

      {/* Global Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onReset={handleResetSettings}
          onClose={() => setSettingsOpen(false)}
          onReplayTutorial={handleReplayTutorial}
        />
      )}
    </div>
  );
}
