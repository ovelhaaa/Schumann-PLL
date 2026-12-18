/**
 * Offline DSP characterization and baseline measurement script for Schumann PLL.
 * Usage: npx tsx scripts/analyze-dsp.ts [--out <path>]
 */

import fs from 'node:fs';
import path from 'node:path';
import { SchumannPllDSP } from '../src/dsp/SchumannPllDSP';
import { DEFAULT_PLL_PARAMS, SchumannPllParams } from '../src/dsp/types';
import {
  generateExpDecay,
  generatePitchStep,
  generatePluckedString,
  generateSeededNoise,
  generateSilence,
  generateSine,
  generateVibrato,
  concatSignals,
} from '../tests/dsp/signals';
import {
  computeDominantFftPeaks,
  measureFrequencyEdges,
  measureLockAcquisitionTime,
  measureRelativeError,
  measureSignalStats,
  sliceTail,
} from '../tests/dsp/analyzers';
import { createWorkletHarness } from '../tests/dsp/workletHarness';

function runDsp(
  fsRate: number,
  params: Partial<SchumannPllParams>,
  input: Float32Array
): { output: Float32Array; finalTelemetry: ReturnType<SchumannPllDSP['getParams']> | unknown } {
  const dsp = new SchumannPllDSP(fsRate, { ...DEFAULT_PLL_PARAMS, ...params });
  const output = new Float32Array(input.length);
  dsp.processBuffer(input, output);
  return { output, finalTelemetry: dsp.latestTelemetry };
}

function measureVoice(
  fsRate: number,
  baseParams: Partial<SchumannPllParams>,
  input: Float32Array,
  tailSec: number,
  voice: 'square' | 'multiplier' | 'divider',
  includeWorklet: boolean = false
) {
  const voiceParams: Partial<SchumannPllParams> = {
    ...baseParams,
    squareWaveLevel: voice === 'square' ? 1.0 : 0.0,
    multiplierLevel: voice === 'multiplier' ? 1.0 : 0.0,
    dividerLevel: voice === 'divider' ? 1.0 : 0.0,
    waveShape: 0.0,
    master: 0.8,
  };

  const dsp = new SchumannPllDSP(fsRate, { ...DEFAULT_PLL_PARAMS, ...voiceParams });
  const dspOut = new Float32Array(input.length);
  dsp.processBuffer(input, dspOut);
  const dspTail = sliceTail(dspOut, fsRate, tailSec);
  const dspEdges = measureFrequencyEdges(dspTail, fsRate);

  let workletFreqHz = dspEdges.freqHz;
  let workletDutyCycle = dspEdges.dutyCycle;
  let workletStdDevHz = dspEdges.freqStdDevHz;
  if (includeWorklet) {
    const worklet = createWorkletHarness(fsRate, voiceParams, 'file', 1.0);
    const wlRes = worklet.processSignal(input);
    const wlTail = sliceTail(wlRes.output, fsRate, tailSec);
    const wlEdges = measureFrequencyEdges(wlTail, fsRate);
    workletFreqHz = wlEdges.freqHz;
    workletDutyCycle = wlEdges.dutyCycle;
    workletStdDevHz = wlEdges.freqStdDevHz;
  }

  return {
    dspFreqHz: dspEdges.freqHz,
    dspDutyCycle: dspEdges.dutyCycle,
    dspStdDevHz: dspEdges.freqStdDevHz,
    workletFreqHz,
    workletDutyCycle,
    workletStdDevHz,
    vcoFreqHz: dsp.latestTelemetry.vcoFrequencyHz,
  };
}

function main() {
  const args = process.argv.slice(2);
  let outPath: string | null = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) {
      outPath = args[i + 1];
      i++;
    }
  }

  const fs48 = 48000;

  // 1. Audit benchmark: 48kHz, 8x, 110Hz sine amp 0.2, D=6, M in {2,4,6,8}, 4s (last 2s)
  console.log('[1/7] Running audit benchmark...');
  const auditInput = generateSine(fs48, 4.0, 110.0, 0.2);
  const auditResults = [2, 4, 6, 8].map((M) => {
    const D = 6;
    const baseCfg: Partial<SchumannPllParams> = {
      multiplier: M,
      divider: D,
      oversampling: 8,
      master: 0.8,
    };
    const sq = measureVoice(fs48, baseCfg, auditInput, 2.0, 'square', true);
    const mult = measureVoice(fs48, baseCfg, auditInput, 2.0, 'multiplier', true);
    const div = measureVoice(fs48, baseCfg, auditInput, 2.0, 'divider', true);

    // Full mix clipping check
    const mixDsp = new SchumannPllDSP(fs48, { ...DEFAULT_PLL_PARAMS, ...baseCfg });
    const mixDspOut = new Float32Array(auditInput.length);
    mixDsp.processBuffer(auditInput, mixDspOut);
    const mixDspTail = sliceTail(mixDspOut, fs48, 2.0);
    const dspMixStats = measureSignalStats(mixDspTail, 0.999);

    const wlMix = createWorkletHarness(fs48, baseCfg, 'file', 1.0);
    const wlRes = wlMix.processSignal(auditInput);
    const wlMixTail = sliceTail(wlRes.output, fs48, 2.0);
    const wlMixStats = measureSignalStats(wlMixTail, 0.999);

    const lastTel = wlRes.telemetry[wlRes.telemetry.length - 1];

    return {
      multiplierSetting: M,
      dividerSetting: D,
      expectedMultHz: 110.0 * M,
      expectedDivHz: (110.0 * M) / D,
      square: sq,
      multiplier: mult,
      divider: div,
      multRelError: measureRelativeError(wlRes.output.length > 0 ? mult.workletFreqHz : 0, 110.0 * M),
      divRelError: measureRelativeError(div.workletFreqHz, (110.0 * M) / D),
      dspMixStats,
      workletMixStats: wlMixStats,
      workletLastTelemetry: lastTel ?? null,
    };
  });

  // 2. DAFx24 Fig. 13 Benchmark: 200Hz sine, M=4, D=6, 8x, 48kHz
  console.log('[2/7] Running DAFx24 Fig. 13 benchmark...');
  const fig13Input = generateSine(fs48, 4.0, 200.0, 0.65);
  const fig13Base: Partial<SchumannPllParams> = {
    multiplier: 4,
    divider: 6,
    oversampling: 8,
    master: 0.8,
  };
  const fig13Sq = measureVoice(fs48, fig13Base, fig13Input, 2.0, 'square', true);
  const fig13Mult = measureVoice(fs48, fig13Base, fig13Input, 2.0, 'multiplier', true);
  const fig13Div = measureVoice(fs48, fig13Base, fig13Input, 2.0, 'divider', true);

  const fig13Wl = createWorkletHarness(fs48, fig13Base, 'file', 1.0);
  const fig13MixRes = fig13Wl.processSignal(fig13Input);
  const fig13Tail = sliceTail(fig13MixRes.output, fs48, 2.0);
  const fig13Stats = measureSignalStats(fig13Tail, 0.999);
  const fig13FftPeaks = computeDominantFftPeaks(fig13Tail, fs48, 8, 20);
  const fig13LockTime = measureLockAcquisitionTime(fig13MixRes.telemetry, (25 * 128) / fs48);

  // 3. Validation matrix
  console.log('[3/7] Running validation matrix...');
  const inputFreqs = [41.203, 55, 82.407, 110, 146.832, 196, 200, 220, 329.628, 440, 880];
  const freqMatrix = inputFreqs.map((fIn) => {
    const sig = generateSine(fs48, 2.0, fIn, 0.2);
    const cfg: Partial<SchumannPllParams> = { multiplier: 4, divider: 6, oversampling: 8, master: 0.8 };
    const mult = measureVoice(fs48, cfg, sig, 1.0, 'multiplier');
    const div = measureVoice(fs48, cfg, sig, 1.0, 'divider');
    return {
      fInHz: fIn,
      expectedMultHz: fIn * 4,
      measuredMultHz: mult.dspFreqHz,
      multRelError: measureRelativeError(mult.dspFreqHz, fIn * 4),
      expectedDivHz: (fIn * 4) / 6,
      measuredDivHz: div.dspFreqHz,
      divRelError: measureRelativeError(div.dspFreqHz, (fIn * 4) / 6),
      vcoFreqHz: mult.vcoFreqHz,
    };
  });

  const configPairs: Array<[number, number]> = [
    [1, 2],
    [2, 4],
    [3, 2],
    [3, 4],
    [4, 6],
    [5, 4],
    [6, 6],
    [7, 4],
    [8, 8],
    [9, 8],
    [10, 10],
  ];
  const sine110 = generateSine(fs48, 2.0, 110.0, 0.2);
  const configMatrix = configPairs.map(([M, D]) => {
    const cfg: Partial<SchumannPllParams> = { multiplier: M, divider: D, oversampling: 8, master: 0.8 };
    const mult = measureVoice(fs48, cfg, sine110, 1.0, 'multiplier');
    const div = measureVoice(fs48, cfg, sine110, 1.0, 'divider');
    return {
      M,
      D,
      expectedMultHz: 110 * M,
      measuredMultHz: mult.dspFreqHz,
      multRelError: measureRelativeError(mult.dspFreqHz, 110 * M),
      expectedDivHz: (110 * M) / D,
      measuredDivHz: div.dspFreqHz,
      divRelError: measureRelativeError(div.dspFreqHz, (110 * M) / D),
    };
  });

  const sampleRates = [44100, 48000, 96000];
  const sampleRateMatrix = sampleRates.map((sr) => {
    const sig = generateSine(sr, 2.0, 200.0, 0.2);
    const cfg: Partial<SchumannPllParams> = { multiplier: 4, divider: 6, oversampling: 8, master: 0.8 };
    const mult = measureVoice(sr, cfg, sig, 1.0, 'multiplier');
    const div = measureVoice(sr, cfg, sig, 1.0, 'divider');
    return {
      sampleRate: sr,
      measuredMultHz: mult.dspFreqHz,
      multRelError: measureRelativeError(mult.dspFreqHz, 800.0),
      measuredDivHz: div.dspFreqHz,
      divRelError: measureRelativeError(div.dspFreqHz, 800.0 / 6.0),
    };
  });

  const oversamplingRates: Array<1 | 8 | 16> = [1, 8, 16];
  const oversamplingMatrix = oversamplingRates.map((os) => {
    const sig = generateSine(fs48, 2.0, 200.0, 0.2);
    const cfg: Partial<SchumannPllParams> = { multiplier: 4, divider: 6, oversampling: os, master: 0.8 };
    const mult = measureVoice(fs48, cfg, sig, 1.0, 'multiplier');
    const div = measureVoice(fs48, cfg, sig, 1.0, 'divider');
    return {
      oversampling: os,
      measuredMultHz: mult.dspFreqHz,
      multRelError: measureRelativeError(mult.dspFreqHz, 800.0),
      measuredDivHz: div.dspFreqHz,
      divRelError: measureRelativeError(div.dspFreqHz, 800.0 / 6.0),
    };
  });

  // 4. Dynamic validation: Pitch step & Vibrato
  console.log('[4/7] Running dynamic validation...');
  const stepSegments = [
    { freqHz: 110.0, durationSec: 1.5 },
    { freqHz: 220.0, durationSec: 1.5 },
    { freqHz: 146.832, durationSec: 1.5 },
    { freqHz: 110.0, durationSec: 1.5 },
  ];
  const stepInput = generatePitchStep(fs48, stepSegments, 0.25);
  const stepDsp = new SchumannPllDSP(fs48, {
    ...DEFAULT_PLL_PARAMS,
    squareWaveLevel: 0,
    multiplierLevel: 1.0,
    dividerLevel: 0,
    waveShape: 0,
    multiplier: 2,
    divider: 4,
    master: 0.8,
  });
  const stepOut = new Float32Array(stepInput.length);
  stepDsp.processBuffer(stepInput, stepOut);

  let segOffset = 0;
  const pitchStepResults = stepSegments.map((seg) => {
    const len = Math.floor(fs48 * seg.durationSec);
    // Measure final 0.5s of each 1.5s step
    const tail = stepOut.subarray(segOffset + Math.floor(fs48 * 1.0), segOffset + len);
    segOffset += len;
    const edges = measureFrequencyEdges(tail, fs48);
    return {
      inputHz: seg.freqHz,
      expectedMultHz: seg.freqHz * 2,
      measuredMultHz: edges.freqHz,
      relError: measureRelativeError(edges.freqHz, seg.freqHz * 2),
      stdDevHz: edges.freqStdDevHz,
    };
  });

  const vibratoInput = generateVibrato(fs48, 3.0, 220.0, 5.0, 30.0, 0.25);
  const vibRes = measureVoice(
    fs48,
    { multiplier: 2, divider: 4, oversampling: 8, master: 0.8 },
    vibratoInput,
    1.5,
    'multiplier'
  );

  // Plucked string check
  const pluckInput = generatePluckedString(fs48, 2.0, 110.0, 0.3);
  const pluckDsp = new SchumannPllDSP(fs48, { ...DEFAULT_PLL_PARAMS, master: 0.8 });
  const pluckOut = new Float32Array(pluckInput.length);
  pluckDsp.processBuffer(pluckInput, pluckOut);
  const pluckStats = measureSignalStats(pluckOut, 0.999);

  // 5. Silence scenarios
  console.log('[5/7] Running silence scenarios...');
  const silenceCases = [
    { name: 'zero_from_init', signal: generateSilence(fs48, 2.0) },
    {
      name: 'sine_then_silence',
      signal: concatSignals([generateSine(fs48, 1.0, 200.0, 0.2), generateSilence(fs48, 2.0)]),
    },
    { name: 'exp_decay', signal: generateExpDecay(fs48, 3.0, 200.0, 0.4, 2.5) },
    { name: 'low_level_noise', signal: generateSeededNoise(fs48, 2.0, 0.005, 42) },
    {
      name: 'abrupt_cutoff',
      signal: concatSignals([generateSine(fs48, 1.0, 110.0, 0.3), generateSilence(fs48, 1.0)]),
    },
    {
      name: 'return_after_silence',
      signal: concatSignals([
        generateSine(fs48, 0.8, 200.0, 0.2),
        generateSilence(fs48, 1.5),
        generateSine(fs48, 1.2, 200.0, 0.2),
      ]),
    },
  ];

  const silenceResults = silenceCases.map((sc) => {
    const dsp = new SchumannPllDSP(fs48, { ...DEFAULT_PLL_PARAMS, master: 0.8 });
    const out = new Float32Array(sc.signal.length);
    dsp.processBuffer(sc.signal, out);
    const tail = sliceTail(out, fs48, 0.5);
    return {
      name: sc.name,
      fullStats: measureSignalStats(out, 0.999),
      tailStats: measureSignalStats(tail, 0.999),
      finalTelemetry: { ...dsp.latestTelemetry },
    };
  });

  // 6. Input gain sweep on Worklet (synthetic and external)
  console.log('[6/7] Running input gain sweep...');
  const gainValues = [0.0, 0.25, 0.5, 1.0, 2.0];
  const extProbe = generateSine(fs48, 1.0, 200.0, 0.3);
  const inputGainResults = gainValues.map((g) => {
    const wlExt = createWorkletHarness(fs48, { master: 0.8 }, 'file', g);
    const resExt = wlExt.processSignal(extProbe);
    const wlSyn = createWorkletHarness(fs48, { master: 0.8 }, 'dafx_200hz', g);
    const resSyn = wlSyn.processSynthetic(fs48);
    return {
      gain: g,
      externalStats: measureSignalStats(sliceTail(resExt.output, fs48, 0.5), 0.999),
      externalLastTelemetry: resExt.telemetry[resExt.telemetry.length - 1] ?? null,
      syntheticStats: measureSignalStats(sliceTail(resSyn.output, fs48, 0.5), 0.999),
      syntheticLastTelemetry: resSyn.telemetry[resSyn.telemetry.length - 1] ?? null,
    };
  });

  // 7. Equivalence check (SchumannPllDSP vs PllWorklet)
  console.log('[7/7] Running equivalence check...');
  const eqInput = generateSine(fs48, 1.0, 200.0, 0.25);
  const eqDsp = new SchumannPllDSP(fs48, { ...DEFAULT_PLL_PARAMS, master: 0.8 });
  const eqDspOut = new Float32Array(eqInput.length);
  eqDsp.processBuffer(eqInput, eqDspOut);

  const eqWl = createWorkletHarness(fs48, { master: 0.8 }, 'file', 1.0);
  const eqWlOut = eqWl.processSignal(eqInput).output;

  let maxAbsDiff = 0;
  let sumSqDiff = 0;
  for (let i = 0; i < eqInput.length; i++) {
    const d = Math.abs(eqDspOut[i] - eqWlOut[i]);
    if (d > maxAbsDiff) maxAbsDiff = d;
    sumSqDiff += d * d;
  }
  const rmsDiff = Math.sqrt(sumSqDiff / eqInput.length);

  const report = {
    generatedAt: new Date().toISOString(),
    sampleRate: fs48,
    auditBenchmark: auditResults,
    fig13Benchmark: {
      square: fig13Sq,
      multiplier: fig13Mult,
      divider: fig13Div,
      mixStats: fig13Stats,
      fftTopPeaks: fig13FftPeaks,
      lockAcquisitionSec: fig13LockTime,
    },
    validationMatrix: {
      frequencies: freqMatrix,
      configs: configMatrix,
      sampleRates: sampleRateMatrix,
      oversampling: oversamplingMatrix,
    },
    dynamicValidation: {
      pitchStep: pitchStepResults,
      vibrato: vibRes,
      pluckedStringStats: pluckStats,
    },
    silenceScenarios: silenceResults,
    inputGainSweep: inputGainResults,
    equivalence: {
      maxAbsDiff,
      rmsDiff,
      dspStats: measureSignalStats(eqDspOut, 0.999),
      workletStats: measureSignalStats(eqWlOut, 0.999),
    },
  };

  if (outPath) {
    const absPath = path.resolve(outPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, JSON.stringify(report, null, 2), 'utf8');
    console.log(`Saved DSP analysis report to ${absPath}`);
  } else {
    console.log(JSON.stringify(report.auditBenchmark, null, 2));
  }

  // Print concise human-readable summary
  console.log('\n=== AUDIT BENCHMARK (110 Hz, D=6, 8x, 48 kHz) ===');
  for (const r of auditResults) {
    console.log(
      `M=${r.multiplierSetting} | Mult=${r.multiplier.workletFreqHz.toFixed(2)}Hz (exp ${r.expectedMultHz}Hz) | Div=${r.divider.workletFreqHz.toFixed(2)}Hz (exp ${r.expectedDivHz.toFixed(2)}Hz) | Clip=${(r.workletMixStats.clippingRatio * 100).toFixed(2)}% | Peak(raw)=${r.dspMixStats.peak.toFixed(3)} | DC=${r.workletMixStats.dcMean.toFixed(4)}`
    );
  }
  console.log('\n=== DAFx24 FIG. 13 BENCHMARK (200 Hz, M=4, D=6, 8x, 48 kHz) ===');
  console.log(
    `Sq=${fig13Sq.workletFreqHz.toFixed(2)}Hz | VCO=${fig13Mult.vcoFreqHz.toFixed(2)}Hz | Mult=${fig13Mult.workletFreqHz.toFixed(2)}Hz | Div=${fig13Div.workletFreqHz.toFixed(2)}Hz | Clip=${(fig13Stats.clippingRatio * 100).toFixed(2)}% | LockTime=${fig13LockTime ?? 'N/A'}s`
  );
  console.log(`Equivalence maxAbsDiff=${maxAbsDiff.toExponential(3)} rmsDiff=${rmsDiff.toExponential(3)}`);
}

main();
