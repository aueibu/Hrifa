import { fireEvent, render, screen, waitFor, within } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngineProvider } from '../audio/AudioEngineProvider';
import { silentAudioEngine } from '../audio/audioTestUtils';
import { CompositionSettingsProvider } from '../compositionSettings';
import { DeskProvider } from '../desk';
import { seedDesk } from '../deskTestUtils';
import { resetHistory } from '../history';
import { DEFAULT_RETURN_BUSES } from '../scene/sceneOps';
import { writeSceneSession } from '../scene/sceneSession';
import {
  collectionBlock,
  returnTrackBlock,
  sceneBlock,
  trackBlock,
} from '../scene/sceneTestHelpers';
import { MixerPanel } from './MixerPanel';

beforeEach(() => {
  localStorage.clear();
  resetHistory();
});

describe('DockStage MixerPanel', () => {
  it('renders Track/Group strips, right-aligned Return Tracks beside Master, S/M, fold, and + Return', async () => {
    await seedDesk([
      sceneBlock('s1', 'root'),
      ...DEFAULT_RETURN_BUSES.map((bus) =>
        returnTrackBlock(`s1:return:${bus.id}`, bus.name, { inserts: bus.inserts })
      ),
      collectionBlock('root', ['drums', 'bass', 's1:return:reverb', 's1:return:delay']),
      collectionBlock('drums', ['kick', 'hats'], {}, 'DRUMS'),
      trackBlock('kick', false, 'kick'),
      trackBlock('hats', false, 'hats'),
      trackBlock('bass', false, 'sub bass'),
    ]);
    writeSceneSession({ activeSceneId: 's1', selectedId: 'kick' });

    render(
      <AudioEngineProvider engine={silentAudioEngine()}>
        <CompositionSettingsProvider>
          <DeskProvider>
            <MixerPanel />
          </DeskProvider>
        </CompositionSettingsProvider>
      </AudioEngineProvider>
    );

    expect(await screen.findByLabelText('Mixer')).toBeInTheDocument();
    expect(screen.getByText('DRUMS')).toBeInTheDocument();
    expect(screen.getByText('kick')).toBeInTheDocument();
    expect(screen.getByText('hats')).toBeInTheDocument();
    expect(screen.getByText('Master')).toBeInTheDocument();

    // Right-aligned Return Tracks render beside Master
    const returnDock = within(screen.getByTestId('return-dock'));
    expect(returnDock.getAllByText('Reverb').length).toBeGreaterThanOrEqual(2);
    expect(returnDock.getAllByText('Delay').length).toBeGreaterThanOrEqual(2);

    // + Return adds Return 3 both to Return dock and track Sends rack
    fireEvent.click(screen.getByRole('button', { name: '+ Return' }));
    expect(returnDock.getByText('Return 3')).toBeInTheDocument();
    expect(screen.getByLabelText('Return send for kick')).toBeInTheDocument();

    // Fold DRUMS group -> hides kick and hats, shows +2 badge
    fireEvent.click(screen.getByRole('button', { name: 'Fold DRUMS' }));
    expect(screen.queryByText('kick')).toBeNull();
    expect(screen.getByText('+2')).toBeInTheDocument();

    // Unfold via Unfold All
    fireEvent.click(screen.getByRole('button', { name: 'Unfold All' }));
    expect(screen.getByText('kick')).toBeInTheDocument();

    // Solo exclusive on click & additive on Ctrl+click
    const soloKick = screen.getByRole('button', { name: 'Solo kick' });
    const soloHats = screen.getByRole('button', { name: 'Solo hats' });
    fireEvent.click(soloKick);
    fireEvent.click(soloHats);
    expect(soloKick).toHaveAttribute('aria-pressed', 'false');
    expect(soloHats).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(soloKick, { ctrlKey: true });
    expect(soloKick).toHaveAttribute('aria-pressed', 'true');
    expect(soloHats).toHaveAttribute('aria-pressed', 'true');

    // Mute Master
    const muteMaster = screen.getByRole('button', { name: 'Mute Master' });
    fireEvent.click(muteMaster);
    expect(muteMaster).toHaveAttribute('aria-pressed', 'true');
  });

  it('clicking the Master strip selects it with the track strip highlight', async () => {
    await seedDesk([
      sceneBlock('s1', 'root'),
      collectionBlock('root', ['t1']),
      trackBlock('t1', false, 't1'),
    ]);
    writeSceneSession({ activeSceneId: 's1', selectedId: 't1' });
    render(
      <AudioEngineProvider engine={silentAudioEngine()}>
        <CompositionSettingsProvider>
          <DeskProvider>
            <MixerPanel />
          </DeskProvider>
        </CompositionSettingsProvider>
      </AudioEngineProvider>
    );
    const strip = (await screen.findByText('Main Out 1/2')).closest('[data-kind="master"]');
    expect(strip).toHaveAttribute('data-selected', 'false');
    fireEvent.click(screen.getByText('Stereo Bus'));
    await waitFor(() => expect(strip).toHaveAttribute('data-selected', 'true'));
  });

  it('adds a Master insert from the Master strip and toggles its bypass', async () => {
    await seedDesk([
      sceneBlock('s1', 'root'),
      collectionBlock('root', ['t1']),
      trackBlock('t1', false, 't1'),
    ]);
    writeSceneSession({ activeSceneId: 's1', selectedId: 't1' });
    render(
      <AudioEngineProvider engine={silentAudioEngine()}>
        <CompositionSettingsProvider>
          <DeskProvider>
            <MixerPanel />
          </DeskProvider>
        </CompositionSettingsProvider>
      </AudioEngineProvider>
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Add insert to Master' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delay' }));
    const slot = await screen.findByTitle('Toggle master insert bypass');
    expect(slot).toHaveAttribute('data-enabled', 'true');
    fireEvent.click(slot);
    await waitFor(() =>
      expect(screen.getByTitle('Toggle master insert bypass')).toHaveAttribute(
        'data-enabled',
        'false'
      )
    );
  });

  it('toggles Pre/Post fader sends on Track and Group strips without selecting strip or starting send drag, and preserves preFader on send drag', async () => {
    const setChannelParam = vi.fn();
    await seedDesk([
      sceneBlock('s1', 'root'),
      ...DEFAULT_RETURN_BUSES.map((bus) =>
        returnTrackBlock(`s1:return:${bus.id}`, bus.name, { inserts: bus.inserts })
      ),
      collectionBlock('root', ['drums', 's1:return:reverb', 's1:return:delay']),
      collectionBlock('drums', ['kick'], {}, 'DRUMS'),
      trackBlock('kick', false, 'kick'),
    ]);
    // Select DRUMS initially so clicking kick's Pre/Post button proves it does not steal strip selection.
    writeSceneSession({ activeSceneId: 's1', selectedId: 'drums' });

    render(
      <AudioEngineProvider engine={silentAudioEngine({ setChannelParam })}>
        <CompositionSettingsProvider>
          <DeskProvider>
            <MixerPanel />
          </DeskProvider>
        </CompositionSettingsProvider>
      </AudioEngineProvider>
    );

    const kickPreBtn = await screen.findByRole('button', { name: 'Reverb pre-fader for kick' });
    const drumsPreBtn = screen.getByRole('button', { name: 'Reverb pre-fader for DRUMS' });
    expect(kickPreBtn).toHaveAttribute('aria-pressed', 'false');
    expect(kickPreBtn).toHaveTextContent('Post');
    expect(drumsPreBtn).toHaveAttribute('aria-pressed', 'false');
    expect(drumsPreBtn).toHaveTextContent('Post');

    const kickStrip = screen.getByLabelText('Reverb send for kick').closest('[data-kind="track"]');
    const drumsStrip = screen
      .getByLabelText('Reverb send for DRUMS')
      .closest('[data-kind="group"]');
    expect(drumsStrip).toHaveAttribute('data-selected', 'true');
    expect(kickStrip).toHaveAttribute('data-selected', 'false');

    // Toggle kick's Reverb send to Pre-fader
    fireEvent.pointerDown(kickPreBtn, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.click(kickPreBtn);
    await waitFor(() => expect(kickPreBtn).toHaveAttribute('aria-pressed', 'true'));
    expect(kickPreBtn).toHaveTextContent('Pre');
    expect(setChannelParam).toHaveBeenCalledWith('kick', 'send-pre:s1:return:reverb', true);
    // Selection stayed on DRUMS
    expect(drumsStrip).toHaveAttribute('data-selected', 'true');
    expect(kickStrip).toHaveAttribute('data-selected', 'false');

    // Toggle DRUMS group send to Pre-fader
    fireEvent.click(drumsPreBtn);
    await waitFor(() => expect(drumsPreBtn).toHaveAttribute('aria-pressed', 'true'));
    expect(setChannelParam).toHaveBeenCalledWith('drums', 'send-pre:s1:return:reverb', true);

    // Dragging send level on kick preserves preFader: true
    const kickSendBar = screen.getByRole('slider', { name: 'Reverb send for kick' });
    fireEvent.pointerDown(kickSendBar, { button: 0, clientX: 10, clientY: 50, pointerId: 2 });
    fireEvent.pointerMove(kickSendBar, { clientX: 45, clientY: 50, pointerId: 2 });
    fireEvent.pointerUp(kickSendBar, { clientX: 45, clientY: 50, pointerId: 2 });

    await waitFor(() =>
      expect(Number(kickSendBar.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
    );
    expect(kickPreBtn).toHaveAttribute('aria-pressed', 'true');
  });
});
