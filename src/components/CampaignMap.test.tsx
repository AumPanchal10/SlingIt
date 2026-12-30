import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CampaignMap } from './CampaignMap';

describe('CampaignMap', () => {
  it('renders all 3 biome chapters, tracks completion, and enforces lock state', () => {
    const onSelectLevel = vi.fn();
    render(
      <CampaignMap
        progress={{
          1: { stars: 3, bestScore: 20000, completed: true, rank: 'S' },
        }}
        themeFilter="all"
        difficultyFilter="all"
        onSelectLevel={onSelectLevel}
      />,
    );

    expect(screen.getByText('Sunlit Meadow')).toBeInTheDocument();
    expect(screen.getByText('Redrock Canyon')).toBeInTheDocument();
    expect(screen.getByText('Frostspire Peaks')).toBeInTheDocument();
    expect(screen.getByText('1/4 Cleared')).toBeInTheDocument();

    const lv2Button = screen.getByRole('button', { name: /Sky Island Perch/i });
    expect(lv2Button).toBeEnabled();
    fireEvent.click(lv2Button);
    expect(onSelectLevel).toHaveBeenCalledWith(2);

    const lv3Button = screen.getByRole('button', { name: /Sunlit Glasshouse/i });
    expect(lv3Button).toBeDisabled();
  });

  it('filters chapters by biome and shows empty state when no levels match', () => {
    render(
      <CampaignMap
        progress={{}}
        themeFilter="alpine"
        difficultyFilter="easy"
        onSelectLevel={vi.fn()}
      />,
    );

    expect(screen.getByText(/No levels match/i)).toBeInTheDocument();
  });
});
