import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BIRD_TYPES } from '../game/types';
import { BirdGuideModal } from './BirdGuideModal';

describe('BirdGuideModal', () => {
  it('shows ability explanations, trigger timing, category filtering, and Escape close', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<BirdGuideModal initialBird="chuck" onClose={onClose} />);

    expect(screen.getByRole('dialog', { name: /flock ability guide/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: `All (${BIRD_TYPES.length})` })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Zip' })).toBeInTheDocument();
    expect(screen.getByText(/when to trigger/i)).toBeInTheDocument();
    expect(screen.getByText(/lined up horizontally/i)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Glass' }));
    expect(screen.getByRole('heading', { name: 'Frost Trio' })).toBeInTheDocument();
    expect(screen.getByText(/fan out wide across glass roofs/i)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('traps Tab and Shift+Tab focus inside the dialog and restores focus to opener on close', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Open Guide';
    document.body.appendChild(opener);
    opener.focus();
    expect(opener).toHaveFocus();

    const { unmount } = render(<BirdGuideModal initialBird="red" onClose={vi.fn()} />);
    const compareBtn = screen.getByRole('button', { name: /compare/i });
    const closeBtn = screen.getByRole('button', { name: /close bird guide/i });
    const gotItBtn = screen.getByRole('button', { name: /got it/i });

    expect(closeBtn).toHaveFocus();

    // Shift+Tab from first focusable wraps to last focusable
    compareBtn.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(gotItBtn).toHaveFocus();

    // Tab from last focusable wraps back to first focusable
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(compareBtn).toHaveFocus();

    // Closing restores focus to the button that opened the modal
    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it('synchronizes the selected bird and resets an incompatible filter when initialBird changes while mounted', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<BirdGuideModal initialBird="chuck" onClose={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Zip' })).toBeInTheDocument();

    // Filter to Glass (does not include Bomb/Cinder)
    await user.click(screen.getByRole('tab', { name: 'Glass' }));
    expect(screen.getByRole('heading', { name: 'Frost Trio' })).toBeInTheDocument();

    // Updating initialBird while mounted selects Cinder and widens filter back to All
    rerender(<BirdGuideModal initialBird="bomb" onClose={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Cinder' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: `All (${BIRD_TYPES.length})` })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('supports side-by-side bird comparison, animated ability previews, and arrow-key tab navigation', async () => {
    const user = userEvent.setup();
    render(<BirdGuideModal initialBird="chuck" onClose={vi.fn()} />);

    expect(screen.getByRole('img', { name: /zip ability preview/i })).toBeInTheDocument();

    // Toggle compare mode and verify both birds render with stat lead indicators
    const compareBtn = screen.getByRole('button', { name: /compare/i });
    await user.click(compareBtn);
    expect(compareBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Side-by-Side Comparison')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /cinder ability preview/i })).toBeInTheDocument();
    expect(screen.getAllByText(/▲/).length).toBeGreaterThan(0);

    // Swap second bird via select dropdown
    const select = screen.getByLabelText('Compare second bird');
    await user.selectOptions(select, 'blues');
    expect(screen.getByRole('img', { name: /frost trio ability preview/i })).toBeInTheDocument();

    // Keyboard navigation on filter tablist
    const allTab = screen.getByRole('tab', { name: `All (${BIRD_TYPES.length})` });
    allTab.focus();
    fireEvent.keyDown(allTab, { key: 'ArrowRight' });
    const woodTab = screen.getByRole('tab', { name: 'Wood' });
    expect(woodTab).toHaveFocus();
    expect(woodTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(woodTab, { key: 'ArrowLeft' });
    expect(allTab).toHaveFocus();
    expect(allTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(allTab, { key: 'End' });
    const precisionTab = screen.getByRole('tab', { name: 'Precision' });
    expect(precisionTab).toHaveFocus();
    expect(precisionTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(precisionTab, { key: 'Home' });
    expect(allTab).toHaveFocus();
    expect(allTab).toHaveAttribute('aria-selected', 'true');
  });
});
