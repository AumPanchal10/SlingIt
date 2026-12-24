import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TutorialCoach } from './TutorialCoach';

describe('TutorialCoach', () => {
  it('displays mouse vs touch instructions, step count, completion state, and skip action', async () => {
    const user = userEvent.setup();
    const onSkip = vi.fn();

    const { rerender } = render(<TutorialCoach step="aim" isTouch={false} onSkip={onSkip} />);
    expect(screen.getByText(/step 1\/3/i)).toBeInTheDocument();
    expect(screen.getByText(/drag backward from the slingshot/i)).toBeInTheDocument();

    rerender(<TutorialCoach step="ability" isTouch={true} onSkip={onSkip} />);
    expect(screen.getByText(/step 3\/3/i)).toBeInTheDocument();
    expect(screen.getByText(/tap anywhere on screen while flying/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /skip tutorial/i }));
    expect(onSkip).toHaveBeenCalledTimes(1);

    rerender(<TutorialCoach step="done" onSkip={onSkip} />);
    expect(screen.getByText(/you’re ready!/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /skip tutorial/i })).not.toBeInTheDocument();
  });
});
