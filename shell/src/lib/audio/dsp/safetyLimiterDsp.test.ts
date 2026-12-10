import { describe, expect, it } from 'vitest';
import {
  SAFETY_LIMITER_CEILING_DB,
  SAFETY_LIMITER_CEILING_LINEAR,
  createSafetyLimiterState,
  processSafetyLimiterBlock,
} from './safetyLimiterDsp';

describe('safetyLimiterDsp', () => {
  it('defines -0.3 dBFS ceiling <= 0.9660509', () => {
    expect(SAFETY_LIMITER_CEILING_DB).toBe(-0.3);
    expect(SAFETY_LIMITER_CEILING_LINEAR).toBeCloseTo(10 ** (-0.3 / 20), 12);
    expect(SAFETY_LIMITER_CEILING_LINEAR).toBeLessThanOrEqual(0.9660509);
  });

  it('clamps +20 dB (10.0) impulse/step on the very first sample (0 ms attack)', () => {
    const state = createSafetyLimiterState(48000);
    const inL = new Float32Array([10.0, 10.0, -10.0, 5.0]);
    const inR = new Float32Array([0.0, 10.0, -10.0, -5.0]);
    const outL = new Float32Array(4);
    const outR = new Float32Array(4);

    processSafetyLimiterBlock(state, inL, inR, outL, outR);

    for (let i = 0; i < 4; i += 1) {
      expect(Math.abs(outL[i])).toBeLessThanOrEqual(0.9660509);
      expect(Math.abs(outR[i])).toBeLessThanOrEqual(0.9660509);
    }
    expect(outL[0]).toBeCloseTo(SAFETY_LIMITER_CEILING_LINEAR, 6);
    expect(outL[2]).toBeCloseTo(-SAFETY_LIMITER_CEILING_LINEAR, 6);
  });

  it('sanitizes NaN, +Infinity, and -Infinity to 0 without poisoning subsequent samples', () => {
    const state = createSafetyLimiterState(48000);
    const inL = new Float32Array([
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      0.5,
    ]);
    const inR = new Float32Array([0.25, Number.NaN, 0.5, -0.4]);
    const outL = new Float32Array(4);
    const outR = new Float32Array(4);

    processSafetyLimiterBlock(state, inL, inR, outL, outR);

    expect(outL[0]).toBe(0);
    expect(outR[0]).toBe(0.25);
    expect(outL[1]).toBe(0);
    expect(outR[1]).toBe(0);
    expect(outL[2]).toBe(0);
    expect(outR[2]).toBe(0.5);
    expect(Number.isFinite(state.gain)).toBe(true);
    expect(outL[3]).toBeCloseTo(0.5, 6);
    expect(outR[3]).toBeCloseTo(-0.4, 6);
  });

  it('applies stereo-linked gain reduction preserving L/R balance', () => {
    const state = createSafetyLimiterState(48000);
    const inL = new Float32Array([10.0]);
    const inR = new Float32Array([5.0]);
    const outL = new Float32Array(1);
    const outR = new Float32Array(1);

    processSafetyLimiterBlock(state, inL, inR, outL, outR);

    expect(outL[0]).toBeCloseTo(SAFETY_LIMITER_CEILING_LINEAR, 6);
    expect(outR[0]).toBeCloseTo(SAFETY_LIMITER_CEILING_LINEAR * 0.5, 6);
    expect(outL[0] / outR[0]).toBeCloseTo(2.0, 5);
  });

  it('passes quiet signals <= ceiling bit-cleanly at unity', () => {
    const state = createSafetyLimiterState(48000);
    const inL = new Float32Array([0, 0.125, -0.5, 0.9, -0.9660508]);
    const inR = new Float32Array([-0.25, 0.5, 0.75, -0.9, 0.9660508]);
    const outL = new Float32Array(inL.length);
    const outR = new Float32Array(inR.length);

    processSafetyLimiterBlock(state, inL, inR, outL, outR);

    for (let i = 0; i < inL.length; i += 1) {
      expect(outL[i]).toBe(inL[i]);
      expect(outR[i]).toBe(inR[i]);
    }
    expect(state.gain).toBe(1);
  });

  it('smoothly releases gain back toward 1.0 after limiting', () => {
    const state = createSafetyLimiterState(48000, 0.05);
    const hitL = new Float32Array([4.0]);
    const hitR = new Float32Array([4.0]);
    const outHitL = new Float32Array(1);
    const outHitR = new Float32Array(1);
    processSafetyLimiterBlock(state, hitL, hitR, outHitL, outHitR);
    const reducedGain = state.gain;
    expect(reducedGain).toBeLessThan(0.25);

    const quietLen = 2400; // 50 ms at 48 kHz
    const quietL = new Float32Array(quietLen).fill(0.5);
    const quietR = new Float32Array(quietLen).fill(0.5);
    const outQuietL = new Float32Array(quietLen);
    const outQuietR = new Float32Array(quietLen);
    processSafetyLimiterBlock(state, quietL, quietR, outQuietL, outQuietR);

    // Gain should increase monotonically during quiet release and approach ~0.72 after 1 time constant
    expect(outQuietL[0]).toBeLessThan(outQuietL[quietLen - 1]);
    expect(state.gain).toBeGreaterThan(reducedGain);
    expect(state.gain).toBeLessThan(1.0);
    expect(state.gain).toBeGreaterThan(0.65);

    // After another long quiet window, gain approaches 1.0
    const longQuiet = new Float32Array(24000).fill(0.5);
    const outLongL = new Float32Array(24000);
    const outLongR = new Float32Array(24000);
    processSafetyLimiterBlock(state, longQuiet, longQuiet, outLongL, outLongR);
    expect(state.gain).toBeCloseTo(1.0, 4);
  });
});
