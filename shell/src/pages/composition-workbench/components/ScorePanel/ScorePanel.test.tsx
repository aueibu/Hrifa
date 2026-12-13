import { act } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pitchFromMidicents } from '../../../../lib/pitch-output/pitch';
import { AudioEngineProvider } from '../../audio/AudioEngineProvider';
import { silentAudioEngine } from '../../audio/audioTestUtils';
import { transportStore } from '../../audio/transportStore';
import type { AudioEngine } from '../../audio/types';
import {
  CompositionSettingsProvider,
  useCompositionSettingsSelector,
} from '../../compositionSettings';
import type { StoredDataBlock } from '../../dataBlocks/registry';
import { DeskProvider } from '../../desk';
import { seedDesk } from '../../deskTestUtils';
import { resetHistory } from '../../history';
import { SceneEvaluationProvider } from '../../scene/SceneEvaluationContext';
import { writeSceneSession } from '../../scene/sceneSession';
import {
  collectionBlock,
  notesBlock,
  objectBlock,
  sceneBlock,
  trackBlock,
} from '../../scene/sceneTestHelpers';
import {
  clearScorePlaybackFilter,
  scorePlaybackFilterStore,
} from '../../scene/scorePlaybackFilter';
import { sanitizeScoreSession, scoreSessionStore } from '../../scene/scoreSession';
import { SMUFL_DYNAMIC_GLYPHS } from './bravuraMetrics';
import { ScorePanel } from './ScorePanel';

function KeySignatureProbe() {
  const keySignature = useCompositionSettingsSelector((s) => s.keySignature);
  return <span data-testid="key-sig-probe">{String(keySignature)}</span>;
}

function renderScorePanel(engine: AudioEngine = silentAudioEngine()) {
  return render(
    <AudioEngineProvider engine={engine}>
      <CompositionSettingsProvider>
        <DeskProvider>
          <SceneEvaluationProvider>
            <KeySignatureProbe />
            <ScorePanel />
          </SceneEvaluationProvider>
        </DeskProvider>
      </CompositionSettingsProvider>
    </AudioEngineProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  resetHistory();
  scoreSessionStore.reset();
  clearScorePlaybackFilter();
  transportStore.reset();
});

afterEach(() => {
  clearScorePlaybackFilter();
  transportStore.reset();
});

describe('ScorePanel', () => {
  it('mounts inside workbench providers, renders VexFlow SVG staves, and inspects notes', async () => {
    await seedDesk([
      notesBlock('vn-notes', [
        { at: 0, pitches: [7200], length: 1 },
        { at: 1, pitches: [7400], length: 1 },
      ]),
      notesBlock('vc-notes', [{ at: 0, pitches: [4800], length: 2 }]),
      trackBlock('violin', false, 'Violin'),
      trackBlock('cello', false, 'Cello'),
      objectBlock('vn-clip', { primaryDataRef: { id: 'vn-notes' }, trackRef: { id: 'violin' } }),
      objectBlock('vc-clip', { primaryDataRef: { id: 'vc-notes' }, trackRef: { id: 'cello' } }),
      collectionBlock('root', ['violin', 'cello']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'vn-clip' });

    const { container } = renderScorePanel();

    expect(await screen.findByLabelText('Score')).toBeInTheDocument();
    const gutter = screen.getByLabelText('Score tracks');
    await waitFor(() => {
      expect(within(gutter).getByText('Violin')).toBeInTheDocument();
      expect(within(gutter).getByText('Cello')).toBeInTheDocument();
    });

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    const noteEls = container.querySelectorAll('[data-note-id]');
    expect(noteEls.length).toBeGreaterThan(0);

    fireEvent.click(noteEls[0]);
    const status = screen.getByLabelText('Score status');
    expect(status.textContent).toContain('Bar 1');
  });

  it('hides Subset button in Full and Clip modes and shows it in Custom mode', async () => {
    await seedDesk([
      notesBlock('melody', [{ at: 0, pitches: [6000], length: 1 }]),
      trackBlock('lead', false, 'Lead'),
      objectBlock('clip-1', { primaryDataRef: { id: 'melody' }, trackRef: { id: 'lead' } }),
      collectionBlock('root', ['lead']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'clip-1' });

    renderScorePanel();
    await screen.findByLabelText('Score');

    expect(screen.queryByRole('button', { name: /Subset/i })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Clip' }));
    expect(screen.queryByRole('button', { name: /Subset/i })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Custom' }));
    expect(screen.getByRole('button', { name: /Subset/i })).toBeInTheDocument();
  });

  it('toggles Play shown only in Custom mode and syncs scorePlaybackFilterStore', async () => {
    await seedDesk([
      notesBlock('vn-notes', [{ at: 0, pitches: [7200], length: 1 }]),
      notesBlock('vc-notes', [{ at: 0, pitches: [4800], length: 1 }]),
      trackBlock('violin', false, 'Violin'),
      trackBlock('cello', false, 'Cello'),
      objectBlock('vn-clip', { primaryDataRef: { id: 'vn-notes' }, trackRef: { id: 'violin' } }),
      objectBlock('vc-clip', { primaryDataRef: { id: 'vc-notes' }, trackRef: { id: 'cello' } }),
      collectionBlock('root', ['violin', 'cello']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'vn-clip' });

    renderScorePanel();
    await screen.findByLabelText('Score');

    fireEvent.click(screen.getByRole('radio', { name: 'Custom' }));
    fireEvent.click(screen.getByRole('button', { name: /Subset/i }));

    const violinBox = await screen.findByRole('checkbox', { name: 'Violin' });
    fireEvent.click(violinBox);

    const playShownSwitch = screen.getByRole('switch', { name: 'Play shown only' });
    fireEvent.click(playShownSwitch);

    await waitFor(() => {
      expect(scorePlaybackFilterStore.get()).toEqual({
        active: true,
        allowedTrackIds: ['violin'],
        allowedObjectIds: [],
      });
    });

    fireEvent.click(screen.getByRole('radio', { name: 'Full' }));
    await waitFor(() => {
      expect(scorePlaybackFilterStore.get().active).toBe(false);
    });
  });

  it('updates project keySignature from the Key signature selector', async () => {
    await seedDesk([
      notesBlock('melody', [{ at: 0, pitches: [6000], length: 1 }]),
      trackBlock('lead', false, 'Lead'),
      objectBlock('clip-1', { primaryDataRef: { id: 'melody' }, trackRef: { id: 'lead' } }),
      collectionBlock('root', ['lead']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'clip-1' });

    renderScorePanel();
    await screen.findByLabelText('Score');

    const keyInput = screen.getByDisplayValue('Auto (from pitch set)');
    fireEvent.click(keyInput);
    const option = await screen.findByText('2♯ (F♯, C♯)');
    fireEvent.click(option);

    await waitFor(() => {
      expect(screen.getByTestId('key-sig-probe').textContent).toBe('2');
    });
  });

  it('virtualizes long multi-track scenes into bounded SVG chunks and zooms without re-engraving', async () => {
    const blocks: StoredDataBlock[] = [
      trackBlock('tr-1', false, 'Track 1'),
      trackBlock('tr-2', false, 'Track 2'),
      trackBlock('tr-3', false, 'Track 3'),
      collectionBlock('root', ['tr-1', 'tr-2', 'tr-3']),
      sceneBlock('scene-long', 'root'),
    ];
    for (let tr = 1; tr <= 3; tr += 1) {
      for (let seg = 0; seg < 4; seg += 1) {
        const noteId = `notes-${tr}-${seg}`;
        const objId = `obj-${tr}-${seg}`;
        blocks.push(
          notesBlock(noteId, [
            { at: 0, pitches: [6000 + tr * 200], length: 4 },
            { at: 4, pitches: [6400 + tr * 200], length: 4 },
            { at: 8, pitches: [6700 + tr * 200], length: 4 },
            { at: 12, pitches: [7200 + tr * 200], length: 4 },
            { at: 16, pitches: [6000 + tr * 200], length: 4 },
            { at: 20, pitches: [6400 + tr * 200], length: 4 },
            { at: 24, pitches: [6700 + tr * 200], length: 4 },
            { at: 28, pitches: [7200 + tr * 200], length: 4 },
          ]),
          objectBlock(objId, {
            primaryDataRef: { id: noteId },
            trackRef: { id: `tr-${tr}` },
            start: seg * 32,
            duration: 32,
          })
        );
      }
    }
    await seedDesk(blocks);
    writeSceneSession({ activeSceneId: 'scene-long', selectedId: 'obj-1-0' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    await waitFor(() => {
      expect(screen.getByLabelText('Score status').textContent).toContain('3 staves · 32 bars');
    });

    // Only the opening chunks within viewport + overscan are mounted (not all 8 chunks of 32 bars).
    const mountedChunks = container.querySelectorAll('[data-score-chunk]');
    expect(mountedChunks.length).toBeGreaterThan(0);
    expect(mountedChunks.length).toBeLessThan(8);

    // Zooming updates SVG inline styles & attributes in place without replacing the SVG node,
    // and adjacent chunk boundaries stay seam-locked (zero gap / zero overlap).
    const firstSvgBefore = container.querySelector(
      '[data-score-chunk="0"] svg'
    ) as SVGSVGElement | null;
    expect(firstSvgBefore).not.toBeNull();
    const widthBefore = Number(firstSvgBefore?.getAttribute('width') ?? 0);

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in score' }));

    await waitFor(() => {
      const firstSvgAfter = container.querySelector(
        '[data-score-chunk="0"] svg'
      ) as SVGSVGElement | null;
      expect(firstSvgAfter).toBe(firstSvgBefore);
      const scaledW = Number(firstSvgAfter?.getAttribute('width') ?? 0);
      expect(scaledW).toBeGreaterThan(widthBefore);
      expect(firstSvgAfter?.style.width).toBe(`${scaledW}px`);

      const chunk0 = container.querySelector('[data-score-chunk="0"]') as HTMLDivElement | null;
      const chunk1 = container.querySelector('[data-score-chunk="1"]') as HTMLDivElement | null;
      expect(chunk0).not.toBeNull();
      expect(chunk1).not.toBeNull();
      const chunk0Right =
        Number.parseFloat(chunk0?.style.left ?? '0') +
        Number.parseFloat(chunk0?.style.width ?? '0');
      const chunk1Left = Number.parseFloat(chunk1?.style.left ?? '0');
      expect(chunk0Right).toBe(chunk1Left);
    });
  });

  it('seeks transport playhead on note click and drives the play-start marker imperatively', async () => {
    await seedDesk([
      notesBlock('vn-notes', [
        { at: 0, pitches: [7200], length: 1 },
        { at: 2, pitches: [7600], length: 1 },
      ]),
      trackBlock('violin', false, 'Violin'),
      objectBlock('vn-clip', { primaryDataRef: { id: 'vn-notes' }, trackRef: { id: 'violin' } }),
      collectionBlock('root', ['violin']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'vn-clip' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    await waitFor(() => {
      expect(container.querySelectorAll('[data-note-id]').length).toBeGreaterThanOrEqual(2);
    });

    const playStart = screen.getByTestId('score-play-start');
    const initialX = Number(playStart.dataset.x ?? 'NaN');
    expect(Number.isFinite(initialX)).toBe(true);

    // Click the second note (at beat 3 / quarter 2) to inspect and seek there.
    const secondNote = container.querySelector('[data-note-id*="vn-notes-1"]');
    expect(secondNote).not.toBeNull();
    fireEvent.click(secondNote!);

    expect(transportStore.getSnapshot().playStartQuarters).toBe(2);
    expect(screen.getByLabelText('Score status').textContent).toContain('Bar 1, Beat 3');
    await waitFor(() => {
      expect(Number(playStart.dataset.x ?? 0)).toBeGreaterThan(initialX);
    });
  });

  it('auditions clicked score notes on the note anchor trackId with its canonical pitch', async () => {
    await seedDesk([
      notesBlock('vn-notes', [{ at: 0, pitches: [7200], length: 1 }]),
      notesBlock('vc-notes', [{ at: 0, pitches: [4800], length: 1 }]),
      trackBlock('violin', false, 'Violin'),
      trackBlock('cello', false, 'Cello'),
      objectBlock('vn-clip', { primaryDataRef: { id: 'vn-notes' }, trackRef: { id: 'violin' } }),
      objectBlock('vc-clip', { primaryDataRef: { id: 'vc-notes' }, trackRef: { id: 'cello' } }),
      collectionBlock('root', ['violin', 'cello']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'vn-clip' });

    const noteOn = vi.fn().mockResolvedValue(undefined);
    const { container } = renderScorePanel({ ...silentAudioEngine(), noteOn });
    await screen.findByLabelText('Score');

    await waitFor(() => {
      expect(container.querySelector('[data-note-id][data-track-id="cello"]')).not.toBeNull();
    });

    const celloNote = container.querySelector('[data-note-id][data-track-id="cello"]');
    expect(celloNote).not.toBeNull();
    fireEvent.click(celloNote!);

    expect(noteOn).toHaveBeenCalledWith(
      'cello',
      'score-click:0',
      pitchFromMidicents(4800),
      0.8,
      undefined
    );
  });

  it('renders track color bars, toggles Follow playback, and reveals ghost clef/key overlay on scroll', async () => {
    await seedDesk([
      notesBlock('vn-notes', [
        { at: 0, pitches: [7200], length: 4 },
        { at: 4, pitches: [7400], length: 4 },
      ]),
      notesBlock('vc-notes', [{ at: 0, pitches: [4800], length: 4 }]),
      trackBlock('violin', false, 'Violin'),
      trackBlock('cello', false, 'Cello'),
      objectBlock('vn-clip', { primaryDataRef: { id: 'vn-notes' }, trackRef: { id: 'violin' } }),
      objectBlock('vc-clip', { primaryDataRef: { id: 'vc-notes' }, trackRef: { id: 'cello' } }),
      collectionBlock('root', ['violin', 'cello']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'vn-clip' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    await waitFor(() => {
      expect(screen.getAllByTestId('score-track-color')).toHaveLength(2);
    });

    // Follow button defaults on and toggles pressed state cleanly.
    const followBtn = screen.getByTestId('score-follow');
    expect(followBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(followBtn);
    expect(followBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(followBtn);
    expect(followBtn).toHaveAttribute('aria-pressed', 'true');

    // Ghost clef/key/time-signature overlay stays hidden at scrollLeft=0 and appears once scrolled past Bar 1 header.
    const ghostOverlay = screen.getByTestId('score-ghost-header');
    expect(ghostOverlay.dataset.visible).toBe('false');
    const ghostSvg = ghostOverlay.querySelector('svg');
    expect(ghostSvg).not.toBeNull();
    // Includes active 4/4 time signature digits (SMuFL U+E084) alongside clef & key signature.
    expect(ghostSvg?.textContent ?? '').toContain('\uE084');

    const scroller = container.querySelector('[class*="scoreScroll"]') as HTMLDivElement | null;
    expect(scroller).not.toBeNull();
    if (scroller) {
      scroller.scrollLeft = 240;
      fireEvent.scroll(scroller);
    }
    expect(ghostOverlay.dataset.visible).toBe('true');
  });

  it('pans freely in X and Y on middle-mouse drag and zooms whole canvas on Ctrl+wheel', async () => {
    await seedDesk([
      notesBlock('vn-notes', [
        { at: 0, pitches: [7200], length: 4 },
        { at: 4, pitches: [7400], length: 4 },
        { at: 8, pitches: [7600], length: 4 },
        { at: 12, pitches: [7900], length: 4 },
      ]),
      notesBlock('vc-notes', [
        { at: 0, pitches: [4800], length: 4 },
        { at: 4, pitches: [5000], length: 4 },
      ]),
      notesBlock('cb-notes', [{ at: 0, pitches: [4000], length: 4 }]),
      trackBlock('violin', false, 'Violin'),
      trackBlock('cello', false, 'Cello'),
      trackBlock('bass', false, 'Bass'),
      objectBlock('vn-clip', {
        primaryDataRef: { id: 'vn-notes' },
        trackRef: { id: 'violin' },
        duration: 16,
      }),
      objectBlock('vc-clip', {
        primaryDataRef: { id: 'vc-notes' },
        trackRef: { id: 'cello' },
        duration: 16,
      }),
      objectBlock('cb-clip', {
        primaryDataRef: { id: 'cb-notes' },
        trackRef: { id: 'bass' },
        duration: 16,
      }),
      collectionBlock('root', ['violin', 'cello', 'bass']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'vn-clip' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    await waitFor(() => {
      expect(container.querySelector('[data-score-chunk="0"] svg')).not.toBeNull();
    });

    const scroller = container.querySelector('[class*="scoreScroll"]') as HTMLDivElement;
    expect(scroller).not.toBeNull();
    scroller.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 300, bottom: 200, width: 300, height: 200 }) as DOMRect;
    Object.defineProperty(scroller, 'clientWidth', { value: 300, configurable: true });
    Object.defineProperty(scroller, 'clientHeight', { value: 200, configurable: true });
    Object.defineProperty(scroller, 'scrollWidth', { value: 1800, configurable: true });
    Object.defineProperty(scroller, 'scrollHeight', { value: 900, configurable: true });

    // Suppresses native middle-click autoscroll.
    const mouseDown = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 1 });
    scroller.dispatchEvent(mouseDown);
    expect(mouseDown.defaultPrevented).toBe(true);

    const auxClick = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    scroller.dispatchEvent(auxClick);
    expect(auxClick.defaultPrevented).toBe(true);

    // Middle-mouse drag pans both horizontally and vertically and reveals ghost overlay.
    fireEvent.pointerDown(scroller, { pointerId: 1, button: 1, clientX: 300, clientY: 180 });
    expect(scroller.dataset.panning).toBe('true');

    fireEvent.pointerMove(scroller, { pointerId: 1, clientX: 120, clientY: 110 });
    expect(scroller.scrollLeft).toBe(180);
    expect(scroller.scrollTop).toBe(70);
    expect(screen.getByTestId('score-ghost-header').dataset.visible).toBe('true');

    fireEvent.pointerUp(scroller, { pointerId: 1, button: 1, clientX: 120, clientY: 110 });
    expect(scroller.dataset.panning).toBeUndefined();

    // Ctrl+wheel prevents browser zoom, scales canvas SVG in place without re-engraving, and anchors scroll.
    const svgBefore = container.querySelector('[data-score-chunk="0"] svg');
    const widthBefore = Number(svgBefore?.getAttribute('width') ?? 0);
    const heightBefore = Number(svgBefore?.getAttribute('height') ?? 0);
    const leftBefore = scroller.scrollLeft;
    const topBefore = scroller.scrollTop;

    const zoomInEvent = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      deltaY: -120,
      clientX: 200,
      clientY: 100,
    });
    scroller.dispatchEvent(zoomInEvent);
    expect(zoomInEvent.defaultPrevented).toBe(true);

    await waitFor(() => {
      const svgAfter = container.querySelector('[data-score-chunk="0"] svg');
      expect(svgAfter).toBe(svgBefore);
      expect(Number(svgAfter?.getAttribute('width') ?? 0)).toBeGreaterThan(widthBefore);
      expect(Number(svgAfter?.getAttribute('height') ?? 0)).toBeGreaterThan(heightBefore);
      expect(scoreSessionStore.get().zoom).toBeGreaterThan(100);
      expect(scroller.scrollLeft).toBeGreaterThan(leftBefore);
      expect(scroller.scrollTop).toBeGreaterThan(topBefore);
    });

    const zoomOutEvent = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      deltaY: 240,
      clientX: 200,
      clientY: 100,
    });
    scroller.dispatchEvent(zoomOutEvent);
    expect(zoomOutEvent.defaultPrevented).toBe(true);

    await waitFor(() => {
      expect(scoreSessionStore.get().zoom).toBeLessThan(100);
    });
  });

  it('renders open corner brackets, marquee on bracket click, beam/stem dimming, and object-colored note selection', async () => {
    await seedDesk([
      notesBlock('lead-notes', [
        { at: 0, pitches: [7200], length: 0.5 },
        { at: 0.5, pitches: [7400], length: 0.5 },
      ]),
      notesBlock('harmony-notes', [{ at: 0, pitches: [6700], length: 4 }]),
      notesBlock('bass-notes', [
        { at: 0, pitches: [4800], length: 0.5 },
        { at: 0.5, pitches: [5000], length: 0.5 },
      ]),
      trackBlock('violin', false, 'Violin'),
      trackBlock('cello', false, 'Cello'),
      objectBlock(
        'obj-lead',
        { primaryDataRef: { id: 'lead-notes' }, trackRef: { id: 'violin' }, duration: 4 },
        'Lead Phrase'
      ),
      objectBlock(
        'obj-harmony',
        { primaryDataRef: { id: 'harmony-notes' }, trackRef: { id: 'violin' }, duration: 4 },
        'Harmony Counter'
      ),
      objectBlock(
        'obj-bass',
        { primaryDataRef: { id: 'bass-notes' }, trackRef: { id: 'cello' }, duration: 4 },
        'Bass Pedal'
      ),
      collectionBlock('root', ['violin', 'cello']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'obj-lead' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    await waitFor(() => {
      expect(screen.getAllByTestId('score-object-band')).toHaveLength(3);
      expect(screen.getAllByTestId('score-object-rail')).toHaveLength(3);
    });
    // No floating object-name pill appears at rest over the score.
    expect(screen.queryAllByTestId('score-object-pill')).toHaveLength(0);

    const host = container.querySelector('[class*="scoreHost"]') as HTMLDivElement;
    const stage = host.parentElement as HTMLDivElement;
    expect(host.dataset.objectFocus).toBeUndefined();

    const leadRail = container.querySelector(
      '[data-testid="score-object-rail"][data-rail-object-id="obj-lead"]'
    ) as HTMLSpanElement;
    const harmonyRail = container.querySelector(
      '[data-testid="score-object-rail"][data-rail-object-id="obj-harmony"]'
    ) as HTMLSpanElement;
    const bassRail = container.querySelector(
      '[data-testid="score-object-rail"][data-rail-object-id="obj-bass"]'
    ) as HTMLSpanElement;
    const bassBand = container.querySelector(
      '[data-testid="score-object-band"][data-band-object-id="obj-bass"]'
    ) as HTMLDivElement;
    const leadBand = container.querySelector(
      '[data-testid="score-object-band"][data-band-object-id="obj-lead"]'
    ) as HTMLDivElement;

    // Overlapping objects on Violin stack compactly into distinct 6px-spaced corner brackets.
    expect(leadRail.style.top).not.toBe(harmonyRail.style.top);
    const railGap = Math.abs(
      Number.parseFloat(leadRail.style.top) - Number.parseFloat(harmonyRail.style.top)
    );
    expect(railGap).toBe(6);

    // Open-middle corner brackets (┌ at start, ┐ at end) sit strictly above the staff top line (62px)
    // and stacked subRows leave subRow 0's lower strip unoccluded (bottom: 0 on ::after).
    const leadStartBracket = leadRail.querySelector('[data-bracket="start"]') as HTMLSpanElement;
    expect(leadStartBracket).not.toBeNull();
    expect(leadRail.querySelector('[data-bracket="end"]')).not.toBeNull();
    expect(leadBand.querySelector('[data-bracket="start"]')).toBeNull();
    const leadRailHeight = Number.parseFloat(leadRail.style.height);
    expect(leadRailHeight).toBeGreaterThan(0);
    expect(leadRailHeight).toBeLessThanOrEqual(12);
    const leadRailTop = Number.parseFloat(leadRail.style.top);
    const harmonyRailTop = Number.parseFloat(harmonyRail.style.top);
    const harmonyRailHeight = Number.parseFloat(harmonyRail.style.height);
    expect(leadRailTop + leadRailHeight).toBeLessThan(62);
    expect(harmonyRailTop + harmonyRailHeight).toBeLessThanOrEqual(
      leadRailTop + leadRailHeight - 6
    );
    // Marquee backdrop spans the full staff height (hidden until bracket lock).
    expect(Number.parseFloat(leadBand.style.height)).toBeGreaterThan(40);

    // Hovering a bracket applies plain dimming across notes AND beamed 8th-note beams/stems, with no hover pill.
    fireEvent.mouseMove(leadStartBracket);
    await waitFor(() => {
      expect(host.dataset.objectFocus).toBe('hover');
    });
    expect(screen.queryAllByTestId('score-object-pill')).toHaveLength(0);
    expect(leadBand.dataset.state).toBe('hovered');
    expect(leadRail.dataset.state).toBe('hovered');
    expect(bassRail.dataset.state).toBe('dim-hover');
    expect(
      host.querySelectorAll('g.vf-stavenote[data-object-id="obj-lead"][data-object-active="true"]')
        .length
    ).toBeGreaterThan(0);
    expect(
      host.querySelectorAll(
        'g.vf-beam[data-score-object-item="true"][data-object-id="obj-lead"][data-object-active="true"]'
      ).length
    ).toBeGreaterThan(0);
    expect(
      host.querySelectorAll('g.vf-stavenote[data-object-id="obj-bass"][data-object-active="true"]')
        .length
    ).toBe(0);
    expect(
      host.querySelectorAll(
        'g.vf-beam[data-score-object-item="true"][data-object-id="obj-bass"][data-object-active="true"]'
      ).length
    ).toBe(0);
    expect(
      host.querySelectorAll('g.vf-beam[data-score-object-item="true"][data-object-id="obj-bass"]')
        .length
    ).toBeGreaterThan(0);

    fireEvent.mouseLeave(stage);
    await waitFor(() => {
      expect(host.dataset.objectFocus).toBeUndefined();
    });

    // Clicking a corner bracket locks focused marquee highlight and shows the object name in the non-blocking footer.
    fireEvent.click(leadStartBracket);
    await waitFor(() => {
      expect(host.dataset.objectFocus).toBe('locked');
    });
    const footer = screen.getByLabelText('Score status');
    const lockedChip = screen.getByTestId('score-object-pill');
    expect(footer.contains(lockedChip)).toBe(true);
    expect(stage.contains(lockedChip)).toBe(false);
    expect(lockedChip).toHaveAttribute('aria-pressed', 'true');
    expect(lockedChip.textContent).toContain('Lead Phrase');
    expect(leadBand.dataset.state).toBe('locked');
    expect(bassBand.dataset.state).toBe('dim-locked');
    expect(bassRail.dataset.state).toBe('dim-locked');

    // Clicking the footer chip clears locked focus.
    fireEvent.click(lockedChip);
    await waitFor(() => {
      expect(host.dataset.objectFocus).toBeUndefined();
    });
    expect(screen.queryAllByTestId('score-object-pill')).toHaveLength(0);

    // Clicking a single beamed 8th note applies plain dimming (no marquee, no chip) and colors note + stem in object color.
    const leadNoteEl = host.querySelector(
      'g.vf-stavenote[data-object-id="obj-lead"][data-note-id]'
    ) as Element;
    const leadNoteId = leadNoteEl.getAttribute('data-note-id') as string;
    fireEvent.mouseMove(leadNoteEl);
    await waitFor(() => {
      expect(host.dataset.objectFocus).toBe('hover');
    });
    expect(leadBand.dataset.state).toBe('normal');
    expect(leadRail.dataset.state).toBe('hovered');
    fireEvent.click(leadNoteEl);
    await waitFor(() => {
      expect(host.dataset.objectFocus).toBe('hover');
    });
    expect(leadBand.dataset.state).toBe('normal');
    expect(screen.queryAllByTestId('score-object-pill')).toHaveLength(0);
    expect(host.style.getPropertyValue('--score-selected-color')).toBe(
      leadBand.style.getPropertyValue('--band-color')
    );
    expect(leadNoteEl.getAttribute('data-score-selected')).toBe('true');
    expect(
      host.querySelector(`[data-note-stem-for="${leadNoteId}"][data-score-selected="true"]`)
    ).not.toBeNull();

    // Toggling Object boundaries OFF in Display hides bands/brackets without re-engraving the SVG.
    const svgBefore = container.querySelector('[data-score-chunk="0"] svg');
    fireEvent.click(screen.getByRole('button', { name: 'Display' }));
    const toggle = await screen.findByRole('switch', { name: 'Object boundaries' });
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(screen.queryAllByTestId('score-object-band')).toHaveLength(0);
      expect(screen.queryAllByTestId('score-object-rail')).toHaveLength(0);
    });
    expect(container.querySelector('[data-score-chunk="0"] svg')).toBe(svgBefore);
  });

  it('aligns sequential object bands cleanly to barlines without overlapping adjacent objects', async () => {
    await seedDesk([
      notesBlock('bar1-notes', [{ at: 0, pitches: [7200], length: 4 }]),
      notesBlock('bar2-notes', [{ at: 0, pitches: [7400], length: 4 }]),
      trackBlock('violin', false, 'Violin'),
      objectBlock(
        'obj-bar1',
        { primaryDataRef: { id: 'bar1-notes' }, trackRef: { id: 'violin' }, start: 0, duration: 4 },
        'Part 1'
      ),
      objectBlock(
        'obj-bar2',
        { primaryDataRef: { id: 'bar2-notes' }, trackRef: { id: 'violin' }, start: 4, duration: 4 },
        'Part 2'
      ),
      collectionBlock('root', ['violin']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'obj-bar1' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    await waitFor(() => {
      expect(screen.getAllByTestId('score-object-band')).toHaveLength(2);
    });

    const band1 = container.querySelector(
      '[data-testid="score-object-band"][data-band-object-id="obj-bar1"]'
    ) as HTMLDivElement;
    const band2 = container.querySelector(
      '[data-testid="score-object-band"][data-band-object-id="obj-bar2"]'
    ) as HTMLDivElement;

    const band1Right = Number.parseFloat(band1.style.left) + Number.parseFloat(band1.style.width);
    const band2Left = Number.parseFloat(band2.style.left);
    expect(band1Right).toBeLessThan(band2Left);
  });

  it('toggles panel-local Light paper mode without re-engraving the SVG', async () => {
    await seedDesk([
      notesBlock('vn-notes', [{ at: 0, pitches: [7200], length: 4 }]),
      trackBlock('violin', false, 'Violin'),
      objectBlock('vn-clip', { primaryDataRef: { id: 'vn-notes' }, trackRef: { id: 'violin' } }),
      collectionBlock('root', ['violin']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'vn-clip' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    await waitFor(() => {
      expect(container.querySelector('[data-score-chunk="0"] svg')).not.toBeNull();
    });

    const svgBefore = container.querySelector('[data-score-chunk="0"] svg');
    const viewport = screen.getByTestId('score-viewport');
    const paperBtn = screen.getByTestId('score-light-paper');

    expect(paperBtn).toHaveAttribute('aria-pressed', 'false');
    expect(viewport.dataset.lightPaper).toBeUndefined();

    fireEvent.click(paperBtn);
    expect(paperBtn).toHaveAttribute('aria-pressed', 'true');
    expect(viewport.dataset.lightPaper).toBe('true');
    expect(scoreSessionStore.get().lightPaper).toBe(true);
    expect(container.querySelector('[data-score-chunk="0"] svg')).toBe(svgBefore);

    fireEvent.click(paperBtn);
    expect(paperBtn).toHaveAttribute('aria-pressed', 'false');
    expect(viewport.dataset.lightPaper).toBeUndefined();
    expect(scoreSessionStore.get().lightPaper).toBe(false);
  });

  it('dims muted and unsoloed track lanes and muted objects without removing their notes', async () => {
    const soloViolin: StoredDataBlock = {
      ...trackBlock('violin', false, 'Violin'),
      payload: {
        kind: 'record',
        data: { mute: false, solo: true },
      },
    };
    await seedDesk([
      notesBlock('vn-notes', [{ at: 0, pitches: [7200], length: 2 }]),
      notesBlock('vn-muted-notes', [{ at: 0, pitches: [7600], length: 2 }]),
      notesBlock('vc-notes', [{ at: 0, pitches: [4800], length: 4 }]),
      soloViolin,
      trackBlock('cello', false, 'Cello'),
      objectBlock('vn-clip', {
        primaryDataRef: { id: 'vn-notes' },
        trackRef: { id: 'violin' },
        start: 0,
        duration: 2,
      }),
      objectBlock('vn-muted-clip', {
        primaryDataRef: { id: 'vn-muted-notes' },
        trackRef: { id: 'violin' },
        start: 2,
        duration: 2,
        mute: true,
      }),
      objectBlock('vc-clip', {
        primaryDataRef: { id: 'vc-notes' },
        trackRef: { id: 'cello' },
        start: 0,
        duration: 4,
      }),
      collectionBlock('root', ['violin', 'cello']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'vn-clip' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    await waitFor(() => {
      // Notes for ALL three clips (soloed, individually muted, and unsoloed track) remain engraved.
      expect(
        container.querySelectorAll('[data-note-id][data-object-id="vn-clip"]').length
      ).toBeGreaterThan(0);
      expect(
        container.querySelectorAll('[data-note-id][data-object-id="vn-muted-clip"]').length
      ).toBeGreaterThan(0);
      expect(
        container.querySelectorAll('[data-note-id][data-object-id="vc-clip"]').length
      ).toBeGreaterThan(0);
    });

    // Unsoloed Cello track dims its gutter, SVG track groups, and object rail; soloed Violin stays bright.
    const violinGutter = container.querySelector(
      '[data-testid="score-gutter-staff"][data-track-id="violin"]'
    ) as HTMLDivElement;
    const celloGutter = container.querySelector(
      '[data-testid="score-gutter-staff"][data-track-id="cello"]'
    ) as HTMLDivElement;
    expect(violinGutter.dataset.muted).toBeUndefined();
    expect(celloGutter.dataset.muted).toBe('true');

    await waitFor(() => {
      expect(
        container.querySelectorAll('[data-score-track="cello"][data-score-muted="true"]').length
      ).toBeGreaterThan(0);
    });
    // Nested noteheads inside muted staveNotes are NOT double-tagged (uniform opacity with stems/rests).
    expect(container.querySelectorAll('g.vf-notehead[data-score-muted="true"]').length).toBe(0);
    // Unmuted Violin clip stays bright while individually muted Violin clip dims cleanly.
    expect(
      container.querySelectorAll(
        'g.vf-stavenote[data-object-id="vn-clip"][data-score-muted="true"]'
      ).length
    ).toBe(0);
    expect(
      container.querySelectorAll(
        'g.vf-stavenote[data-object-id="vn-muted-clip"][data-score-muted="true"]'
      ).length
    ).toBeGreaterThan(0);
    const mutedRail = container.querySelector(
      '[data-testid="score-object-rail"][data-rail-object-id="vn-muted-clip"]'
    ) as HTMLSpanElement;
    const activeRail = container.querySelector(
      '[data-testid="score-object-rail"][data-rail-object-id="vn-clip"]'
    ) as HTMLSpanElement;
    expect(mutedRail.dataset.muted).toBe('true');
    expect(activeRail.dataset.muted).toBeUndefined();
  });

  it('shows indeterminate Collection checkbox for descendant objects and clears descendant customObjectIds on uncheck', async () => {
    await seedDesk([
      notesBlock('vn-a-notes', [{ at: 0, pitches: [7200], length: 2 }]),
      notesBlock('vn-b-notes', [{ at: 0, pitches: [7400], length: 2 }]),
      notesBlock('va-a-notes', [{ at: 0, pitches: [6000], length: 4 }]),
      notesBlock('vc-a-notes', [{ at: 0, pitches: [4800], length: 2 }]),
      notesBlock('vc-b-notes', [{ at: 0, pitches: [5000], length: 2 }]),
      trackBlock('violin', false, 'Violin'),
      trackBlock('viola', false, 'Viola'),
      trackBlock('cello', false, 'Cello'),
      objectBlock(
        'vn-a',
        { primaryDataRef: { id: 'vn-a-notes' }, trackRef: { id: 'violin' }, start: 0, duration: 2 },
        'Phrase A'
      ),
      objectBlock(
        'vn-b',
        { primaryDataRef: { id: 'vn-b-notes' }, trackRef: { id: 'violin' }, start: 2, duration: 2 },
        'Phrase B'
      ),
      objectBlock(
        'va-a',
        { primaryDataRef: { id: 'va-a-notes' }, trackRef: { id: 'viola' }, start: 0, duration: 4 },
        'Viola Part'
      ),
      objectBlock(
        'vc-a',
        { primaryDataRef: { id: 'vc-a-notes' }, trackRef: { id: 'cello' }, start: 0, duration: 2 },
        'Cello A'
      ),
      objectBlock(
        'vc-b',
        { primaryDataRef: { id: 'vc-b-notes' }, trackRef: { id: 'cello' }, start: 2, duration: 2 },
        'Cello B'
      ),
      collectionBlock('upper-strings', ['violin', 'viola'], {}, 'Upper Strings'),
      collectionBlock('strings', ['upper-strings'], {}, 'Strings'),
      collectionBlock('root', ['strings', 'cello']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'vn-a' });

    renderScorePanel();
    await screen.findByLabelText('Score');

    fireEvent.click(screen.getByRole('radio', { name: 'Custom' }));
    fireEvent.click(screen.getByRole('button', { name: /Subset/i }));

    const stringsBox = (await screen.findByRole('checkbox', {
      name: 'Strings',
    })) as HTMLInputElement;
    const upperStringsBox = screen.getByRole('checkbox', {
      name: 'Upper Strings',
    }) as HTMLInputElement;
    const phraseABox = screen.getByRole('checkbox', { name: 'Phrase A' }) as HTMLInputElement;
    const celloABox = screen.getByRole('checkbox', { name: 'Cello A' }) as HTMLInputElement;

    // Select one object outside Strings and one object inside nested Upper Strings.
    fireEvent.click(celloABox);
    fireEvent.click(phraseABox);

    expect(scoreSessionStore.get().customObjectIds).toEqual(['vc-a', 'vn-a']);
    expect(scoreSessionStore.get().customTrackIds).toEqual([]);
    expect(stringsBox.checked).toBe(false);
    expect(stringsBox.indeterminate).toBe(true);
    expect(upperStringsBox.checked).toBe(false);
    expect(upperStringsBox.indeterminate).toBe(true);

    // Clicking the indeterminate Collection selects all descendant tracks and strips redundant descendant objects.
    fireEvent.click(stringsBox);
    expect(stringsBox.checked).toBe(true);
    expect(stringsBox.indeterminate).toBe(false);
    expect(scoreSessionStore.get().customTrackIds).toEqual(['violin', 'viola']);
    expect(scoreSessionStore.get().customObjectIds).toEqual(['vc-a']);

    // Even if a descendant object ID remained in customObjectIds alongside checked tracks, unchecking clears both.
    act(() => {
      scoreSessionStore.set({
        ...scoreSessionStore.get(),
        customObjectIds: ['vc-a', 'vn-a'],
      });
    });
    fireEvent.click(stringsBox);
    expect(stringsBox.checked).toBe(false);
    expect(stringsBox.indeterminate).toBe(false);
    expect(scoreSessionStore.get().customTrackIds).toEqual([]);
    expect(scoreSessionStore.get().customObjectIds).toEqual(['vc-a']);
  });

  it('displays exact 12-EDO Bb3 with key-signature accidental and no -100.0c clutter, while showing actual micro-detune', async () => {
    await seedDesk([
      notesBlock('bb-notes', [
        { at: 0, pitches: [5800], length: 2 },
        { at: 2, pitches: [5812], length: 2 },
      ]),
      trackBlock('cello', false, 'Cello'),
      objectBlock(
        'bb-clip',
        { primaryDataRef: { id: 'bb-notes' }, trackRef: { id: 'cello' }, duration: 4 },
        'Line'
      ),
      collectionBlock('root', ['cello']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'bb-clip' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    // Switch to 4 flats (F minor / Ab major) so Bb3 inherits its flat from the key signature.
    const keyInput = screen.getByDisplayValue('Auto (from pitch set)');
    fireEvent.click(keyInput);
    fireEvent.click(await screen.findByText(/4♭/));

    await waitFor(() => {
      expect(screen.getByTestId('key-sig-probe').textContent).toBe('-4');
      expect(
        container.querySelectorAll('g.vf-stavenote[data-note-id]').length
      ).toBeGreaterThanOrEqual(2);
    });
    const noteEls = [...container.querySelectorAll('g.vf-stavenote[data-note-id]')];
    fireEvent.click(noteEls[0]);
    await waitFor(() => {
      const text = screen.getByLabelText('Score status').textContent ?? '';
      expect(text).toContain('B\uE2603');
      expect(text).not.toContain('-100.0c');
    });

    fireEvent.click(noteEls[1]);
    await waitFor(() => {
      const text = screen.getByLabelText('Score status').textContent ?? '';
      expect(text).toContain('B\uE2603 (+12.0c)');
    });
  });

  it('selects and inspects individual noteheads inside a multi-note chord instead of the whole staveNote', async () => {
    localStorage.setItem(
      'hrifa.composition-workbench.settings.v1',
      JSON.stringify({ notation: 'sagittal-spartan' })
    );
    await seedDesk([
      notesBlock('ratio-chord-notes', [
        {
          at: 0,
          pitches: [
            { kind: 'monzo', monzo: {} },
            { kind: 'monzo', monzo: { 2: -2, 5: 1 } },
            { kind: 'monzo', monzo: { 2: -1, 3: 1 } },
          ],
          length: 4,
        },
      ]),
      trackBlock('violin', false, 'Violin'),
      objectBlock(
        'chord-clip',
        { primaryDataRef: { id: 'ratio-chord-notes' }, trackRef: { id: 'violin' }, duration: 4 },
        'Chord'
      ),
      collectionBlock('root', ['violin']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'chord-clip' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    await waitFor(() => {
      expect(container.querySelectorAll('g.vf-notehead[data-note-id]').length).toBe(3);
    });
    const chordGroup = container.querySelector('g.vf-stavenote[data-chord="true"]') as Element;
    expect(chordGroup).not.toBeNull();
    // Outer chord group must NOT carry data-note-id, so selecting one notehead doesn't select the whole chord.
    expect(chordGroup.getAttribute('data-note-id')).toBeNull();

    const heads = [...chordGroup.querySelectorAll('g.vf-notehead[data-note-id]')];
    expect(heads).toHaveLength(3);

    // Click the middle notehead (5/4): only that single notehead gets selected and shown in the footer.
    fireEvent.click(heads[1]);
    await waitFor(() => {
      expect(screen.getByLabelText('Score status').textContent).toContain('5/4 · 386.3c');
    });
    expect(container.querySelectorAll('[data-score-selected="true"]')).toHaveLength(1);
    expect(heads[1].getAttribute('data-score-selected')).toBe('true');
    expect(heads[0].getAttribute('data-score-selected')).toBeNull();
    expect(heads[2].getAttribute('data-score-selected')).toBeNull();

    // Click the lowest notehead (1/1): still selects ONLY the lowest notehead, never the whole chord.
    fireEvent.click(heads[0]);
    await waitFor(() => {
      expect(screen.getByLabelText('Score status').textContent).toContain('1/1');
    });
    expect(container.querySelectorAll('[data-score-selected="true"]')).toHaveLength(1);
    expect(heads[0].getAttribute('data-score-selected')).toBe('true');
    expect(heads[1].getAttribute('data-score-selected')).toBeNull();

    // Even when Bravura's oversized <text> box on heads[0] intercepts a pointer click aimed at the
    // top notehead (3/2, smaller Y on the staff), geometric Y-disambiguation picks heads[2].
    const stage = container.querySelector('[class*="scoreStage"]') as HTMLDivElement;
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 400,
      bottom: 200,
      width: 400,
      height: 200,
      toJSON: () => ({}),
    });
    const topHeadText = heads[2].querySelector('text') as SVGTextElement;
    const topX = Number.parseFloat(topHeadText.getAttribute('x') ?? '0') + 5;
    const topY = Number.parseFloat(topHeadText.getAttribute('y') ?? '0');
    fireEvent.click(heads[0], { clientX: topX, clientY: topY });
    await waitFor(() => {
      expect(screen.getByLabelText('Score status').textContent).toContain('3/2 · 702.0c');
    });
    expect(heads[2].getAttribute('data-score-selected')).toBe('true');
    expect(heads[0].getAttribute('data-score-selected')).toBeNull();

    // Clicking with pointer coordinates directly on the stage (e.g. when a beam or another voice
    // intercepts DOM target) still resolves the middle notehead by exact stage (x, y).
    const midHeadText = heads[1].querySelector('text') as SVGTextElement;
    const midX = Number.parseFloat(midHeadText.getAttribute('x') ?? '0') + 5;
    const midY = Number.parseFloat(midHeadText.getAttribute('y') ?? '0');
    fireEvent.click(stage, { clientX: midX, clientY: midY });
    await waitFor(() => {
      expect(screen.getByLabelText('Score status').textContent).toContain('(5/4 · 386.3c)');
    });
    expect(heads[1].getAttribute('data-score-selected')).toBe('true');
    expect(heads[2].getAttribute('data-score-selected')).toBeNull();
    expect(screen.getByLabelText('Score status').textContent).not.toContain('5C↓');

    // Toggling Sagittal comma names ON in Display appends the comma tag without re-engraving.
    const svgBefore = container.querySelector('[data-score-chunk="0"] svg');
    fireEvent.click(screen.getByRole('button', { name: 'Display' }));
    const commaToggle = await screen.findByRole('switch', { name: 'Sagittal comma names' });
    fireEvent.click(commaToggle);
    await waitFor(() => {
      expect(screen.getByLabelText('Score status').textContent).toContain('(5C↓ · 5/4 · 386.3c)');
    });
    expect(scoreSessionStore.get().showSagittalCommas).toBe(true);
    expect(container.querySelector('[data-score-chunk="0"] svg')).toBe(svgBefore);
  });

  it('defaults scoreStyle to serif, preserves legacy session blobs, and switches engraving style via Score Display', async () => {
    expect(sanitizeScoreSession({}).scoreStyle).toBe('serif');
    expect(
      sanitizeScoreSession({
        scope: 'custom',
        zoom: 120,
        lightPaper: true,
      })
    ).toMatchObject({
      scope: 'custom',
      zoom: 120,
      lightPaper: true,
      scoreStyle: 'serif',
    });
    expect(sanitizeScoreSession({ scoreStyle: 'sans' }).scoreStyle).toBe('sans');
    expect(sanitizeScoreSession({ scoreStyle: 'bravura' }).scoreStyle).toBe('bravura');
    expect(sanitizeScoreSession({ scoreStyle: 'invalid' }).scoreStyle).toBe('serif');

    await seedDesk([
      notesBlock('vn-notes', [{ at: 0, pitches: [7200], velocity: 0.85, length: 2 }]),
      trackBlock('violin', false, 'Violin'),
      objectBlock('vn-clip', { primaryDataRef: { id: 'vn-notes' }, trackRef: { id: 'violin' } }),
      collectionBlock('root', ['violin']),
      sceneBlock('scene-1', 'root'),
    ]);
    writeSceneSession({ activeSceneId: 'scene-1', selectedId: 'vn-clip' });

    const { container } = renderScorePanel();
    await screen.findByLabelText('Score');

    const dynamicGlyphs = new Set(Object.values(SMUFL_DYNAMIC_GLYPHS));
    const findDynamicText = () =>
      Array.from(container.querySelectorAll('[data-score-chunk="0"] svg text')).find((el) =>
        dynamicGlyphs.has(el.textContent ?? '')
      );

    const gutter = screen.getByLabelText('Score tracks');
    expect(gutter.getAttribute('data-score-style')).toBe('serif');
    expect(scoreSessionStore.get().scoreStyle).toBe('serif');

    await waitFor(() => {
      const dynEl = findDynamicText();
      expect(dynEl).toBeDefined();
      expect(dynEl?.getAttribute('font-family')).toBe('HrifaDynSerif');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Display' }));
    const styleGroup = await screen.findByRole('radiogroup', { name: 'Engraving style' });
    const serifRadio = within(styleGroup).getByRole('radio', { name: 'Serif' });
    const sansRadio = within(styleGroup).getByRole('radio', { name: 'Sans' });
    const bravuraRadio = within(styleGroup).getByRole('radio', { name: 'Bravura' });
    expect(serifRadio).toBeChecked();

    fireEvent.click(sansRadio);
    await waitFor(() => {
      expect(scoreSessionStore.get().scoreStyle).toBe('sans');
      expect(gutter.getAttribute('data-score-style')).toBe('sans');
      expect(findDynamicText()?.getAttribute('font-family')).toBe('HrifaDynSans');
    });

    fireEvent.click(bravuraRadio);
    await waitFor(() => {
      expect(scoreSessionStore.get().scoreStyle).toBe('bravura');
      expect(gutter.getAttribute('data-score-style')).toBe('bravura');
      expect(findDynamicText()?.getAttribute('font-family')).toBe('Bravura');
    });
  });
});
