import { fireEvent, render, screen } from '@test-utils';
import { describe, expect, it, vi } from 'vitest';
import { silentAudioEngine } from '../audio/audioTestUtils';
import { INSERT_FX_REGISTRY } from '../audio/insertFxRegistry';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { sceneBlock, trackBlock } from '../scene/sceneTestHelpers';
import { sceneDataOf, trackDataOf, type TrackData } from '../scene/sceneTypes';
import { ChannelStripInspector, MasterChannelInspector } from './ChannelStripInspector';

describe('ChannelStripInspector', () => {
  it('renders generic InsertFx controls from INSERT_FX_REGISTRY and updates Gain/Synth/FX', async () => {
    let blocks: readonly StoredDataBlock[] = [trackBlock('t1', false, 'Lead')];
    const apply = vi.fn(
      (
        fn: (list: readonly StoredDataBlock[]) => {
          ok: boolean;
          blocks?: readonly StoredDataBlock[];
        }
      ) => {
        const res = fn(blocks);
        if (res.ok && res.blocks) {
          blocks = res.blocks;
        }
      }
    );

    const track = (): TrackData => trackDataOf(blocks[0])!;

    const { rerender } = render(
      <ChannelStripInspector
        busId="t1"
        sceneId="s1"
        track={track()}
        disabled={false}
        apply={apply}
      />
    );

    // Toggle -∞ gain floor
    fireEvent.click(screen.getByRole('button', { name: '-∞' }));
    expect(track().gainDb).toBeNull();

    // Select Delay insert dynamically from pure registry metadata
    const combo = screen.getByPlaceholderText('+ Select FX');
    fireEvent.click(combo);
    fireEvent.click(await screen.findByText(INSERT_FX_REGISTRY.delay.label));
    expect(track().inserts).toHaveLength(1);
    expect(track().inserts?.[0].type).toBe('delay');

    rerender(
      <ChannelStripInspector
        busId="t1"
        sceneId="s1"
        track={track()}
        disabled={false}
        apply={apply}
      />
    );

    // Every parameter declared in INSERT_FX_REGISTRY.delay renders automatically
    for (const spec of INSERT_FX_REGISTRY.delay.params) {
      expect(screen.getByLabelText(`Delay ${spec.label}`)).toBeInTheDocument();
    }
  });

  it('adds, bypasses, reorders and removes Master Insert FX', async () => {
    let blocks: readonly StoredDataBlock[] = [sceneBlock('s1', null)];
    const apply = vi.fn(
      (
        fn: (list: readonly StoredDataBlock[]) => {
          ok: boolean;
          blocks?: readonly StoredDataBlock[];
        }
      ) => {
        const res = fn(blocks);
        if (res.ok && res.blocks) {
          blocks = res.blocks;
        }
      }
    );
    const inserts = () => sceneDataOf(blocks[0])?.masterInserts ?? [];
    const draw = () => (
      <MasterChannelInspector
        sceneId="s1"
        scene={sceneDataOf(blocks[0])!}
        disabled={false}
        apply={apply}
      />
    );
    const { rerender } = render(draw());

    for (const type of ['delay', 'filter'] as const) {
      fireEvent.click(screen.getByPlaceholderText('+ Select FX'));
      fireEvent.click(await screen.findByText(INSERT_FX_REGISTRY[type].label));
      rerender(draw());
    }
    expect(inserts().map((slot) => slot.type)).toEqual(['delay', 'filter']);

    fireEvent.click(
      screen.getByRole('button', { name: `Bypass ${INSERT_FX_REGISTRY.delay.label}` })
    );
    expect(inserts()[0].enabled).toBe(false);
    rerender(draw());

    // Drag the second card onto the top half of the first one.
    const [first, second] = screen.getAllByTestId(/^insert-fx-/);
    fireEvent.dragStart(second.querySelector('[draggable="true"]')!);
    fireEvent.dragOver(first);
    fireEvent.drop(first);
    expect(inserts().map((slot) => slot.type)).toEqual(['filter', 'delay']);
    rerender(draw());

    fireEvent.click(
      screen.getByRole('button', { name: `Remove ${INSERT_FX_REGISTRY.filter.label}` })
    );
    expect(inserts().map((slot) => slot.type)).toEqual(['delay']);
  });

  it('shows Track Clef selector on non-return tracks, updates clef via setTrackClef, and hides it on returns', async () => {
    const baseReturn = trackBlock('ret1', false, 'Reverb');
    const returnTrack: StoredDataBlock = {
      ...baseReturn,
      payload: {
        kind: 'record',
        data: { ...trackDataOf(baseReturn)!, isReturn: true },
      },
    };
    let blocks: readonly StoredDataBlock[] = [trackBlock('t1', false, 'Guitar'), returnTrack];
    const apply = vi.fn(
      (
        fn: (list: readonly StoredDataBlock[]) => {
          ok: boolean;
          blocks?: readonly StoredDataBlock[];
        }
      ) => {
        const res = fn(blocks);
        if (res.ok && res.blocks) {
          blocks = res.blocks;
        }
      }
    );

    const { rerender } = render(
      <ChannelStripInspector
        busId="t1"
        sceneId="s1"
        track={trackDataOf(blocks[0])!}
        disabled={false}
        apply={apply}
      />
    );

    const clefInput = screen.getByDisplayValue('Auto (by range)');
    fireEvent.click(clefInput);
    fireEvent.click(await screen.findByText('Treble 8vb'));
    expect(trackDataOf(blocks[0])?.clef).toBe('treble-8vb');

    rerender(
      <ChannelStripInspector
        busId="ret1"
        sceneId="s1"
        track={trackDataOf(blocks[1])!}
        disabled={false}
        apply={apply}
      />
    );
    expect(screen.queryByLabelText('Track clef')).toBeNull();
  });

  it('toggles send Pre/Post fader mode, preserves gainDb and preFader, and tints send bars by return color', () => {
    let blocks: readonly StoredDataBlock[] = [trackBlock('t1', false, 'Lead')];
    const apply = vi.fn(
      (
        fn: (list: readonly StoredDataBlock[]) => {
          ok: boolean;
          blocks?: readonly StoredDataBlock[];
        }
      ) => {
        const res = fn(blocks);
        if (res.ok && res.blocks) {
          blocks = res.blocks;
        }
      }
    );
    const setChannelParam = vi.fn();
    const engine = silentAudioEngine({ setChannelParam });
    const returns = [
      { id: 'ret1', name: 'Reverb', color: 'violet' as const },
      { id: 'ret2', name: 'Plain' },
    ];
    const draw = () => (
      <ChannelStripInspector
        busId="t1"
        sceneId="s1"
        hasScene
        returns={returns}
        track={trackDataOf(blocks[0])!}
        disabled={false}
        engine={engine}
        apply={apply}
      />
    );
    const { rerender } = render(draw());

    // Return color tint on ScrubNumber
    const revScrub = screen.getByRole('spinbutton', { name: 'Reverb Send' });
    expect(revScrub.style.getPropertyValue('--accent')).toBe('var(--track-violet)');
    expect(revScrub.style.getPropertyValue('--accent-border')).toBe('var(--track-violet)');
    expect(revScrub.style.getPropertyValue('--accent-line')).toBe('var(--track-violet)');
    const plainScrub = screen.getByRole('spinbutton', { name: 'Plain Send' });
    expect(plainScrub.style.getPropertyValue('--accent')).toBe('');

    // Default Post-fader state
    const revPreBtn = screen.getByRole('button', { name: 'Reverb send mode' });
    expect(revPreBtn).toHaveAttribute('aria-pressed', 'false');
    expect(revPreBtn).toHaveTextContent('Post');

    // Toggle to Pre-fader when no send entry exists yet
    fireEvent.click(revPreBtn);
    expect(setChannelParam).toHaveBeenCalledWith('t1', 'send-pre:ret1', true);
    expect(trackDataOf(blocks[0])?.sends).toEqual([
      { id: 'send-ret1', targetBusId: 'ret1', gainDb: null, preFader: true },
    ]);
    rerender(draw());
    const revPreBtnOn = screen.getByRole('button', { name: 'Reverb send mode' });
    expect(revPreBtnOn).toHaveAttribute('aria-pressed', 'true');
    expect(revPreBtnOn).toHaveTextContent('Pre');

    // Changing send level via ArrowUp preserves preFader: true
    fireEvent.keyDown(screen.getByRole('spinbutton', { name: 'Reverb Send' }), { key: 'ArrowUp' });
    const afterLevel = trackDataOf(blocks[0])?.sends?.find((s) => s.targetBusId === 'ret1');
    expect(afterLevel?.gainDb).not.toBeNull();
    expect(afterLevel?.preFader).toBe(true);

    // Toggle back to Post-fader preserves existing gainDb
    rerender(draw());
    fireEvent.click(screen.getByRole('button', { name: 'Reverb send mode' }));
    expect(setChannelParam).toHaveBeenCalledWith('t1', 'send-pre:ret1', false);
    const afterPost = trackDataOf(blocks[0])?.sends?.find((s) => s.targetBusId === 'ret1');
    expect(afterPost?.gainDb).toBe(afterLevel?.gainDb);
    expect(afterPost?.preFader).toBe(false);
  });
});
