import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '../../../test-utils/render';
import { OnfinthesPage } from './OnfinthesPage';
import { onfinthesStore, resetSession } from './onfinthesStore';

const mockAudio = {
  setChamberDrone: vi.fn().mockResolvedValue(undefined),
  auditionCell: vi.fn().mockResolvedValue(undefined),
  auditionBridge: vi.fn().mockResolvedValue(undefined),
  playWalkSequence: vi.fn().mockResolvedValue(undefined),
  stopWalk: vi.fn(),
  stopAudition: vi.fn(),
  stopAll: vi.fn(),
  dispose: vi.fn(),
};

vi.mock('../../lib/audio/onfinthesAudio', () => ({
  createOnfinthesAudio: vi.fn(() => mockAudio),
}));

describe('OnfinthesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetSession();
  });

  it('renders the One Round 4:5:7 seed, 3x3 square, world 169, top suggestion, and keeps audio off on mount', () => {
    render(<OnfinthesPage />);

    expect(screen.getByRole('heading', { name: 'Onfinthes' })).toBeInTheDocument();
    expect(screen.getAllByText('4:5:7').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('220 Hz').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Audio off')).toBeInTheDocument();

    expect(mockAudio.setChamberDrone).not.toHaveBeenCalled();
    expect(mockAudio.auditionCell).not.toHaveBeenCalled();
    expect(mockAudio.auditionBridge).not.toHaveBeenCalled();
    expect(mockAudio.playWalkSequence).not.toHaveBeenCalled();

    const square = screen.getByTestId('number-square');
    for (const num of ['12', '21', '15', '19', '16', '13', '17', '11', '20']) {
      expect(within(square).getByText(num)).toBeInTheDocument();
    }

    expect(screen.getByText('Sum 48 · World 169')).toBeInTheDocument();
    expect(screen.getByText('169')).toBeInTheDocument();

    const suggestion = screen.getByTestId('top-light-suggestion');
    expect(within(suggestion).getByText('Target 19')).toBeInTheDocument();
    expect(within(suggestion).getByText('12:17:19 (Left column)')).toBeInTheDocument();

    const fan = screen.getByTestId('five-line-fan');
    expect(fan.querySelectorAll('[data-bridge-id]')).toHaveLength(5);
  });

  it('swaps the Top-Center Seat (0,1) when clicking a non-seat top-row chord cell', () => {
    render(<OnfinthesPage />);

    const square = screen.getByTestId('number-square');
    const seatBefore = square.querySelector('[data-coord="0,1"]');
    expect(seatBefore?.textContent).toContain('21');

    const topLeftBtn = screen.getByRole('button', { name: 'Set 12 as Top-Center Seat' });
    fireEvent.click(topLeftBtn);

    const seatAfter = square.querySelector('[data-coord="0,1"]');
    expect(seatAfter?.textContent).toContain('12');
    // Middle row / sum stays 48 while top row re-orients around seat 12
    expect(screen.getByText('Sum 48 · World 169')).toBeInTheDocument();
  });

  it('solos a Family lens, re-orders moves and top suggestion without hiding any bridge', () => {
    render(<OnfinthesPage />);

    const fan = screen.getByTestId('five-line-fan');
    const chordMoves = screen.getByTestId('chord-level-moves');
    const initialFanIds = Array.from(fan.querySelectorAll('[data-bridge-id]')).map((el) =>
      el.getAttribute('data-bridge-id')
    );
    const initialNonSqCount = chordMoves.children.length;
    expect(initialFanIds).toHaveLength(5);
    expect(initialFanIds[0]).toBe('sq-col-0');
    expect(initialNonSqCount).toBeGreaterThan(0);

    const lensBar = screen.getByTestId('family-lens-bar');
    fireEvent.click(within(lensBar).getByRole('button', { name: /Contested/ }));

    const banner = screen.getByTestId('active-lens-banner');
    expect(banner).toHaveTextContent('Lens: Contested');
    const soloFanIds = Array.from(fan.querySelectorAll('[data-bridge-id]')).map((el) =>
      el.getAttribute('data-bridge-id')
    );
    expect(soloFanIds).toHaveLength(5);
    expect(soloFanIds[0]).not.toBe('sq-col-0');
    expect(chordMoves.children).toHaveLength(initialNonSqCount);

    const suggestion = screen.getByTestId('top-light-suggestion');
    expect(within(suggestion).queryByText('12:17:19 (Left column)')).not.toBeInTheDocument();

    fireEvent.click(within(banner).getByRole('button', { name: 'Reset to Combined' }));
    expect(screen.queryByTestId('active-lens-banner')).not.toBeInTheDocument();
    expect(within(suggestion).getByText('12:17:19 (Left column)')).toBeInTheDocument();
  });

  it('walks 4:5:7 -> 12:17:19 -> 15:16:17 and appends all 3 steps to Walk Timeline', () => {
    render(<OnfinthesPage />);

    const fan = screen.getByTestId('five-line-fan');
    const leftColCard = fan.querySelector('[data-bridge-id="sq-col-0"]') as HTMLElement | null;
    expect(leftColCard).not.toBeNull();
    if (!leftColCard) {
      throw new Error('Expected sq-col-0 card in 5-line fan');
    }

    fireEvent.click(within(leftColCard).getByRole('button', { name: 'Walk' }));

    expect(screen.getAllByText('12:17:19').length).toBeGreaterThanOrEqual(1);
    const timeline = screen.getByTestId('spectral-timeline-dock');
    expect(within(timeline).getByText(/2 steps · Active: 12:17:19/)).toBeInTheDocument();

    const suggestion = screen.getByTestId('top-light-suggestion');
    expect(within(suggestion).getByText('15:16:17 (Anti-diagonal)')).toBeInTheDocument();

    const antiDiagCard = fan.querySelector('[data-bridge-id="sq-diag-anti"]') as HTMLElement | null;
    expect(antiDiagCard).not.toBeNull();
    if (!antiDiagCard) {
      throw new Error('Expected sq-diag-anti card in 5-line fan');
    }
    fireEvent.click(within(antiDiagCard).getByRole('button', { name: 'Walk' }));

    expect(screen.getAllByText('15:17:16').length).toBeGreaterThanOrEqual(1);
    expect(within(timeline).getByText(/3 steps · Active: 15:17:16/)).toBeInTheDocument();
    expect(onfinthesStore.get().walkSteps).toHaveLength(3);
  });

  it('resets droneOn to false on unmount', () => {
    const view = render(<OnfinthesPage />);
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Drone' }));
    expect(onfinthesStore.get().chamber.droneOn).toBe(true);

    view.unmount();
    expect(onfinthesStore.get().chamber.droneOn).toBe(false);
    expect(mockAudio.dispose).toHaveBeenCalledTimes(1);
  });

  it('switches Harmonic / Klangfarben / Rhythmic tabs with all 5 square lines visible', () => {
    render(<OnfinthesPage />);

    const fan = screen.getByTestId('five-line-fan');
    expect(fan.querySelectorAll('[data-bridge-id]')).toHaveLength(5);

    fireEvent.click(screen.getByRole('radio', { name: 'Klangfarben' }));
    expect(fan.querySelectorAll('[data-bridge-id]')).toHaveLength(5);
    expect(screen.getByText(/held-voice timbre swaps/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Rhythmic' }));
    expect(fan.querySelectorAll('[data-bridge-id]')).toHaveLength(5);
    expect(screen.getByText(/proportional bars & Schillinger/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Harmonic' }));
    expect(fan.querySelectorAll('[data-bridge-id]')).toHaveLength(5);
  });

  it('renders inline SVG X/Y transition plot and toggles Spectral Timeline layers and Hide/Show', () => {
    render(<OnfinthesPage />);

    const xyPlot = screen.getByTestId('xy-transition-plot');
    expect(xyPlot.querySelector('svg')).not.toBeNull();
    expect(within(xyPlot).getByText('Current Chord (X · Cents)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Hz + Partials' }));
    expect(within(xyPlot).getByText('Current Chord (X · Hz)')).toBeInTheDocument();

    const timeline = screen.getByTestId('spectral-timeline-dock');
    expect(timeline.querySelector('svg')).not.toBeNull();

    const voicesToggle = within(timeline).getByRole('button', { name: 'Voices' });
    expect(voicesToggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(voicesToggle);
    expect(voicesToggle).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(within(timeline).getByRole('button', { name: 'Hide' }));
    expect(timeline.querySelector('svg')).toBeNull();
    expect(within(timeline).getByRole('button', { name: 'Show' })).toBeInTheDocument();

    fireEvent.click(within(timeline).getByRole('button', { name: 'Show' }));
    expect(timeline.querySelector('svg')).not.toBeNull();
  });
});
