import { fireEvent, render } from '@test-utils';
import { describe, expect, it, vi } from 'vitest';
import { PitchRing, RING_R, boxesOverlap, type Box, type PitchRingNote } from './index';

const JI_NOTES: PitchRingNote[] = [
  { cents: 0, label: '1/1' },
  { cents: 203.91, label: '9/8' },
  { cents: 386.31, label: '5/4' },
  { cents: 498.04, label: '4/3' },
  { cents: 701.96, label: '3/2' },
  { cents: 884.36, label: '5/3' },
  { cents: 1088.27, label: '15/8' },
];

const EDO_NOTES: PitchRingNote[] = [
  { cents: 0, label: 'C' },
  { cents: 200, label: 'D' },
  { cents: 400, label: 'E' },
  { cents: 500, label: 'F' },
  { cents: 700, label: 'G' },
  { cents: 900, label: 'A' },
  { cents: 1100, label: 'B' },
];

describe('PitchRing', () => {
  it('renders JI ratios and 12-EDO notes with labels and dots', () => {
    const ji = render(<PitchRing notes={JI_NOTES} selected={new Set([0, 2, 4])} />);
    const jiSvg = ji.container.querySelector('svg[role="group"]')!;
    for (const n of JI_NOTES) {
      expect(jiSvg.textContent).toContain(n.label);
    }
    const jiDots = jiSvg.querySelectorAll('circle[role="button"]');
    expect(jiDots).toHaveLength(JI_NOTES.length);
    expect(jiDots[0].getAttribute('aria-pressed')).toBe('true');
    expect(jiDots[1].getAttribute('aria-pressed')).toBe('false');
    ji.unmount();

    const edo = render(<PitchRing notes={EDO_NOTES} solidAll />);
    const edoSvg = edo.container.querySelector('svg[role="group"]')!;
    for (const n of EDO_NOTES) {
      expect(edoSvg.textContent).toContain(n.label);
    }
    const labels = [...edoSvg.querySelectorAll('text[data-on]')];
    expect(labels.every((el) => el.getAttribute('data-on') === 'true')).toBe(true);
  });

  it('draws subset polygon and trimmed chord polygon', () => {
    const { container } = render(
      <PitchRing
        notes={JI_NOTES}
        selected={new Set([0, 2, 4])}
        chord={new Set([0, 2, 4])}
        chordCents={[0, 386.31, 701.96, 1000]}
        trimPolygons
      />
    );
    const svg = container.querySelector('svg[role="group"]')!;
    const subsetPoly = svg.querySelector('[data-testid="subset-polygon"]');
    expect(subsetPoly).not.toBeNull();
    expect(svg.querySelector('path[data-edges="subset"]')).not.toBeNull();
    const chordEdges = svg.querySelector('path[data-edges="chord"]');
    expect(chordEdges).not.toBeNull();
    expect((chordEdges!.getAttribute('d') ?? '').match(/M/g)).toHaveLength(4);
  });

  it('hides subset or chord polygon when showSubsetPolygon / showChordPolygon are false', () => {
    const { container } = render(
      <PitchRing
        notes={JI_NOTES}
        selected={new Set([0, 2, 4])}
        chord={new Set([0, 2, 4])}
        showSubsetPolygon={false}
        showChordPolygon={false}
      />
    );
    const svg = container.querySelector('svg[role="group"]')!;
    expect(svg.querySelector('[data-testid="subset-polygon"]')).toBeNull();
    expect(svg.querySelectorAll('polygon')).toHaveLength(0);
  });

  it('renders mode-root chevron and marks root group', () => {
    const { container } = render(
      <PitchRing notes={JI_NOTES} selected={new Set([0, 2, 4])} modeRoot={2} />
    );
    const svg = container.querySelector('svg[role="group"]')!;
    const chevrons = svg.querySelectorAll('[data-testid="mode-root"]');
    expect(chevrons).toHaveLength(1);
    expect(chevrons[0].getAttribute('d')).toBe('M-6 -5.5L0 0L-6 5.5');
    const rootGroups = svg.querySelectorAll('g[data-root="true"]');
    expect(rootGroups).toHaveLength(1);
    expect(rootGroups[0].querySelector('[data-testid="mode-root"]')).not.toBeNull();
  });

  it('renders ghosts and afterOverlayGhosts in the expected order relative to overlay', () => {
    const { container } = render(
      <PitchRing
        notes={JI_NOTES}
        ghosts={[{ key: 'g1', turn: 0.25, tone: 'above', ariaLabel: 'Ghost 300c', title: '300c' }]}
        afterOverlayGhosts={[
          { key: 'p1', turn: 0.5, tone: 'below', testId: 'ring-product-ghost', ariaLabel: '600c' },
        ]}
        overlay={({ C, R }) => <circle data-testid="custom-mark" cx={C} cy={C - R} r={3} />}
      />
    );
    const svg = container.querySelector('svg[role="group"]')!;
    const overlayEl = svg.querySelector('[data-testid="ring-overlay"]')!;
    const ghostEl = svg.querySelector('[data-testid="ring-ghost"]')!;
    const productEl = svg.querySelector('[data-testid="ring-product-ghost"]')!;
    expect(overlayEl.querySelector('[data-testid="custom-mark"]')).not.toBeNull();
    expect(ghostEl.getAttribute('data-tone')).toBe('above');
    expect(ghostEl.querySelector('title')?.textContent).toBe('300c');
    expect(productEl.getAttribute('data-tone')).toBe('below');
    // When overlay is present, ghosts render after overlay
    const follow = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(overlayEl.compareDocumentPosition(ghostEl) & follow).toBeTruthy();
    expect(ghostEl.compareDocumentPosition(productEl) & follow).toBeTruthy();
  });

  it('forwards dotProps and passes geometry to overlay', () => {
    const onDotClick = vi.fn();
    let seenR = 0;
    let seenTurn = 0;
    let seenDots = 0;
    let seenLabels = 0;
    const { container } = render(
      <PitchRing
        notes={EDO_NOTES}
        radius={120}
        dotProps={(i) => ({
          'data-note-index': i,
          onClick: () => onDotClick(i),
        })}
        overlay={({ R, turn, dots, labels, k }) => {
          seenR = R;
          seenTurn = turn;
          seenDots = dots.length;
          seenLabels = labels.length;
          expect(k).toBeCloseTo(120 / RING_R, 10);
          return <g data-testid="ov" />;
        }}
      />
    );
    expect(seenR).toBe(120);
    expect(seenTurn).toBe(1200);
    expect(seenDots).toBe(EDO_NOTES.length);
    expect(seenLabels).toBe(EDO_NOTES.length);

    const dot3 = container.querySelector('[data-note-index="3"]')!;
    fireEvent.click(dot3);
    expect(onDotClick).toHaveBeenCalledWith(3);
  });

  it('computes clock-wise cents from 12 oclock on onRingClick (1200c and 1902c tritave)', () => {
    const clicks: number[] = [];
    const { container, rerender } = render(
      <PitchRing notes={EDO_NOTES} onRingClick={(c) => clicks.push(c)} />
    );
    const svg = container.querySelector('svg[role="group"]') as SVGSVGElement;
    const hit = container.querySelector('[data-testid="ring-hit"]')!;
    expect(hit.getAttribute('stroke-width')).toBe('18');

    const [vx, vy, vw, vh] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    // Map viewBox 1:1 to a square client rect [0, vw] x [0, vh]
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: vw,
      height: vh,
      right: vw,
      bottom: vh,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const cx = vx + vw / 2;
    const cy = vy + vh / 2;
    // clientX = svgX - vx, clientY = svgY - vy
    fireEvent.click(hit, { clientX: cx - vx, clientY: cy - 80 - vy }); // 12 o'clock
    fireEvent.click(hit, { clientX: cx + 80 - vx, clientY: cy - vy }); // 3 o'clock
    fireEvent.click(hit, { clientX: cx - vx, clientY: cy + 80 - vy }); // 6 o'clock
    fireEvent.click(hit, { clientX: cx - 80 - vx, clientY: cy - vy }); // 9 o'clock

    expect(clicks).toHaveLength(4);
    expect(clicks[0]).toBeCloseTo(0, 6);
    expect(clicks[1]).toBeCloseTo(300, 6);
    expect(clicks[2]).toBeCloseTo(600, 6);
    expect(clicks[3]).toBeCloseTo(900, 6);

    // Custom period: 1902c tritave
    clicks.length = 0;
    rerender(
      <PitchRing
        notes={[
          { cents: 0, label: '1/1' },
          { cents: 702, label: '3/2' },
        ]}
        periodCents={1902}
        onRingClick={(c) => clicks.push(c)}
      />
    );
    const [vx2, vy2, vw2, vh2] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: vw2,
      height: vh2,
      right: vw2,
      bottom: vh2,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const cx2 = vx2 + vw2 / 2;
    const cy2 = vy2 + vh2 / 2;
    fireEvent.click(hit, { clientX: cx2 - vx2, clientY: cy2 - 80 - vy2 });
    fireEvent.click(hit, { clientX: cx2 + 80 - vx2, clientY: cy2 - vy2 });
    fireEvent.click(hit, { clientX: cx2 - vx2, clientY: cy2 + 80 - vy2 });
    fireEvent.click(hit, { clientX: cx2 - 80 - vx2, clientY: cy2 - vy2 });

    expect(clicks[0]).toBeCloseTo(0, 6);
    expect(clicks[1]).toBeCloseTo(1902 / 4, 6);
    expect(clicks[2]).toBeCloseTo(1902 / 2, 6);
    expect(clicks[3]).toBeCloseTo((1902 * 3) / 4, 6);
  });

  it('uses svg.getScreenCTM when available for onRingClick', () => {
    const clicks: number[] = [];
    const { container } = render(
      <PitchRing notes={EDO_NOTES} onRingClick={(c) => clicks.push(c)} />
    );
    const svg = container.querySelector('svg[role="group"]') as SVGSVGElement;
    const hit = container.querySelector('[data-testid="ring-hit"]')!;
    const [vx, vy, vw] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    const cx = vx + vw / 2;
    const cy = vy + vw / 2;
    // Scale 2x and translate by (100, 50)
    svg.getScreenCTM = (() => ({
      a: 2,
      b: 0,
      c: 0,
      d: 2,
      e: 100,
      f: 50,
    })) as unknown as typeof svg.getScreenCTM;
    // 3 o'clock in SVG: (cx + 50, cy) -> screen: (2*(cx+50)+100, 2*cy+50)
    fireEvent.click(hit, { clientX: 2 * (cx + 50) + 100, clientY: 2 * cy + 50 });
    expect(clicks).toHaveLength(1);
    expect(clicks[0]).toBeCloseTo(300, 6);
  });

  it('places dense 41-EDO and tight JI cluster labels without overlaps', () => {
    const edo41: PitchRingNote[] = Array.from({ length: 41 }, (_, i) => ({
      cents: (i * 1200) / 41,
      label: `${i}\\41`,
    }));
    let placed41: readonly Box[] = [];
    render(
      <PitchRing
        notes={edo41}
        modeRoot={0}
        overlay={({ labels }) => {
          placed41 = labels;
          return null;
        }}
      />
    );
    expect(placed41).toHaveLength(41);
    for (let i = 0; i < placed41.length; i++) {
      for (let j = i + 1; j < placed41.length; j++) {
        expect(boxesOverlap(placed41[i], placed41[j])).toBe(false);
      }
    }

    const tightJi: PitchRingNote[] = [
      { cents: 0, label: '1/1' },
      { cents: 203.9, label: '9/8' },
      { cents: 386.3, label: '5/4' },
      { cents: 407.8, label: '81/64' },
      { cents: 427.4, label: '32/25' },
      { cents: 498.0, label: '4/3' },
      { cents: 701.96, label: '3/2' },
      { cents: 884.4, label: '5/3' },
      { cents: 1088.3, label: '15/8' },
    ];
    let placedJi: readonly Box[] = [];
    render(
      <PitchRing
        notes={tightJi}
        modeRoot={4}
        overlay={({ labels }) => {
          placedJi = labels;
          return null;
        }}
      />
    );
    expect(placedJi).toHaveLength(9);
    for (let i = 0; i < placedJi.length; i++) {
      for (let j = i + 1; j < placedJi.length; j++) {
        expect(boxesOverlap(placedJi[i], placedJi[j])).toBe(false);
      }
    }
  });
});
