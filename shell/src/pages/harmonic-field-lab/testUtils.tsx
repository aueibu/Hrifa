/**
 * Helpers for page tests that drive the preset browser and the subset rows (shared by the lab's page tests).
 * The popovers render synchronously under `fireEvent`, so these never wait on timers (they also work with fake timers);
 * they are async only so a caller can `await` them like any other step.
 */
import { fireEvent, screen, within } from '@test-utils';
import { browserStorage, readStorageItem, writeStorageItem } from '../../lib/core';
import { presetByName } from './state/generate';
import {
  initialState,
  labReducer,
  type Action,
  type LabState,
  type UiSettings,
} from './state/labState';
import type { Layout, PanelId } from './state/layout';
import { KEY_LAYOUT, KEY_SETTINGS, saveTabs } from './state/persist';

export const presetButton = () => screen.getByRole('button', { name: /^Preset:/ });

/** Open the Preset browser (when closed) and return its search box. */
export function openBrowser(): HTMLElement {
  if (!screen.queryByRole('combobox', { name: 'Search presets' })) {
    fireEvent.click(presetButton());
  }
  return screen.getByRole('combobox', { name: 'Search presets' });
}

/** Pick a preset by typing its name into the browser's search box and clicking its result row. */
export function pickPresetNow(name: string) {
  fireEvent.change(openBrowser(), { target: { value: name } });
  const row = within(screen.getByRole('listbox', { name: 'Preset search results' }))
    .getAllByRole('option')
    .find((r) => r.textContent?.startsWith(name));
  if (!row) {
    throw new Error(`No preset result starts with ${name}`);
  }
  fireEvent.click(row);
}
export async function pickPreset(name: string) {
  pickPresetNow(name);
}

export const subsetList = () => screen.getByRole('list', { name: 'Saved subsets list' });

/** Press Add, then rename the row it made (the flashing one) to `name`. */
export function addSubsetNamedNow(name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Add subset' }));
  const li = subsetList().querySelector('[data-flash]');
  if (!li) {
    throw new Error('Add made no highlighted row');
  }
  fireEvent.click(within(li as HTMLElement).getByRole('button', { name: /^Rename / }));
  const box = screen.getByRole('textbox', { name: 'New name' });
  fireEvent.change(box, { target: { value: name } });
  fireEvent.keyDown(box, { key: 'Enter' });
}
export async function addSubsetNamed(name: string) {
  addSubsetNamedNow(name);
}

/** M8i: store `ui.groupShapes: false` before a render, so a 12-EDO test sees every per-root chord card as before grouping existed. */
export function ungroupShapes() {
  window.localStorage.setItem(KEY_SETTINGS, JSON.stringify({ groupShapes: false }));
}

export interface LabSeedOptions {
  preset?: string;
  sel?: readonly number[];
  mode?: number;
  panel?: PanelId;
  ui?: Partial<UiSettings>;
  layout?: Layout;
  actions?: readonly Action[];
}

/** Build a `LabState` through `labReducer` for seeding page tests or `<LabProvider initial={...}>`. */
export function makeLabState(opts: LabSeedOptions = {}): LabState {
  let state = initialState();
  if (opts.preset !== undefined) {
    if (!presetByName(opts.preset)) {
      throw new Error(`Unknown preset: ${opts.preset}`);
    }
    state = labReducer(state, { type: 'gen/preset', name: opts.preset });
  }
  if (opts.sel !== undefined) {
    const n = state.tabs[0].field.length;
    for (const i of opts.sel) {
      if (!Number.isInteger(i) || i < 0 || i >= n) {
        throw new Error(`Invalid sel index ${i} for field of length ${n}`);
      }
    }
    state = labReducer(state, { type: 'sel/set', idx: [...opts.sel], mode: opts.mode });
  } else if (opts.mode !== undefined) {
    state = labReducer(state, { type: 'mode/set', mode: opts.mode });
  }
  if (opts.panel !== undefined || opts.ui !== undefined) {
    state = labReducer(state, {
      type: 'ui',
      patch: {
        ...(opts.ui ?? {}),
        ...(opts.panel !== undefined ? { panel: opts.panel } : {}),
      },
    });
  }
  if (opts.layout !== undefined) {
    state = { ...state, layout: opts.layout };
  }
  if (opts.actions) {
    for (const action of opts.actions) {
      state = labReducer(state, action);
    }
  }
  return state;
}

/**
 * Seed browser storage before `render(<HarmonicFieldLabPage />)` so tests start directly in the target preset,
 * subset, mode, panel, or layout without clicking through the UI. Writes `KEY_SETTINGS` only when `panel` or `ui` is
 * given (merging onto any existing JSON so `ungroupShapes()` stays intact and mount-clean tests see no extra write).
 */
export function seedLabState(opts: Omit<LabSeedOptions, 'actions'> = {}): LabState {
  const state = makeLabState(opts);
  const storage = browserStorage();
  if (opts.preset !== undefined || opts.sel !== undefined || opts.mode !== undefined) {
    saveTabs(state.tabs, state.active);
  }
  if (opts.layout !== undefined) {
    writeStorageItem(storage, KEY_LAYOUT, JSON.stringify(opts.layout));
  }
  if (opts.panel !== undefined || opts.ui !== undefined) {
    const raw = readStorageItem(storage, KEY_SETTINGS);
    let prev: Record<string, unknown> = {};
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          prev = parsed as Record<string, unknown>;
        }
      } catch {
        // ignore malformed existing settings
      }
    }
    writeStorageItem(
      storage,
      KEY_SETTINGS,
      JSON.stringify({
        ...prev,
        ...(opts.ui ?? {}),
        ...(opts.panel !== undefined ? { panel: opts.panel } : {}),
      })
    );
  }
  return state;
}
