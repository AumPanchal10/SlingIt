import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SettingsModal } from './SettingsModal';
import { DEFAULT_SETTINGS } from '../game/settings';

describe('SettingsModal', () => {
  it('renders sound, graphics quality, and accessibility sections', () => {
    render(
      <SettingsModal
        settings={{ ...DEFAULT_SETTINGS }}
        onChange={vi.fn()}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: /settings/i })).toBeTruthy();
    expect(screen.getByText('Sound')).toBeTruthy();
    expect(screen.getByText('Graphics Quality')).toBeTruthy();
    expect(screen.getByText('Accessibility')).toBeTruthy();
  });

  it('updates mute, graphics quality, shake intensity, and accessibility toggles', () => {
    const onChange = vi.fn();
    render(
      <SettingsModal
        settings={{ ...DEFAULT_SETTINGS }}
        onChange={onChange}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /audio on/i }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ masterMuted: true }));

    fireEvent.click(screen.getByRole('button', { name: /music on/i }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ musicMuted: true }));

    const qualityGroup = screen.getByRole('radiogroup', { name: /graphics quality/i });
    fireEvent.click(within(qualityGroup).getByRole('radio', { name: 'Low' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ graphicsQuality: 'low' }));

    const shakeGroup = screen.getByRole('radiogroup', { name: /screen shake intensity/i });
    fireEvent.click(within(shakeGroup).getByRole('radio', { name: 'Low' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ shakeIntensity: 'low' }));

    fireEvent.click(screen.getByLabelText(/reduced motion/i));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ reducedMotion: true }));

    fireEvent.click(screen.getByLabelText(/high-contrast aim line/i));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ highContrastAim: true }));
  });

  it('calls onReset and onClose handlers including Escape key', () => {
    const onReset = vi.fn();
    const onClose = vi.fn();
    render(
      <SettingsModal
        settings={{ ...DEFAULT_SETTINGS }}
        onChange={vi.fn()}
        onReset={onReset}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /reset defaults/i }));
    expect(onReset).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('updates touch sensitivity, pinch calibration, haptics, and triggers tutorial replay', () => {
    const onChange = vi.fn();
    const onReplayTutorial = vi.fn();
    render(
      <SettingsModal
        settings={{ ...DEFAULT_SETTINGS }}
        onChange={onChange}
        onReset={vi.fn()}
        onClose={vi.fn()}
        onReplayTutorial={onReplayTutorial}
      />,
    );

    const touchGroup = screen.getByRole('radiogroup', { name: /touch drag sensitivity/i });
    fireEvent.click(within(touchGroup).getByRole('radio', { name: 'High' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ touchSensitivity: 'high' }));

    const pinchGroup = screen.getByRole('radiogroup', { name: /hand pinch sensitivity/i });
    fireEvent.click(within(pinchGroup).getByRole('radio', { name: 'Easy' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ pinchCalibration: 'easy' }));

    fireEvent.click(screen.getByLabelText(/haptic feedback/i));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ hapticsEnabled: false }));

    fireEvent.click(screen.getByRole('button', { name: /replay first-time tutorial/i }));
    expect(onReplayTutorial).toHaveBeenCalledTimes(1);
  });

  it('traps Tab focus inside the modal and restores focus to opener on close', () => {
    const opener = document.createElement('button');
    opener.textContent = 'Open Settings';
    document.body.appendChild(opener);
    opener.focus();
    expect(opener).toHaveFocus();

    const { unmount } = render(
      <SettingsModal
        settings={{ ...DEFAULT_SETTINGS }}
        onChange={vi.fn()}
        onReset={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const closeBtn = screen.getByRole('button', { name: /close settings/i });
    const doneBtn = screen.getByRole('button', { name: /^done$/i });
    expect(closeBtn).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(doneBtn).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(closeBtn).toHaveFocus();

    unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });
});
