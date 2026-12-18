/**
 * DIGITIZING THE SCHUMANN ELECTRONICS PLL ANALOG HARMONIZER
 * Strict mathematical and algorithmic implementation based on DAFx24 paper
 * Authors: Isaiah Farrell & Stefan Bilbao (University of Edinburgh)
 *
 * Optimized with scalar state registers and precomputed coefficients for zero-allocation real-time performance.
 */

import {
  DiscreteStateSpace,
  discretizeTrapezoidal
} from './matrix';
import { SchumannPllParams, TelemetryFrame, DEFAULT_PLL_PARAMS } from './types';
import { CascadedBiquadFilter } from './Oversampler';

export class SchumannPllDSP {
  // Sample rate (base and internal oversampled rate)
  private baseFs: number;
  private internalFs: number;
  private currentOversamplingFactor: 1 | 8 | 16 = 8;
  private antiAliasFilter: CascadedBiquadFilter;
  private prevInputSample: number = 0;
  private params: SchumannPllParams;

  // Supply rails (from paper: Vcc = 11.85V, Vee = -11.85V, Vsupply = 11.85V)
  private readonly VCC = 11.85;
  private readonly VEE = -11.85;
  private readonly Vsupply = 11.85;

  // --- Stage 1 State-Space ---
  // Capacitors and Resistors (Section 3.1, Fig. 3 & Fig. 4)
  private readonly s1_R1 = 10000;      // 10 kΩ
  private readonly s1_C1 = 10e-6;      // 10 µF
  private readonly s1_R2 = 150000;     // 150 kΩ
  private readonly s1_C2 = 10e-12;     // 10 pF
  private readonly s1_C3 = 100e-12;    // 100 pF
  private readonly s1_R3 = 110;        // 110 Ω
  private readonly s1_C4 = 10e-6;      // 10 µF

  // Scalar state registers for Stage 1 (zero array allocations)
  private s1_x0: number = 0;
  private s1_x1: number = 0;
  private s1_x2: number = 0;
  private s1_x3: number = 0;
  private s1_uPrev: number = 0;
  private s1_AdFlat: number[] = [];
  private s1_bdFlat: number[] = [];
  private s1_cFlat: number[] = [];

  // --- Stage 2 State-Space ---
  private readonly s2_R1 = 200000;     // 200 kΩ
  private readonly s2_C1 = 220e-9;     // 220 nF
  private readonly s2_R2 = 1000000;    // 1 MΩ
  private readonly s2_C2 = 47e-12;     // 47 pF
  private readonly s2_C3 = 100e-9;     // 100 nF
  private readonly s2_R3 = 10000;      // 10 kΩ
  private readonly s2_R4 = 100000;     // 100 kΩ

  // Scalar state registers for Stage 2
  private s2_x0: number = 0;
  private s2_x1: number = 0;
  private s2_x2: number = 0;
  private s2_uPrev: number = 0;
  private s2_AdFlat: number[] = [];
  private s2_bdFlat: number[] = [];
  private s2_cFlat: number[] = [];

  // --- Saturation & Schmitt Trigger (40106) ---
  private readonly Ao = 10000.0;       // Op-amp comparator open loop gain
  private readonly VP = 6.5;           // Schmitt trigger positive threshold
  private readonly VN = 4.5;           // Schmitt trigger negative threshold
  private voutCompPrev: number = 0;
  private schmittState: number = 0;
  private sigInPrev: number = 0;

  // --- PLL 4046 PC II Phase Frequency Detector ---
  private Qup: number = 0;
  private Qdown: number = 0;
  private pfdVcontrol: number = 0;
  private pfdHiZ: boolean = true;
  private compInPrev: number = 0;

  // --- External Loop Filter ---
  private loopFilterX: number = 0;     // Capacitor state voltage
  private vcontrolPrev: number = 0;
  private vcoIn: number = 0;

  // --- Precomputed Loop Filter & Circuit coefficients ---
  private lf_alpha: number = 0;
  private lf_beta: number = 0;
  private lf_c: number = 0;
  private lf_d: number = 0;
  private lf_alpha_hiz: number = 0;

  // LM660 Wave Shape filter coefficients & output gain staging
  private out_alpha: number = 0;
  private out_beta: number = 0;
  private out_cout: number = 0;
  private out_dout: number = 0;
  private readonly outputHeadroomScale = 0.35;
  private dcBlockerR: number = 0;
  private dcPrevIn: number = 0;
  private dcPrevOut: number = 0;

  // VCO parameters
  private vco_R1: number = 10000;
  private vco_denom: number = 7.14e-8;
  private multRotary: number = 4;
  private divRotary: number = 6;
  private triggerOffset: number = 0;

  // --- VCO (CD4046B) ---
  private readonly vco_C1 = 20e-9;     // 20 nF
  private vcoPhase: number = 0;
  private vcoOut: number = 0;
  private vcoOutPrev: number = 0;
  private vcoFreqHz: number = 0;

  // --- Decade Counter 4017 Multiplier ---
  private multPulseCount: number = 0;
  private multOutputState: number = 0;
  private multTimer: number = 0;
  private multAudioToggle: number = 0; // Divided clock audio wave

  // --- Decade Counter 4017 Divider ---
  private divPulseCount: number = 0;
  private divOutputState: number = 0;
  private divAudioToggle: number = 0;

  // --- Output Low-Pass Filter ---
  private readonly out_R = 10000;      // 10 kΩ
  private readonly out_C = 10e-9;      // 10 nF
  private outFilterX: number = 0;
  private outFilterUPrev: number = 0;

  // Telemetry buffer for UI visualization (mutated in-place to avoid per-sample allocations)
  public latestTelemetry: TelemetryFrame = {
    inputVoltage: 0,
    preampOutVoltage: 0,
    saturatedVoltage: 0,
    sigInDigital: 0,
    vcoOutDigital: 0,
    multDigital: 0,
    divDigital: 0,
    pfdVcontrol: 0,
    pfdHiZ: true,
    vcoInVoltage: 0,
    vcoFrequencyHz: 0,
    isPhaseLocked: false,
    finalOutputVoltage: 0,
    feedbackPulse: 0,
    inputFrequencyEstimateHz: 0,
    multiplierFrequencyEstimateHz: 0,
    dividerFrequencyEstimateHz: 0,
    lockConfidence: 0,
    lockState: 'no_signal'
  };

  // Diagnostic lock & frequency trackers (purely observational, never affect PLL)
  private lockDetectionWindow: number = 0;
  private lockWindowSamples: number = 19200;
  private pfdActiveSamples: number = 0;
  private phaseLocked: boolean = false;
  private lockConfidence: number = 0;
  private lockState: TelemetryFrame['lockState'] = 'no_signal';
  private lockStreak: number = 0;
  private acquireWindows: number = 0;

  private sigEdgeSeen: boolean = false;
  private samplesSinceSigEdge: number = 0;
  private sigPeriodEst: number = 0;
  private compEdgeSeen: boolean = false;
  private samplesSinceCompEdge: number = 0;
  private compPeriodEst: number = 0;
  private multEdgeSeen: boolean = false;
  private samplesSinceMultEdge: number = 0;
  private multPeriodEst: number = 0;
  private multVoicePrev: number = 0;
  private divEdgeSeen: boolean = false;
  private samplesSinceDivEdge: number = 0;
  private divPeriodEst: number = 0;
  private divVoicePrev: number = 0;

  private inputFreqEstHz: number = 0;
  private multFreqEstHz: number = 0;
  private divFreqEstHz: number = 0;

  constructor(fs: number = 48000, initialParams: Partial<SchumannPllParams> = {}) {
    this.baseFs = fs;
    this.params = { ...DEFAULT_PLL_PARAMS, ...initialParams };
    this.currentOversamplingFactor = this.params.oversampling || 8;
    this.internalFs = this.baseFs * this.currentOversamplingFactor;
    this.antiAliasFilter = new CascadedBiquadFilter(0.45 / this.currentOversamplingFactor);

    this.initStage1();
    this.initStage2();
    this.updateCachedCoeffs();
  }

  public setSampleRate(fs: number) {
    if (this.baseFs !== fs) {
      this.baseFs = fs;
      this.internalFs = this.baseFs * this.currentOversamplingFactor;
      this.antiAliasFilter.setCutoff(0.45 / this.currentOversamplingFactor);
      this.initStage1();
      this.initStage2();
      this.updateCachedCoeffs();
    }
  }

  public setParams(newParams: Partial<SchumannPllParams>) {
    const prevPreamp = this.params.preamp;
    const prevOversampling = this.params.oversampling;
    this.params = { ...this.params, ...newParams };

    let needReinit = false;
    if (newParams.oversampling !== undefined && newParams.oversampling !== prevOversampling) {
      this.currentOversamplingFactor = newParams.oversampling;
      this.internalFs = this.baseFs * this.currentOversamplingFactor;
      this.antiAliasFilter.setCutoff(0.45 / this.currentOversamplingFactor);
      needReinit = true;
    }

    if (needReinit || (newParams.preamp !== undefined && newParams.preamp !== prevPreamp)) {
      this.initStage1();
      this.initStage2();
    }
    this.updateCachedCoeffs();
  }

  public getParams(): SchumannPllParams {
    return { ...this.params };
  }

  private updateCachedCoeffs() {
    const T = 1.0 / this.internalFs;
    const halfT = 0.5 * T;

    // Loop filter
    const Rresponse = 10000.0 + this.params.response * 1990000.0;
    const Rlooptrack = 1000.0 + this.params.loopTrack * 499000.0;
    let Cloopspeed = 470e-9;
    if (this.params.loopSpeed === 2) Cloopspeed = 2.67e-6;
    else if (this.params.loopSpeed === 3) Cloopspeed = 33.47e-6;

    const Rtot = Rresponse + Rlooptrack;
    const A = -1.0 / (Rtot * Cloopspeed);
    const b = 1.0 / (Rtot * Cloopspeed);
    this.lf_c = 1.0 - (Rlooptrack / Rtot);
    this.lf_d = Rlooptrack / Rtot;
    const denom = 1.0 - halfT * A;
    this.lf_alpha = (1.0 + halfT * A) / denom;
    this.lf_beta = (halfT * b) / denom;

    const A_hiz = -1.0 / (Rlooptrack * Cloopspeed);
    const denom_hiz = 1.0 - halfT * A_hiz;
    this.lf_alpha_hiz = (1.0 + halfT * A_hiz) / denom_hiz;

    // LM660 Wave Shape filter
    const Rwaveshape = this.params.waveShape * 250000.0;
    const RtotalOut = this.out_R + Rwaveshape;
    const Aout = -1.0 / (RtotalOut * this.out_C);
    const bout = 1.0 / (RtotalOut * this.out_C);
    this.out_cout = 1.0 - (Rwaveshape / RtotalOut);
    this.out_dout = Rwaveshape / RtotalOut;
    const denomOut = 1.0 - halfT * Aout;
    this.out_alpha = (1.0 + halfT * Aout) / denomOut;
    this.out_beta = (halfT * bout) / denomOut;

    // VCO
    this.vco_R1 = 10000.0 + (1.0 - this.params.lagTime) * 50000.0;
    this.vco_denom = 2.0 * this.vco_C1 * ((this.VCC / 10.0) + 0.6);
    this.multRotary = Math.max(1, Math.min(10, Math.round(this.params.multiplier)));
    this.divRotary = Math.max(2, Math.min(10, Math.round(this.params.divider)));
    this.triggerOffset = 0.60 * (2.0 * this.params.trigger - 1.0);

    // 3 Hz 1st-order DC blocker at base sample rate (< 0.02 dB at 41.2 Hz)
    this.dcBlockerR = Math.exp((-2.0 * Math.PI * 3.0) / this.baseFs);
    this.lockWindowSamples = Math.max(1, Math.round(0.05 * this.internalFs));
  }

  /**
   * Initializes / Discretizes Stage 1 Input Filter (Fig. 4 blue, eq. 2a-b)
   */
  private initStage1() {
    const Rpreamp = 110.0 + Math.max(10.0, (1.0 - this.params.preamp) * 10000.0);

    const c1c2r1r2 = this.s1_C1 * this.s1_C2 * this.s1_R1 * this.s1_R2;
    const term1_2 = (this.s1_C1 * (this.s1_R1 + this.s1_R2) + this.s1_C2 * this.s1_R2) / c1c2r1r2;
    const termR1C1_C4R3 = (this.s1_R1 * this.s1_C1) / (this.s1_C4 * this.s1_R3);

    const A: number[][] = [
      [0, 1, 0, 0],
      [-1.0 / c1c2r1r2, -term1_2, 0, 0],
      [0, termR1C1_C4R3, -1.0 / (Rpreamp * this.s1_C3), -1.0 / (this.s1_R3 * this.s1_C3)],
      [0, termR1C1_C4R3, 0, -1.0 / (this.s1_R3 * this.s1_C4)]
    ];
    const b: number[] = [0, 1.0 / c1c2r1r2, 0, 0];
    const c: number[] = [0, this.s1_R1 * this.s1_C1, 1, 0];
    const d = 0;

    const disc = discretizeTrapezoidal(A, b, c, d, this.internalFs);
    this.s1_AdFlat = disc.Ad.flat();
    this.s1_bdFlat = disc.bd;
    this.s1_cFlat = disc.c;
  }

  /**
   * Initializes / Discretizes Stage 2 Input Filter (Fig. 4 red, eq. 3a-b)
   */
  private initStage2() {
    const r3plusr4 = this.s2_R3 + this.s2_R4;

    const A: number[][] = [
      [-1.0 / (this.s2_R1 * this.s2_C1), 0, 0],
      [1.0 / (this.s2_R1 * this.s2_C2), -1.0 / (this.s2_R2 * this.s2_C2), 0],
      [1.0 / (this.s2_R1 * this.s2_C3), -1.0 / (this.s2_R2 * this.s2_C3), -1.0 / (r3plusr4 * this.s2_C3)]
    ];
    const b: number[] = [
      1.0 / (this.s2_R1 * this.s2_C1),
      -1.0 / (this.s2_R1 * this.s2_C2),
      -1.0 / (this.s2_R1 * this.s2_C3)
    ];
    const c: number[] = [0, -this.s2_R4 / r3plusr4, this.s2_R4 / r3plusr4];
    const d = 0;

    const disc = discretizeTrapezoidal(A, b, c, d, this.internalFs);
    this.s2_AdFlat = disc.Ad.flat();
    this.s2_bdFlat = disc.bd;
    this.s2_cFlat = disc.c;
  }

  /**
   * Resets all internal capacitor states and registers
   */
  public reset() {
    this.s1_x0 = 0;
    this.s1_x1 = 0;
    this.s1_x2 = 0;
    this.s1_x3 = 0;
    this.s1_uPrev = 0;

    this.s2_x0 = 0;
    this.s2_x1 = 0;
    this.s2_x2 = 0;
    this.s2_uPrev = 0;

    this.voutCompPrev = 0;
    this.schmittState = 0;
    this.sigInPrev = 0;

    this.Qup = 0;
    this.Qdown = 0;
    this.pfdVcontrol = 0;
    this.pfdHiZ = true;
    this.compInPrev = 0;

    this.loopFilterX = 0;
    this.vcontrolPrev = 0;
    this.vcoIn = 0;

    this.vcoPhase = 0;
    this.vcoOut = 0;
    this.vcoOutPrev = 0;
    this.vcoFreqHz = 0;

    this.multPulseCount = 0;
    this.multOutputState = 0;
    this.multTimer = 0;
    this.multAudioToggle = 0;

    this.divPulseCount = 0;
    this.divOutputState = 0;
    this.divAudioToggle = 0;

    this.outFilterX = 0;
    this.outFilterUPrev = 0;

    this.dcPrevIn = 0;
    this.dcPrevOut = 0;
    this.prevInputSample = 0;

    this.lockDetectionWindow = 0;
    this.pfdActiveSamples = 0;
    this.phaseLocked = false;
    this.lockConfidence = 0;
    this.lockState = 'no_signal';
    this.lockStreak = 0;
    this.acquireWindows = 0;
    this.sigEdgeSeen = false;
    this.samplesSinceSigEdge = 0;
    this.sigPeriodEst = 0;
    this.compEdgeSeen = false;
    this.samplesSinceCompEdge = 0;
    this.compPeriodEst = 0;
    this.multEdgeSeen = false;
    this.samplesSinceMultEdge = 0;
    this.multPeriodEst = 0;
    this.multVoicePrev = 0;
    this.divEdgeSeen = false;
    this.samplesSinceDivEdge = 0;
    this.divPeriodEst = 0;
    this.divVoicePrev = 0;
    this.inputFreqEstHz = 0;
    this.multFreqEstHz = 0;
    this.divFreqEstHz = 0;

    this.latestTelemetry.inputVoltage = 0;
    this.latestTelemetry.preampOutVoltage = 0;
    this.latestTelemetry.saturatedVoltage = 0;
    this.latestTelemetry.sigInDigital = 0;
    this.latestTelemetry.vcoOutDigital = 0;
    this.latestTelemetry.multDigital = 0;
    this.latestTelemetry.divDigital = 0;
    this.latestTelemetry.pfdVcontrol = 0;
    this.latestTelemetry.pfdHiZ = true;
    this.latestTelemetry.vcoInVoltage = 0;
    this.latestTelemetry.vcoFrequencyHz = 0;
    this.latestTelemetry.isPhaseLocked = false;
    this.latestTelemetry.finalOutputVoltage = 0;
    this.latestTelemetry.feedbackPulse = 0;
    this.latestTelemetry.inputFrequencyEstimateHz = 0;
    this.latestTelemetry.multiplierFrequencyEstimateHz = 0;
    this.latestTelemetry.dividerFrequencyEstimateHz = 0;
    this.latestTelemetry.lockConfidence = 0;
    this.latestTelemetry.lockState = 'no_signal';
  }

  /**
   * Processes a single input sample at the base audio rate (e.g. 44.1/48 kHz)
   * Applies 8x or 16x oversampling with linear interpolation, sub-sample core DSP evaluation,
   * 4th-order cascaded Butterworth anti-aliasing filtering and decimation.
   */
  public processSample(u: number): number {
    if (!this.params.active) {
      this.prevInputSample = u;
      return u;
    }

    const OVERSAMPLE = this.currentOversamplingFactor;
    let rawOut = 0;
    if (OVERSAMPLE === 1) {
      rawOut = this.processCoreSample(u);
    } else {
      const uPrev = this.prevInputSample;
      const uDiff = u - uPrev;

      for (let k = 1; k <= OVERSAMPLE; k++) {
        const interpolatedIn = uPrev + uDiff * (k / OVERSAMPLE);
        const subOut = this.processCoreSample(interpolatedIn);
        const filtered = this.antiAliasFilter.process(subOut);

        if (k === OVERSAMPLE) {
          rawOut = filtered;
        }
      }
    }

    this.prevInputSample = u;
    const dcBlocked = rawOut - this.dcPrevIn + this.dcBlockerR * this.dcPrevOut;
    this.dcPrevIn = rawOut;
    this.dcPrevOut = dcBlocked;
    const finalOut = Math.max(-1.0, Math.min(1.0, dcBlocked));
    this.latestTelemetry.finalOutputVoltage = finalOut;
    return finalOut;
  }

  /**
   * Evaluates one step of the physical Schumann PLL analog circuit
   * at the high internal sample rate (internalFs = baseFs * oversampling).
   * Fully unrolled for zero allocations.
   */
  private processCoreSample(u: number): number {
    const Vin = u * 0.7;

    // 1. Stage 1 State-Space
    const uSum1 = Vin + this.s1_uPrev;
    this.s1_uPrev = Vin;

    const A1 = this.s1_AdFlat;
    const b1 = this.s1_bdFlat;
    const x0 = this.s1_x0, x1 = this.s1_x1, x2 = this.s1_x2, x3 = this.s1_x3;

    this.s1_x0 = A1[0]*x0 + A1[1]*x1 + A1[2]*x2 + A1[3]*x3 + b1[0]*uSum1;
    this.s1_x1 = A1[4]*x0 + A1[5]*x1 + A1[6]*x2 + A1[7]*x3 + b1[1]*uSum1;
    this.s1_x2 = A1[8]*x0 + A1[9]*x1 + A1[10]*x2 + A1[11]*x3 + b1[2]*uSum1;
    this.s1_x3 = A1[12]*x0 + A1[13]*x1 + A1[14]*x2 + A1[15]*x3 + b1[3]*uSum1;

    const out1 = this.s1_cFlat[1]*this.s1_x1 + this.s1_cFlat[2]*this.s1_x2;

    // 2. Stage 2 State-Space
    const uSum2 = out1 + this.s2_uPrev;
    this.s2_uPrev = out1;

    const A2 = this.s2_AdFlat;
    const b2 = this.s2_bdFlat;
    const y0 = this.s2_x0, y1 = this.s2_x1, y2 = this.s2_x2;

    this.s2_x0 = A2[0]*y0 + A2[1]*y1 + A2[2]*y2 + b2[0]*uSum2;
    this.s2_x1 = A2[3]*y0 + A2[4]*y1 + A2[5]*y2 + b2[1]*uSum2;
    this.s2_x2 = A2[6]*y0 + A2[7]*y1 + A2[8]*y2 + b2[2]*uSum2;

    const out2 = this.s2_cFlat[1]*this.s2_x1 + this.s2_cFlat[2]*this.s2_x2;

    // 3. Analog Saturation (Eq. 4-5)
    const Vol = this.Ao * (out2 - this.triggerOffset);
    const voutComp = Math.max(this.VEE, Math.min(this.VCC, Vol));

    // 4. Schmitt Trigger 40106 (Algorithm 1)
    if (voutComp >= this.VP && this.voutCompPrev < this.VP) {
      this.schmittState = 0;
    } else if (voutComp <= this.VN && this.voutCompPrev > this.VN) {
      this.schmittState = this.Vsupply;
    }
    this.voutCompPrev = voutComp;
    const sigIn = (this.schmittState === 0) ? this.Vsupply : 0;

    // 5. Phase Frequency Detector 4046 PC II (Algorithm 2)
    const sigRising = sigIn > 0 && this.sigInPrev <= 0;
    const compIn = this.multOutputState;
    const compRising = compIn > 0 && this.compInPrev <= 0;

    if (sigRising) this.Qup = 1;
    if (compRising) this.Qdown = 1;

    if (this.Qup === 1 && this.Qdown === 1) {
      this.Qup = 0;
      this.Qdown = 0;
    }

    if (this.Qup === 1) {
      this.pfdVcontrol = this.Vsupply;
      this.pfdHiZ = false;
    } else if (this.Qdown === 1) {
      this.pfdVcontrol = 0;
      this.pfdHiZ = false;
    } else {
      this.pfdHiZ = true;
    }

    this.sigInPrev = sigIn;
    this.compInPrev = compIn;

    // 6. External Loop Filter (Eq. 6a-d, 7a-b)
    if (!this.pfdHiZ) {
      const uSum = this.pfdVcontrol + this.vcontrolPrev;
      this.loopFilterX = this.lf_alpha * this.loopFilterX + this.lf_beta * uSum;
      this.vcoIn = this.lf_c * this.loopFilterX + this.lf_d * this.pfdVcontrol;
    } else {
      this.loopFilterX = this.lf_alpha_hiz * this.loopFilterX;
      this.vcoIn = this.loopFilterX;
    }
    this.vcontrolPrev = this.pfdVcontrol;
    this.vcoIn = Math.max(0.001, Math.min(this.Vsupply, this.vcoIn));

    // 7. VCO (Eq. 8, 9a-b)
    const foscCalc = (6.2 * (this.vcoIn / this.vco_R1)) / this.vco_denom;
    const fosc = Math.max(5.0, Math.min(this.internalFs * 0.48, foscCalc));
    this.vcoFreqHz = fosc;

    this.vcoPhase += (2.0 * Math.PI * fosc) / this.internalFs;
    if (this.vcoPhase >= 2.0 * Math.PI) this.vcoPhase -= 2.0 * Math.PI;

    this.vcoOut = Math.sin(this.vcoPhase) >= 0 ? 1 : 0;
    const vcoRising = this.vcoOut === 1 && this.vcoOutPrev === 0;
    this.vcoOutPrev = this.vcoOut;

    // 8. Multiplier 4017 Counter (Algorithm 3)
    if (vcoRising) {
      this.multPulseCount++;
      if (this.multPulseCount >= this.multRotary) {
        this.multOutputState = 1;
        this.multPulseCount = 0;
        this.multTimer = 0;
        this.multAudioToggle = this.multAudioToggle === 1 ? 0 : 1;
      }
    }
    if (this.multOutputState === 1) {
      this.multTimer++;
      const pulseWidth = Math.max(2, Math.round(2 * (this.currentOversamplingFactor / 8)));
      if (this.multTimer >= pulseWidth) this.multOutputState = 0;
    }

    // 9. Divider 4017 Counter (Algorithm 4 — CD4017 Q0 1-VCO-cycle pulse every divRotary cycles)
    if (vcoRising) {
      this.divPulseCount++;
      if (this.divOutputState === 1) {
        this.divOutputState = 0;
      }
      if (this.divPulseCount === 1) {
        this.divOutputState = 1;
      }
      if (this.divPulseCount >= this.divRotary) {
        this.divPulseCount = 0;
        this.divAudioToggle = this.divAudioToggle === 1 ? 0 : 1; // legacy_subharmonic only
      }
    }

    // 10. Analog Output Processing (Section 5)
    const isLegacy = this.params.voiceMode === 'legacy_subharmonic';
    const sSq = (sigIn > 0 ? 1.0 : -1.0);
    const multVoiceRaw = isLegacy
      ? (this.multRotary === 1 ? (this.vcoOut > 0 ? 1.0 : -1.0) : (this.multAudioToggle > 0 ? 1.0 : -1.0))
      : (this.vcoOut > 0 ? -1.0 : 1.0);
    const sMult = multVoiceRaw * this.params.multiplierPhase;
    const divVoiceRaw = isLegacy
      ? (this.divAudioToggle > 0 ? 1.0 : -1.0)
      : (this.divOutputState > 0 ? -1.0 : 1.0);
    const sDiv = divVoiceRaw * this.params.dividerPhase;

    const vSumRaw =
      this.params.squareWaveLevel * sSq +
      this.params.multiplierLevel * sMult +
      this.params.dividerLevel * sDiv;

    // LM660 clipping (asymmetric single-supply saturation preserved)
    const vSumShifted = vSumRaw + 1.2;
    const vSumClipped = Math.max(0.0, Math.min(3.5, vSumShifted)) - 1.2;

    // Wave Shape low-pass filter
    const uSumOut = vSumClipped + this.outFilterUPrev;
    this.outFilterUPrev = vSumClipped;
    this.outFilterX = this.out_alpha * this.outFilterX + this.out_beta * uSumOut;
    const filterOut = this.out_cout * this.outFilterX + this.out_dout * vSumClipped;

    const y = filterOut * this.params.master * this.outputHeadroomScale;

    // 11. Diagnostic Lock & Frequency Estimation (zero allocation, purely observational)
    this.samplesSinceSigEdge++;
    this.samplesSinceCompEdge++;
    this.samplesSinceMultEdge++;
    this.samplesSinceDivEdge++;

    if (sigRising) {
      if (this.sigEdgeSeen && this.samplesSinceSigEdge > 0) {
        this.sigPeriodEst = this.sigPeriodEst <= 0
          ? this.samplesSinceSigEdge
          : 0.75 * this.sigPeriodEst + 0.25 * this.samplesSinceSigEdge;
      }
      this.sigEdgeSeen = true;
      this.samplesSinceSigEdge = 0;
    }

    if (compRising) {
      if (this.compEdgeSeen && this.samplesSinceCompEdge > 0) {
        this.compPeriodEst = this.compPeriodEst <= 0
          ? this.samplesSinceCompEdge
          : 0.75 * this.compPeriodEst + 0.25 * this.samplesSinceCompEdge;
      }
      this.compEdgeSeen = true;
      this.samplesSinceCompEdge = 0;
    }

    if (multVoiceRaw > 0 && this.multVoicePrev <= 0) {
      if (this.multEdgeSeen && this.samplesSinceMultEdge > 0) {
        this.multPeriodEst = this.multPeriodEst <= 0
          ? this.samplesSinceMultEdge
          : 0.75 * this.multPeriodEst + 0.25 * this.samplesSinceMultEdge;
      }
      this.multEdgeSeen = true;
      this.samplesSinceMultEdge = 0;
    }
    this.multVoicePrev = multVoiceRaw;

    if (divVoiceRaw > 0 && this.divVoicePrev <= 0) {
      if (this.divEdgeSeen && this.samplesSinceDivEdge > 0) {
        this.divPeriodEst = this.divPeriodEst <= 0
          ? this.samplesSinceDivEdge
          : 0.75 * this.divPeriodEst + 0.25 * this.samplesSinceDivEdge;
      }
      this.divEdgeSeen = true;
      this.samplesSinceDivEdge = 0;
    }
    this.divVoicePrev = divVoiceRaw;

    if (this.Qup === 1 || this.Qdown === 1) {
      this.pfdActiveSamples++;
    }

    this.lockDetectionWindow++;
    if (this.lockDetectionWindow >= this.lockWindowSamples) {
      const sigTimeout = 0.15 * this.internalFs;
      if (this.samplesSinceSigEdge > sigTimeout || this.sigPeriodEst <= 0) {
        this.lockState = 'no_signal';
        this.phaseLocked = false;
        this.lockConfidence = 0;
        this.lockStreak = 0;
        this.acquireWindows = 0;
        this.sigEdgeSeen = false;
        this.sigPeriodEst = 0;
        this.inputFreqEstHz = 0;
        this.multFreqEstHz = 0;
        this.divFreqEstHz = 0;
      } else {
        this.inputFreqEstHz = this.internalFs / this.sigPeriodEst;
        const compFreqEstHz =
          this.compPeriodEst > 0 && this.samplesSinceCompEdge <= sigTimeout
            ? this.internalFs / this.compPeriodEst
            : 0;
        this.multFreqEstHz =
          this.multPeriodEst > 0 && this.samplesSinceMultEdge <= sigTimeout
            ? this.internalFs / this.multPeriodEst
            : 0;
        this.divFreqEstHz =
          this.divPeriodEst > 0 && this.samplesSinceDivEdge <= 0.30 * this.internalFs
            ? this.internalFs / this.divPeriodEst
            : 0;

        const relErr =
          compFreqEstHz > 0
            ? Math.abs(this.inputFreqEstHz - compFreqEstHz) / this.inputFreqEstHz
            : 1.0;
        const pfdRatio = this.pfdActiveSamples / this.lockDetectionWindow;
        const freqConf = Math.max(0, Math.min(1, 1.0 - relErr / 0.05));
        const pfdConf = Math.max(0, Math.min(1, 1.0 - pfdRatio / 0.6));
        this.lockConfidence = 0.75 * freqConf + 0.25 * pfdConf;

        if (this.phaseLocked) {
          if (relErr < 0.05) {
            this.lockState = 'locked';
          } else {
            this.phaseLocked = false;
            this.lockStreak = 0;
            this.acquireWindows = 1;
            this.lockState = 'unlocked';
          }
        } else {
          if (relErr < 0.025) {
            this.lockStreak++;
            if (this.lockStreak >= 2) {
              this.phaseLocked = true;
              this.lockState = 'locked';
            } else {
              this.acquireWindows++;
              this.lockState = 'acquiring';
            }
          } else {
            this.lockStreak = 0;
            this.acquireWindows++;
            this.lockState = this.acquireWindows <= 10 ? 'acquiring' : 'unlocked';
          }
        }
      }

      this.lockDetectionWindow = 0;
      this.pfdActiveSamples = 0;
    }

    // Mutate latestTelemetry in-place (zero object allocation)
    const tel = this.latestTelemetry;
    tel.inputVoltage = Vin;
    tel.preampOutVoltage = out2;
    tel.saturatedVoltage = voutComp;
    tel.sigInDigital = sigIn > 0 ? 1 : 0;
    tel.vcoOutDigital = this.vcoOut;
    tel.multDigital = multVoiceRaw;
    tel.divDigital = divVoiceRaw;
    tel.pfdVcontrol = this.pfdVcontrol;
    tel.pfdHiZ = this.pfdHiZ;
    tel.vcoInVoltage = this.vcoIn;
    tel.vcoFrequencyHz = this.vcoFreqHz;
    tel.isPhaseLocked = this.phaseLocked;
    tel.finalOutputVoltage = y;
    tel.feedbackPulse = this.multOutputState;
    tel.inputFrequencyEstimateHz = this.inputFreqEstHz;
    tel.multiplierFrequencyEstimateHz = this.multFreqEstHz;
    tel.dividerFrequencyEstimateHz = this.divFreqEstHz;
    tel.lockConfidence = this.lockConfidence;
    tel.lockState = this.lockState;

    return y;
  }

  /**
   * Processes a buffer of audio samples in place
   */
  public processBuffer(input: Float32Array, output: Float32Array): void {
    const len = input.length;
    for (let i = 0; i < len; i++) {
      output[i] = this.processSample(input[i]);
    }
  }
}
