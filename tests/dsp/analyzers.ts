/**
 * Signal analysis and measurement tools for Schumann PLL DSP validation.
 * Combines edge-based period/duty-cycle detection with hysteresis and complementary FFT analysis.
 */

import type { TelemetryFrame } from '../../src/dsp/types';

export interface EdgeFrequencyResult {
  freqHz: number;
  avgPeriodSamples: number;
  edgeCount: number;
  dutyCycle: number;
  freqStdDevHz: number;
  minFreqHz: number;
  maxFreqHz: number;
}

export interface SignalStatsResult {
  peak: number;
  min: number;
  max: number;
  rms: number;
  dcMean: number;
  clippingRatio: number;
  crestFactor: number;
  hasNaN: boolean;
  hasInfinity: boolean;
}

export interface FftPeak {
  freqHz: number;
  magnitudeDb: number;
  linearMagnitude: number;
}

export function measureSignalStats(
  signal: Float32Array,
  clipThreshold: number = 0.999
): SignalStatsResult {
  const n = signal.length;
  if (n === 0) {
    return {
      peak: 0,
      min: 0,
      max: 0,
      rms: 0,
      dcMean: 0,
      clippingRatio: 0,
      crestFactor: 0,
      hasNaN: false,
      hasInfinity: false,
    };
  }

  let sum = 0;
  let sumSq = 0;
  let min = Infinity;
  let max = -Infinity;
  let peak = 0;
  let clipped = 0;
  let hasNaN = false;
  let hasInfinity = false;

  for (let i = 0; i < n; i++) {
    const v = signal[i];
    if (Number.isNaN(v)) {
      hasNaN = true;
      continue;
    }
    if (!Number.isFinite(v)) {
      hasInfinity = true;
      continue;
    }
    sum += v;
    sumSq += v * v;
    if (v < min) min = v;
    if (v > max) max = v;
    const absV = Math.abs(v);
    if (absV > peak) peak = absV;
    if (absV >= clipThreshold) clipped++;
  }

  const dcMean = sum / n;
  const rms = Math.sqrt(sumSq / n);
  const clippingRatio = clipped / n;
  const crestFactor = rms > 1e-12 ? peak / rms : 0;

  return {
    peak,
    min: min === Infinity ? 0 : min,
    max: max === -Infinity ? 0 : max,
    rms,
    dcMean,
    clippingRatio,
    crestFactor,
    hasNaN,
    hasInfinity,
  };
}

/**
 * Measures fundamental frequency, period stability, and duty cycle via hysteresis edge detection.
 * Removes DC mean before detection so asymmetric pulses (such as CD4017 1/D outputs) are measured accurately.
 */
export function measureFrequencyEdges(
  signal: Float32Array,
  fs: number,
  hysteresisFraction: number = 0.05
): EdgeFrequencyResult {
  const n = signal.length;
  if (n < 4) {
    return {
      freqHz: 0,
      avgPeriodSamples: 0,
      edgeCount: 0,
      dutyCycle: 0,
      freqStdDevHz: 0,
      minFreqHz: 0,
      maxFreqHz: 0,
    };
  }

  let mean = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = signal[i];
    mean += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  mean /= n;

  const halfSpan = 0.5 * (max - min);
  if (halfSpan < 1e-4) {
    return {
      freqHz: 0,
      avgPeriodSamples: 0,
      edgeCount: 0,
      dutyCycle: 0,
      freqStdDevHz: 0,
      minFreqHz: 0,
      maxFreqHz: 0,
    };
  }

  const hiThresh = mean + hysteresisFraction * halfSpan;
  const loThresh = mean - hysteresisFraction * halfSpan;

  let stateHigh = signal[0] >= mean;
  let lastRiseIdx = -1;
  let lastFallIdx = -1;
  const periods: number[] = [];
  const highDurations: number[] = [];
  let aboveMeanCount = 0;

  for (let i = 0; i < n; i++) {
    const v = signal[i];
    if (v >= mean) aboveMeanCount++;

    if (!stateHigh && v >= hiThresh) {
      // Sub-sample linear interpolation for rising edge
      const vPrev = i > 0 ? signal[i - 1] : v;
      const denom = v - vPrev;
      const frac = denom > 1e-12 ? Math.max(0, Math.min(1, (hiThresh - vPrev) / denom)) : 0;
      const exactIdx = (i > 0 ? i - 1 : 0) + frac;

      if (lastRiseIdx >= 0) {
        periods.push(exactIdx - lastRiseIdx);
      }
      lastRiseIdx = exactIdx;
      stateHigh = true;
    } else if (stateHigh && v <= loThresh) {
      const vPrev = i > 0 ? signal[i - 1] : v;
      const denom = vPrev - v;
      const frac = denom > 1e-12 ? Math.max(0, Math.min(1, (vPrev - loThresh) / denom)) : 0;
      const exactIdx = (i > 0 ? i - 1 : 0) + frac;

      if (lastRiseIdx >= 0 && lastFallIdx < lastRiseIdx) {
        highDurations.push(exactIdx - lastRiseIdx);
      }
      lastFallIdx = exactIdx;
      stateHigh = false;
    }
  }

  if (periods.length === 0) {
    return {
      freqHz: 0,
      avgPeriodSamples: 0,
      edgeCount: lastRiseIdx >= 0 ? 1 : 0,
      dutyCycle: aboveMeanCount / n,
      freqStdDevHz: 0,
      minFreqHz: 0,
      maxFreqHz: 0,
    };
  }

  let periodSum = 0;
  let minFreq = Infinity;
  let maxFreq = -Infinity;
  const instFreqs: number[] = new Array(periods.length);

  for (let i = 0; i < periods.length; i++) {
    periodSum += periods[i];
    const f = fs / periods[i];
    instFreqs[i] = f;
    if (f < minFreq) minFreq = f;
    if (f > maxFreq) maxFreq = f;
  }

  const avgPeriod = periodSum / periods.length;
  const freqHz = fs / avgPeriod;

  let varSum = 0;
  for (let i = 0; i < instFreqs.length; i++) {
    const d = instFreqs[i] - freqHz;
    varSum += d * d;
  }
  const freqStdDevHz = Math.sqrt(varSum / instFreqs.length);

  let dutyCycle = aboveMeanCount / n;
  if (highDurations.length > 0) {
    const avgHigh = highDurations.reduce((a, b) => a + b, 0) / highDurations.length;
    dutyCycle = Math.max(0, Math.min(1, avgHigh / avgPeriod));
  }

  return {
    freqHz,
    avgPeriodSamples: avgPeriod,
    edgeCount: periods.length + 1,
    dutyCycle,
    freqStdDevHz,
    minFreqHz: minFreq,
    maxFreqHz: maxFreq,
  };
}

export function measureRelativeError(measured: number, expected: number): number {
  if (expected === 0) return measured === 0 ? 0 : Infinity;
  return Math.abs(measured - expected) / Math.abs(expected);
}

/**
 * In-place iterative Cooley-Tukey radix-2 FFT for complementary spectral inspection.
 */
function fftRadix2(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angleStep = (-2.0 * Math.PI) / len;
    const wRealStep = Math.cos(angleStep);
    const wImagStep = Math.sin(angleStep);

    for (let i = 0; i < n; i += len) {
      let wReal = 1.0;
      let wImag = 0.0;
      for (let k = 0; k < halfLen; k++) {
        const evenIdx = i + k;
        const oddIdx = evenIdx + halfLen;
        const tReal = wReal * re[oddIdx] - wImag * im[oddIdx];
        const tImag = wReal * im[oddIdx] + wImag * re[oddIdx];

        re[oddIdx] = re[evenIdx] - tReal;
        im[oddIdx] = im[evenIdx] - tImag;
        re[evenIdx] += tReal;
        im[evenIdx] += tImag;

        const nextWReal = wReal * wRealStep - wImag * wImagStep;
        wImag = wReal * wImagStep + wImag * wRealStep;
        wReal = nextWReal;
      }
    }
  }
}

export function computeDominantFftPeaks(
  signal: Float32Array,
  fs: number,
  topK: number = 5,
  minFreqHz: number = 15
): FftPeak[] {
  // Choose largest power of 2 <= signal.length (capped at 65536 for speed)
  let fftSize = 1;
  const maxAllowed = Math.min(signal.length, 65536);
  while (fftSize * 2 <= maxAllowed) {
    fftSize *= 2;
  }
  if (fftSize < 256) return [];

  const start = signal.length - fftSize;
  let mean = 0;
  for (let i = 0; i < fftSize; i++) {
    mean += signal[start + i];
  }
  mean /= fftSize;

  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  let windowSum = 0;
  for (let i = 0; i < fftSize; i++) {
    const w = 0.5 * (1.0 - Math.cos((2.0 * Math.PI * i) / (fftSize - 1)));
    re[i] = (signal[start + i] - mean) * w;
    windowSum += w;
  }

  fftRadix2(re, im);

  const halfBins = fftSize >> 1;
  const mags = new Float64Array(halfBins);
  const scale = 2.0 / Math.max(1e-12, windowSum);
  for (let i = 0; i < halfBins; i++) {
    mags[i] = Math.hypot(re[i], im[i]) * scale;
  }

  const peaks: FftPeak[] = [];
  const minBin = Math.max(1, Math.ceil((minFreqHz * fftSize) / fs));
  for (let i = minBin; i < halfBins - 1; i++) {
    if (mags[i] > mags[i - 1] && mags[i] >= mags[i + 1] && mags[i] > 1e-6) {
      // Parabolic interpolation for frequency refinement
      const a = mags[i - 1];
      const b = mags[i];
      const c = mags[i + 1];
      const denom = a - 2.0 * b + c;
      const delta = Math.abs(denom) > 1e-15 ? (0.5 * (a - c)) / denom : 0;
      const interpBin = i + Math.max(-0.5, Math.min(0.5, delta));
      const freqHz = (interpBin * fs) / fftSize;
      peaks.push({
        freqHz,
        linearMagnitude: b,
        magnitudeDb: 20.0 * Math.log10(Math.max(1e-12, b)),
      });
    }
  }

  peaks.sort((x, y) => y.linearMagnitude - x.linearMagnitude);
  return peaks.slice(0, topK);
}

export function measureLockAcquisitionTime(
  telemetryFrames: TelemetryFrame[],
  framePeriodSec: number
): number | null {
  for (let i = 0; i < telemetryFrames.length; i++) {
    if (telemetryFrames[i].isPhaseLocked) {
      // Check it stays locked for at least next frame (or is last frame)
      if (i + 1 >= telemetryFrames.length || telemetryFrames[i + 1].isPhaseLocked) {
        return (i + 1) * framePeriodSec;
      }
    }
  }
  return null;
}

export function sliceTail(signal: Float32Array, fs: number, tailDurationSec: number): Float32Array {
  const count = Math.min(signal.length, Math.floor(fs * tailDurationSec));
  return signal.subarray(signal.length - count);
}
