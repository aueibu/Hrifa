import { describe, expect, it } from 'vitest';
import {
  encodeWav16Stereo,
  exportMicrotonalMidi,
  exportScalaScl,
  exportScoreSketchMd,
  hzToMidiAndBend,
} from './exports';
import { createStarterInventory } from './spectralCore';
import type { SoundObject, StereoAudioBufferLike } from './types';

describe('exports', () => {
  // verify_onfinthes #10
  it('exports Scala .scl, 14-bit Pitch-Bend SMF Type 1 .mid, Score .md, and 16-bit stereo WAV via wavEncoder', () => {
    const inv = createStarterInventory();
    const scl = exportScalaScl(inv[0]);
    expect(scl.includes('!')).toBe(true);
    expect(scl.trim().endsWith('2/1')).toBe(true);
    expect(scl).toContain('5/4');
    expect(scl).toContain('7/4');

    const so: SoundObject = {
      transitionMode: 'glide',
      lanes: [
        {
          id: 'l1',
          name: 'Lane 1',
          muted: false,
          gain: 0.8,
          steps: [
            { cell: inv[0], durationSec: 3, pivotHz: [] },
            { cell: inv[1], durationSec: 3, pivotHz: [] },
          ],
        },
        {
          id: 'l2',
          name: 'Lane 2',
          muted: false,
          gain: 0.7,
          steps: [{ cell: inv[2], durationSec: 4, pivotHz: [] }],
        },
      ],
    };

    const midi = exportMicrotonalMidi(so, { bpm: 120 });
    const b = midi.bytes;
    expect(String.fromCharCode(b[0], b[1], b[2], b[3])).toBe('MThd');
    expect(String.fromCharCode(b[14], b[15], b[16], b[17])).toBe('MTrk');
    expect(midi.stats.tracks).toBe(3);
    expect(midi.stats.pitchBends).toBeGreaterThan(0);
    expect(midi.stats.noteEvents).toBe(midi.stats.pitchBends);

    // 7/4 (~968.826 cents -> -31.174c off Bb)
    const pb7 = hzToMidiAndBend(220 * (7 / 4));
    expect(Math.abs(pb7.deltaCents - -31.174)).toBeLessThan(0.05);
    expect(pb7.bend14).toBeLessThan(8192);
    expect(pb7.bend14).toBeGreaterThan(6500);

    const md = exportScoreSketchMd(
      so,
      { droneHz: 130, temperature: 0, luminosity: 0.5, pulsePerBar: 4 },
      inv
    );
    expect(md).toContain('# Onfinthes');
    expect(md).toContain('Lane 1');
    expect(md).toContain('Lane 2');

    const fakeBuf: StereoAudioBufferLike = {
      numberOfChannels: 2,
      sampleRate: 44100,
      length: 4410,
      getChannelData: () => new Float32Array(4410),
    };
    const wav = encodeWav16Stereo(fakeBuf);
    expect(String.fromCharCode(wav[0], wav[1], wav[2], wav[3])).toBe('RIFF');
    expect(String.fromCharCode(wav[8], wav[9], wav[10], wav[11])).toBe('WAVE');
    expect(wav.length).toBe(44 + 4410 * 4);
  });

  it('duplicates mono channel cleanly when encoding 1-channel buffer to stereo 16-bit WAV', () => {
    const ch0 = new Float32Array([0, 0.5, -0.5, 0.25]);
    const monoBuf: StereoAudioBufferLike = {
      numberOfChannels: 1,
      sampleRate: 44100,
      length: 4,
      getChannelData: () => ch0,
    };
    const wav = encodeWav16Stereo(monoBuf);
    expect(wav.length).toBe(44 + 4 * 4);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getInt16(44 + 4, true)).toBe(view.getInt16(44 + 6, true));
  });
});
