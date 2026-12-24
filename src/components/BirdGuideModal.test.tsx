import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BirdGuideModal } from './BirdGuideModal';

describe('BirdGuideModal', () => {
  it('shows ability explanations, trigger timing, category filtering, and Escape close', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<BirdGuideModal initialBird="chuck" onClose={onClose} />);

    expect(screen.getByRole('dialog', { name: /flock ability guide/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Zip' })).toBeInTheDocument();
    expect(screen.getByText(/when to trigger/i)).toBeInTheDocument();
    expect(screen.getByText(/lined up horizontally/i)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Glass' }));
    expect(screen.getByRole('heading', { name: 'Frost Trio' })).toBeInTheDocument();
    expect(screen.getByText(/fan out wide across glass roofs/i)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
