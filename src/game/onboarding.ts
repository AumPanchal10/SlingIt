import type { BirdType } from './types';

export const TUTORIAL_STORAGE_KEY = 'featherfling2d_tutorial_v1';

export type TutorialStep = 'aim' | 'release' | 'ability' | 'done';

export interface TutorialStepContent {
  step: TutorialStep;
  index: number;
  total: number;
  title: string;
  body: string;
  touchBody: string;
}

export const TUTORIAL_STEPS: Record<TutorialStep, TutorialStepContent> = {
  aim: {
    step: 'aim',
    index: 1,
    total: 3,
    title: 'Pull back to aim',
    body: 'Drag backward from the slingshot to stretch the band and line up the arc.',
    touchBody: 'Touch and drag anywhere backward to stretch the band and aim your shot.',
  },
  release: {
    step: 'release',
    index: 2,
    total: 3,
    title: 'Release to launch',
    body: 'Watch the color-coded target reticle, then let go to fire your bird.',
    touchBody: 'Watch the target reticle turn bright over blocks or pigs, then lift your thumb.',
  },
  ability: {
    step: 'ability',
    index: 3,
    total: 3,
    title: 'Trigger ability mid-air',
    body: 'Click anywhere or press Space while flying to activate the bird’s special move.',
    touchBody: 'Tap anywhere on screen while flying to trigger the bird’s special move.',
  },
  done: {
    step: 'done',
    index: 3,
    total: 3,
    title: 'You’re ready!',
    body: 'Topple every pig to clear the stage and earn up to 3 stars.',
    touchBody: 'Topple every pig to clear the stage and earn up to 3 stars.',
  },
};

export interface BirdGuideTip {
  whenToTap: string;
  category: 'wood' | 'glass' | 'stone' | 'blast' | 'precision';
  categoryLabel: string;
}

export const BIRD_GUIDE_TIPS: Record<BirdType, BirdGuideTip> = {
  red: {
    whenToTap: 'Tap just before impact to jolt stacked beams and crack glass.',
    category: 'wood',
    categoryLabel: 'Balanced',
  },
  chuck: {
    whenToTap: 'Tap mid-arc when lined up horizontally with timber walls.',
    category: 'wood',
    categoryLabel: 'Wood',
  },
  bomb: {
    whenToTap: 'Tap right inside stone clusters or beside TNT crates for maximum blast.',
    category: 'blast',
    categoryLabel: 'Blast',
  },
  blues: {
    whenToTap: 'Tap shortly after launch to fan out wide across glass roofs.',
    category: 'glass',
    categoryLabel: 'Glass',
  },
  matilda: {
    whenToTap: 'Tap directly over a guarded roof to drop the egg shell straight down.',
    category: 'blast',
    categoryLabel: 'Blast',
  },
  terence: {
    whenToTap: 'Tap high above heavy stone towers for a crushing straight-down slam.',
    category: 'stone',
    categoryLabel: 'Stone',
  },
  hal: {
    whenToTap: 'Arc past shields, then tap to whip backward into exposed supports.',
    category: 'precision',
    categoryLabel: 'Precision',
  },
  bubbles: {
    whenToTap: 'Slide into a tight gap first, then tap to inflate and burst it apart.',
    category: 'wood',
    categoryLabel: 'Wood',
  },
  stella: {
    whenToTap: 'Tap near tall columns to lift blocks skyward and drop them on pigs.',
    category: 'precision',
    categoryLabel: 'Precision',
  },
  silver: {
    whenToTap: 'Tap past the apex to loop tightly and slam straight down onto spires.',
    category: 'stone',
    categoryLabel: 'Stone',
  },
};

export function hasCompletedTutorial(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(TUTORIAL_STORAGE_KEY) === 'done';
  } catch {
    return false;
  }
}

export function markTutorialCompleted(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TUTORIAL_STORAGE_KEY, 'done');
  } catch {
    // ignore storage quota errors
  }
}

export function resetTutorial(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TUTORIAL_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
