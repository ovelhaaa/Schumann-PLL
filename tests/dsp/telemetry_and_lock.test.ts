import test from 'node:test';
import assert from 'node:assert/strict';
import { SchumannPllDSP } from '../../src/dsp/SchumannPllDSP';
import { DEFAULT_PLL_PARAMS } from '../../src/dsp/types';
import { generateSilence, generateSine } from './signals';
import { createWorkletHarness } from './workletHarness';

test('Worklet and DSP telemetry report real non-placeholder stage values and lock states', () => {
  const fs = 48000;
  const sine = generateSine(fs, 2.0, 200.0, 0.4);

  const wl = createWorkletHarness(fs, { multiplier: 4, divider: 6, master: 0.8 }, 'file', 1.0);
  const res = wl.processSignal(sine);
  assert.ok(res.telemetry.length >= 10);

  const last = res.telemetry[res.telemetry.length - 1];
  assert.ok(Math.abs(last.preampOutVoltage) > 0.01, 'preampOutVoltage must not be placeholder 0');
  assert.ok(Math.abs(last.saturatedVoltage) > 1.0, 'saturatedVoltage must reflect ±11.85V rail op-amp');
  assert.ok(last.sigInDigital === 0 || last.sigInDigital === 1);
  assert.ok(last.vcoOutDigital === 0 || last.vcoOutDigital === 1);
  assert.ok(last.multDigital === 1 || last.multDigital === -1);
  assert.ok(last.divDigital === 1 || last.divDigital === -1);
  assert.ok(last.feedbackPulse === 0 || last.feedbackPulse === 1);
  assert.equal(last.isPhaseLocked, true);
  assert.equal(last.lockState, 'locked');
  assert.ok(last.lockConfidence > 0.7, `Expected lockConfidence > 0.7, got ${last.lockConfidence}`);
  assert.ok(Math.abs(last.inputFrequencyEstimateHz - 200.0) < 3.0);
  assert.ok(Math.abs(last.multiplierFrequencyEstimateHz - 800.0) < 12.0);
  assert.ok(Math.abs(last.dividerFrequencyEstimateHz - 133.333) < 3.0);

  // SchumannPllDSP must match
  const dsp = new SchumannPllDSP(fs, { ...DEFAULT_PLL_PARAMS, multiplier: 4, divider: 6 });
  const out = new Float32Array(sine.length);
  dsp.processBuffer(sine, out);
  assert.equal(dsp.latestTelemetry.isPhaseLocked, true);
  assert.equal(dsp.latestTelemetry.lockState, 'locked');
  assert.ok(dsp.latestTelemetry.lockConfidence > 0.7);
});

test('Lock detector reports no_signal in silence (no false lock)', () => {
  const fs = 48000;
  const silence = generateSilence(fs, 1.5);

  const wl = createWorkletHarness(fs, { multiplier: 4, divider: 6 }, 'file', 1.0);
  const res = wl.processSignal(silence);
  const last = res.telemetry[res.telemetry.length - 1];
  assert.equal(last.isPhaseLocked, false);
  assert.equal(last.lockState, 'no_signal');
  assert.equal(last.lockConfidence, 0);

  const dsp = new SchumannPllDSP(fs, { ...DEFAULT_PLL_PARAMS });
  const out = new Float32Array(silence.length);
  dsp.processBuffer(silence, out);
  assert.equal(dsp.latestTelemetry.isPhaseLocked, false);
  assert.equal(dsp.latestTelemetry.lockState, 'no_signal');
});
