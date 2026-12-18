import test from 'node:test';
import assert from 'node:assert/strict';
import { SchumannPllDSP } from '../../src/dsp/SchumannPllDSP';
import { DEFAULT_PLL_PARAMS, SchumannPllParams } from '../../src/dsp/types';
import { generateSine } from './signals';
import {
  computeDominantFftPeaks,
  measureFrequencyEdges,
  measureRelativeError,
  measureSignalStats,
  sliceTail,
} from './analyzers';
import { createWorkletHarness } from './workletHarness';

test('DAFx24 Fig. 13 Benchmark (200 Hz, M=4, D=6, 8x, 48 kHz)', () => {
  const fs = 48000;
  const input = generateSine(fs, 4.0, 200.0, 0.65);

  const isolate = (voice: 'square' | 'multiplier' | 'divider') => {
    const params: Partial<SchumannPllParams> = {
      multiplier: 4,
      divider: 6,
      oversampling: 8,
      squareWaveLevel: voice === 'square' ? 1.0 : 0.0,
      multiplierLevel: voice === 'multiplier' ? 1.0 : 0.0,
      dividerLevel: voice === 'divider' ? 1.0 : 0.0,
      waveShape: 0.0,
      master: 0.8,
    };
    const dsp = new SchumannPllDSP(fs, { ...DEFAULT_PLL_PARAMS, ...params });
    const out = new Float32Array(input.length);
    dsp.processBuffer(input, out);
    return {
      edges: measureFrequencyEdges(sliceTail(out, fs, 2.0), fs),
      telemetry: { ...dsp.latestTelemetry },
    };
  };

  const sq = isolate('square');
  const mult = isolate('multiplier');
  const div = isolate('divider');

  assert.ok(measureRelativeError(sq.edges.freqHz, 200.0) < 0.005);
  assert.ok(measureRelativeError(mult.edges.freqHz, 800.0) < 0.005);
  assert.ok(measureRelativeError(div.edges.freqHz, 800.0 / 6.0) < 0.005);
  assert.ok(measureRelativeError(mult.telemetry.multiplierFrequencyEstimateHz, 800.0) < 0.02);
  assert.ok(measureRelativeError(div.telemetry.dividerFrequencyEstimateHz, 800.0 / 6.0) < 0.02);

  // Full mix check via Worklet
  const wl = createWorkletHarness(
    fs,
    { multiplier: 4, divider: 6, oversampling: 8, master: 0.8 },
    'file',
    1.0
  );
  const res = wl.processSignal(input);
  const tail = sliceTail(res.output, fs, 2.0);
  const stats = measureSignalStats(tail);

  assert.equal(stats.hasNaN, false);
  assert.equal(stats.hasInfinity, false);
  assert.ok(stats.clippingRatio < 0.005, `Unexpected clipping: ${stats.clippingRatio}`);
  assert.ok(Math.abs(stats.dcMean) < 0.02, `Unexpected DC offset: ${stats.dcMean}`);

  const peaks = computeDominantFftPeaks(tail, fs, 10, 20);
  assert.ok(peaks.length >= 3);
  const has200 = peaks.some((p) => Math.abs(p.freqHz - 200.0) < 3.0);
  const has800 = peaks.some((p) => Math.abs(p.freqHz - 800.0) < 5.0);
  assert.ok(has200, 'Expected 200 Hz component in Fig. 13 spectrum');
  assert.ok(has800, 'Expected 800 Hz component in Fig. 13 spectrum');
});
