import { fireEvent, render, screen, waitFor } from '@test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { AudioEngineProvider } from '../audio/AudioEngineProvider';
import { silentAudioEngine } from '../audio/audioTestUtils';
import { CompositionSettingsProvider } from '../compositionSettings';
import { DeskProvider } from '../desk';
import { seedDesk } from '../deskTestUtils';
import { historyChangeCount, resetHistory } from '../history';
import { writeSceneSession } from '../scene/sceneSession';
import {
  claveBlock,
  collectionBlock,
  objectBlock,
  sceneBlock,
  trackBlock,
} from '../scene/sceneTestHelpers';
import { PropertiesPanel } from './ScenePanels';

async function renderObjectProperties() {
  await seedDesk([
    claveBlock(),
    sceneBlock('s', 'root'),
    collectionBlock('root', ['track1']),
    trackBlock('track1', false, 'Track 1'),
    objectBlock('clip', { start: 4, duration: 8, trackRef: { id: 'track1' } }, 'Clip'),
  ]);
  writeSceneSession({ activeSceneId: 's', selectedId: 'clip' });
  render(
    <AudioEngineProvider engine={silentAudioEngine()}>
      <CompositionSettingsProvider>
        <DeskProvider>
          <PropertiesPanel />
        </DeskProvider>
      </CompositionSettingsProvider>
    </AudioEngineProvider>
  );
  await waitFor(() =>
    expect(screen.getByRole('spinbutton', { name: 'Start' })).toBeInTheDocument()
  );
}

function typeInvalidAndEnter(name: 'Start' | 'Duration', text: string) {
  const spin = screen.getByRole('spinbutton', { name });
  fireEvent.pointerDown(spin, { button: 0, clientX: 10, pointerId: 1, ctrlKey: true });
  fireEvent.pointerUp(spin, { button: 0, clientX: 10, pointerId: 1, ctrlKey: true });
  const input = screen.getByRole('textbox', { name });
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

beforeEach(() => {
  localStorage.clear();
  resetHistory();
});

describe('PropertiesObjectTab Start and Duration silent revert (W-148)', () => {
  it('reverts invalid Start and Duration text silently on Enter with no error message', async () => {
    await renderObjectProperties();
    expect(screen.getByRole('spinbutton', { name: 'Start' })).toHaveAttribute(
      'aria-valuetext',
      '2.1.1.00'
    );
    expect(screen.getByRole('spinbutton', { name: 'Duration' })).toHaveAttribute(
      'aria-valuetext',
      '2.0.0.00'
    );
    const changes = historyChangeCount();

    typeInvalidAndEnter('Start', 'junk');
    expect(screen.queryByRole('textbox', { name: 'Start' })).toBeNull();
    expect(screen.getByRole('spinbutton', { name: 'Start' })).toHaveAttribute(
      'aria-valuetext',
      '2.1.1.00'
    );

    typeInvalidAndEnter('Duration', 'junk');
    expect(screen.queryByRole('textbox', { name: 'Duration' })).toBeNull();
    expect(screen.getByRole('spinbutton', { name: 'Duration' })).toHaveAttribute(
      'aria-valuetext',
      '2.0.0.00'
    );

    expect(screen.getByRole('status')).toHaveTextContent('');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(historyChangeCount()).toBe(changes);
  });
});
