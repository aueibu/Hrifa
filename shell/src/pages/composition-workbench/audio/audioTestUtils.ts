import type { AudioEngine, PlaybackSession } from './types';

const SILENT_SESSION: PlaybackSession = {
  id: 'silent',
  sourceId: 'silent',
  active: false,
  stop: () => undefined,
  setBusGain: () => undefined,
};

/**
 * Silent, complete `AudioEngine` stand-in for workbench UI tests (`<AudioEngineProvider engine={silentAudioEngine()}>`).
 * Avoids module-level `vi.mock('./audio/AudioEngineProvider')`, keeping tests safe under shared Vitest workers.
 */
export function silentAudioEngine(overrides: Partial<AudioEngine> = {}): AudioEngine {
  const base: AudioEngine = {
    ensureReady: async () => undefined,
    getAudioTime: () => 0,
    configureChannel: () => undefined,
    removeChannel: () => undefined,
    configureGroupBus: () => undefined,
    removeGroupBus: () => undefined,
    setMasterGainDb: () => undefined,
    setMasterMute: () => undefined,
    setSoloInFront: () => undefined,
    setMasterInserts: () => undefined,
    setChannelInserts: () => undefined,
    setGroupInserts: () => undefined,
    setReverbPreset: () => undefined,
    getChannelMeterDb: () => Number.NEGATIVE_INFINITY,
    getMasterMeterDb: () => Number.NEGATIVE_INFINITY,
    getChannelMeterStereoDb: () => [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
    getMasterMeterStereoDb: () => [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
    noteOn: async () => undefined,
    noteOff: () => undefined,
    glideVoice: () => undefined,
    triggerAt: () => undefined,
    cancelNote: () => undefined,
    setChannelParam: () => undefined,
    releaseChannel: () => undefined,
    releaseAllChannels: () => undefined,
    play: async () => SILENT_SESSION,
    stopSource: () => undefined,
    stopAll: () => undefined,
    playing: false,
    subscribe: () => () => undefined,
    clock: () => undefined,
    setTransport: () => undefined,
    dispose: () => undefined,
  };
  return Object.defineProperties(base, Object.getOwnPropertyDescriptors(overrides));
}
