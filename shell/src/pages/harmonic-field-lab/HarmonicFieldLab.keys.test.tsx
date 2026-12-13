/** Keys and Modes panels: wrapped mode tiles, the big key view, Switch / Add, and the common-tone counts. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen, within } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HarmonicFieldLabPage } from '../HarmonicFieldLab.page';
import { FakeCtx } from './audio/fakeContext';
import { seedLabState } from './testUtils';

// whole-page renders are slow in jsdom; under a full parallel run some take over the 5 s default
vi.setConfig({ testTimeout: 15_000 });

const ring = () => screen.getByRole('group', { name: /^Pitch circle/ });
const count = () =>
  /(\d+) of (\d+) notes selected/.exec(ring().getAttribute('aria-label')!)!.slice(1).map(Number);
const noteDots = () => within(ring()).getAllByRole('button');
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
// vitest runs from the shell root
const panelsCss = readFileSync(
  resolve(process.cwd(), 'src/pages/harmonic-field-lab/components/panels.module.css'),
  'utf8'
);

beforeEach(() => {
  window.localStorage.clear();
  (window as unknown as { AudioContext: unknown }).AudioContext = FakeCtx;
});
afterEach(() => {
  window.localStorage.clear();
  delete (window as unknown as { AudioContext?: unknown }).AudioContext;
});

/** 12-EDO with the C major scale selected (steps 0 2 4 5 7 9 11), the Keys panel open. */
async function openC12Keys() {
  seedLabState({ preset: '12-EDO', sel: MAJOR, panel: 'keys' });
  render(<HarmonicFieldLabPage />);
}
const rings = () => within(screen.getByRole('list', { name: 'Keys' })).getAllByRole('listitem');
const ringBtn = (i: number) => within(rings()[i]).getByRole('button');
const summary = () => screen.getByTestId('key-summary').textContent;
const SAME = '7 common · +0 added · −0 dropped · 0 missing';
const G = '6 common · +1 added · −1 dropped · 0 missing';

describe('Modes panel: wrapped tiles keep their columns', () => {
  it('each row is a label column plus one tile area holding every degree; the header has its own tile area', () => {
    seedLabState({ panel: 'modes' });
    render(<HarmonicFieldLabPage />);
    const rows = screen.getAllByTestId('mode-row');
    expect(rows).toHaveLength(8);
    const headTiles = within(screen.getByTestId('mode-head')).getByTestId('mode-tiles');
    expect(headTiles.className).toMatch(/modeTiles/);
    expect(headTiles.children).toHaveLength(8);
    for (const row of rows) {
      // three columns: label, tiles, total; the tiles are never siblings of the label
      expect(row.children).toHaveLength(3);
      expect(row.children[0].className).toMatch(/modeLabelCol/);
      expect(row.children[1].className).toMatch(/modeTiles/);
      expect(row.children[1].children).toHaveLength(8);
      expect(row.children[2].className).toMatch(/modeTotalCol/);
      expect(row.querySelectorAll(':scope > [class*="heatCell"]')).toHaveLength(0);
    }
  });

  it('the header and every row use the same wrapping tile grid (checked in the stylesheet)', () => {
    const tiles = /\.modeTiles \{([^}]*)\}/.exec(panelsCss)![1];
    expect(tiles).toMatch(/display:\s*grid/);
    expect(tiles).toMatch(/grid-template-columns:\s*repeat\(auto-fill/);
    // the row and the header share one three-column template: label | tiles | total
    const line = /\.modeLine \{([^}]*)\}/.exec(panelsCss)![1];
    expect(line).toMatch(/grid-template-columns:\s*[\d.]+rem minmax\(0, 1fr\) 3\.25rem/);
    const total = /\.heatTotal \{([^}]*)\}/.exec(panelsCss)![1];
    expect(total).toMatch(/white-space:\s*nowrap/);
    expect(total).toMatch(/text-align:\s*right/);
  });

  it('clicking a row still makes that mode current', () => {
    seedLabState({ panel: 'modes' });
    render(<HarmonicFieldLabPage />);
    fireEvent.click(screen.getAllByTestId('mode-row')[2]);
    expect(screen.getAllByTestId('mode-row')[2]).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Keys panel: common tones and the big view (12-EDO C major)', () => {
  it('shows x|y under each ring: G major 6|7, F# major 2|7, C major 7|7', async () => {
    await openC12Keys();
    expect(count()).toEqual([7, 12]);
    expect(within(rings()[7]).getByTestId('common-tones')).toHaveTextContent('6|7');
    expect(within(rings()[6]).getByTestId('common-tones')).toHaveTextContent('2|7');
    expect(within(rings()[0]).getByTestId('common-tones')).toHaveTextContent('7|7');
    expect(screen.getByTestId('key-summary').textContent).not.toMatch(/\d\/\d/);
  });

  it('starts on the current key (everything common); hover shows another key and leaving goes back', async () => {
    await openC12Keys();
    expect(summary()).toBe(SAME);
    fireEvent.mouseEnter(ringBtn(7));
    expect(summary()).toBe(G);
    const big = screen.getByTestId('big-key-ring');
    expect(big.querySelectorAll('[data-kind="common"]')).toHaveLength(6);
    // M8m: added and dropped notes are change ticks (the note group also carries its kind)
    expect(big.querySelectorAll('[data-testid="change-tick"][data-kind="added"]')).toHaveLength(1);
    expect(big.querySelectorAll('[data-testid="change-tick"][data-kind="dropped"]')).toHaveLength(
      1
    );
    // common notes are plain filled dots: no glyph and no strike
    expect(big.querySelector('[data-kind="common"]')!.querySelector('path')).toBeNull();
    fireEvent.mouseLeave(ringBtn(7));
    expect(summary()).toBe(SAME);
  });

  it('draws missing degrees as dashed ticks and the four groups with different shapes', () => {
    // the example field: two notes selected, the 9/8 key has one note the field lacks
    seedLabState({ sel: [0, 2], panel: 'keys' });
    render(<HarmonicFieldLabPage />);
    const r = within(screen.getByRole('list', { name: 'Keys' })).getByRole('button', {
      name: /^Key on 9\/8: 1 scale note/,
    });
    fireEvent.mouseEnter(r);
    const big = screen.getByTestId('big-key-ring');
    const tick = (k: string) =>
      big.querySelectorAll(`[data-testid="change-tick"][data-kind="${k}"]`);
    expect(tick('missing')).toHaveLength(1);
    expect(screen.getByTestId('key-summary')).toHaveTextContent(/0 common .* 1 missing/);
    // shapes (M8m): added = tick + cross bar (a plus), dropped = a single line, missing = line + an o
    expect(tick('added')[0].querySelectorAll('line')).toHaveLength(2);
    expect(tick('dropped')[0].querySelectorAll('line')).toHaveLength(1);
    expect(tick('dropped')[0].querySelector('circle')).toBeNull();
    expect(tick('missing')[0].querySelector('circle')).not.toBeNull();
  });

  it('click = Switch: the key becomes the subset and stays shown', async () => {
    await openC12Keys();
    fireEvent.click(ringBtn(7));
    expect(count()).toEqual([7, 12]);
    expect(noteDots()[6]).toHaveAccessibleName(/in subset/); // F# joined
    expect(noteDots()[5]).not.toHaveAccessibleName(/in subset/); // F left
    fireEvent.mouseLeave(ringBtn(7));
    expect(summary()).toBe(SAME);
    expect(screen.getByText(/key on .* \(last clicked\)/)).toBeInTheDocument();
  });

  it('Shift+click = Add: the key notes join the subset, the mode root is unchanged', async () => {
    await openC12Keys();
    fireEvent.click(ringBtn(7), { shiftKey: true });
    expect(count()).toEqual([8, 12]);
    for (const i of [...MAJOR, 6]) {
      expect(noteDots()[i]).toHaveAccessibleName(/in subset/);
    }
  });

  it('Ctrl+click previews without changing the subset, and the big view keeps that key until the subset changes', async () => {
    await openC12Keys();
    fireEvent.click(ringBtn(7), { ctrlKey: true });
    expect(count()).toEqual([7, 12]);
    fireEvent.mouseLeave(ringBtn(7));
    expect(summary()).toBe(G); // last clicked
    fireEvent.click(noteDots()[1]); // any other change of the subset
    expect(summary()).toMatch(/^8 common · \+0 added · −0 dropped/); // back on the current key
    expect(screen.getByText(/\(current key\)/)).toBeInTheDocument();
  });

  it('a new preset, mode, tab or Select all also resets to the current key', async () => {
    await openC12Keys();
    fireEvent.click(ringBtn(7), { ctrlKey: true });
    fireEvent.mouseLeave(ringBtn(7));
    expect(summary()).toBe(G);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByText(/\(current key\)/)).toBeInTheDocument();
  });

  it('the Switch and Add buttons act on the shown key and are off when they would change nothing', async () => {
    await openC12Keys();
    const sw = () => screen.getByRole('button', { name: 'Switch to key' });
    const add = () => screen.getByRole('button', { name: 'Add key' });
    expect(sw()).toBeDisabled();
    expect(add()).toBeDisabled();
    fireEvent.click(ringBtn(7), { ctrlKey: true });
    fireEvent.mouseLeave(ringBtn(7));
    expect(sw()).toBeEnabled();
    expect(add()).toBeEnabled();
    fireEvent.click(add());
    expect(count()).toEqual([8, 12]);
    expect(noteDots()[6]).toHaveAccessibleName(/in subset/);
    expect(noteDots()[5]).toHaveAccessibleName(/in subset/);
  });

  it('Switch to key from the button drops the notes the key does not use', async () => {
    await openC12Keys();
    fireEvent.click(ringBtn(7), { ctrlKey: true });
    fireEvent.mouseLeave(ringBtn(7));
    fireEvent.click(screen.getByRole('button', { name: 'Switch to key' }));
    expect(count()).toEqual([7, 12]);
    expect(noteDots()[6]).toHaveAccessibleName(/in subset/);
    expect(noteDots()[5]).not.toHaveAccessibleName(/in subset/);
    expect(screen.getByRole('button', { name: 'Switch to key' })).toBeDisabled();
    expect(summary()).toBe(SAME);
  });

  it('hovering a note in the big view lights it in every view; sounding notes are lit there too', async () => {
    await openC12Keys();
    const big = screen.getByTestId('big-key-ring');
    fireEvent.mouseEnter(big.querySelector('[data-note="4"]')!);
    expect(ring().querySelectorAll('circle[class*="selRing"]')).toHaveLength(1);
    fireEvent.mouseLeave(big.querySelector('[data-note="4"]')!);
    expect(ring().querySelectorAll('circle[class*="selRing"]')).toHaveLength(0);
    // computer key z plays the first subset note
    fireEvent.keyDown(document.body, { key: 'z' });
    expect(big.querySelectorAll('[data-sounding="true"]').length).toBeGreaterThan(0);
    expect(big.querySelectorAll('circle[class*="bigKeyLit"]').length).toBeGreaterThan(0);
  });

  it('every new label and control has a tooltip target', async () => {
    await openC12Keys();
    const keysPanel = screen.getByRole('list', { name: 'Keys' }).closest('div')!;
    const tipks = [...keysPanel.querySelectorAll('[data-tipk]')].map((e) =>
      e.getAttribute('data-tipk')
    );
    expect(tipks).toEqual(expect.arrayContaining(['keyView', 'keyMarks', 'keySwitch', 'keyAdd']));
    expect(tipks).toContain('keyRings');
    expect(tipks).toContain('commonTones');
  });

  it('mini KeyRings draw a root chevron inside their viewBox, and the legend uses 16x16 icons', async () => {
    await openC12Keys();
    const list = rings();
    expect(list.length).toBeGreaterThan(0);
    for (const item of list) {
      const svg = item.querySelector('svg')!;
      const [vx, vy, vw, vh] = (svg.getAttribute('viewBox') ?? '').split(' ').map(Number);
      const chevrons = svg.querySelectorAll('[data-testid="mini-key-root"]');
      expect(chevrons).toHaveLength(1);
      const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(chevrons[0].getAttribute('transform')!)!;
      const [cx, cy] = [Number(m[1]), Number(m[2])];
      expect(cx).toBeGreaterThan(vx);
      expect(cx).toBeLessThan(vx + vw);
      expect(cy).toBeGreaterThan(vy);
      expect(cy).toBeLessThan(vy + vh);
    }
    const legend = screen.getByLabelText('Marks');
    const svgs = [...legend.querySelectorAll('svg')];
    expect(svgs).toHaveLength(4);
    for (const svg of svgs) {
      expect(svg).toHaveAttribute('viewBox', '0 0 16 16');
      expect(svg).toHaveAttribute('width', '16');
      expect(svg).toHaveAttribute('height', '16');
      for (const line of svg.querySelectorAll('line')) {
        for (const attr of ['x1', 'y1', 'x2', 'y2'] as const) {
          const v = Number(line.getAttribute(attr));
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(16);
        }
      }
      for (const circle of svg.querySelectorAll('circle')) {
        const cx = Number(circle.getAttribute('cx'));
        const cy = Number(circle.getAttribute('cy'));
        const r = Number(circle.getAttribute('r'));
        expect(cx - r).toBeGreaterThanOrEqual(0);
        expect(cx + r).toBeLessThanOrEqual(16);
        expect(cy - r).toBeGreaterThanOrEqual(0);
        expect(cy + r).toBeLessThanOrEqual(16);
      }
    }
  });
});
