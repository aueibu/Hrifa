/**
 * Hold-key (1, 4, 5) tests for the chord library dialog: on library rows, shape headings, root rows, and field dots.
 */
import { act, fireEvent, render, screen, within } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeCtx } from '../audio/fakeContext';
import type { Lab } from '../state/context';
import { LabProvider } from '../state/LabProvider';
import type { Action } from '../state/labState';
import { makeLabState } from '../testUtils';
import { ChordsPanel } from './ChordsPanel';
import { LIBRARY_RING_R } from './LibraryRing';
import { RING_SOUND_R, markScaleFor } from './ringMarks';
import { useLab } from './ui';

const K = markScaleFor(LIBRARY_RING_R);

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

let contexts: FakeCtx[] = [];
const oscs = () => contexts.flatMap((c) => c.oscs);
const running = () => oscs().filter((o) => o.stopAt === null);
const hz = (o: { frequency: { events: { v?: number }[] } }) => o.frequency.events[0].v ?? 0;
const C4 = 261.6256;
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

beforeEach(() => {
  window.localStorage.clear();
  contexts = [];
  class TestCtx extends FakeCtx {
    constructor() {
      super();
      contexts.push(this);
    }
  }
  (window as unknown as { AudioContext: unknown }).AudioContext = TestCtx;
});
afterEach(() => {
  window.localStorage.clear();
  delete (window as unknown as { AudioContext?: unknown }).AudioContext;
});

/** The 5-limit major scale, all notes selected, tolerance 0. */
const major5 = (): Action[] => [
  { type: 'gen/custom', custom: '9/8\n5/4\n4/3\n3/2\n5/3\n15/8', rep: '2/1' },
  { type: 'sel/all' },
  { type: 'ui', patch: { tol: 0 } },
];

const textOf = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
const attr = (el: Element, name: string) => el.getAttribute(name);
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
const flags = (dialog: HTMLElement) => [
  ...panel(dialog).querySelectorAll<SVGElement>('[data-testid="ring-flag"]'),
];
const exactDots = (root: HTMLElement) => [
  ...root.querySelectorAll<SVGElement>('[data-kind="field"][data-chord="true"]'),
];
const rootRowsOf = (root: ParentNode) => [
  ...root.querySelectorAll<HTMLElement>('[data-testid="roots-row"]'),
];
const rootRowFor = (root: ParentNode, ratio: string) =>
  rootRowsOf(root).find((r) => textOf(r.querySelector('td')!) === ratio) as HTMLElement;

describe('hold 1 on a library row', () => {
  const heard = () =>
    running()
      .map(hz)
      .sort((x, y) => x - y);
  const rel = (list: number[]) => list.map((h) => Math.round(cents(h, list[0]) * 10) / 10);

  it('row 5 (not found, search guard, leave) and row 1 (found + folding row)', async () => {
    const dialog = await open([...major5(), { type: 'sketch/set', patch: { rootDeg: 2 } }]);

    // row 5: not found, stepper root 5/4: hold 1 plays the rounded chord on 1/1 (M7e); leaving or typing in search does not
    const row = rowOf(dialog, '4:5:6:7');
    fireEvent.keyDown(row, { key: '1' });
    expect(running()).toHaveLength(0);
    fireEvent.keyUp(row, { key: '1' });
    fireEvent.mouseEnter(row);
    const box = within(dialog).getByRole('textbox', { name: 'Search chords' });
    fireEvent.keyDown(box, { key: '1' });
    expect(running()).toHaveLength(0);
    fireEvent.keyUp(box, { key: '1' });
    fireEvent.keyDown(row, { key: '1' });
    const list = heard();
    expect(list).toHaveLength(4);
    expect(Math.round(cents(list[0], C4))).toBe(0);
    expect(rel(list)).toEqual([0, 386.3, 702, 884.4]);
    fireEvent.keyUp(row, { key: '1' });
    expect(running()).toHaveLength(0);
    fireEvent.mouseLeave(row);
    fireEvent.keyDown(row, { key: '1' });
    expect(running()).toHaveLength(0);
    fireEvent.keyUp(row, { key: '1' });

    // row 1: found on 5/4 and 5/3: sounds from 5/4; a folding row sounds its real octaves from 1/1
    send({ type: 'sketch/set', patch: { rootDeg: 0 } });
    const minor = rowOf(dialog, '10:12:15', 'minor triad');
    fireEvent.mouseEnter(minor);
    fireEvent.keyDown(minor, { key: '1' });
    expect(Math.round(cents(heard()[0], C4))).toBe(386);
    expect(rel(heard())).toEqual([0, 315.6, 702]);
    fireEvent.keyUp(minor, { key: '1' });
    fireEvent.mouseLeave(minor);
    const fold = rowOf(dialog, '1:2:3', 'Triunisonus');
    fireEvent.mouseEnter(fold);
    fireEvent.keyDown(fold, { key: '1' });
    expect(Math.round(cents(heard()[0], C4))).toBe(0);
    expect(rel(heard())).toEqual([0, 1200, 1902]);
    fireEvent.keyUp(fold, { key: '1' });
  });
});

/**
 * M7e: holds 1, 4 and 5 on a library row, a shape heading or a root row (old/SCENARIOS.M7e.md).
 */
describe('hold 1, 4 and 5 on a library chord (M7e)', () => {
  const heard = () =>
    running()
      .map(hz)
      .sort((x, y) => x - y);
  const rel = (list: number[]) => list.map((h) => Math.round(cents(h, list[0]) * 10) / 10);
  const low = (list: number[]) => Math.round(cents(list[0], C4));
  const tol = (n: number): Action[] => [...major5(), { type: 'ui', patch: { tol: n } }];
  const minor = (dialog: HTMLElement) => rowOf(dialog, '10:12:15', 'minor triad');
  const rootRow = (dialog: HTMLElement, root: string) => rootRowFor(panel(dialog), root);
  const hold = (el: Element, key: string): number[] => {
    fireEvent.keyDown(el, { key });
    const list = heard();
    fireEvent.keyUp(el, { key });
    expect(running()).toHaveLength(0);
    return list;
  };

  it('all M7e library row, root row, pinned root, sounding marks, shape heading, and subset hold behaviors', async () => {
    const dialog = await open(tol(25));

    // row 3: 10:12:15 at 25 c, ring root 9/8, stepper 1/1: 1 plays finder notes on 9/8, 4 and 5 play from stepper 1/1
    const row = minor(dialog);
    fireEvent.mouseEnter(row);
    const own = hold(row, '1');
    expect(low(own)).toBe(204);
    expect(rel(own)).toEqual([0, 294.1, 680.4]);
    const four = hold(row, '4');
    expect(low(four)).toBe(0);
    expect(rel(four)).toEqual([0, 386.3, 702]);
    const exact = hold(row, '5');
    expect(low(exact)).toBe(0);
    expect(rel(exact)).toEqual([0, 315.6, 702]);

    // the sounding marks of the ring: M7e scenario 3b
    const lit = () =>
      [...panel(dialog).querySelectorAll<SVGElement>('[data-kind="field"]')]
        .filter((m) => (m.getAttribute('class') ?? '').includes('dotLit'))
        .map((m) => Number(m.getAttribute('data-index')));
    const ghosts = () =>
      [...panel(dialog).querySelectorAll<SVGElement>('[data-testid="ring-ghost"]')].map(
        (m) => /Ghost: ([\d.]+) c/.exec(m.getAttribute('aria-label') ?? '')?.[1]
      );
    expect(lit()).toEqual([]);
    expect(ghosts()).toEqual([]);
    fireEvent.keyDown(row, { key: '5' });
    expect(lit()).toEqual([0, 4]);
    expect(ghosts()).toEqual(['315.6']);
    const mark = panel(dialog).querySelector('[data-kind="field"][class*="dotLit"]')!;
    expect(attr(mark, 'r')).toBe(String(RING_SOUND_R * K));
    const ghost = panel(dialog).querySelector('[data-testid="ring-ghost"]')!;
    expect(attr(ghost, 'r')).toBe(String(RING_SOUND_R * K));
    expect(exactDots(panel(dialog))).toHaveLength(1);
    expect(flags(dialog)).toHaveLength(2);
    const all = [...panel(dialog).querySelectorAll('svg *')];
    expect(all.indexOf(ghost)).toBeGreaterThan(
      all.indexOf(panel(dialog).querySelector('[data-testid="ring-overlay"]')!)
    );
    fireEvent.keyUp(row, { key: '5' });
    expect(lit()).toEqual([]);
    expect(ghosts()).toEqual([]);
    fireEvent.keyDown(row, { key: '4' });
    expect(lit()).toEqual([0, 2, 4]);
    expect(ghosts()).toEqual([]);
    fireEvent.keyUp(row, { key: '4' });
    fireEvent.keyDown(row, { key: '1' });
    expect(lit()).toEqual([1, 3, 5]);
    expect(ghosts()).toEqual([]);
    fireEvent.keyUp(row, { key: '1' });
    expect(lit()).toEqual([]);

    // row 2: the stepper on 5/3: 4 and 5 play 5/3, 1/1, 5/4; moving the stepper while 4 is held moves the sounding root
    send({ type: 'sketch/set', patch: { rootDeg: 5 } });
    for (const key of ['4', '5']) {
      const list = hold(row, key);
      expect(low(list)).toBe(884);
      expect(rel(list)).toEqual([0, 315.6, 702]);
    }
    fireEvent.keyDown(row, { key: '4' });
    expect(low(heard())).toBe(884);
    send({ type: 'sketch/set', patch: { rootDeg: 0 } });
    expect(low(heard())).toBe(0);
    expect(rel(heard())).toEqual([0, 386.3, 702]);
    fireEvent.keyUp(row, { key: '4' });
    expect(running()).toHaveLength(0);

    // a pinned root row is an explicit choice: all three keys play from it, whatever the stepper
    fireEvent.click(rootRow(dialog, '5/3'));
    fireEvent.mouseLeave(rootRow(dialog, '5/3'));
    fireEvent.mouseEnter(row);
    for (const key of ['1', '4', '5']) {
      expect(low(hold(row, key))).toBe(884);
    }
    // unpin 5/3 before continuing
    fireEvent.click(rootRow(dialog, '5/3'));
    fireEvent.mouseLeave(rootRow(dialog, '5/3'));
    fireEvent.mouseEnter(row);

    // M7d row 14 + M7e row 4: pointer on a root row plays from that root, moving to another root row changes sounding root
    const on53 = rootRow(dialog, '5/3');
    fireEvent.mouseEnter(on53);
    for (const key of ['1', '4', '5']) {
      const list = hold(on53, key);
      expect(low(list)).toBe(884);
      expect(rel(list)).toEqual([0, 315.6, 702]);
    }
    fireEvent.keyDown(on53, { key: '4' });
    expect(low(heard())).toBe(884);
    const on54 = rootRow(dialog, '5/4');
    fireEvent.mouseLeave(on53);
    fireEvent.mouseEnter(on54);
    expect(low(heard())).toBe(386);
    fireEvent.keyUp(on54, { key: '4' });
    expect(running()).toHaveLength(0);
    fireEvent.mouseLeave(on54);

    // a shape heading plays too, and 2 and 3 stay silent on a library row
    search(dialog, 'minor triad');
    const head = dialog.querySelector(
      'table[aria-label="Chord library shapes"] tbody tr'
    ) as HTMLElement;
    fireEvent.mouseEnter(head);
    expect(hold(head, '4').length).toBeGreaterThan(0);
    fireEvent.keyDown(head, { key: '2' });
    fireEvent.keyDown(head, { key: '3' });
    expect(running()).toHaveLength(0);
    fireEvent.keyUp(head, { key: '2' });
    fireEvent.keyUp(head, { key: '3' });
    fireEvent.mouseLeave(head);

    // rows 5 to 7: tolerance 0, stepper 5/4, 4:5:6:7: 1 = rounded on 1/1, 4 = rounded from 5/4, 5 = exact on 5/4
    send({ type: 'ui', patch: { tol: 0 } }, { type: 'sketch/set', patch: { rootDeg: 2 } });
    const seven = rowOf(dialog, '4:5:6:7');
    fireEvent.mouseEnter(seven);
    expect(within(dialog).getByTestId('roots-message')).toHaveTextContent(
      'Not found in this subset at this tolerance.'
    );
    const one7 = hold(seven, '1');
    expect(low(one7)).toBe(0);
    expect(rel(one7)).toEqual([0, 386.3, 702, 884.4]);
    const four7 = hold(seven, '4');
    expect(low(four7)).toBe(386);
    expect(rel(four7)).toEqual([0, 315.6, 702, 1017.6]);
    const five7 = hold(seven, '5');
    expect(low(five7)).toBe(386);
    expect(rel(five7)).toEqual([0, 386.3, 702, 968.8]);

    // rows 8 and 9: a 3-note subset 1/1, 5/4, 3/2: 7/4 rounds to 2/1 on Subset and to 5/3 on Field, also while key is held
    send(
      { type: 'sketch/set', patch: { rootDeg: 0 } },
      { type: 'sel/none' },
      { type: 'sel/toggle', i: 0 },
      { type: 'sel/toggle', i: 2 },
      { type: 'sel/toggle', i: 4 }
    );
    fireEvent.click(within(panel(dialog)).getByRole('radio', { name: 'Subset' }));
    expect(rel(hold(seven, '1'))).toEqual([0, 386.3, 702, 1200]);
    expect(rel(hold(seven, '4'))).toEqual([0, 386.3, 702, 1200]);
    expect(rel(hold(seven, '5'))).toEqual([0, 386.3, 702, 968.8]);
    fireEvent.keyDown(seven, { key: '1' });
    expect(rel(heard())).toEqual([0, 386.3, 702, 1200]);
    fireEvent.click(within(panel(dialog)).getByRole('radio', { name: 'Field' }));
    expect(rel(heard())).toEqual([0, 386.3, 702, 884.4]);
    fireEvent.keyUp(seven, { key: '1' });
    expect(running()).toHaveLength(0);

    // row 11: a folding row is never silent: 1 and 4 round, 5 is exact with its real octaves
    send({ type: 'sel/all' });
    const fold = rowOf(dialog, '1:2:3', 'Triunisonus');
    fireEvent.mouseEnter(fold);
    for (const key of ['1', '4', '5']) {
      const list = hold(fold, key);
      expect(low(list)).toBe(0);
      expect(rel(list)).toEqual([0, 1200, 1902]);
    }
  });
});

/**
 * Holds 1, 4 and 5 with the pointer on a field dot of the library ring: 1 = that note, 4 = the SHOWN chord on
 * it rounded to the comparison set, 5 = its exact ratios on it. A dot is an explicit root: the Sketch stepper is not read.
 */
describe('hold 1, 4 and 5 on a field dot of the library ring', () => {
  const heard = () =>
    running()
      .map(hz)
      .sort((x, y) => x - y);
  const abs = (list: number[]) => list.map((h) => Math.round(cents(h, C4)));
  const dot = (dialog: HTMLElement, i: number) =>
    panel(dialog).querySelector<SVGElement>(`[data-kind="field"][data-index="${i}"]`)!;
  const hold = (el: Element, key: string): number[] => {
    fireEvent.keyDown(el, { key });
    const list = abs(heard());
    fireEvent.keyUp(el, { key });
    expect(running()).toHaveLength(0);
    return list;
  };
  const showChord = (dialog: HTMLElement) => {
    const row = rowOf(dialog, '4:5:6:7');
    fireEvent.mouseEnter(row);
    fireEvent.mouseLeave(row);
  };

  it('all field-dot hold behaviors: no chord, 4:5:6:7 on 5/3, pointer-less marks, Field/Subset switch, folding chord, leave/blur', async () => {
    const dialog = await open();
    const d = dot(dialog, 5);

    // no chord shown: 1 plays the note, 4 and 5 stay silent
    fireEvent.mouseEnter(d);
    expect(hold(d, '1')).toEqual([884]);
    for (const key of ['4', '5']) {
      fireEvent.keyDown(d, { key });
      expect(running()).toHaveLength(0);
      fireEvent.keyUp(d, { key });
    }
    fireEvent.mouseLeave(d);

    // 4:5:6:7 shown, the 5/3 dot: 1 plays 5/3, 4 the chord rounded on 5/3, 5 its exact ratios; stepper ignored
    send({ type: 'sketch/set', patch: { rootDeg: 2 } });
    showChord(dialog);
    fireEvent.mouseEnter(d);
    expect(hold(d, '1')).toEqual([884]);
    expect(hold(d, '4')).toEqual([884, 1200, 1586, 1902]);
    expect(hold(d, '5')).toEqual([884, 1271, 1586, 1853]);
    expect(within(dialog).getByTestId('ring-title-ratio')).toHaveTextContent('4:5:6:7');

    // the marks drawn over the field dots take no pointer, so a hover on a lit dot is a hover on the field dot under it
    fireEvent.keyDown(d, { key: '4' });
    const lit = panel(dialog).querySelector('[data-kind="field"][class*="dotLit"]')!;
    expect(lit.closest('[data-pointer="none"]')).toBeNull();
    for (const m of panel(dialog).querySelectorAll('[data-testid="ring-dot"]')) {
      expect(m.closest('[data-pointer="none"]')).not.toBeNull();
    }
    expect(d.closest('[data-pointer="none"]')).toBeNull();
    fireEvent.keyUp(d, { key: '4' });
    fireEvent.mouseLeave(d);
    send({ type: 'sketch/set', patch: { rootDeg: 0 } });

    // the Field | Subset switch changes the rounding under a held 4
    send(
      { type: 'sel/none' },
      { type: 'sel/toggle', i: 0 },
      { type: 'sel/toggle', i: 2 },
      { type: 'sel/toggle', i: 4 }
    );
    fireEvent.mouseEnter(d);
    fireEvent.click(within(panel(dialog)).getByRole('radio', { name: 'Subset' }));
    fireEvent.keyDown(d, { key: '4' });
    expect(abs(heard())).toEqual([702, 1200, 1586, 1902]);
    fireEvent.click(within(panel(dialog)).getByRole('radio', { name: 'Field' }));
    expect(abs(heard())).toEqual([884, 1200, 1586, 1902]);
    fireEvent.keyUp(d, { key: '4' });
    expect(running()).toHaveLength(0);
    fireEvent.mouseLeave(d);

    // a folding chord still plays on a dot (1:2:3 on 5/3)
    send({ type: 'sel/all' });
    const fold = rowOf(dialog, '1:2:3', 'Triunisonus');
    fireEvent.mouseEnter(fold);
    fireEvent.mouseLeave(fold);
    fireEvent.mouseEnter(d);
    expect(hold(d, '5')).toEqual([884, 2084, 2786]);
    expect(hold(d, '4')).toEqual([884, 2084, 2786]);
    fireEvent.mouseLeave(d);

    // leaving the dot clears the target: no key plays, and focus/blur do the same
    showChord(dialog);
    fireEvent.mouseEnter(d);
    expect(hold(d, '1')).toEqual([884]);
    fireEvent.mouseLeave(d);
    fireEvent.keyDown(d, { key: '1' });
    expect(running()).toHaveLength(0);
    fireEvent.keyUp(d, { key: '1' });
    fireEvent.focus(d);
    expect(hold(d, '1')).toEqual([884]);
    fireEvent.blur(d);
    fireEvent.keyDown(d, { key: '1' });
    expect(running()).toHaveLength(0);
    fireEvent.keyUp(d, { key: '1' });
  });
});
