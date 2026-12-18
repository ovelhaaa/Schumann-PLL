/**
 * Deterministic offline test signal generators for Schumann PLL DSP validation.
 * All generators are pure functions with zero external dependencies.
 */

export function generateSine(
  fs: number,
  durationSec: number,
  freqHz: number,
  amplitude: number = 0.2,
  initialPhaseRad: number = 0
): Float32Array {
  const n = Math.floor(fs * durationSec);
  const out = new Float32Array(n);
  const phaseInc = (2.0 * Math.PI * freqHz) / fs;
  let phase = initialPhaseRad;
  for (let i = 0; i < n; i++) {
    out[i] = amplitude * Math.sin(phase);
    phase += phaseInc;
    if (phase >= 2.0 * Math.PI) phase -= 2.0 * Math.PI;
  }
  return out;
}

export function generateTriangle(
  fs: number,
  durationSec: number,
  freqHz: number,
  amplitude: number = 0.2
): Float32Array {
  const n = Math.floor(fs * durationSec);
  const out = new Float32Array(n);
  const phaseInc = freqHz / fs;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    // [-1, 1] triangle starting at 0 going positive
    const tri = 4.0 * Math.abs(phase - Math.floor(phase + 0.75) + 0.25) - 1.0;
    out[i] = amplitude * tri;
    phase += phaseInc;
    if (phase >= 1.0) phase -= 1.0;
  }
  return out;
}

export function generateSquare(
  fs: number,
  durationSec: number,
  freqHz: number,
  amplitude: number = 0.2
): Float32Array {
  const n = Math.floor(fs * durationSec);
  const out = new Float32Array(n);
  const phaseInc = freqHz / fs;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    out[i] = phase < 0.5 ? amplitude : -amplitude;
    phase += phaseInc;
    if (phase >= 1.0) phase -= 1.0;
  }
  return out;
}

export function generateLogSweep(
  fs: number,
  durationSec: number,
  fStartHz: number,
  fEndHz: number,
  amplitude: number = 0.2
): Float32Array {
  const n = Math.floor(fs * durationSec);
  const out = new Float32Array(n);
  const ratio = fEndHz / fStartHz;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / Math.max(1, n - 1);
    const fInst = fStartHz * Math.pow(ratio, t);
    out[i] = amplitude * Math.sin(phase);
    phase += (2.0 * Math.PI * fInst) / fs;
    if (phase >= 2.0 * Math.PI) phase -= 2.0 * Math.PI;
  }
  return out;
}

export interface PitchSegment {
  freqHz: number;
  durationSec: number;
}

export function generatePitchStep(
  fs: number,
  segments: PitchSegment[],
  amplitude: number = 0.2
): Float32Array {
  const counts = segments.map((s) => Math.floor(fs * s.durationSec));
  const total = counts.reduce((a, b) => a + b, 0);
  const out = new Float32Array(total);
  let phase = 0;
  let idx = 0;
  for (let s = 0; s < segments.length; s++) {
    const count = counts[s];
    const phaseInc = (2.0 * Math.PI * segments[s].freqHz) / fs;
    for (let i = 0; i < count; i++) {
      out[idx++] = amplitude * Math.sin(phase);
      phase += phaseInc;
      if (phase >= 2.0 * Math.PI) phase -= 2.0 * Math.PI;
    }
  }
  return out;
}

export function generateVibrato(
  fs: number,
  durationSec: number,
  carrierHz: number,
  modHz: number,
  depthCents: number,
  amplitude: number = 0.2
): Float32Array {
  const n = Math.floor(fs * durationSec);
  const out = new Float32Array(n);
  const maxRatio = Math.pow(2.0, depthCents / 1200.0) - 1.0;
  let carrierPhase = 0;
  let modPhase = 0;
  const modInc = (2.0 * Math.PI * modHz) / fs;
  for (let i = 0; i < n; i++) {
    const fInst = carrierHz * (1.0 + maxRatio * Math.sin(modPhase));
    out[i] = amplitude * Math.sin(carrierPhase);
    carrierPhase += (2.0 * Math.PI * fInst) / fs;
    if (carrierPhase >= 2.0 * Math.PI) carrierPhase -= 2.0 * Math.PI;
    modPhase += modInc;
    if (modPhase >= 2.0 * Math.PI) modPhase -= 2.0 * Math.PI;
  }
  return out;
}

export function generateExpDecay(
  fs: number,
  durationSec: number,
  freqHz: number,
  amplitude: number = 0.4,
  decayRatePerSec: number = 2.5
): Float32Array {
  const n = Math.floor(fs * durationSec);
  const out = new Float32Array(n);
  const phaseInc = (2.0 * Math.PI * freqHz) / fs;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    out[i] = amplitude * Math.exp(-decayRatePerSec * t) * Math.sin(phase);
    phase += phaseInc;
    if (phase >= 2.0 * Math.PI) phase -= 2.0 * Math.PI;
  }
  return out;
}

export function generateSeededNoise(
  fs: number,
  durationSec: number,
  amplitude: number = 0.01,
  seed: number = 12345
): Float32Array {
  const n = Math.floor(fs * durationSec);
  const out = new Float32Array(n);
  let state = seed >>> 0;
  for (let i = 0; i < n; i++) {
    // Mulberry32 PRNG
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296.0;
    out[i] = amplitude * (2.0 * u - 1.0);
  }
  return out;
}

export function generateSilence(fs: number, durationSec: number): Float32Array {
  return new Float32Array(Math.floor(fs * durationSec));
}

export function generatePluckedString(
  fs: number,
  durationSec: number,
  freqHz: number,
  amplitude: number = 0.35
): Float32Array {
  const n = Math.floor(fs * durationSec);
  const out = new Float32Array(n);
  const phaseInc = (2.0 * Math.PI * freqHz) / fs;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    const env1 = Math.exp(-1.8 * t);
    const env2 = Math.exp(-3.2 * t);
    const env3 = Math.exp(-5.5 * t);
    const env4 = Math.exp(-8.0 * t);
    const s =
      1.0 * env1 * Math.sin(phase) +
      0.55 * env2 * Math.sin(2.0 * phase) +
      0.30 * env3 * Math.sin(3.0 * phase) +
      0.15 * env4 * Math.sin(4.0 * phase);
    // Attack ramp (2 ms) to avoid unrealistic step transient
    const attack = Math.min(1.0, t / 0.002);
    out[i] = amplitude * attack * s;
    phase += phaseInc;
    if (phase >= 2.0 * Math.PI) phase -= 2.0 * Math.PI;
  }
  return out;
}

export function concatSignals(parts: Float32Array[]): Float32Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
