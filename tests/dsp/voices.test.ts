import test from 'node:test';
import assert from 'node:assert/strict';
import { SchumannPllDSP } from '../../src/dsp/SchumannPllDSP';
import { DEFAULT_PLL_PARAMS, SchumannPllParams } from '../../src/dsp/types';
import { generateSine } from './signals';
import { measureFrequencyEdges, measureRelativeError, measureSignalStats, sliceTail } from './analyzers';
import { createWorkletHarness } from './workletHarness';

function isolateVoice(
  fs: number,
  baseParams: Partial<SchumannPllParams>,
  input: Float32Array,
  voice: 'square' | 'multiplier' | 'divider',
  tailSec: number = 1.5
) {
  const params: Partial<SchumannPllParams> = {
    ...baseParams,
    squareWaveLevel: voice === 'square' ? 1.0 : 0.0,
    multiplierLevel: voice === 'multiplier' ? 1.0 : 0.0,
    dividerLevel: voice === 'divider' ? 1.0 : 0.0,
    waveShape: 0.0,
    master: 0.8,
  };

  const dsp = new SchumannPllDSP(fs, { ...DEFAULT_PLL_PARAMS, ...params });
  const dspOut = new Float32Array(input.length);
  dsp.processBuffer(input, dspOut);
  const dspTail = sliceTail(dspOut, fs, tailSec);
  const dspEdges = measureFrequencyEdges(dspTail, fs);
  const dspStats = measureSignalStats(dspTail);

  const wl = createWorkletHarness(fs, params, 'file', 1.0);
  const wlOut = wl.processSignal(input).output;
  const wlTail = sliceTail(wlOut, fs, tailSec);
  const wlEdges = measureFrequencyEdges(wlTail, fs);

  return { dspEdges, dspStats, wlEdges, lastTel: dsp.latestTelemetry };
}

test('Audit benchmark (110 Hz, D=6, M in {2,4,6,8}, 8x, 48 kHz) tracks exact M*f and (M/D)*f', () => {
  const fs = 48000;
  const input = generateSine(fs, 4.0, 110.0, 0.2);

  for (const M of [2, 4, 6, 8]) {
    const cfg: Partial<SchumannPllParams> = { multiplier: M, divider: 6, oversampling: 8 };
    const sq = isolateVoice(fs, cfg, input, 'square', 2.0);
    const mult = isolateVoice(fs, cfg, input, 'multiplier', 2.0);
    const div = isolateVoice(fs, cfg, input, 'divider', 2.0);

    const expectedMult = 110.0 * M;
    const expectedDiv = expectedMult / 6.0;

    assert.ok(measureRelativeError(sq.dspEdges.freqHz, 110.0) < 0.005, `Square freq mismatch for M=${M}`);
    assert.ok(
      measureRelativeError(mult.dspEdges.freqHz, expectedMult) < 0.01,
      `DSP Multiplier M=${M}: got ${mult.dspEdges.freqHz.toFixed(2)} Hz, expected ${expectedMult} Hz`
    );
    assert.ok(
      measureRelativeError(mult.wlEdges.freqHz, expectedMult) < 0.01,
      `Worklet Multiplier M=${M}: got ${mult.wlEdges.freqHz.toFixed(2)} Hz, expected ${expectedMult} Hz`
    );
    assert.ok(
      measureRelativeError(div.dspEdges.freqHz, expectedDiv) < 0.01,
      `DSP Divider M=${M}: got ${div.dspEdges.freqHz.toFixed(2)} Hz, expected ${expectedDiv.toFixed(2)} Hz`
    );
    assert.ok(
      measureRelativeError(div.wlEdges.freqHz, expectedDiv) < 0.01,
      `Worklet Divider M=${M}: got ${div.wlEdges.freqHz.toFixed(2)} Hz, expected ${expectedDiv.toFixed(2)} Hz`
    );
    assert.equal(mult.dspStats.hasNaN, false);
    assert.equal(mult.dspStats.hasInfinity, false);
  }
});

test('Duty cycle and phase inversion switches behave according to CD4017 reference', () => {
  const fs = 48000;
  const input = generateSine(fs, 2.0, 200.0, 0.3);

  const multNorm = isolateVoice(fs, { multiplier: 4, divider: 6, multiplierPhase: 1 }, input, 'multiplier', 1.0);
  const multInv = isolateVoice(fs, { multiplier: 4, divider: 6, multiplierPhase: -1 }, input, 'multiplier', 1.0);
  assert.ok(Math.abs(multNorm.dspEdges.dutyCycle - 0.5) < 0.04, `Expected ~50% duty, got ${multNorm.dspEdges.dutyCycle}`);
  assert.ok(measureRelativeError(multInv.dspEdges.freqHz, 800.0) < 0.01);

  const divNorm = isolateVoice(fs, { multiplier: 4, divider: 6, dividerPhase: 1 }, input, 'divider', 1.0);
  const divInv = isolateVoice(fs, { multiplier: 4, divider: 6, dividerPhase: -1 }, input, 'divider', 1.0);
  assert.ok(measureRelativeError(divNorm.dspEdges.freqHz, 800.0 / 6.0) < 0.01);
  assert.ok(measureRelativeError(divInv.dspEdges.freqHz, 800.0 / 6.0) < 0.01);
  // Complementary duty cycles (~5/6 and ~1/6)
  assert.ok(divNorm.dspEdges.dutyCycle > 0.70, `Expected ~(D-1)/D duty for norm, got ${divNorm.dspEdges.dutyCycle}`);
  assert.ok(divInv.dspEdges.dutyCycle < 0.30, `Expected ~1/D duty for inv, got ${divInv.dspEdges.dutyCycle}`);
});

test('Legacy subharmonic mode preserves original f_in/2 and f_vco/(2*D) routing when explicitly requested', () => {
  const fs = 48000;
  const input = generateSine(fs, 2.5, 110.0, 0.2);
  const cfg: Partial<SchumannPllParams> = {
    multiplier: 4,
    divider: 6,
    oversampling: 8,
    voiceMode: 'legacy_subharmonic',
  };
  const mult = isolateVoice(fs, cfg, input, 'multiplier', 1.2);
  const div = isolateVoice(fs, cfg, input, 'divider', 1.2);
  assert.ok(measureRelativeError(mult.dspEdges.freqHz, 55.0) < 0.01);
  assert.ok(measureRelativeError(div.dspEdges.freqHz, (110.0 * 4) / 12.0) < 0.01);
});

test('Validation matrix: stable lock across musical frequencies, M/D pairs, sample rates, and oversampling', () => {
  const fs = 48000;
  // Frequencies inside natural CD4046 VCO range at lagTime=0.5 (R1=35k -> ~40..2500 Hz)
  const stableFreqs = [55, 82.407, 110, 146.832, 196, 200, 220, 329.628, 440];
  for (const fIn of stableFreqs) {
    const sig = generateSine(fs, 2.0, fIn, 0.25);
    const mult = isolateVoice(fs, { multiplier: 4, divider: 6, oversampling: 8 }, sig, 'multiplier', 0.8);
    const div = isolateVoice(fs, { multiplier: 4, divider: 6, oversampling: 8 }, sig, 'divider', 0.8);
    assert.ok(
      measureRelativeError(mult.dspEdges.freqHz, fIn * 4) < 0.01,
      `Freq ${fIn} Hz mult: got ${mult.dspEdges.freqHz.toFixed(2)}`
    );
    assert.ok(
      measureRelativeError(div.dspEdges.freqHz, (fIn * 4) / 6) < 0.01,
      `Freq ${fIn} Hz div: got ${div.dspEdges.freqHz.toFixed(2)}`
    );
  }

  // Boundary frequencies (41.203 Hz, 880 Hz) must run cleanly without NaN/Inf
  for (const fBoundary of [41.203, 880]) {
    const sig = generateSine(fs, 1.5, fBoundary, 0.25);
    const dsp = new SchumannPllDSP(fs, { ...DEFAULT_PLL_PARAMS, multiplier: 4, divider: 6 });
    const out = new Float32Array(sig.length);
    dsp.processBuffer(sig, out);
    const stats = measureSignalStats(out);
    assert.equal(stats.hasNaN, false);
    assert.equal(stats.hasInfinity, false);
  }

  // Config matrix at 110 Hz
  const configs: Array<[number, number]> = [
    [1, 2], [2, 4], [3, 2], [3, 4], [4, 6], [5, 4], [6, 6], [7, 4], [8, 8], [9, 8], [10, 10],
  ];
  const sig110 = generateSine(fs, 2.0, 110.0, 0.25);
  for (const [M, D] of configs) {
    const mult = isolateVoice(fs, { multiplier: M, divider: D, oversampling: 8 }, sig110, 'multiplier', 0.8);
    const div = isolateVoice(fs, { multiplier: M, divider: D, oversampling: 8 }, sig110, 'divider', 0.8);
    assert.ok(
      measureRelativeError(mult.dspEdges.freqHz, 110 * M) < 0.01,
      `Config M${M}/D${D} mult: got ${mult.dspEdges.freqHz.toFixed(2)}`
    );
    assert.ok(
      measureRelativeError(div.dspEdges.freqHz, (110 * M) / D) < 0.01,
      `Config M${M}/D${D} div: got ${div.dspEdges.freqHz.toFixed(2)}`
    );
  }

  // Sample rates & oversampling
  for (const sr of [44100, 48000, 96000]) {
    const sig = generateSine(sr, 2.0, 200.0, 0.25);
    const mult = isolateVoice(sr, { multiplier: 4, divider: 6, oversampling: 8 }, sig, 'multiplier', 0.8);
    assert.ok(measureRelativeError(mult.dspEdges.freqHz, 800.0) < 0.01, `SR ${sr} mult failed`);
  }

  for (const os of [1, 8, 16] as const) {
    const sig = generateSine(fs, 2.0, 200.0, 0.25);
    const mult = isolateVoice(fs, { multiplier: 4, divider: 6, oversampling: os }, sig, 'multiplier', 0.8);
    assert.ok(measureRelativeError(mult.dspEdges.freqHz, 800.0) < 0.01, `OS ${os}x mult failed`);
  }
});
