import { fireEvent, render, screen, waitFor } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as offlineBounce from '../audio/offlineBounce';
import * as compositionSettings from '../compositionSettings';
import * as desk from '../desk';
import { defaultMusicalTimeline, rational } from '../musicalTime';
import * as projects from '../projects';
import * as sceneEval from '../scene/SceneEvaluationContext';
import { ExportWavModal } from './ExportWavModal';

const MOCK_SCENE_EVAL = {
  activeSceneId: 'scene-1',
  evaluation: {
    plan: {
      id: 'plan-1',
      sourceId: 'scene-1',
      warnings: [],
      timebase: { kind: 'musical' as const, timeline: defaultMusicalTimeline },
      duration: { quarterNotes: rational(4) },
      events: [],
    },
  },
};

describe('ExportWavModal clip warning', () => {
  const createObjectUrlSpy = vi.fn(() => 'blob:mock-wav');
  const revokeObjectUrlSpy = vi.fn();
  let bounceMock: ReturnType<typeof vi.spyOn>;
  let clickSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    bounceMock = vi.spyOn(offlineBounce, 'bounceSceneToWav');
    vi.spyOn(sceneEval, 'useOptionalSceneEvaluationContext').mockReturnValue(
      MOCK_SCENE_EVAL as unknown as ReturnType<typeof sceneEval.useOptionalSceneEvaluationContext>
    );
    vi.spyOn(desk, 'useOptionalDeskNow').mockReturnValue((() => ({
      allDataBlocks: [],
    })) as unknown as ReturnType<typeof desk.useOptionalDeskNow>);
    vi.spyOn(compositionSettings, 'useOptionalCompositionSettings').mockReturnValue(null);
    vi.spyOn(projects, 'readCurrentProject').mockReturnValue({
      name: 'Etude Test',
    } as unknown as ReturnType<typeof projects.readCurrentProject>);
    createObjectUrlSpy.mockClear();
    revokeObjectUrlSpy.mockClear();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectUrlSpy,
      revokeObjectURL: revokeObjectUrlSpy,
    });
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('downloads the WAV, displays an orange clip warning, and keeps the modal open when clippedSamples > 0', async () => {
    bounceMock.mockResolvedValue({
      wavBuffer: new ArrayBuffer(68),
      sampleRate: 48000,
      bitDepth: 24,
      durationSeconds: 2,
      frameCount: 96000,
      clippedSamples: 12,
      peak: 1.25,
    });
    const onClose = vi.fn();
    render(<ExportWavModal opened onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Export WAV' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/12 clipped samples/i);
    expect(alert).toHaveTextContent(/Enable Normalize or lower the master fader/i);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('downloads the WAV and closes the modal with no warning when clippedSamples === 0', async () => {
    bounceMock.mockResolvedValue({
      wavBuffer: new ArrayBuffer(68),
      sampleRate: 48000,
      bitDepth: 24,
      durationSeconds: 2,
      frameCount: 96000,
      clippedSamples: 0,
      peak: 0.85,
    });
    const onClose = vi.fn();
    render(<ExportWavModal opened onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Export WAV' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('clears the clip warning when reopening the modal', async () => {
    bounceMock.mockResolvedValue({
      wavBuffer: new ArrayBuffer(68),
      sampleRate: 48000,
      bitDepth: 24,
      durationSeconds: 2,
      frameCount: 96000,
      clippedSamples: 1,
      peak: 1.05,
    });
    const onClose = vi.fn();
    const { rerender } = render(<ExportWavModal opened onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Export WAV' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/1 clipped sample\./i);

    rerender(<ExportWavModal opened={false} onClose={onClose} />);
    rerender(<ExportWavModal opened onClose={onClose} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
