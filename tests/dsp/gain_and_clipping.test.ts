import test from 'node:test';
import assert from 'node:assert/strict';
import { SchumannPllDSP } from '../../src/dsp/SchumannPllDSP';
import { DEFAULT_PLL_PARAMS } from '../../src/dsp/types';
import { generateSine } from './signals';
import { measureSignalStats, sliceTail } from './analyzers';
import { createWorkletHarness } from './workletHarness';

test('Input gain respects 0.0 and scales linearly across [0.0, 0.25, 0.5, 1.0, 2.0]', () => {
  const fs = 48000;
  const probe = generateSine(fs, 0.5, 200.0, 0.3);

  // External file/mic path
  const extVoltages: number[] = [];
  for (const g of [0.0, 0.25, 0.5, 1.0, 2.0]) {
    const wl = createWorkletHarness(fs, { master: 0.8 }, 'file', g);
    const res = wl.processSignal(probe);
    const lastTel = res.telemetry[res.telemetry.length - 1];
    assert.ok(lastTel, `Expected telemetry at gain=${g}`);
    if (g === 0.0) {
      assert.equal(lastTel.inputVoltage, 0, 'Gain 0.0 must yield 0 inputVoltage (no fallback to 1.0)');
      assert.equal(lastTel.inputFrequencyEstimateHz, 0, 'Gain 0.0 must detect no input signal');
    } else {
      assert.ok(Math.abs(lastTel.preampOutVoltage) > 0, `Expected non-zero preamp voltage at gain=${g}`);
    }
    extVoltages.push(Math.abs(lastTel.inputVoltage));
  }

  // Synthetic dafx_200hz path
  const synVoltages: number[] = [];
  for (const g of [0.0, 0.25, 0.5, 1.0, 2.0]) {
    const wl = createWorkletHarness(fs, { master: 0.8 }, 'dafx_200hz', g);
    const res = wl.processSynthetic(Math.floor(fs * 0.5));
    const lastTel = res.telemetry[res.telemetry.length - 1];
    assert.ok(lastTel);
    if (g === 0.0) {
      assert.equal(lastTel.inputVoltage, 0, 'Synthetic gain 0.0 must yield 0 inputVoltage');
      assert.equal(lastTel.inputFrequencyEstimateHz, 0);
    }
    synVoltages.push(Math.abs(lastTel.inputVoltage));
  }

  // Verify linear scaling (ratio of 2.0 vs 1.0 is ~2.0, NOT 4.0 from double-gain)
  const ratioExt2to1 = extVoltages[4] / Math.max(1e-12, extVoltages[3]);
  const ratioExt05to1 = extVoltages[2] / Math.max(1e-12, extVoltages[3]);
  assert.ok(Math.abs(ratioExt2to1 - 2.0) < 0.05, `Expected 2x linear ratio, got ${ratioExt2to1}`);
  assert.ok(Math.abs(ratioExt05to1 - 0.5) < 0.05, `Expected 0.5x linear ratio, got ${ratioExt05to1}`);

  const ratioSyn2to1 = synVoltages[4] / Math.max(1e-12, synVoltages[3]);
  assert.ok(Math.abs(ratioSyn2to1 - 2.0) < 0.05, `Expected 2x linear synthetic ratio, got ${ratioSyn2to1}`);
});

test('Gain staging eliminates accidental digital clipping at master=0.8 while preserving LM660 saturation', () => {
  const fs = 48000;
  const input = generateSine(fs, 3.0, 110.0, 0.2);

  for (const M of [2, 4, 6, 8]) {
    const wl = createWorkletHarness(fs, { multiplier: M, divider: 6, master: 0.8 }, 'file', 1.0);
    const out = wl.processSignal(input).output;
    const tail = sliceTail(out, fs, 1.5);
    const stats = measureSignalStats(tail, 0.999);

    assert.equal(stats.hasNaN, false);
    assert.equal(stats.hasInfinity, false);
    assert.ok(stats.clippingRatio < 0.005, `M=${M}/D=6 clipping too high: ${stats.clippingRatio}`);
    assert.ok(Math.abs(stats.dcMean) < 0.02, `M=${M}/D=6 DC offset too high: ${stats.dcMean}`);
    assert.ok(stats.rms > 0.1, `M=${M}/D=6 output too quiet: ${stats.rms}`);
  }

  // Verify LM660 asymmetric saturation still compresses positive extreme (3 voices summed)
  const dsp = new SchumannPllDSP(fs, {
    ...DEFAULT_PLL_PARAMS,
    squareWaveLevel: 1.0,
    multiplierLevel: 1.0,
    dividerLevel: 1.0,
    waveShape: 0.0,
    master: 0.8,
  });
  const out = new Float32Array(input.length);
  dsp.processBuffer(input, out);
  const stats = measureSignalStats(sliceTail(out, fs, 1.5), 0.999);
  assert.ok(stats.clippingRatio < 0.005);
  // Positive peak vs negative peak remains asymmetric due to LM660 [-1.2, +2.3] clipper
  assert.ok(Math.abs(stats.max + stats.min) > 0.05, 'Expected asymmetric LM660 peak signature');
});
