import { act, fireEvent, render, screen, userEvent, waitFor, within } from '@test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { CompositionSettingsProvider } from '../compositionSettings';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { DeskProvider, useDesk } from '../desk';
import { seedDesk } from '../deskTestUtils';
import { resetHistory } from '../history';
import { HARMONIC_SOLIDIFY_ID, SNAP_TO_PITCH_SET_ID, TRANSPOSE_ID } from '../scene/modifiers';
import { writeSceneSession } from '../scene/sceneSession';
import {
  collectionBlock,
  modifierOf,
  notesBlock,
  objectBlock,
  sceneBlock,
  trackBlock,
} from '../scene/sceneTestHelpers';
import { objectDataOf } from '../scene/sceneTypes';
import { ModifierChainStrip } from './ModifierChainStrip';

let desk: ReturnType<typeof useDesk>;

function StripHarness({ dataBlockId }: { dataBlockId: string }) {
  desk = useDesk();
  return <ModifierChainStrip dataBlockId={dataBlockId} />;
}

async function renderStrip(blocks: readonly StoredDataBlock[], dataBlockId: string) {
  await seedDesk([...blocks]);
  render(
    <CompositionSettingsProvider>
      <DeskProvider>
        <StripHarness dataBlockId={dataBlockId} />
      </DeskProvider>
    </CompositionSettingsProvider>
  );
  await waitFor(() => expect(desk.loading).toBe(false));
}

beforeEach(() => {
  localStorage.clear();
  resetHistory();
  writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'obj-1' });
});

describe('ModifierChainStrip & ModifierPopover', () => {
  it('renders null when no scene Object references dataBlockId', async () => {
    const notes = notesBlock('notes-solo', [{ at: 0, pitches: [6000] }], 'Solo Notes');
    await renderStrip([notes], 'notes-solo');

    expect(screen.queryByLabelText('Modifier chain')).toBeNull();
    expect(screen.queryByRole('button', { name: /Add Modifier/ })).toBeNull();
  });

  it('renders bottom modifier chips with generic summaries and Add Modifier menu', async () => {
    const notes = notesBlock('notes-1', [{ at: 0, pitches: [6000] }], 'Lead');
    const obj = objectBlock(
      'obj-1',
      {
        primaryDataRef: { id: 'notes-1' },
        trackRef: { id: 'track-1' },
        modifiers: [
          modifierOf('mod-1', TRANSPOSE_ID, {}, { unit: 'cents', cents: 250 }),
          modifierOf('mod-2', HARMONIC_SOLIDIFY_ID, {}, { count: 4 }),
        ],
      },
      'Lead Clip'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    await renderStrip([scene, col, track, obj, notes], 'notes-1');

    const strip = await screen.findByLabelText('Modifier chain');
    expect(within(strip).getByRole('button', { name: /Transpose/ })).toHaveTextContent('Cents');
    expect(within(strip).getByRole('button', { name: /Harmonic Solidify/ })).toHaveTextContent('4');
    expect(within(strip).getByRole('button', { name: /Add Modifier/ })).toBeEnabled();
  });

  it('opens popover on chip click, updates params, mutes, and closes on Escape', async () => {
    const notes = notesBlock('notes-1', [{ at: 0, pitches: [6000] }], 'Lead');
    const obj = objectBlock(
      'obj-1',
      {
        primaryDataRef: { id: 'notes-1' },
        trackRef: { id: 'track-1' },
        modifiers: [modifierOf('mod-1', TRANSPOSE_ID, {}, { unit: 'cents', cents: 200 })],
      },
      'Lead Clip'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    await renderStrip([scene, col, track, obj, notes], 'notes-1');

    const chip = await screen.findByRole('button', { name: /Transpose/ });
    await userEvent.click(chip);

    const dialog = await screen.findByRole('dialog', { name: 'Transpose modifier' });
    const spin = within(dialog).getByRole('spinbutton', { name: 'Cents of Transpose' });
    fireEvent.pointerDown(spin, { button: 0, clientX: 10 });
    fireEvent.pointerUp(spin, { button: 0, clientX: 10, ctrlKey: true });
    const input = await within(dialog).findByRole('textbox', { name: 'Cents of Transpose' });
    fireEvent.change(input, { target: { value: '500' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      const updated = objectDataOf(desk.allDataBlocks.find((b) => b.id === 'obj-1'));
      expect(updated?.modifiers[0].params.cents).toBe(500);
    });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Mute Transpose' }));
    await waitFor(() => {
      const updated = objectDataOf(desk.allDataBlocks.find((b) => b.id === 'obj-1'));
      expect(updated?.modifiers[0].mute).toBe(true);
    });

    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Transpose modifier' })).toBeNull();
    });
  });

  it('adds Harmonic Solidify from Add Modifier menu and auto-opens its popover controls', async () => {
    const notes = notesBlock('notes-1', [{ at: 0, pitches: [6000] }], 'Lead');
    const obj = objectBlock(
      'obj-1',
      {
        primaryDataRef: { id: 'notes-1' },
        trackRef: { id: 'track-1' },
        modifiers: [],
      },
      'Lead Clip'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    await renderStrip([scene, col, track, obj, notes], 'notes-1');

    await userEvent.click(await screen.findByRole('button', { name: /Add Modifier/ }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Harmonic Solidify' }));

    const dialog = await screen.findByRole('dialog', { name: 'Harmonic Solidify modifier' });
    expect(
      within(dialog).getByRole('spinbutton', { name: 'Anchor harmonic of Harmonic Solidify' })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('spinbutton', { name: 'Voices of Harmonic Solidify' })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('spinbutton', { name: 'Stride of Harmonic Solidify' })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('spinbutton', { name: 'Velocity taper of Harmonic Solidify' })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('spinbutton', { name: 'Strum span of Harmonic Solidify' })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('spinbutton', { name: 'Strum skew of Harmonic Solidify' })
    ).toBeInTheDocument();

    const updated = objectDataOf(desk.allDataBlocks.find((b) => b.id === 'obj-1'));
    expect(updated?.modifiers).toHaveLength(1);
    expect(updated?.modifiers[0].type).toBe(HARMONIC_SOLIDIFY_ID);
  });

  it('removes a modifier from its popover and closes the popover', async () => {
    const notes = notesBlock('notes-1', [{ at: 0, pitches: [6000] }], 'Lead');
    const obj = objectBlock(
      'obj-1',
      {
        primaryDataRef: { id: 'notes-1' },
        trackRef: { id: 'track-1' },
        modifiers: [modifierOf('mod-1', TRANSPOSE_ID, {}, { unit: 'cents', cents: 100 })],
      },
      'Lead Clip'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    await renderStrip([scene, col, track, obj, notes], 'notes-1');

    await userEvent.click(await screen.findByRole('button', { name: /Transpose/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Transpose modifier' });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove Transpose' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Transpose modifier' })).toBeNull();
      const updated = objectDataOf(desk.allDataBlocks.find((b) => b.id === 'obj-1'));
      expect(updated?.modifiers).toHaveLength(0);
    });
  });

  it('reorders modifiers by horizontal drag and closes popover on outside click only', async () => {
    const notes = notesBlock('notes-1', [{ at: 0, pitches: [6000] }], 'Lead');
    const obj = objectBlock(
      'obj-1',
      {
        primaryDataRef: { id: 'notes-1' },
        trackRef: { id: 'track-1' },
        modifiers: [
          modifierOf('mod-1', TRANSPOSE_ID, {}, { unit: 'cents', cents: 100 }),
          modifierOf('mod-2', HARMONIC_SOLIDIFY_ID, {}, { count: 4 }),
        ],
      },
      'Lead Clip'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    await renderStrip([scene, col, track, obj, notes], 'notes-1');

    const transposeChip = await screen.findByRole('button', { name: /Transpose/ });
    const solidifyChip = await screen.findByRole('button', { name: /Harmonic Solidify/ });

    // Drag Transpose after Harmonic Solidify
    fireEvent.dragStart(transposeChip);
    const dragOverEvt = new Event('dragover', { bubbles: true, cancelable: true });
    Object.defineProperty(dragOverEvt, 'clientX', { value: 200 });
    fireEvent(solidifyChip, dragOverEvt);
    fireEvent.drop(solidifyChip);

    await waitFor(() => {
      const updated = objectDataOf(desk.allDataBlocks.find((b) => b.id === 'obj-1'));
      expect(updated?.modifiers.map((m) => m.id)).toEqual(['mod-2', 'mod-1']);
    });

    // Open popover, verify clicking a Mantine dropdown portal does NOT close it, outside click DOES
    await userEvent.click(await screen.findByRole('button', { name: /Transpose/ }));
    expect(await screen.findByRole('dialog', { name: 'Transpose modifier' })).toBeInTheDocument();

    const portalDropdown = document.createElement('div');
    portalDropdown.className = 'mantine-Combobox-dropdown';
    document.body.appendChild(portalDropdown);
    fireEvent.pointerDown(portalDropdown);
    expect(screen.getByRole('dialog', { name: 'Transpose modifier' })).toBeInTheDocument();
    portalDropdown.remove();

    fireEvent.pointerDown(document.body);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Transpose modifier' })).toBeNull();
    });
  });

  it('keeps popover open on Escape while typing in a ScrubNumber and supports refSlots without DataBlockOpsProvider', async () => {
    const notes = notesBlock('notes-1', [{ at: 0, pitches: [6000] }], 'Lead');
    const obj = objectBlock(
      'obj-1',
      {
        primaryDataRef: { id: 'notes-1' },
        trackRef: { id: 'track-1' },
        modifiers: [
          modifierOf('mod-1', TRANSPOSE_ID, {}, { unit: 'cents', cents: 200 }),
          modifierOf('mod-2', SNAP_TO_PITCH_SET_ID, {}, {}),
        ],
      },
      'Lead Clip'
    );
    const track = trackBlock('track-1', false, 'Track 1');
    const col = collectionBlock('col-1', ['track-1', 'obj-1']);
    const scene = sceneBlock('scene-1', 'col-1');

    await renderStrip([scene, col, track, obj, notes], 'notes-1');

    // Escape while typing in ScrubNumber cancels edit without closing the popover
    await userEvent.click(await screen.findByRole('button', { name: /Transpose/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Transpose modifier' });
    const spin = within(dialog).getByRole('spinbutton', { name: 'Cents of Transpose' });
    fireEvent.pointerDown(spin, { button: 0, clientX: 10 });
    fireEvent.pointerUp(spin, { button: 0, clientX: 10, ctrlKey: true });
    const input = await within(dialog).findByRole('textbox', { name: 'Cents of Transpose' });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Transpose modifier' })).toBeInTheDocument();

    // Ref slot renders DataBlockMenu + KitScope cleanly without an outer DataBlockOpsProvider
    await userEvent.click(await screen.findByRole('button', { name: /Snap to Pitch Set/ }));
    const snapDialog = await screen.findByRole('dialog', { name: 'Snap to Pitch Set modifier' });
    expect(
      within(snapDialog).getByRole('button', { name: 'Pitch set of Snap to Pitch Set' })
    ).toBeInTheDocument();
  });
});
