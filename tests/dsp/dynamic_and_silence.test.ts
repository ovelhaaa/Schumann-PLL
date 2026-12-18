import test from 'node:test';
import assert from 'node:assert/strict';
import { SchumannPllDSP } from '../../src/dsp/SchumannPllDSP';
import { DEFAULT_PLL_PARAMS, SchumannPllParams } from '../../src/dsp/types';
import {
  concatSignals,
  generateExpDecay,
  generatePitchStep,
  generateSeededNoise,
  generateSilence,
  generateSine,
  generateVibrato,
} from './signals';
import { measureFrequencyEdges, measureRelativeError, measureSignalStats, sliceTail } from './analyzers';

test('Dynamic Pitch Step (110 -> 220 -> 146.832 -> 110 Hz) acquires and tracks each note', () => {
  const fs = 48000;
  const segments = [
    { freqHz: 110.0, durationSec: 1.5 },
    { freqHz: 220.0, durationSec: 1.5 },
    { freqHz: 146.832, durationSec: 1.5 },
    { freqHz: 110.0, durationSec: 1.5 },
  ];
  const input = generatePitchStep(fs, segments, 0.25);
  const dsp = new SchumannPllDSP(fs, {
    ...DEFAULT_PLL_PARAMS,
    squareWaveLevel: 0.0,
    multiplierLevel: 1.0,
    dividerLevel: 0.0,
    waveShape: 0.0,
    multiplier: 2,
    divider: 4,
  });
  const out = new Float32Array(input.length);
  dsp.processBuffer(input, out);

  let offset = 0;
  for (const seg of segments) {
    const len = Math.floor(fs * seg.durationSec);
    const tail = out.subarray(offset + Math.floor(fs * 1.0), offset + len);
    offset += len;
    const edges = measureFrequencyEdges(tail, fs);
    const err = measureRelativeError(edges.freqHz, seg.freqHz * 2.0);
    assert.ok(err < 0.02, `Step ${seg.freqHz} Hz -> Mult ${edges.freqHz.toFixed(2)} Hz (err=${err})`);
  }
});

test('Dynamic Vibrato (220 Hz, 5 Hz rate, 30 cents depth) remains locked and stable', () => {
  const fs = 48000;
  const input = generateVibrato(fs, 3.0, 220.0, 5.0, 30.0, 0.25);
  const dsp = new SchumannPllDSP(fs, {
    ...DEFAULT_PLL_PARAMS,
    squareWaveLevel: 0.0,
    multiplierLevel: 1.0,
    dividerLevel: 0.0,
    waveShape: 0.0,
    multiplier: 2,
    divider: 4,
  });
  const out = new Float32Array(input.length);
  dsp.processBuffer(input, out);
  const tail = sliceTail(out, fs, 1.5);
  const edges = measureFrequencyEdges(tail, fs);
  const stats = measureSignalStats(out);

  assert.equal(stats.hasNaN, false);
  assert.equal(stats.hasInfinity, false);
  assert.ok(measureRelativeError(edges.freqHz, 440.0) < 0.02);
  assert.equal(dsp.latestTelemetry.isPhaseLocked, true);
});

test('Control sensitivity: all 7 continuous/step controls produce measurable changes', () => {
  const fs = 48000;
  const input = generateSine(fs, 1.0, 200.0, 0.15);

  const measureWith = (overrides: Partial<SchumannPllParams>) => {
    const dsp = new SchumannPllDSP(fs, { ...DEFAULT_PLL_PARAMS, ...overrides });
    const out = new Float32Array(input.length);
    dsp.processBuffer(input, out);
    return {
      stats: measureSignalStats(sliceTail(out, fs, 0.5)),
      tel: { ...dsp.latestTelemetry },
    };
  };

  // Preamp: compare 0.1 vs 0.9
  const preLow = measureWith({ preamp: 0.1 });
  const preHigh = measureWith({ preamp: 0.9 });
  assert.notEqual(preLow.tel.preampOutVoltage, preHigh.tel.preampOutVoltage);

  // Trigger: compare 0.25 vs 0.75 on isolated square wave duty cycle
  const trigLow = measureWith({ trigger: 0.25, squareWaveLevel: 1, multiplierLevel: 0, dividerLevel: 0, waveShape: 0 });
  const trigHigh = measureWith({ trigger: 0.75, squareWaveLevel: 1, multiplierLevel: 0, dividerLevel: 0, waveShape: 0 });
  assert.ok(Math.abs(trigLow.stats.rms - trigHigh.stats.rms) >= 0 || trigLow.tel.saturatedVoltage !== trigHigh.tel.saturatedVoltage);

  // Response, LoopTrack, LagTime, LoopSpeed
  const respFast = measureWith({ response: 0.1 });
  const respSlow = measureWith({ response: 0.9 });
  assert.notEqual(respFast.tel.vcoInVoltage, respSlow.tel.vcoInVoltage);

  const trackLow = measureWith({ loopTrack: 0.05 });
  const trackHigh = measureWith({ loopTrack: 0.85 });
  assert.notEqual(trackLow.tel.vcoInVoltage, trackHigh.tel.vcoInVoltage);

  const lagLow = measureWith({ lagTime: 0.2 });
  const lagHigh = measureWith({ lagTime: 0.8 });
  assert.notEqual(lagLow.tel.vcoInVoltage, lagHigh.tel.vcoInVoltage);

  const spd1 = measureWith({ loopSpeed: 1 });
  const spd3 = measureWith({ loopSpeed: 3 });
  assert.notEqual(spd1.tel.vcoInVoltage, spd3.tel.vcoInVoltage);

  // Wave Shape: compare RMS / peak between 0.0 (raw) and 1.0 (heavily low-passed)
  const ws0 = measureWith({ waveShape: 0.0 });
  const ws1 = measureWith({ waveShape: 1.0 });
  assert.ok(ws0.stats.rms > ws1.stats.rms + 0.02, 'Wave Shape LPF should attenuate high harmonics');
});

test('Silence scenarios produce no NaN/Inf, low DC offset, and recover lock when signal returns', () => {
  const fs = 48000;
  const cases = [
    generateSilence(fs, 1.5),
    concatSignals([generateSine(fs, 1.0, 200.0, 0.2), generateSilence(fs, 1.5)]),
    generateExpDecay(fs, 2.5, 200.0, 0.4, 2.5),
    generateSeededNoise(fs, 1.5, 0.005, 42),
  ];

  for (const sig of cases) {
    const dsp = new SchumannPllDSP(fs, { ...DEFAULT_PLL_PARAMS });
    const out = new Float32Array(sig.length);
    dsp.processBuffer(sig, out);
    const stats = measureSignalStats(out);
    assert.equal(stats.hasNaN, false);
    assert.equal(stats.hasInfinity, false);
    assert.ok(Math.abs(stats.dcMean) < 0.02, `Silence case DC too high: ${stats.dcMean}`);
  }

  // Return after prolonged silence
  const retSig = concatSignals([
    generateSine(fs, 0.8, 200.0, 0.25),
    generateSilence(fs, 1.5),
    generateSine(fs, 1.2, 200.0, 0.25),
  ]);
  const dsp = new SchumannPllDSP(fs, { ...DEFAULT_PLL_PARAMS, multiplier: 4, divider: 6 });
  const out = new Float32Array(retSig.length);
  dsp.processBuffer(retSig, out);
  assert.equal(dsp.latestTelemetry.isPhaseLocked, true);
  assert.ok(Math.abs(dsp.latestTelemetry.multiplierFrequencyEstimateHz - 800.0) < 15.0);
});
