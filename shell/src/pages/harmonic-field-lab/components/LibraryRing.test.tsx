/**
 * M7c-b: the ring panel of the chord library dialog and M7d roots table. The numbers are the rows of
 * old/SCENARIOS.M7c.md and old/SCENARIOS.M7d.md (field = the 5-limit major scale, tolerance 0, unless noted).
 */
import { act, fireEvent, render, screen, within } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lab } from '../state/context';
import { LabProvider } from '../state/LabProvider';
import type { Action } from '../state/labState';
import { makeLabState } from '../testUtils';
import { ChordsPanel } from './ChordsPanel';
import { MIN_FLAG_DEG } from './LibraryRing';
import { useLab } from './ui';

vi.setConfig({ testTimeout: 30_000 });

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

/** The 5-limit major scale, all notes selected, tolerance 0. */
const major5 = (): Action[] => [
  { type: 'gen/custom', custom: '9/8\n5/4\n4/3\n3/2\n5/3\n15/8', rep: '2/1' },
  { type: 'sel/all' },
  { type: 'ui', patch: { tol: 0 } },
];

const textOf = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
const search = (dialog: HTMLElement, text: string) =>
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Search chords' }), {
    target: { value: text },
  });

async function open(setup: Action[] = major5()) {
  render(
    <LabProvider initial={makeLabState({ actions: setup })}>
      <ChordsPanel />
      <Probe />
    </LabProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Chord library' }));
  return screen.findByRole('dialog', { name: 'Chord library' });
}

/**
 * Searches, opens every shape found, and returns the row of exactly this chord text (plain DOM queries: role queries are slow with
 * 313 shapes). The list is one table: a shape with several entries has a heading row (opened here), a shape with one entry is
 * listed at the base level with no heading.
 */
function rowOf(dialog: HTMLElement, text: string, query = text): HTMLElement {
  search(dialog, query);
  for (const b of dialog.querySelectorAll('button[aria-expanded="false"]')) {
    fireEvent.click(b);
  }
  const row = [...dialog.querySelectorAll('tr[data-folds]')].find(
    (r) => textOf(r.querySelector('td')!) === text
  );
  if (!row) {
    throw new Error(`no row ${text}`);
  }
  return row as HTMLElement;
}

const panel = (dialog: HTMLElement) => within(dialog).getByTestId('library-ring-panel');
/** The table's body rows as `chord | pitch | nearest | error` (the swatch column holds no text). */
const readout = (dialog: HTMLElement) => {
  const table = within(panel(dialog)).getByRole('table', { name: 'Chord readout' });
  return [...table.querySelectorAll('tbody tr')].map((tr) =>
    [...tr.querySelectorAll('td[data-col]')].map(textOf).join(' | ')
  );
};
const dots = (dialog: HTMLElement) => [
  ...panel(dialog).querySelectorAll<SVGElement>('[data-testid="ring-dot"]'),
];
const flags = (dialog: HTMLElement) => [
  ...panel(dialog).querySelectorAll<SVGElement>('[data-testid="ring-flag"]'),
];
const exactDots = (root: HTMLElement) => [
  ...root.querySelectorAll<SVGElement>('[data-kind="field"][data-chord="true"]'),
];
const dirs = (dialog: HTMLElement) => [
  ...[...panel(dialog).querySelectorAll('[data-kind="field"][data-chord="true"]')].map(
    () => 'exact'
  ),
  ...flags(dialog).map((f) => f.getAttribute('data-direction')),
  ...dots(dialog).map((d) => d.getAttribute('data-direction')),
];
const rootRowsOf = (root: ParentNode) => [
  ...root.querySelectorAll<HTMLElement>('[data-testid="roots-row"]'),
];
const rootCells = (r: HTMLElement) => [...r.querySelectorAll('td')].map(textOf).join(' ');
const rootRowFor = (root: ParentNode, ratio: string) =>
  rootRowsOf(root).find((r) => textOf(r.querySelector('td')!) === ratio) as HTMLElement;
const deg = (f: SVGElement) => Number(f.getAttribute('data-degrees'));

describe('the ring panel in the dialog', () => {
  it('major5 dialog scenarios: empty state, heading preview, chords, stepper root, Field/Subset, folding, and Check', async () => {
    const dialog = await open();

    // row 11: nothing hovered or checked: the panel is there with the empty text
    expect(panel(dialog)).toBeInTheDocument();
    expect(within(dialog).getByTestId('ring-empty')).toHaveTextContent(
      'Hover or check a chord to see it here.'
    );
    expect(dots(dialog)).toHaveLength(0);
    expect(panel(dialog).querySelectorAll('[data-kind="field"]')).toHaveLength(7);

    // hovering a shape heading previews its first entry and leaves the shape closed
    const heading = within(dialog).getAllByRole('button', {
      name: /^4:5:6:7 Harmonic Dominant Seventh/,
    })[0];
    fireEvent.mouseEnter(heading.closest('tr') as HTMLElement);
    expect(within(dialog).getByTestId('ring-title-name')).toHaveTextContent(
      'Harmonic Dominant Seventh'
    );
    expect(within(dialog).getByTestId('ring-title-ratio')).toHaveTextContent('4:5:6:7');
    expect(dirs(dialog)).toEqual(['exact', 'exact', 'exact', 'above']);
    expect(heading).toHaveAttribute('aria-expanded', 'false');

    // row 4: 4:5:6:7 from 1/1 is not found: 7/4 is an orange dot with a flag back to 5/3
    fireEvent.mouseEnter(rowOf(dialog, '4:5:6:7'));
    expect(within(dialog).getByTestId('ring-root')).toHaveTextContent('from 1/1');
    expect(readout(dialog)).toEqual([
      '1 | 1/1 | 1/1 | exact',
      '5/4 | 5/4 | 5/4 | exact',
      '3/2 | 3/2 | 3/2 | exact',
      '7/4 | 7/4 | 5/3 | +84.5 c',
    ]);
    expect(dirs(dialog)).toEqual(['exact', 'exact', 'exact', 'above']);
    expect(flags(dialog)).toHaveLength(1);
    expect(flags(dialog)[0].getAttribute('data-direction')).toBe('above');
    expect(deg(flags(dialog)[0])).toBeCloseTo(25.34, 1);

    // row 5: the stepper root 5/4: 25/16 orange, 35/32 teal
    send({ type: 'sketch/set', patch: { rootDeg: 2 } });
    expect(within(dialog).getByTestId('ring-root')).toHaveTextContent('from 5/4');
    expect(readout(dialog)).toEqual([
      '1 | 5/4 | 5/4 | exact',
      '5/4 | 25/16 | 3/2 | +70.7 c',
      '3/2 | 15/8 | 15/8 | exact',
      '7/4 | 35/32 | 9/8 | −48.8 c',
    ]);
    expect(dirs(dialog)).toEqual(['exact', 'exact', 'above', 'below']);
    expect(flags(dialog).map((f) => f.getAttribute('data-direction'))).toEqual(['above', 'below']);
    send({ type: 'sketch/set', patch: { rootDeg: 0 } });

    // row 7: 13/8 is a teal dot with a flag to 5/3
    fireEvent.mouseEnter(rowOf(dialog, '8:10:13'));
    expect(readout(dialog)).toEqual([
      '1 | 1/1 | 1/1 | exact',
      '5/4 | 5/4 | 5/4 | exact',
      '13/8 | 13/8 | 5/3 | −43.8 c',
    ]);
    expect(dirs(dialog).filter((d) => d === 'below')).toHaveLength(1);
    expect(flags(dialog)).toHaveLength(1);
    expect(flags(dialog)[0].getAttribute('data-direction')).toBe('below');

    // row 8: 6:7:9: 7/6 is orange, +63.0 c from 9/8; 3/2 is exact
    const chord679 = rowOf(dialog, '6:7:9');
    fireEvent.mouseEnter(chord679);
    expect(readout(dialog)).toEqual([
      '1 | 1/1 | 1/1 | exact',
      '7/6 | 7/6 | 9/8 | +63.0 c',
      '3/2 | 3/2 | 3/2 | exact',
    ]);
    expect(dirs(dialog)).toEqual(['exact', 'exact', 'above']);

    // row 12: the pointer leaving a row keeps the chord; a new row replaces it
    fireEvent.mouseLeave(chord679);
    expect(within(dialog).queryByTestId('ring-empty')).toBeNull();
    expect(readout(dialog)).toHaveLength(3);
    fireEvent.mouseEnter(rowOf(dialog, '4:5:6:7'));
    expect(readout(dialog)).toHaveLength(4);

    // row 9: Subset compares with the selected notes only, Field with all of them
    send({ type: 'sel/none' }, { type: 'sel/toggle', i: 0 }, { type: 'sel/toggle', i: 4 });
    expect(lab.state.ui.libCmp).toBe('field');
    fireEvent.mouseEnter(rowOf(dialog, '6:7:9'));
    expect(readout(dialog)[1]).toBe('7/6 | 7/6 | 9/8 | +63.0 c');
    const flagField = deg(flags(dialog)[0]);
    fireEvent.click(within(panel(dialog)).getByRole('radio', { name: 'Subset' }));
    expect(lab.state.ui.libCmp).toBe('subset');
    expect(readout(dialog)[1]).toBe('7/6 | 7/6 | 1/1 | +266.9 c');
    expect(deg(flags(dialog)[0])).toBeGreaterThan(flagField * 2);
    expect(deg(flags(dialog)[0])).toBeCloseTo(80.06, 1);
    fireEvent.click(within(panel(dialog)).getByRole('radio', { name: 'Field' }));
    expect(readout(dialog)[1]).toBe('7/6 | 7/6 | 9/8 | +63.0 c');
    send({ type: 'sel/all' });

    // row 13: a folding row draws one dot for 1 and 2, has no Check, and still draws
    const foldRow = rowOf(dialog, '1:2:3', 'Triunisonus');
    expect(within(foldRow).getByRole('button', { name: 'Check 1:2:3' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
    fireEvent.mouseEnter(foldRow);
    expect(within(dialog).getByTestId('ring-root')).toHaveTextContent('from 1/1');
    expect(exactDots(panel(dialog))).toHaveLength(2);
    expect(dots(dialog)).toHaveLength(0);
    expect(readout(dialog)).toEqual(['1, 2 | 1/1 | 1/1 | exact', '3 | 3/2 | 3/2 | exact']);
    expect(dialog.querySelector('[data-testid="fold-note"]')).toBeNull();
    expect(within(dialog).queryByText(/Octave notes merge in this repeat/)).toBeNull();
    expect(within(dialog).queryByTestId('roots-message')).toBeNull();

    // a Check shows the checked row in the panel
    const minorRow = rowOf(dialog, '10:12:15', 'minor triad');
    fireEvent.click(within(minorRow).getByRole('button', { name: 'Check 10:12:15' }));
    expect(within(dialog).getByTestId('ring-root')).toHaveTextContent('from 5/4');
    expect(readout(dialog)).toEqual([
      '1 | 5/4 | 5/4 | exact',
      '6/5 | 3/2 | 3/2 | exact',
      '3/2 | 15/8 | 15/8 | exact',
    ]);
    expect(dirs(dialog)).toEqual(['exact', 'exact', 'exact']);
    expect(flags(dialog)).toHaveLength(0);
  });

  it('row 10: in 12-EDO a 2 c error still gets a flag of the minimum length', async () => {
    const dialog = await open([
      { type: 'gen/preset', name: '12-EDO' },
      { type: 'sel/all' },
      { type: 'ui', patch: { tol: 25 } },
    ]);
    fireEvent.mouseEnter(rowOf(dialog, '4:5:6'));
    const lines = readout(dialog);
    expect(lines.some((l) => l.endsWith(' | 700.0 c | +2.0 c'))).toBe(true);
    expect(lines.some((l) => l.endsWith(' | 400.0 c | −13.7 c'))).toBe(true);
    const fl = flags(dialog);
    expect(fl).toHaveLength(2);
    const fifth = fl.find((f) => f.getAttribute('data-direction') === 'above')!;
    expect(deg(fifth)).toBe(MIN_FLAG_DEG);
    const third = fl.find((f) => f.getAttribute('data-direction') === 'below')!;
    expect(deg(third)).toBeGreaterThanOrEqual(MIN_FLAG_DEG);
  });
});

/** M7d: "In your subset: found on N roots" (old/SCENARIOS.M7d.md). */
describe('the roots table (M7d)', () => {
  const minor = (dialog: HTMLElement) => rowOf(dialog, '10:12:15', 'minor triad');
  const rootRows = (dialog: HTMLElement) => rootRowsOf(panel(dialog));
  const rootTexts = (dialog: HTMLElement) => rootRows(dialog).map(rootCells);
  const title = (dialog: HTMLElement) => within(dialog).getByTestId('roots-title');
  const rootOf = (dialog: HTMLElement) => within(dialog).getByTestId('ring-root');
  const rowFor = (dialog: HTMLElement, root: string) => rootRowFor(panel(dialog), root);

  it('all M7d roots table, pin, quiet note, tolerance, and Check reset behaviors', async () => {
    const dialog = await open();

    // no chord shown: no roots table, the empty text stays
    expect(within(dialog).queryByTestId('library-roots')).toBeNull();
    expect(within(dialog).getByTestId('ring-empty')).toBeInTheDocument();

    // row 1: tolerance 0, Minor Triad: two roots, both 0.0, the ring from the lowest (5/4)
    fireEvent.mouseEnter(minor(dialog));
    expect(textOf(title(dialog))).toBe('In your subset: found on 2 roots');
    expect(within(dialog).getByRole('table', { name: 'Roots' })).toBeInTheDocument();
    expect(rootTexts(dialog)).toEqual(['5/4 0.0 0.0', '5/3 0.0 0.0']);
    expect(rootOf(dialog)).toHaveTextContent('from 5/4');

    // row 7: tolerance 0, 4:5:6:7: the message in the table place, the ring from the stepper root
    fireEvent.mouseEnter(rowOf(dialog, '4:5:6:7'));
    expect(within(dialog).getByTestId('roots-message')).toHaveTextContent(
      'Not found in this subset at this tolerance.'
    );
    expect(within(dialog).queryByRole('table', { name: 'Roots' })).toBeNull();
    expect(rootOf(dialog)).toHaveTextContent('from 1/1');

    // row 10: a folding chord shows nothing in the roots region, no table; the ring still draws
    fireEvent.mouseEnter(rowOf(dialog, '1:2:3', 'Triunisonus'));
    expect(within(dialog).queryByTestId('roots-message')).toBeNull();
    expect(within(dialog).queryByText(/Octave notes merge in this repeat/)).toBeNull();
    expect(within(dialog).queryByRole('table', { name: 'Roots' })).toBeNull();
    expect(within(dialog).queryByTestId('library-roots')).toBeNull();
    expect(readout(dialog)).toHaveLength(2);

    // row 2: tolerance 25: three roots with their numbers; Worst and Avg use the heat bands
    send({ type: 'ui', patch: { tol: 25 } });
    fireEvent.mouseEnter(minor(dialog));
    expect(rootTexts(dialog)).toEqual(['9/8 -21.5 -21.5', '5/4 0.0 0.0', '5/3 0.0 0.0']);
    expect(rootOf(dialog)).toHaveTextContent('from 9/8');
    const stats = [...rowFor(dialog, '9/8').querySelectorAll('td[data-col="stat"] > span')];
    expect(stats.map((s) => s.getAttribute('data-sev'))).toEqual(['3', '3']);
    const exact = [...rowFor(dialog, '5/4').querySelectorAll('td[data-col="stat"] > span')];
    expect(exact.map((s) => s.getAttribute('data-sev'))).toEqual(['0', '0']);

    // row 11: hovering never checks the row: no Clear checks, no Check line
    expect(rootRows(dialog)).toHaveLength(3);
    expect(within(dialog).queryByRole('button', { name: /^Clear checks/ })).toBeNull();
    expect(within(dialog).queryByTestId('check-line')).toBeNull();
    expect(lab.state.ui.libChecked).toEqual([]);

    // row 3: the pointer on a root row previews it (ring, readout); leaving goes back to the default
    const r53 = rowFor(dialog, '5/3');
    fireEvent.mouseEnter(r53);
    expect(rootOf(dialog)).toHaveTextContent('from 5/3');
    expect(readout(dialog)[0]).toBe('1 | 5/3 | 5/3 | exact');
    fireEvent.mouseLeave(r53);
    expect(rootOf(dialog)).toHaveTextContent('from 9/8');

    // row 4: a click pins the root (marked, kept after the pointer leaves); a second click unpins
    fireEvent.mouseEnter(r53);
    fireEvent.click(r53);
    expect(r53).toHaveAttribute('data-pinned', 'true');
    fireEvent.mouseLeave(r53);
    expect(rootOf(dialog)).toHaveTextContent('from 5/3');
    expect(rowFor(dialog, '5/3')).toHaveAttribute('data-pinned', 'true');
    expect(rowFor(dialog, '9/8')).toHaveAttribute('data-pinned', 'false');
    fireEvent.click(rowFor(dialog, '5/3'));
    expect(rowFor(dialog, '5/3')).toHaveAttribute('data-pinned', 'false');
    expect(rootOf(dialog)).toHaveTextContent('from 9/8');

    // Enter and Space on a focused root row pin it
    const r54 = rowFor(dialog, '5/4');
    expect(r54).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(r54, { key: 'Enter' });
    expect(rowFor(dialog, '5/4')).toHaveAttribute('data-pinned', 'true');
    fireEvent.keyDown(rowFor(dialog, '5/4'), { key: ' ' });
    expect(rowFor(dialog, '5/4')).toHaveAttribute('data-pinned', 'false');

    // row 5: hovering a different library row switches the table and drops the pin
    const a = minor(dialog);
    fireEvent.mouseEnter(a);
    fireEvent.click(rowFor(dialog, '5/3'));
    fireEvent.mouseLeave(a);
    fireEvent.mouseEnter(a);
    expect(rootOf(dialog)).toHaveTextContent('from 5/3');
    fireEvent.mouseLeave(a);
    fireEvent.mouseEnter(rowOf(dialog, '4:5:6'));
    expect(rootRows(dialog).every((r) => r.getAttribute('data-pinned') === 'false')).toBe(true);
    fireEvent.mouseEnter(minor(dialog));
    expect(rootOf(dialog)).toHaveTextContent('from 9/8');

    // row 12: a pinned root stays when the tolerance drops while it is still found, and is dropped when it is not
    fireEvent.click(rowFor(dialog, '5/3'));
    send({ type: 'ui', patch: { tol: 0 } });
    expect(rowFor(dialog, '5/3')).toHaveAttribute('data-pinned', 'true');
    expect(rootOf(dialog)).toHaveTextContent('from 5/3');
    send({ type: 'ui', patch: { tol: 25 } });
    fireEvent.click(rowFor(dialog, '9/8'));
    send({ type: 'ui', patch: { tol: 0 } });
    expect(rootOf(dialog)).toHaveTextContent('from 5/4');
    send({ type: 'ui', patch: { tol: 25 } });
    expect(rowFor(dialog, '9/8')).toHaveAttribute('data-pinned', 'false');

    // the quiet note is there only while the switch is on Field (its line stays)
    expect(within(dialog).getByTestId('roots-note')).toHaveTextContent(
      'Ring compares with the whole field.'
    );
    fireEvent.click(within(panel(dialog)).getByRole('radio', { name: 'Subset' }));
    expect(within(dialog).getByTestId('roots-note')).toBeEmptyDOMElement();
    fireEvent.click(within(panel(dialog)).getByRole('radio', { name: 'Field' }));
    expect(within(dialog).getByTestId('roots-note')).toHaveTextContent(
      'Ring compares with the whole field.'
    );

    // row 8: tolerance 30: one root, titled in the singular
    send({ type: 'ui', patch: { tol: 30 } });
    fireEvent.mouseEnter(rowOf(dialog, '4:5:6:7'));
    expect(textOf(title(dialog))).toBe('In your subset: found on 1 root');
    expect(rootTexts(dialog)).toEqual(['3/2 +27.3 +9.1']);
    expect(rootOf(dialog)).toHaveTextContent('from 3/2');

    // row 6: tolerance 90, 4:5:6:7: five roots low to high, from 1/1 (the stepper root)
    send({ type: 'ui', patch: { tol: 90 } });
    fireEvent.mouseEnter(rowOf(dialog, '4:5:6:7'));
    expect(rootTexts(dialog)).toEqual([
      '1/1 -84.5 -28.2',
      '5/4 -70.7 -7.3',
      '4/3 -63.0 -21.0',
      '3/2 +27.3 +9.1',
      '5/3 -70.7 -7.3',
    ]);
    expect(rootOf(dialog)).toHaveTextContent('from 1/1');

    // row 9: a subset of one note shows the range hint, the same sentence as Check
    send({ type: 'sel/none' }, { type: 'sel/toggle', i: 0 });
    fireEvent.mouseEnter(rowOf(dialog, '4:5:6'));
    expect(within(dialog).getByTestId('roots-message')).toHaveTextContent(
      'Chords are found for a subset of 2 to 128 notes. Select a few more notes.'
    );
    expect(within(dialog).queryByRole('table', { name: 'Roots' })).toBeNull();

    // a Check resets the pin
    send({ type: 'sel/all' }, { type: 'ui', patch: { tol: 25 } });
    const minorRow = minor(dialog);
    fireEvent.mouseEnter(minorRow);
    fireEvent.click(rowFor(dialog, '5/3'));
    fireEvent.click(within(minorRow).getByRole('button', { name: 'Check 10:12:15' }));
    expect(rowFor(dialog, '5/3')).toHaveAttribute('data-pinned', 'false');
    expect(rootOf(dialog)).toHaveTextContent('from 9/8');
  });
});
