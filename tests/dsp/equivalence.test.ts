import test from 'node:test';
import assert from 'node:assert/strict';
import { SchumannPllDSP } from '../../src/dsp/SchumannPllDSP';
import { DEFAULT_PLL_PARAMS, SchumannPllParams } from '../../src/dsp/types';
import { generateSine } from './signals';
import { measureFrequencyEdges, measureSignalStats, sliceTail } from './analyzers';
import { createWorkletHarness } from './workletHarness';

test('SchumannPllDSP and PllWorklet produce sample-identical output under identical parameters', () => {
  const fs = 48000;
  const input = generateSine(fs, 1.0, 200.0, 0.25);

  const configs: Array<Partial<SchumannPllParams>> = [
    { multiplier: 4, divider: 6, oversampling: 8, master: 0.8 },
    { multiplier: 2, divider: 4, oversampling: 8, master: 0.8, multiplierPhase: -1, dividerPhase: -1 },
    { multiplier: 3, divider: 5, oversampling: 1, master: 0.8 },
  ];

  for (const cfg of configs) {
    const dsp = new SchumannPllDSP(fs, { ...DEFAULT_PLL_PARAMS, ...cfg });
    const dspOut = new Float32Array(input.length);
    dsp.processBuffer(input, dspOut);

    const wl = createWorkletHarness(fs, cfg, 'file', 1.0);
    const wlOut = wl.processSignal(input).output;

    let maxAbsDiff = 0;
    for (let i = 0; i < input.length; i++) {
      const d = Math.abs(dspOut[i] - wlOut[i]);
      if (d > maxAbsDiff) maxAbsDiff = d;
    }

    assert.ok(maxAbsDiff < 1e-6, `Expected maxAbsDiff < 1e-6, got ${maxAbsDiff}`);

    const dspStats = measureSignalStats(sliceTail(dspOut, fs, 0.5));
    const wlStats = measureSignalStats(sliceTail(wlOut, fs, 0.5));
    assert.ok(Math.abs(dspStats.rms - wlStats.rms) < 1e-6);
    assert.ok(Math.abs(dspStats.peak - wlStats.peak) < 1e-6);

    const dspEdges = measureFrequencyEdges(sliceTail(dspOut, fs, 0.5), fs);
    const wlEdges = measureFrequencyEdges(sliceTail(wlOut, fs, 0.5), fs);
    assert.ok(Math.abs(dspEdges.freqHz - wlEdges.freqHz) < 1e-3);
  }
});
