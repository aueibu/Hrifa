import { act, fireEvent, render, screen, within } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { libraryRing, parseInterval, type Note } from '../../../lib/harmonic-field';
import type { Lab } from '../state/context';
import { LabProvider } from '../state/LabProvider';
import type { Action } from '../state/labState';
import { compareNotes } from '../state/libraryPreview';
import { makeLabState } from '../testUtils';
import {
  FLAG_W,
  LIBRARY_RING_R,
  LibraryRingPanel,
  POLE_HEAD_R,
  POLE_MAX,
  READOUT_COLUMNS,
  RING_EMPTY_TEXT,
  poleLength,
} from './LibraryRing';
import { RING_DOT_R, RING_SOUND_R, markScaleFor } from './ringMarks';
import { useLab } from './ui';

/** The library ring's marks scale: its radius over the main ring's. */
const K = markScaleFor(LIBRARY_RING_R);

let lab: Lab;
function Probe() {
  lab = useLab();
  return null;
}
const send = (...actions: Action[]) =>
  act(() => {
    for (const a of actions) {
      lab.dispatch(a);
    }
  });

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  window.localStorage.clear();
});

/**
 * The panel drawn on its own, inside a lab: the 5-limit major scale as the field (`FIELD7`, 1/1 first: the lab adds the unison
 * itself), a chord from a given root against the whole field or a subset (field indices of FIELD7).
 */
const FIELD7 = ['1/1', '9/8', '5/4', '4/3', '3/2', '5/3', '15/8'];
function Harness({ text, root, cmp }: { text: string; root: string; cmp: 'field' | 'subset' }) {
  const l = useLab();
  const ring = libraryRing(
    text,
    parseInterval(root) as Note,
    l.base.rep,
    compareNotes(l.base, cmp)
  );
  return (
    <LibraryRingPanel
      ring={ring}
      title="a chord"
      rootText={root}
      cmp={cmp}
      onCmp={() => undefined}
    />
  );
}
function drawn(opts: {
  text?: string;
  root?: string;
  cmp?: 'field' | 'subset';
  subset?: number[];
  field?: string[];
}) {
  const fieldText = opts.field ?? FIELD7.slice(1);
  const initial = makeLabState({
    actions: [
      { type: 'gen/custom', custom: fieldText.join('\n'), rep: '2/1' },
      { type: 'ui', patch: { tol: 0 } },
      ...(opts.subset
        ? [
            { type: 'sel/none' } as Action,
            ...opts.subset.map((i): Action => ({ type: 'sel/toggle', i })),
          ]
        : [{ type: 'sel/all' } as Action]),
    ],
  });
  const view = render(
    <LabProvider initial={initial}>
      <Harness text={opts.text ?? '4:5:6:7'} root={opts.root ?? '1/1'} cmp={opts.cmp ?? 'field'} />
      <Probe />
    </LabProvider>
  );
  return { view, root: screen.getByTestId('library-ring-panel') };
}
const textOf = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
const attr = (el: Element, name: string) => el.getAttribute(name);
/** The main ring's field dots of the panel, in field order. */
const fieldDots = (root: HTMLElement) => [
  ...root.querySelectorAll<SVGElement>('[data-kind="field"]'),
];
/** The field dots that carry the main ring's blue chord ring: the chord's exact notes. */
const exactDots = (root: HTMLElement) => [
  ...root.querySelectorAll<SVGElement>('[data-kind="field"][data-chord="true"]'),
];
const isSolid = (d: Element) => (attr(d, 'class') ?? '').includes('dotOn');
const isHollow = (d: Element) => (attr(d, 'class') ?? '').includes('dotOff');
function tableRows(root: HTMLElement): string[] {
  const table = within(root).getByRole('table', { name: 'Chord readout' });
  return [...table.querySelectorAll('tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td[data-col]')].map(textOf).join(' | ')
  );
}
const headers = (root: HTMLElement) =>
  [...within(root).getByRole('table', { name: 'Chord readout' }).querySelectorAll('th')].map(
    textOf
  );

describe('the ring drawing (the main ring component at a larger radius)', () => {
  it('draws the empty panel and the Field | Subset switch with no chord', () => {
    const onCmp = vi.fn();
    render(
      <LabProvider initial={makeLabState()}>
        <LibraryRingPanel ring={null} title={null} rootText={null} cmp="field" onCmp={onCmp} />
      </LabProvider>
    );
    expect(screen.getByTestId('ring-empty')).toHaveTextContent(RING_EMPTY_TEXT);
    expect(screen.getByRole('radio', { name: 'Field' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Subset' }));
    expect(onCmp).toHaveBeenCalledWith('subset');
  });

  it('draws scaled marks, flags, trimmed polygons, solid/hollow dots, inside labels, pointer guard, and readout columns', () => {
    expect(RING_DOT_R).toBe(5.5);
    expect(RING_SOUND_R).toBe(8);
    expect(K).toBeCloseTo(181 / 104, 10);
    const { view, root } = drawn({});

    // marks scale with the ring: field dots r 5.5 x k; not exact note is a flag, no dot and no dashed circle
    for (const f of fieldDots(root)) {
      expect(attr(f, 'r')).toBe(String(RING_DOT_R * K));
    }
    expect(root.querySelectorAll('[data-testid="ring-dot"]')).toHaveLength(0);
    expect(root.querySelector('circle[class*="selRing"]')).toBeNull();
    expect(exactDots(root)).toHaveLength(3);
    const part = (id: string) => [...root.querySelectorAll<SVGElement>(`[data-testid="${id}"]`)];
    for (const id of ['ring-flag', 'ring-flag-pole', 'ring-flag-corner', 'ring-flag-head']) {
      expect(part(id).map((p) => attr(p, 'data-direction'))).toEqual(['above']);
    }
    expect(attr(part('ring-flag-corner')[0], 'r')).toBe(String(FLAG_W / 2));
    expect(attr(part('ring-flag-head')[0], 'r')).toBe(String(POLE_HEAD_R));
    const svg = root.querySelector('svg[role="group"]')!;
    const ringCircle = svg.querySelector('circle')!;
    const cx = Number(attr(ringCircle, 'cx'));
    const cy = Number(attr(ringCircle, 'cy'));
    const head = part('ring-flag-head')[0];
    expect(Math.hypot(Number(attr(head, 'cx')) - cx, Number(attr(head, 'cy')) - cy)).toBeCloseTo(
      LIBRARY_RING_R + poleLength(84.5),
      1
    );
    expect(poleLength(84.5)).toBe(POLE_MAX);

    // only radii scale: ring svg has no --ring-k inline style
    expect(attr(svg, 'style') ?? '').not.toContain('--ring-k');

    // polygon outlines stop at the dot edges (trimmed edges), main ring polygons are whole
    expect(svg.querySelector('[data-testid="subset-polygon"]')).not.toBeNull();
    expect(svg.querySelector('path[data-edges="subset"]')).not.toBeNull();
    const chordEdges = svg.querySelector('path[data-edges="chord"]')!;
    expect((attr(chordEdges, 'd') ?? '').match(/M/g)).toHaveLength(4);

    // Field mode: every field note is solid
    expect(fieldDots(root).map(isSolid)).toEqual(Array(7).fill(true));

    // inside labels name only the not exact dots, by pitch ratio; the field labels are the main ring labels
    const inside = [...root.querySelectorAll('[data-testid="ring-dot-label"]')];
    expect(inside.map(textOf)).toEqual(['7/4']);
    expect(fieldDots(root).every((d) => d.parentElement!.querySelector('text') !== null)).toBe(
      true
    );

    // the blue chord polygon goes through the exact pitches (7/4 has a corner although it is no field note)
    const polygons = svg.querySelectorAll('polygon');
    const pts = (polygons[1].getAttribute('points') ?? '')
      .split(' ')
      .map((p) => p.split(',').map(Number));
    const cents = pts.map(
      ([x, y]) =>
        (((((Math.atan2(y - cy, x - cx) + Math.PI / 2) / (2 * Math.PI)) % 1) + 1) % 1) * 1200
    );
    expect(cents).toHaveLength(4);
    [0, 386.3, 702, 968.8].forEach((c, i) => {
      const d = Math.abs(cents[i] - c);
      expect(Math.min(d, 1200 - d)).toBeLessThan(0.1);
    });
    expect(Math.hypot(pts[0][0] - cx, pts[0][1] - cy)).toBeCloseTo(LIBRARY_RING_R, 5);

    // a pointer on a dot sets nothing in the lab and a click on it does nothing
    const d = fieldDots(root)[5];
    const before = [...lab.selected];
    expect(root.querySelector('circle[class*="selRing"]')).toBeNull();
    fireEvent.mouseEnter(d);
    fireEvent.focus(d);
    expect(root.querySelectorAll('circle[class*="selRing"]')).toHaveLength(1);
    expect(lab.hover).toBeNull();
    fireEvent.click(d);
    fireEvent.keyDown(d, { key: 'Enter' });
    expect([...lab.selected]).toEqual(before);
    expect(lab.hover).toBeNull();
    expect(d.hasAttribute('aria-pressed')).toBe(false);
    fireEvent.mouseLeave(d);
    fireEvent.blur(d);

    // save 1/1 table columns for comparison with 5/4
    const headA = headers(root);
    const cellsA = [...root.querySelectorAll('tbody tr')].map((r) => r.children.length);
    expect(headA).toEqual(['Mark', ...READOUT_COLUMNS]);
    expect(cellsA.every((n) => n === 5)).toBe(true);

    // subset = 1/1 and 3/2 (indices 0 and 4): Field switch leaves all solid; Subset makes outside notes hollow
    send({ type: 'sel/none' }, { type: 'sel/toggle', i: 0 }, { type: 'sel/toggle', i: 4 });
    expect(fieldDots(root).filter(isSolid)).toHaveLength(7);
    expect(fieldDots(root).filter(isHollow)).toHaveLength(0);

    view.rerender(
      <LabProvider initial={makeLabState()}>
        <Harness text="4:5:6:7" root="1/1" cmp="subset" />
        <Probe />
      </LabProvider>
    );
    const hollow = [false, true, true, true, false, true, true];
    expect(fieldDots(root).map(isHollow)).toEqual(hollow);
    expect(
      [...root.querySelectorAll('svg[role="group"] text[data-on]')]
        .slice(0, 7)
        .map((f) => attr(f, 'data-on'))
    ).toEqual(hollow.map((h) => String(!h)));
    expect(fieldDots(root).filter(isSolid)).toHaveLength(2);
    expect(fieldDots(root).filter(isHollow)).toHaveLength(5);

    // merged octave dot: exact has no inside label; non-exact vs 3/2 alone is labeled 1, 2
    send({ type: 'sel/all' });
    view.rerender(
      <LabProvider initial={makeLabState()}>
        <Harness text="1:2:3" root="1/1" cmp="field" />
        <Probe />
      </LabProvider>
    );
    expect(root.querySelectorAll('[data-testid="ring-dot-label"]')).toHaveLength(0);

    send({ type: 'sel/none' }, { type: 'sel/toggle', i: 4 });
    view.rerender(
      <LabProvider initial={makeLabState()}>
        <Harness text="1:2:3" root="1/1" cmp="subset" />
        <Probe />
      </LabProvider>
    );
    expect([...root.querySelectorAll('[data-testid="ring-dot-label"]')].map(textOf)).toEqual([
      '1, 2',
    ]);

    // table has the same columns for a root of 5/4
    send({ type: 'sel/all' });
    view.rerender(
      <LabProvider initial={makeLabState()}>
        <Harness text="4:5:6:7" root="5/4" cmp="field" />
        <Probe />
      </LabProvider>
    );
    expect(headers(root)).toEqual(headA);
    expect([...root.querySelectorAll('tbody tr')].map((r) => r.children.length)).toEqual(cellsA);
    expect(tableRows(root)).toEqual([
      '1 | 5/4 | 5/4 | exact',
      '5/4 | 25/16 | 3/2 | +70.7 c',
      '3/2 | 15/8 | 15/8 | exact',
      '7/4 | 35/32 | 9/8 | −48.8 c',
    ]);
  });

  it('the ring is the main ring component: it has the main ring polygon, the field labels, and a leader line for a crowded label', () => {
    const { root } = drawn({ field: Array.from({ length: 24 }, (_, i) => `${(i + 1) * 20}c`) });
    expect(root.querySelector('[data-testid="subset-polygon"]')).not.toBeNull();
    // 24 notes 20 c apart: the labels cannot all sit at their own spot, the main ring's lanes and leader lines apply
    expect(root.querySelectorAll('[data-testid="label-leader"]').length).toBeGreaterThan(0);
  });
});
