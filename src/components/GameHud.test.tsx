import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { GameHudSnapshot } from '../game/types';
import { GameHud } from './GameHud';

const BASE_HUD: GameHudSnapshot = {
  phase: 'aiming',
  levelId: 1,
  levelName: 'Meadow Outpost',
  levelSubtitle: 'Topple your first timber shelter',
  theme: 'meadow',
  score: 4200,
  bestScore: 9500,
  pigsAlive: 1,
  pigsTotal: 2,
  birdsRemaining: ['red'],
  activeBird: 'chuck',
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

describe('GameHud accessibility & responsive layout', () => {
  it('keeps Score, Best, and Pigs visible in the HUD readout', () => {
    render(
      <GameHud
        hud={BASE_HUD}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    expect(screen.getByText('4,200')).toBeInTheDocument();
    expect(screen.getByText('9,500')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toBeInTheDocument();
  });

  it('renders a scrollable accessible victory dialog and focuses Next Level', () => {
    render(
      <GameHud
        hud={{ ...BASE_HUD, phase: 'victory', score: 3800, starsEarned: 0, bonusBirds: 0 }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: /level cleared!/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.className).toContain('overflow-y-auto');
    expect(screen.getByRole('button', { name: /next level/i })).toHaveFocus();
    expect(screen.getByText(/reach 6,000 points/i)).toBeInTheDocument();
  });

  it('renders a scrollable accessible failure dialog and focuses Retry Level', () => {
    render(
      <GameHud
        hud={{ ...BASE_HUD, phase: 'failed', pigsAlive: 1 }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: /out of birds/i });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.className).toContain('overflow-y-auto');
    expect(screen.getByRole('button', { name: /retry level/i })).toHaveFocus();
  });

  it('displays predicted target label while aiming, stats on victory, and feedback on failure', () => {
    const { rerender } = render(
      <GameHud
        hud={{ ...BASE_HUD, isAiming: true, powerPct: 68, pitchDeg: 24, predictedTarget: 'tnt' }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );
    expect(screen.getByText('Target: TNT')).toBeInTheDocument();

    rerender(
      <GameHud
        hud={{
          ...BASE_HUD,
          phase: 'victory',
          score: 14500,
          starsEarned: 2,
          bonusBirds: 1,
          blocksTotal: 8,
          blocksDestroyed: 6,
          birdsUsed: 2,
          birdsTotal: 3,
          abilitiesUsed: 1,
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('2/3')).toBeInTheDocument();

    rerender(
      <GameHud
        hud={{
          ...BASE_HUD,
          phase: 'failed',
          pigsAlive: 1,
          blocksTotal: 8,
          blocksDestroyed: 4,
          shotFeedback: 'Too short — pull back farther or aim higher',
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );
    expect(screen.getByText('Too short — pull back farther or aim higher')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
  });

  it('displays ability limits, victory mastery rank badge, and next-star nudge', () => {
    const { rerender } = render(
      <GameHud
        hud={{
          ...BASE_HUD,
          levelId: 6,
          levelName: 'Granite Bastion',
          mechanicTag: 'Challenge · 1 Ability',
          isChallenge: true,
          abilityLimit: 1,
          abilitiesUsed: 0,
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );
    expect(screen.getByText('1/1 Abil')).toBeInTheDocument();

    rerender(
      <GameHud
        hud={{
          ...BASE_HUD,
          phase: 'victory',
          levelId: 1,
          score: 9500,
          starsEarned: 1,
          rank: 'B',
          peakCombo: 3,
          blastsTriggered: 2,
          fewestBirdsUsed: 2,
          attempts: 2,
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('Rank B')).toBeInTheDocument();
    expect(screen.getByText(/pts to 2 stars/i)).toBeInTheDocument();
    expect(screen.getByText(/Peak Collapse ×3/i)).toBeInTheDocument();
    expect(screen.getByText(/2 Blasts/i)).toBeInTheDocument();
    expect(screen.getByText(/Best Clear: 2 birds/i)).toBeInTheDocument();
  });

  it('shows accuracy, challenge breakdown, missed objective progress, new-best delta, and Challenge CTA', () => {
    const onStartChallenge = vi.fn();
    const { rerender } = render(
      <GameHud
        hud={{
          ...BASE_HUD,
          phase: 'victory',
          levelId: 2,
          score: 21500,
          bestScore: 21500,
          previousBest: 18000,
          isNewBest: true,
          starsEarned: 2,
          bonusBirds: 1,
          accuracyPct: 67,
          bestAccuracyPct: 80,
          blocksTotal: 10,
          blocksDestroyed: 6,
          birdsUsed: 2,
          birdsTotal: 3,
          challengeMode: false,
          challengeLabel: '2 Birds · 1 Ability',
          bonusObjective: {
            label: 'Destroy 75% of blocks',
            achieved: false,
            reward: 3000,
            progressText: '60%/75%',
          },
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
        onStartChallenge={onStartChallenge}
        reducedMotion
      />,
    );

    expect(screen.getByText('67%')).toBeInTheDocument();
    expect(screen.getByText(/Best Acc: 80%/i)).toBeInTheDocument();
    expect(screen.getByText(/\+3,500 vs prev best/i)).toBeInTheDocument();
    expect(screen.getByText('60%/75% · Missed')).toBeInTheDocument();
    const challengeBtn = screen.getByRole('button', { name: /challenge/i });
    challengeBtn.click();
    expect(onStartChallenge).toHaveBeenCalledTimes(1);

    // Challenge Victory subtracts challengeReward from Fort Score so breakdown adds up cleanly
    rerender(
      <GameHud
        hud={{
          ...BASE_HUD,
          phase: 'victory',
          levelId: 2,
          score: 18500,
          bonusBirds: 1,
          challengeMode: true,
          challengeReward: 3000,
          challengeLabel: '2 Birds · 1 Ability',
          starsEarned: 2,
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
        onStartChallenge={onStartChallenge}
        reducedMotion
      />,
    );
    expect(screen.getByText('Challenge Clear')).toBeInTheDocument();
    expect(screen.getByText('12,000')).toBeInTheDocument(); // 18500 - 3500 - 3000 = 12000
    expect(screen.getByText('+3,000')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^challenge$/i })).not.toBeInTheDocument();

    // Failed dialog shows Accuracy, Birds Used, and Bonus Objective status
    rerender(
      <GameHud
        hud={{
          ...BASE_HUD,
          phase: 'failed',
          pigsAlive: 1,
          accuracyPct: 50,
          birdsUsed: 3,
          birdsTotal: 3,
          blocksTotal: 10,
          blocksDestroyed: 4,
          bonusObjective: {
            label: 'Trigger a blast',
            achieved: false,
            reward: 2500,
            progressText: '0/1',
          },
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
      />,
    );
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('3/3')).toBeInTheDocument();
    expect(screen.getByText('0/1 · Incomplete')).toBeInTheDocument();
  });

  it('explains why a player earned their rank and what unlocks the next rank', () => {
    const { rerender } = render(
      <GameHud
        hud={{
          ...BASE_HUD,
          phase: 'victory',
          levelId: 1,
          score: 13000,
          starsEarned: 2,
          rank: 'B',
          blocksTotal: 10,
          blocksDestroyed: 6,
          accuracyPct: 70,
          bonusObjective: {
            label: 'Finish with 1+ bird left',
            achieved: false,
            reward: 2500,
          },
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
        reducedMotion
      />,
    );

    const breakdown = screen.getByLabelText('Rank breakdown');
    expect(within(breakdown).getByText('Why B Rank')).toBeInTheDocument();
    expect(within(breakdown).getByText('2 stars earned')).toBeInTheDocument();
    expect(within(breakdown).getByText('3★ Score')).toBeInTheDocument();
    expect(within(breakdown).getByText('Bonus Goal')).toBeInTheDocument();
    expect(within(breakdown).getByText('Destruction')).toBeInTheDocument();
    expect(within(breakdown).getByText('Accuracy')).toBeInTheDocument();
    expect(within(breakdown).getByText(/Next: A Rank:/i)).toBeInTheDocument();

    rerender(
      <GameHud
        hud={{
          ...BASE_HUD,
          phase: 'victory',
          levelId: 1,
          score: 21000,
          starsEarned: 3,
          rank: 'S',
          blocksTotal: 10,
          blocksDestroyed: 9,
          accuracyPct: 95,
          bonusObjective: {
            label: 'Finish with 1+ bird left',
            achieved: true,
            reward: 2500,
          },
        }}
        isFullscreen={false}
        onRestart={vi.fn()}
        onOpenLevels={vi.fn()}
        onNextLevel={vi.fn()}
        onTriggerAbility={vi.fn()}
        onToggleMute={vi.fn()}
        onToggleFullscreen={vi.fn()}
        reducedMotion
      />,
    );

    const sBreakdown = screen.getByLabelText('Rank breakdown');
    expect(within(sBreakdown).getByText('Why S Rank')).toBeInTheDocument();
    expect(within(sBreakdown).queryByText(/Next:/i)).not.toBeInTheDocument();
  });
});
