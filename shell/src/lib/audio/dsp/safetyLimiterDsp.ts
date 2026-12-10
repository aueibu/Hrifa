/**
 * Pure stereo-linked instantaneous peak safety limiter and NaN/Inf sanitizer DSP.
 * Zero allocations in `processSafetyLimiterBlock` so it runs safely on the AudioWorklet thread.
 */

export const SAFETY_LIMITER_PROCESSOR = 'hrifa-safety-limiter-processor';
export const SAFETY_LIMITER_CEILING_DB = -0.3;
export const SAFETY_LIMITER_CEILING_LINEAR = 10 ** (-0.3 / 20);

const DENORMAL_THRESHOLD = 1e-30;
const DEFAULT_SAMPLE_RATE = 48000;
const DEFAULT_RELEASE_SECONDS = 0.05;

export interface SafetyLimiterState {
  gain: number;
  releaseCoeff: number;
  ceiling: number;
}

export function createSafetyLimiterState(
  sampleRate: number,
  releaseSeconds = DEFAULT_RELEASE_SECONDS,
  ceiling = SAFETY_LIMITER_CEILING_LINEAR
): SafetyLimiterState {
  const safeSr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : DEFAULT_SAMPLE_RATE;
  const safeRelease =
    Number.isFinite(releaseSeconds) && releaseSeconds >= 0
      ? releaseSeconds
      : DEFAULT_RELEASE_SECONDS;
  const safeCeiling =
    Number.isFinite(ceiling) && ceiling > 0 ? ceiling : SAFETY_LIMITER_CEILING_LINEAR;
  const releaseCoeff = safeRelease > 0 ? Math.exp(-1 / (safeSr * safeRelease)) : 0;

  return {
    gain: 1,
    releaseCoeff,
    ceiling: safeCeiling,
  };
}

function sanitizeSample(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.abs(value) < DENORMAL_THRESHOLD ? 0 : value;
}

function clampFinalSample(value: number, ceiling: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (value > ceiling) {
    return ceiling;
  }
  if (value < -ceiling) {
    return -ceiling;
  }
  return value;
}

export function processSafetyLimiterBlock(
  state: SafetyLimiterState,
  inL: Float32Array,
  inR: Float32Array,
  outL: Float32Array,
  outR: Float32Array
): void {
  const len = Math.min(inL.length, inR.length, outL.length, outR.length);
  const ceiling =
    Number.isFinite(state.ceiling) && state.ceiling > 0
      ? state.ceiling
      : SAFETY_LIMITER_CEILING_LINEAR;
  const releaseCoeff =
    Number.isFinite(state.releaseCoeff) && state.releaseCoeff >= 0 && state.releaseCoeff < 1
      ? state.releaseCoeff
      : 0;
  let gain = Number.isFinite(state.gain) && state.gain >= 0 && state.gain <= 1 ? state.gain : 1;

  for (let i = 0; i < len; i += 1) {
    const sL = sanitizeSample(inL[i]);
    const sR = sanitizeSample(inR[i]);
    const absL = sL < 0 ? -sL : sL;
    const absR = sR < 0 ? -sR : sR;
    const peak = absL > absR ? absL : absR;
    const targetGain = peak > ceiling ? ceiling / peak : 1;

    if (targetGain < gain) {
      gain = targetGain;
    } else {
      gain = targetGain + releaseCoeff * (gain - targetGain);
    }

    outL[i] = clampFinalSample(sL * gain, ceiling);
    outR[i] = clampFinalSample(sR * gain, ceiling);
  }

  state.gain = gain;
}
