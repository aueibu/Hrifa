import { fireEvent, render, screen, userEvent, waitFor, within } from '@test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { AudioEngineProvider } from '../audio/AudioEngineProvider';
import { silentAudioEngine } from '../audio/audioTestUtils';
import { CompositionSettingsProvider } from '../compositionSettings';
import type { StoredDataBlock } from '../dataBlocks/registry';
import { DeskProvider } from '../desk';
import { resetHistory } from '../history';
import { MASTER_SELECTION_ID, writeSceneSession } from '../scene/sceneSession';
import {
  collectionBlock,
  objectBlock,
  returnTrackBlock,
  sceneBlock,
  trackBlock,
} from '../scene/sceneTestHelpers';
import { OutlinerPanel } from './OutlinerPanel';
import { mockEngine, mockEngineState } from './sceneEngineMock';

const sceneTestEngine = () =>
  Object.defineProperties(silentAudioEngine(), Object.getOwnPropertyDescriptors(mockEngine));

function renderOutliner(blocks: StoredDataBlock[], selectedId: string | null = null) {
  writeSceneSession({ activeSceneId: blocks.some((b) => b.id === 's') ? 's' : null, selectedId });
  render(
    <AudioEngineProvider engine={sceneTestEngine()}>
      <CompositionSettingsProvider>
        <DeskProvider initialDataBlocks={blocks}>
          <OutlinerPanel />
        </DeskProvider>
      </CompositionSettingsProvider>
    </AudioEngineProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  resetHistory();
  mockEngineState.reset();
});

describe('OutlinerPanel sticky Returns & Master footer (M3c)', () => {
  const fullScene = (): StoredDataBlock[] => [
    sceneBlock('s', 'root'),
    collectionBlock('root', ['col', 't1', 'ret1', 'ret2']),
    collectionBlock('col', ['t0'], {}, 'Strings'),
    trackBlock('t0', false, 'Violin'),
    trackBlock('t1', false, 'Piano'),
    objectBlock('o1', { start: 0, duration: 4, trackRef: { id: 't1' } }, 'Theme'),
    returnTrackBlock('ret1', 'Reverb'),
    returnTrackBlock('ret2', 'Delay'),
  ];

  it('places regular collections/tracks/objects in the scrollable body and Return tracks + Master in the pinned footer', () => {
    renderOutliner(fullScene());
    const body = screen.getByTestId('outliner-scroll-body');
    const footer = screen.getByTestId('outliner-pinned-footer');

    expect(within(body).getByRole('treeitem', { name: /Strings/ })).toBeInTheDocument();
    expect(within(body).getByRole('treeitem', { name: /Violin/ })).toBeInTheDocument();
    expect(within(body).getByRole('treeitem', { name: /Piano/ })).toBeInTheDocument();
    expect(within(body).getByRole('treeitem', { name: /Theme/ })).toBeInTheDocument();
    expect(within(body).queryByRole('treeitem', { name: /Reverb/ })).toBeNull();
    expect(within(body).queryByRole('treeitem', { name: /Delay/ })).toBeNull();
    expect(within(body).queryByRole('treeitem', { name: /Master/ })).toBeNull();

    const footerItems = within(footer).getAllByRole('treeitem');
    expect(footerItems.map((el) => el.textContent)).toEqual(['ReverbSM', 'DelaySM', 'MasterM']);
    expect(footerItems[2]).toHaveAttribute('data-master-row');
  });

  it('traverses regular rows -> Return tracks -> Master seamlessly with ArrowDown and ArrowUp', async () => {
    renderOutliner(fullScene(), 'o1');
    const tree = screen.getByRole('tree', { name: 'Scene' });
    tree.focus();

    fireEvent.keyDown(tree, { key: 'ArrowDown' });
    await waitFor(() =>
      expect(screen.getByRole('treeitem', { name: /Reverb/ })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    );

    fireEvent.keyDown(tree, { key: 'ArrowDown' });
    await waitFor(() =>
      expect(screen.getByRole('treeitem', { name: /Delay/ })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    );

    fireEvent.keyDown(tree, { key: 'ArrowDown' });
    await waitFor(() => {
      const master = screen.getByRole('treeitem', { name: /Master/ });
      expect(master).toHaveAttribute('aria-selected', 'true');
      expect(JSON.parse(localStorage.getItem('hrifa.scene-session.v1') ?? '{}').selectedId).toBe(
        MASTER_SELECTION_ID
      );
    });

    // Clamps at Master on further ArrowDown, then walks back up through Returns into regular rows.
    fireEvent.keyDown(tree, { key: 'ArrowDown' });
    expect(screen.getByRole('treeitem', { name: /Master/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );

    fireEvent.keyDown(tree, { key: 'ArrowUp' });
    await waitFor(() =>
      expect(screen.getByRole('treeitem', { name: /Delay/ })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    );

    fireEvent.keyDown(tree, { key: 'ArrowUp' });
    await waitFor(() =>
      expect(screen.getByRole('treeitem', { name: /Reverb/ })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    );

    fireEvent.keyDown(tree, { key: 'ArrowUp' });
    await waitFor(() =>
      expect(screen.getByRole('treeitem', { name: /Theme/ })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    );
  });

  it('skips collapsed children during ArrowDown while still reaching Returns and Master', async () => {
    renderOutliner(fullScene(), 't1');
    await userEvent.click(screen.getByRole('button', { name: 'Collapse Piano' }));
    expect(screen.queryByRole('treeitem', { name: /Theme/ })).toBeNull();

    const tree = screen.getByRole('tree', { name: 'Scene' });
    tree.focus();
    fireEvent.keyDown(tree, { key: 'ArrowDown' });
    await waitFor(() =>
      expect(screen.getByRole('treeitem', { name: /Reverb/ })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    );
  });

  it('keeps F2 rename and Mute interactions intact on Return tracks inside the footer', async () => {
    renderOutliner(fullScene(), 'ret1');
    const tree = screen.getByRole('tree', { name: 'Scene' });
    tree.focus();

    fireEvent.keyDown(tree, { key: 'F2' });
    const renameInput = await screen.findByLabelText('Rename Reverb');
    await userEvent.clear(renameInput);
    await userEvent.type(renameInput, 'Hall{Enter}');
    await waitFor(() =>
      expect(
        within(screen.getByTestId('outliner-pinned-footer')).getByRole('treeitem', { name: /Hall/ })
      ).toBeInTheDocument()
    );

    const muteBtn = screen.getByRole('button', { name: 'Mute Hall' });
    await userEvent.click(muteBtn);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Mute Hall' })).toHaveAttribute(
        'aria-pressed',
        'true'
      )
    );
  });

  it('omits the pinned footer when no scene is selected', () => {
    renderOutliner([]);
    expect(screen.getByText('No scene yet.')).toBeInTheDocument();
    expect(screen.queryByTestId('outliner-pinned-footer')).toBeNull();
  });

  it('renders Master in the pinned footer for an empty scene', () => {
    renderOutliner([sceneBlock('s', 'root'), collectionBlock('root', [])]);
    expect(screen.getByText('Nothing in this scene yet.')).toBeInTheDocument();
    const emptyFooter = screen.getByTestId('outliner-pinned-footer');
    expect(within(emptyFooter).getAllByRole('treeitem')).toHaveLength(1);
    expect(within(emptyFooter).getByRole('treeitem', { name: /Master/ })).toBeInTheDocument();
  });

  it('shows "No tracks yet." in the body when a scene only has Return tracks', () => {
    renderOutliner([
      sceneBlock('s', 'root'),
      collectionBlock('root', ['ret1']),
      returnTrackBlock('ret1', 'Reverb'),
    ]);
    const body = screen.getByTestId('outliner-scroll-body');
    const footer = screen.getByTestId('outliner-pinned-footer');
    expect(within(body).getByText('No tracks yet.')).toBeInTheDocument();
    expect(
      within(footer)
        .getAllByRole('treeitem')
        .map((el) => el.textContent)
    ).toEqual(['ReverbSM', 'MasterM']);
  });
});
