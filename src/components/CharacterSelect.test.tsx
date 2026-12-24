import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BIRD_META } from '../game/types';
import { CharacterSelect } from './CharacterSelect';

describe('CharacterSelect component', () => {
  it('updates spotlight details and stat bars when selecting another bird', async () => {
    const user = userEvent.setup();

    render(<CharacterSelect levelId={1} onBack={vi.fn()} onLaunch={vi.fn()} />);

    // Level 1 starts with Red featured
    expect(screen.getByRole('heading', { level: 3, name: BIRD_META.red.name })).toBeInTheDocument();
    expect(screen.getByText(BIRD_META.red.abilityDescription)).toBeInTheDocument();

    // Switch spotlight to Bomb
    await user.click(screen.getByRole('button', { name: new RegExp(`^${BIRD_META.bomb.name}\\b`, 'i') }));

    expect(
      screen.getByRole('heading', { level: 3, name: BIRD_META.bomb.name }),
    ).toBeInTheDocument();
    expect(screen.getByText(BIRD_META.bomb.abilityDescription)).toBeInTheDocument();
    expect(screen.getByText(BIRD_META.bomb.bestAgainst)).toBeInTheDocument();
    expect(screen.getAllByText(`${BIRD_META.bomb.stats.blast}/5`).length).toBeGreaterThan(0);

    // Switch spotlight to Terence
    await user.click(screen.getByRole('button', { name: new RegExp(`^${BIRD_META.terence.name}\\b`, 'i') }));
    expect(
      screen.getByRole('heading', { level: 3, name: BIRD_META.terence.name }),
    ).toBeInTheDocument();
    expect(screen.getByText(BIRD_META.terence.abilityDescription)).toBeInTheDocument();
  });

  it('prevents duplicate birds by swapping already-placed birds and replacing with unused ones', async () => {
    const user = userEvent.setup();
    const onLaunch = vi.fn();

    render(<CharacterSelect levelId={1} onBack={vi.fn()} onLaunch={onLaunch} />);

    // Default Level 1 unique squad: ['red', 'chuck', 'blues']
    expect(screen.queryByRole('button', { name: /reset default/i })).not.toBeInTheDocument();

    // Crimson is already in active Slot #1 -> both roster and spotlight buttons disabled
    expect(screen.getByRole('button', { name: /^in slot #1$/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^crimson in slot #1$/i })).toBeDisabled();

    // Select unused Boulda and assign to Slot #1 -> ['terence', 'chuck', 'blues']
    await user.click(screen.getByRole('button', { name: new RegExp(`^${BIRD_META.terence.name}\\b`, 'i') }));
    await user.click(screen.getByRole('button', { name: /assign boulda to slot #1/i }));

    expect(screen.getByRole('button', { name: /select slot 1: boulda/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reset default/i })).toBeInTheDocument();

    // Active slot auto-advanced to #2 (Zip). Select Frost Trio (in #3) and swap -> ['terence', 'blues', 'chuck']
    await user.click(screen.getByRole('button', { name: new RegExp(`^${BIRD_META.blues.name}\\b`, 'i') }));
    await user.click(screen.getByRole('button', { name: /swap frost trio \(#3\) to #2/i }));

    await user.click(screen.getByRole('button', { name: /launch level/i }));
    expect(onLaunch).toHaveBeenCalledWith(1, ['terence', 'blues', 'chuck']);
    const launchedSquad = onLaunch.mock.calls[0][1] as string[];
    expect(new Set(launchedSquad).size).toBe(launchedSquad.length);
  });

  it('reorders launch slots left and right and resets back to default unique order', async () => {
    const user = userEvent.setup();
    const onLaunch = vi.fn();

    render(<CharacterSelect levelId={1} onBack={vi.fn()} onLaunch={onLaunch} />);

    // Default Level 1 order: ['red', 'chuck', 'blues']
    // Move slot #3 (Frost Trio) left twice -> ['blues', 'red', 'chuck']
    await user.click(screen.getByRole('button', { name: 'Move slot 3 left' }));
    await user.click(screen.getByRole('button', { name: 'Move slot 2 left' }));

    expect(screen.getByRole('button', { name: /select slot 1: frost trio/i })).toBeInTheDocument();

    // Move slot #1 right once -> ['red', 'blues', 'chuck']
    await user.click(screen.getByRole('button', { name: 'Move slot 1 right' }));
    expect(screen.getByRole('button', { name: /select slot 2: frost trio/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /launch level/i }));
    expect(onLaunch).toHaveBeenCalledWith(1, ['red', 'blues', 'chuck']);

    await user.click(screen.getByRole('button', { name: /reset default/i }));
    expect(screen.getByRole('button', { name: /select slot 3: frost trio/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reset default/i })).not.toBeInTheDocument();
  });

  it('calls onBack when pressing Back', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();

    render(<CharacterSelect levelId={1} onBack={onBack} onLaunch={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: /back/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
