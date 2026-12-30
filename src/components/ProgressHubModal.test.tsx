import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ACHIEVEMENTS } from '../game/achievements';
import { createEmptySaveData } from '../game/persistence';
import { BIRD_TYPES } from '../game/types';
import { ProgressHubModal } from './ProgressHubModal';

describe('ProgressHubModal', () => {
  it('switches between Mastery, Achievements (dynamic count), and Rewards tabs and equips unlocked trails', () => {
    const save = createEmptySaveData();
    save.mastery.red = {
      launches: 6,
      abilitiesUsed: 2,
      blocksDestroyed: 5,
      pigsEliminated: 2,
      bestScoreContribution: 8500,
    };
    save.achievements.first_launch = { unlockedAt: 100 };
    save.unlockedCosmetics = ['classic', 'meadow_gold'];

    const onSelectCosmetic = vi.fn();
    const onClose = vi.fn();

    render(
      <ProgressHubModal
        saveData={save}
        onSelectCosmetic={onSelectCosmetic}
        onClose={onClose}
      />,
    );

    // Dynamic counts
    expect(screen.getByRole('tab', { name: new RegExp(`Mastery \\(${BIRD_TYPES.length}\\)`) })).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: new RegExp(`Achievements \\(1/${ACHIEVEMENTS.length}\\)`) }),
    ).toBeInTheDocument();

    // Bird mastery stats visible
    expect(screen.getByText('Crimson')).toBeInTheDocument();
    expect(screen.getByText('8,500')).toBeInTheDocument();

    // Switch to Achievements tab
    fireEvent.click(screen.getByRole('tab', { name: /Achievements/i }));
    expect(screen.getByText('First Launch')).toBeInTheDocument();
    expect(screen.getByText('Unlocked')).toBeInTheDocument();

    // Switch to Rewards tab and equip unlocked cosmetic
    fireEvent.click(screen.getByRole('tab', { name: /Rewards/i }));
    const equipButtons = screen.getAllByRole('button', { name: /Equip Trail/i });
    expect(equipButtons).toHaveLength(1);
    fireEvent.click(equipButtons[0]);
    expect(onSelectCosmetic).toHaveBeenCalledWith('meadow_gold');

    // Escape closes modal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('restores focus to opener button when closed', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Progress';
    document.body.appendChild(opener);
    opener.focus();

    const save = createEmptySaveData();
    const { unmount } = render(
      <ProgressHubModal
        saveData={save}
        onSelectCosmetic={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(document.activeElement).not.toBe(opener);

    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
