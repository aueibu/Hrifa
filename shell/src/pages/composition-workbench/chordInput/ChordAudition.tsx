import { useEffect } from 'react';
import { pitchFromMidicents } from '../../../lib/pitch-output/pitch';
import { isNotePreviewEnabled, useLiveAudition } from '../audio/liveAudition';
import { createNotePacketPerformancePlan } from '../audio/performancePlans';
import { useCompositionSettingsStore } from '../compositionSettings';
import { useOptionalDeskStore } from '../desk';
import type { NoteEventValue } from '../melodicization';
import type { DataPacket } from '../model';
import { musicalDuration, musicalPosition } from '../musicalTime';
import { resolveAuditionBusId } from '../scene/auditionBus';
import { readSceneSession } from '../scene/sceneSession';
import { transportTimeline } from '../transport';
import { useNodePreview } from '../useNodePreview';
import type { ChordSession } from './chordSession';
import type { PlacedNote } from './placement';

/**
 * The Chords tool's audition: sounds one chord on the active track's mixer/instrument bus
 * (resolved lazily on click via `resolveAuditionBusId` so Desk/selection changes never redraw the
 * Chords panel, falling back to the Preview bus only when unplaced) via `noteOn`/`noteOff` so
 * transport and FX tails stay untouched, falling back to `useNodePreview` for legacy mock engines.
 * Mounted by the session's provider or picker panel; sound only ever starts from a click.
 */
export function ChordAudition({
  sourceId,
  dataBlockId = null,
  session,
}: {
  sourceId: string;
  dataBlockId?: string | null;
  session: ChordSession;
}) {
  // Tempo, desk blocks, and scene selection are read lazily when a chord sounds, never subscribed
  // to: tempo, Desk drops, and selection changes redraw nothing in the Chords panel.
  const settingsStore = useCompositionSettingsStore();
  const deskStore = useOptionalDeskStore();
  const liveAudition = useLiveAudition();
  const preview = useNodePreview({
    instanceId: sourceId,
    volume: 30,
    transportPlay: () => undefined,
  });
  const sink = (notes: PlacedNote[], velocity = 0.8) => {
    if (notes.length === 0 || !isNotePreviewEnabled()) {
      return;
    }
    const pitches = notes.map(
      (note) => note.pitch ?? pitchFromMidicents(Math.round(note.pitchMidicents))
    );
    const gateMs = Math.max(260, Math.min(900, Math.round((notes[0].duration || 1) * 350)));
    const sceneSession = readSceneSession();
    const auditionBusId = resolveAuditionBusId(
      deskStore?.get().allDataBlocks ?? [],
      sceneSession.activeSceneId,
      sceneSession.selectedId,
      dataBlockId
    );
    if (
      liveAudition.auditionOnBus(auditionBusId, sourceId, pitches, { velocity, durationMs: gateMs })
    ) {
      return;
    }
    // At least a quarter note, so a short grid step is still heard.
    const length = Math.max(1, notes[0].duration);
    const chordPacket: DataPacket<NoteEventValue> = {
      kind: 'events',
      domain: 'note',
      encoding: 'midicent',
      items: [
        {
          id: 'chord',
          value: {
            onset: musicalPosition(0),
            interOnset: musicalDuration(length),
            duration: musicalDuration(length),
            pitches,
            velocity,
          },
          label: 'chord',
          provenance: [],
        },
      ],
      warnings: [],
    };
    try {
      const plan = createNotePacketPerformancePlan({
        sourceId,
        packet: chordPacket,
        timeline: transportTimeline(settingsStore.get().transport),
      });
      void preview.play(plan, 'Auditioning chord.');
    } catch {
      // Nothing to hear is not an error worth showing.
    }
  };
  // Registered during render (a click in the same commit can sound) and again in an effect, so a
  // StrictMode cleanup that ran with the setup still pending never leaves the sink empty.
  session.auditionSink = sink;
  useEffect(() => {
    session.auditionSink = sink;
    return () => {
      if (session.auditionSink === sink) {
        session.auditionSink = null;
      }
    };
  });
  return null;
}
