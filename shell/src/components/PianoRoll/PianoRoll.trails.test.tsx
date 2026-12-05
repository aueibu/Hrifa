import { render, screen } from '@test-utils';
import { describe, expect, it } from 'vitest';
import { defaultPianoRollView, type PianoRollTrail } from './model';
import { PianoRoll } from './PianoRoll';

const notes = [{ id: 'c4', start: 0, duration: 1, pitchMidicents: 6000, label: 'C4' }];
const gridLines = [
  { at: 0, kind: 'bar' as const, label: '1' },
  { at: 4, kind: 'bar' as const, label: '2' },
];
const noop = () => {};

describe('PianoRoll trails overlay', () => {
  it('renders no trails SVG when trails prop is omitted or empty', () => {
    const { rerender } = render(
      <PianoRoll
        notes={notes}
        duration={4}
        gridLines={gridLines}
        view={defaultPianoRollView}
        onViewChange={noop}
        showToolbar={false}
      />
    );
    expect(screen.queryByTestId('piano-roll-trails')).toBeNull();

    rerender(
      <PianoRoll
        notes={notes}
        duration={4}
        gridLines={gridLines}
        view={defaultPianoRollView}
        onViewChange={noop}
        showToolbar={false}
        trails={[]}
      />
    );
    expect(screen.queryByTestId('piano-roll-trails')).toBeNull();
  });

  it('renders curved path and endpoint dots for displaced trails and skips zero-distance trails', () => {
    const trails: PianoRollTrail[] = [
      { fromStart: 0, fromMidicents: 6000, toStart: 0.5, toMidicents: 6700 },
      { fromStart: 1, fromMidicents: 6400, toStart: 1, toMidicents: 6400 },
      { fromStart: 2, fromMidicents: 6200, toStart: 2.01, toMidicents: 6200 },
    ];

    render(
      <PianoRoll
        notes={notes}
        duration={4}
        gridLines={gridLines}
        view={defaultPianoRollView}
        onViewChange={noop}
        showToolbar={false}
        trails={trails}
      />
    );

    const svg = screen.getByTestId('piano-roll-trails');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    const paths = svg.querySelectorAll('path');
    const circles = svg.querySelectorAll('circle');
    expect(paths).toHaveLength(1);
    expect(paths[0].getAttribute('d')).toMatch(/^M .+ Q .+ .+$/);
    expect(circles).toHaveLength(2);
    expect(circles[0]).toHaveAttribute('r', '2.2');
    expect(circles[1]).toHaveAttribute('r', '2.8');
  });

  it('supports dashed trail style and straight (curvature 0) segments via trailOptions', () => {
    const trails: PianoRollTrail[] = [
      { fromStart: 0, fromMidicents: 6000, toStart: 0.5, toMidicents: 6700 },
    ];

    render(
      <PianoRoll
        notes={notes}
        duration={4}
        gridLines={gridLines}
        view={defaultPianoRollView}
        onViewChange={noop}
        showToolbar={false}
        trails={trails}
        trailOptions={{ style: 'dashed', curvature: 0 }}
      />
    );

    const svg = screen.getByTestId('piano-roll-trails');
    const path = svg.querySelector('path');
    expect(path).not.toBeNull();
    expect(path).toHaveAttribute('data-trail-style', 'dashed');
    expect(path?.getAttribute('d')).toMatch(/^M .+ L .+$/);
  });

  it('renders smooth chord sweep curves and attack ticks when trailSweeps are passed', () => {
    render(
      <PianoRoll
        notes={notes}
        duration={4}
        gridLines={gridLines}
        view={defaultPianoRollView}
        onViewChange={noop}
        showToolbar={false}
        trailSweeps={[
          {
            points: [
              { start: 0, midicents: 6000 },
              { start: 0.125, midicents: 6400 },
              { start: 0.25, midicents: 6700 },
            ],
          },
        ]}
      />
    );

    const svg = screen.getByTestId('piano-roll-trails');
    const sweep = svg.querySelector('[data-trail-sweep="true"]');
    expect(sweep).not.toBeNull();
    expect(sweep?.querySelectorAll('path')).toHaveLength(2);
    expect(sweep?.querySelectorAll('line')).toHaveLength(3);
  });
});
