import { act } from 'react';
import { render, renderHook, screen } from '@test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngineProvider } from '../audio/AudioEngineProvider';
import { silentAudioEngine } from '../audio/audioTestUtils';
import { transportStore } from '../audio/transportStore';
import { CompositionSettingsProvider } from '../compositionSettings';
import { DeskProvider } from '../desk';
import { resetHistory } from '../history';
import { useScenePlayback } from '../scene/useScenePlayback';
import { TransportBar } from './TransportBar';

beforeEach(() => {
  localStorage.clear();
  resetHistory();
  transportStore.reset();
});

function renderBar() {
  render(
    <AudioEngineProvider engine={silentAudioEngine()}>
      <CompositionSettingsProvider>
        <DeskProvider>
          <TransportBar selectedInstanceId={null} />
        </DeskProvider>
      </CompositionSettingsProvider>
    </AudioEngineProvider>
  );
}

describe('header Play refusal', () => {
  it('disables Play with the refusal text, keeps it enabled otherwise', () => {
    renderBar();
    const play = screen.getByRole('button', { name: 'Play' });
    expect(play).not.toBeDisabled();
    act(() => transportStore.setRefusal('Add an object with data to hear anything.'));
    expect(play).toBeDisabled();
    expect(play).toHaveAttribute('title', 'Add an object with data to hear anything.');
    act(() => transportStore.setRefusal(null));
    expect(play).not.toBeDisabled();
  });

  it('Stop stays enabled and Play is not refused while playing', () => {
    renderBar();
    act(() => {
      transportStore.setRefusal('Nothing to play.');
      transportStore.setPlaying(true);
    });
    expect(screen.getByRole('button', { name: 'Play' })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Stop' })).not.toBeDisabled();
  });
});

describe('single playback owner', () => {
  it('one useScenePlayback registers exactly one toggle and publishes its refusal', () => {
    const spy = vi.spyOn(transportStore, 'registerToggle');
    const { unmount } = renderHook(() => useScenePlayback(null, null), {
      wrapper: ({ children }) => (
        <AudioEngineProvider engine={silentAudioEngine()}>{children}</AudioEngineProvider>
      ),
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(transportStore.getCoarseSnapshot().refusal).toBe('Create or choose a scene first.');
    unmount();
    expect(transportStore.getCoarseSnapshot().refusal).toBeNull();
    expect(transportStore.requestToggle()).toBe(false);
  });
});
