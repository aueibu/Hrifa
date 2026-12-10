import {
  SAFETY_LIMITER_PROCESSOR,
  createSafetyLimiterState,
  processSafetyLimiterBlock,
} from '../dsp/safetyLimiterDsp';

export { SAFETY_LIMITER_PROCESSOR };

class HrifaSafetyLimiterProcessor extends AudioWorkletProcessor {
  private state = createSafetyLimiterState(sampleRate);
  private silent = new Float32Array(128);
  private scratchR = new Float32Array(128);

  override process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0];
    if (!out || out.length === 0) {
      return true;
    }
    const outL = out[0];
    if (this.silent.length < outL.length) {
      this.silent = new Float32Array(outL.length);
    }
    if (this.scratchR.length < outL.length) {
      this.scratchR = new Float32Array(outL.length);
    }
    const outR = out[1] ?? this.scratchR;
    const inp = inputs[0];
    const inL = inp && inp.length > 0 ? inp[0] : this.silent;
    const inR = inp && inp.length > 1 ? inp[1] : inL;

    processSafetyLimiterBlock(this.state, inL, inR, outL, outR);
    return true;
  }
}

registerProcessor(SAFETY_LIMITER_PROCESSOR, HrifaSafetyLimiterProcessor);
