/** M6: lattice axes picker, subset polygon, chord template editor, glossary search, .scl import, pin color. */
import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChordsPanel } from './components/ChordsPanel';
import { FieldCompact } from './components/FieldPanel';
import { GeneratorColumn } from './components/GeneratorColumn';
import { GlossaryDrawer } from './components/GlossaryDrawer';
import { KeysPanel } from './components/KeysPanel';
import { ModesPanel } from './components/ModesPanel';
import { Rail } from './components/Rail';
import { RingPanel } from './components/RingStats';
import { SubsetRow } from './components/SubsetRow';
import { TopBar } from './components/TopBar';
import { VisualizerPanel } from './components/Visualizer';
import { LabProvider } from './state/LabProvider';
import type { PanelId } from './state/layout';
import { KEY_CHORDFINDER } from './state/persist';
import { makeLabState } from './testUtils';

// whole-page/panel renders under a full parallel run can take over the 5 s default
vi.setConfig({ testTimeout: 15_000 });

const rail = () => screen.getByRole('navigation', { name: 'Analysis panels' });
const ring = () => screen.getByRole('group', { name: /^Pitch circle/ });
const dot = (name: RegExp) => within(ring()).getByRole('button', { name });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 170));
  });
const stored = (key: string) => JSON.parse(window.localStorage.getItem(key) ?? 'null') as unknown;
const polygonPoints = () =>
  (screen.getByTestId('subset-polygon').getAttribute('points') ?? '').split(' ').filter(Boolean)
    .length;
const EMPTY_SET = new Set<PanelId>();

beforeEach(() => window.localStorage.clear());
afterEach(() => window.localStorage.clear());

describe('lattice axes picker', () => {
  const axes = () => screen.getByRole('combobox', { name: 'Lattice axes (primes)' });

  it('starts on Auto, lists sorted fits, shows off-axis prime-power chip, and stores null/triple', async () => {
    render(
      <LabProvider initial={makeLabState({ panel: 'viz1' })}>
        <VisualizerPanel id="viz1" />
      </LabProvider>
    );
    expect(axes()).toHaveValue('auto');
    const options = within(axes())
      .getAllByRole('option')
      .map((o) => o.textContent);
    // Harmonics 8-15 use 3 5 7 11 13; all 8 selected notes: 3 5 7 leaves 11/8 and 13/8 on stems
    expect(options[0]).toMatch(/^Auto: .* \(\d+\/8 on grid\)$/);
    expect(options[1]).toMatch(/ — \d\/8 on grid$/);
    expect(options).toHaveLength(1 + 10);
    // the list is sorted by fit, best first
    const fits = options.slice(1).map((o) => Number(/(\d)\/8 on grid/.exec(o ?? '')?.[1]));
    expect([...fits].sort((a, b) => b - a)).toEqual(fits);

    // the prime-power chip names the hidden prime and carries a tooltip target
    type(axes(), '3,5,7');
    const row = screen.getByText('Off-axis').closest('div')!;
    expect(row).toHaveTextContent('11⁺¹');
    expect(row.querySelector('[data-tipk="primePower"]')).not.toBeNull();

    // stores null for Auto and the triple for a pick (per visualizer)
    type(axes(), '3,5,11');
    await waitFor(() =>
      expect(
        (stored('hrifa.harmonic-field-lab.settings.v1') as { viz: { viz1: { axes3: unknown } } })
          .viz.viz1.axes3
      ).toEqual([3, 5, 11])
    );
    type(axes(), 'auto');
    await waitFor(() =>
      expect(
        (stored('hrifa.harmonic-field-lab.settings.v1') as { viz: { viz1: { axes3: unknown } } })
          .viz.viz1.axes3
      ).toBeNull()
    );
  });

  it('Auto follows the subset; picking a triple keeps it until Auto is chosen again', () => {
    render(
      <LabProvider initial={makeLabState({ sel: [0, 3, 4, 5], panel: 'viz1' })}>
        <RingPanel />
        <VisualizerPanel id="viz1" />
        <Rail
          panel="viz1"
          onPick={() => {}}
          pinned={EMPTY_SET}
          shown={EMPTY_SET}
          onTogglePin={() => {}}
          onPin={() => {}}
        />
      </LabProvider>
    );
    // 1/1, 11/8, 3/2, 13/8: 3 11 13 holds all four
    expect(within(rail()).getByRole('tab', { name: /Lattice/ })).toHaveTextContent('2D 3·11·13');
    expect(within(axes()).getAllByRole('option')[0]).toHaveTextContent('Auto: 3·11·13 (4/4');
    // pick another triple: it stays when the subset changes
    type(axes(), '3,5,7');
    expect(axes()).toHaveValue('3,5,7');
    fireEvent.click(dot(/^5\/4/));
    expect(axes()).toHaveValue('3,5,7');
    expect(within(rail()).getByRole('tab', { name: /Lattice/ })).toHaveTextContent('2D 3·5·7');
    // Auto again: back to the best fit of the new subset
    type(axes(), 'auto');
    expect(axes()).toHaveValue('auto');
    // 1/1 11/8 13/8 3/2 5/4: 3 5 11 and 3 11 13 both hold 4 of 5 at the same distance; the default order picks 3 5 11
    expect(within(rail()).getByRole('tab', { name: /Lattice/ })).toHaveTextContent('2D 3·5·11');
  });
});

describe('subset polygon on the ring', () => {
  it('is drawn under the chord polygon, joins the selected notes, follows clicks, and exists in the Fifths view', () => {
    render(
      <LabProvider>
        <RingPanel />
        <SubsetRow />
      </LabProvider>
    );
    const polys = [...ring().querySelectorAll('polygon')];
    expect(polys).toHaveLength(2);
    expect(polys[0]).toHaveAttribute('data-testid', 'subset-polygon');

    expect(polygonPoints()).toBe(8);
    fireEvent.click(dot(/^5\/4/));
    expect(polygonPoints()).toBe(7);
    fireEvent.click(screen.getByRole('button', { name: 'None' }));
    expect(polygonPoints()).toBe(0);
    fireEvent.click(dot(/^1\/1/));
    fireEvent.click(dot(/^3\/2/));
    fireEvent.click(dot(/^5\/4/));
    expect(polygonPoints()).toBe(3);
    fireEvent.click(screen.getByRole('radio', { name: 'Fifths' }));
    expect(polygonPoints()).toBe(3);
  });
});

describe('pin color', () => {
  it('a pinned note gets a pin ring (not the selection outline) on the ring and the 2D lattice', () => {
    render(
      <LabProvider initial={makeLabState({ panel: 'viz1' })}>
        <RingPanel />
        <VisualizerPanel id="viz1" />
      </LabProvider>
    );
    expect(ring().querySelector('circle[class*="pinRing"]')).toBeNull();
    fireEvent.click(dot(/^5\/4/), { altKey: true });
    expect(ring().querySelectorAll('circle[class*="pinRing"]')).toHaveLength(1);
    const lattice = screen.getByRole('group', { name: /^Lattice of the field/ });
    expect(lattice.querySelectorAll('circle[class*="pinRing"]')).toHaveLength(1);
    // Alt+click in the lattice pins another note without toggling it
    const ringBefore = ring().getAttribute('aria-label');
    fireEvent.click(within(lattice).getByRole('button', { name: /^3\/2/ }), { altKey: true });
    expect(ring().getAttribute('aria-label')).toBe(ringBefore);
    expect(lattice.querySelectorAll('circle[class*="pinRing"]')).toHaveLength(1);
    // a plain click toggles and does not move the pin
    fireEvent.click(within(lattice).getByRole('button', { name: /^7\/4/ }));
    expect(ring().getAttribute('aria-label')).not.toBe(ringBefore);
    expect(within(ring()).getByRole('button', { name: /^3\/2/ })).toHaveAccessibleName(/pinned/);
  });

  it('the iso keyboard hex pins on Alt+click and toggles on a plain click', async () => {
    render(
      <LabProvider initial={makeLabState({ panel: 'viz2' })}>
        <RingPanel />
        <VisualizerPanel id="viz2" />
      </LabProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: /^View: Visualizer 2 – EDO fit/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Isomorphic keyboard' }));
    const keyboard = screen.getByRole('group', { name: /Isomorphic keyboard: hexagons/ });
    const hex = () => within(keyboard).getAllByRole('button', { name: /^3\/2/ })[0];
    const before = ring().getAttribute('aria-label');
    fireEvent.click(hex(), { altKey: true });
    expect(hex()).toHaveAttribute('data-pin', 'true');
    expect(ring().getAttribute('aria-label')).toBe(before);
    fireEvent.click(hex());
    expect(ring().getAttribute('aria-label')).not.toBe(before);
    expect(hex()).toHaveAttribute('data-pin', 'true');
  });
});

describe('chord templates editor', () => {
  const openEditor = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Edit templates' }));
    return screen.findByRole('dialog');
  };

  it('edits a family, stores it, and the chord rows regroup', async () => {
    render(
      <LabProvider>
        <ChordsPanel />
      </LabProvider>
    );
    const dialog = await openEditor();
    expect(within(dialog).getAllByRole('textbox', { name: /ratios$/ })).toHaveLength(12);
    type(within(dialog).getByRole('textbox', { name: 'Template 1 family' }), 'Bright');
    await settle();
    expect(
      (stored(KEY_CHORDFINDER) as { templates: { text: string; family?: string }[] }).templates[0]
    ).toMatchObject({ text: '4:5:6', family: 'Bright' });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('group', { name: 'Triads, Bright' })).toBeInTheDocument();
  });

  it('adds a template, flags an unreadable one, removes one, resets, and survives a reload', async () => {
    const { unmount } = render(
      <LabProvider>
        <ChordsPanel />
      </LabProvider>
    );
    const dialog = await openEditor();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add template' }));
    expect(within(dialog).getAllByRole('textbox', { name: /ratios$/ })).toHaveLength(13);
    type(within(dialog).getByRole('textbox', { name: 'Template 13 ratios' }), '8:10:12:14');
    await settle();
    type(within(dialog).getByRole('textbox', { name: 'Template 13 family' }), 'Mine');
    await settle();
    // an unreadable template is flagged and the finder skips it
    type(within(dialog).getByRole('textbox', { name: 'Template 2 ratios' }), 'nonsense');
    await settle();
    expect(within(dialog).getByText(/is not a template/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Remove 3:5:7 triad/ }));
    const saved = stored(KEY_CHORDFINDER) as { templates: { text: string }[] };
    expect(saved.templates.map((t) => t.text)).toContain('8:10:12:14');
    expect(saved.templates.map((t) => t.text)).not.toContain('3:5:7');
    unmount();

    // a reload shows the edited list
    render(
      <LabProvider>
        <ChordsPanel />
      </LabProvider>
    );
    const again = await openEditor();
    expect(within(again).getAllByRole('textbox', { name: /ratios$/ })).toHaveLength(12);
    expect(within(again).getByDisplayValue('8:10:12:14')).toBeInTheDocument();
    fireEvent.click(within(again).getByRole('button', { name: 'Reset list' }));
    expect(within(again).getAllByRole('textbox', { name: /ratios$/ })).toHaveLength(12);
    expect(within(again).queryByDisplayValue('8:10:12:14')).toBeNull();
    expect(within(again).getByDisplayValue('3:5:7')).toBeInTheDocument();
  });

  it('bad stored data falls back to the defaults', async () => {
    window.localStorage.setItem(KEY_CHORDFINDER, '{"templates":[1,2,"x"]}');
    render(
      <LabProvider>
        <ChordsPanel />
      </LabProvider>
    );
    const dialog = await openEditor();
    expect(within(dialog).getAllByRole('textbox', { name: /ratios$/ })).toHaveLength(12);
  });
});

describe('glossary', () => {
  function GlossaryHost() {
    const [open, setOpen] = useState(false);
    return (
      <LabProvider>
        <TopBar onGlossary={() => setOpen(true)} />
        <GlossaryDrawer opened={open} onClose={() => setOpen(false)} />
      </LabProvider>
    );
  }

  it('lists every entry, filters by what you type, has new entries, and see-also links jump', async () => {
    render(<GlossaryHost />);
    fireEvent.click(screen.getByRole('button', { name: 'Glossary' }));
    const dialog = await screen.findByRole('dialog', { name: 'Glossary' });
    const search = within(dialog).getByRole('textbox', { name: 'Search the glossary' });
    const total = within(dialog).getAllByRole('term').length;
    expect(total).toBeGreaterThan(100);
    type(search, 'comma');
    const some = within(dialog).getAllByRole('term').length;
    expect(some).toBeGreaterThan(0);
    expect(some).toBeLessThan(total);
    type(search, 'zzzzqq');
    expect(within(dialog).queryAllByRole('term')).toHaveLength(0);
    expect(within(dialog).getByText(/No entry matches/)).toBeInTheDocument();

    type(search, 'prime-power');
    expect(within(dialog).getByText(/Prime-power chip/)).toBeInTheDocument();
    const see = within(dialog).getAllByRole('button', { name: /Off-axis notes/ })[0];
    fireEvent.click(see);
    await waitFor(() => expect(within(dialog).getAllByRole('term').length).toBeGreaterThan(5));
  });
});

describe('.scl import', () => {
  const file = (text: string) => new File([text], 'x.scl', { type: 'text/plain' });
  const load = async (text: string) => {
    const before = ring().getAttribute('aria-label');
    const input = screen.getByLabelText('Scala file') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file(text)], configurable: true });
    fireEvent.change(input);
    await settle();
    return before;
  };

  it('rejects empty or unreadable files inline, and loads a valid file as a custom list', async () => {
    render(
      <LabProvider>
        <GeneratorColumn />
        <RingPanel />
        <FieldCompact />
      </LabProvider>
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Cust' }));

    const before = await load('! empty\nnothing here\n 0\n');
    expect(screen.getByRole('alert')).toHaveTextContent('That file has no pitches.');
    expect(ring().getAttribute('aria-label')).toBe(before);

    await load('bad\n 2\n 9/8\n banana\n');
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);

    await load('! t.scl\nmy scale\n 3\n!\n 9/8\n 5/4\n 2/1\n');
    expect(screen.queryByText('That file has no pitches.')).toBeNull();
    const table = screen.getByRole('table', { name: 'Field notes' });
    for (const r of ['1/1', '9/8', '5/4']) {
      expect(within(table).getByText(r)).toBeInTheDocument();
    }
    expect(within(table).queryByText('3/2')).toBeNull();
  });
});

describe('Keys & Modes: click to select', () => {
  it('a complete key ring makes that key the subset with its root as the mode root; an incomplete one selects what the field has', () => {
    render(
      <LabProvider initial={makeLabState({ sel: [0, 2] })}>
        <RingPanel />
        <SubsetRow />
        <KeysPanel />
      </LabProvider>
    );
    const keys = screen.getByRole('list', { name: 'Keys' });
    // 1/1 + 5/4 moved to 3/2 gives 3/2 + 15/8, both in the field
    const onFifth = within(keys).getByRole('button', {
      name: /^Key on 3\/2: the whole scale fits/,
    });
    expect(onFifth).toBeEnabled();
    const onSecond = within(keys).getByRole('button', { name: /^Key on 9\/8: 1 scale note/ });
    expect(onSecond).toBeEnabled();
    expect(onSecond).toHaveAttribute('data-complete', 'false');
    expect(onFifth).toHaveAttribute('data-complete', 'true');
    fireEvent.click(onFifth);
    expect(ring().getAttribute('aria-label')).toMatch(/2 of 8 notes selected/);
    expect(dot(/^3\/2/)).toHaveAccessibleName(/in subset/);
    expect(dot(/^15\/8/)).toHaveAccessibleName(/in subset/);
    expect(dot(/^1\/1/)).not.toHaveAccessibleName(/in subset/);
    // the root of the mode is 3/2
    expect(screen.getByText(/mode/, { selector: 'span' })).toHaveTextContent(/3\/2/);
  });

  it('clicking a heat-grid row makes that mode current', () => {
    render(
      <LabProvider>
        <SubsetRow />
        <ModesPanel />
      </LabProvider>
    );
    const grid = screen.getByRole('group', { name: 'Mode by degree heat grid' });
    const rows = within(grid).getAllByRole('button');
    fireEvent.click(rows[2]);
    expect(screen.getByText(/mode/, { selector: 'span' })).toHaveTextContent(/5\/4/);
  });
});
