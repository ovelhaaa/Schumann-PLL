/**
 * Polyphase / Cascaded Biquad Anti-Aliasing Filters for Oversampling
 * Designed for 8x and 16x sample-rate expansion and decimation.
 *
 * Provides sharp low-pass attenuation at the base Nyquist frequency (0.45 * fs_base)
 * with minimal phase distortion in the audio band, eliminating digital aliasing
 * and harsh intermodulation artifacts from CMOS square-wave switching.
 */

export interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export function designLowpassBiquad(fcOverFs: number, Q: number = 1.0 / Math.SQRT2): BiquadCoeffs {
  const w0 = 2.0 * Math.PI * fcOverFs;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const alpha = sinw0 / (2.0 * Q);

  const b0 = (1.0 - cosw0) / 2.0;
  const b1 = 1.0 - cosw0;
  const b2 = (1.0 - cosw0) / 2.0;
  const a0 = 1.0 + alpha;
  const a1 = -2.0 * cosw0;
  const a2 = 1.0 - alpha;

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

export class CascadedBiquadFilter {
  private c1: BiquadCoeffs;
  private c2: BiquadCoeffs;

  // Direct Form II Transposed states
  private s1_1: number = 0;
  private s1_2: number = 0;
  private s2_1: number = 0;
  private s2_2: number = 0;

  constructor(fcOverFs: number) {
    // 4th-order Butterworth implementation via 2 cascaded biquads:
    // Q1 = 0.5411961, Q2 = 1.306563
    this.c1 = designLowpassBiquad(fcOverFs, 0.5411961);
    this.c2 = designLowpassBiquad(fcOverFs, 1.306563);
  }

  public reset() {
    this.s1_1 = 0;
    this.s1_2 = 0;
    this.s2_1 = 0;
    this.s2_2 = 0;
  }

  public setCutoff(fcOverFs: number) {
    this.c1 = designLowpassBiquad(fcOverFs, 0.5411961);
    this.c2 = designLowpassBiquad(fcOverFs, 1.306563);
    this.reset();
  }

  public process(x: number): number {
    // Biquad 1 (Direct Form II Transposed)
    const y1 = this.c1.b0 * x + this.s1_1;
    this.s1_1 = this.c1.b1 * x - this.c1.a1 * y1 + this.s1_2;
    this.s1_2 = this.c1.b2 * x - this.c1.a2 * y1;

    // Biquad 2
    const y2 = this.c2.b0 * y1 + this.s2_1;
    this.s2_1 = this.c2.b1 * y1 - this.c2.a1 * y2 + this.s2_2;
    this.s2_2 = this.c2.b2 * y1 - this.c2.a2 * y2;

    return y2;
  }
}
