/**
 * Schumann PLL AudioWorkletProcessor
 * Modern Web Audio API standard for high-performance audio synthesis & virtual analog modeling
 * With 8x and 16x Anti-Aliasing Oversampling and Cascaded 4th-Order Butterworth Decimation
 * Optimized with scalar state registers and precomputed coefficients for zero-allocation real-time performance.
 */

export const PLL_PROCESSOR_CODE = `
// Biquad design helper for anti-aliasing low-pass filter
function designBiquad(fcOverFs, Q) {
  const w0 = 2.0 * Math.PI * fcOverFs;
  const cosw0 = Math.cos(w0);
  const sinw0 = Math.sin(w0);
  const alpha = sinw0 / (2.0 * Q);

  const b0 = (1.0 - cosw0) / 2.0;
  const b1 = 1.0 - cosw0;
  const b2 = (1.0 - cosw0) / 2.0;
  const a0 = 1.0 + alpha;
  const a1 = -2.0 * cosw0;
  const a2 = 1.0 - alpha;

  return {
    b0: b0 / a0,
    b1: b1 / a0,
    b2: b2 / a0,
    a1: a1 / a0,
    a2: a2 / a0,
  };
}

class SchumannPllWorkletProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    // Physical rails and constants from paper
    this.VCC = 11.85;
    this.VEE = -11.85;
    this.Vsupply = 11.85;

    // Stage 1 circuit components (Section 3.1, Fig. 3 & Fig. 4)
    this.s1_R1 = 10000;
    this.s1_C1 = 10e-6;
    this.s1_R2 = 150000;
    this.s1_C2 = 10e-12;
    this.s1_C3 = 100e-12;
    this.s1_R3 = 110;
    this.s1_C4 = 10e-6;

    // Scalar state registers for Stage 1 (zero array allocations)
    this.s1_x0 = 0;
    this.s1_x1 = 0;
    this.s1_x2 = 0;
    this.s1_x3 = 0;
    this.s1_uPrev = 0;

    // Stage 2 circuit components (Section 3.1)
    this.s2_R1 = 200000;
    this.s2_C1 = 220e-9;
    this.s2_R2 = 1000000;
    this.s2_C2 = 47e-12;
    this.s2_C3 = 100e-9;
    this.s2_R3 = 10000;
    this.s2_R4 = 100000;

    // Scalar state registers for Stage 2
    this.s2_x0 = 0;
    this.s2_x1 = 0;
    this.s2_x2 = 0;
    this.s2_uPrev = 0;

    // Saturation and 40106 Schmitt trigger (Algorithm 1)
    this.Ao = 10000.0;
    this.VP = 6.5;
    this.VN = 4.5;
    this.voutCompPrev = 0;
    this.schmittState = 0;
    this.sigInPrev = 0;

    // 4046 PC II Phase Frequency Detector (Algorithm 2)
    this.Qup = 0;
    this.Qdown = 0;
    this.pfdVcontrol = 0;
    this.pfdHiZ = true;
    this.compInPrev = 0;

    // External loop filter (Section 4.2.2)
    this.loopFilterX = 0;
    this.vcontrolPrev = 0;
    this.vcoIn = 0;

    // 4046 VCO (Section 4.2.3)
    this.vco_C1 = 20e-9;
    this.vcoPhase = 0;
    this.vcoOut = 0;
    this.vcoOutPrev = 0;
    this.vcoFreqHz = 0;

    // 4017 Counters
    this.multPulseCount = 0;
    this.multOutputState = 0;
    this.multTimer = 0;
    this.multAudioToggle = 0;

    this.divPulseCount = 0;
    this.divOutputState = 0;
    this.divAudioToggle = 0;

    // LM660 Output filter & gain staging (Section 5)
    this.out_R = 10000;
    this.out_C = 10e-9;
    this.outFilterX = 0;
    this.outFilterUPrev = 0;
    this.outputHeadroomScale = 0.35;
    this.dcBlockerR = 0;
    this.dcPrevIn = 0;
    this.dcPrevOut = 0;

    // Params
    this.params = {
      preamp: 0.5,
      trigger: 0.5,
      response: 0.5,
      loopTrack: 0.1,
      lagTime: 0.5,
      loopSpeed: 1,
      multiplier: 4,
      multiplierPhase: 1,
      divider: 6,
      dividerPhase: 1,
      squareWaveLevel: 0.7,
      multiplierLevel: 0.8,
      dividerLevel: 0.75,
      waveShape: 0.5,
      master: 0.8,
      active: true,
      oversampling: 8,
      voiceMode: 'authentic',
      currentSource: 'dafx_200hz',
      inputGain: 1.0,
    };

    // Sampling rates & Oversampling filter setup
    this.baseFs = sampleRate || 48000;
    this.oversamplingFactor = 8;
    this.internalFs = this.baseFs * this.oversamplingFactor;
    this.setupAntiAliasFilter();

    this.initStage1(0.5);
    this.initStage2();
    this.updateCachedCoeffs();

    this.prevInputSample = 0;

    // Synthetic generator state
    this.synthPhase = 0;
    this.riffSampleCounter = 0;
    this.riffNoteIndex = 0;
    this.vibratoPhase = 0;

    // Telemetry throttling & diagnostic lock/frequency state (zero per-sample alloc)
    this.telemetryCounter = 0;
    this.phaseLocked = false;
    this.lockWindow = 0;
    this.lockWindowSamples = Math.max(1, Math.round(0.05 * this.internalFs));
    this.pfdActiveSamples = 0;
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

    this.lastInputVoltage = 0;
    this.lastPreampOutVoltage = 0;
    this.lastSaturatedVoltage = 0;
    this.lastSigInDigital = 0;
    this.lastMultDigital = 0;
    this.lastDivDigital = 0;
    this.lastFeedbackPulse = 0;
    this.lastFinalOutputVoltage = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'UPDATE_PARAMS') {
        const prevPreamp = this.params.preamp;
        const prevOversample = this.params.oversampling;
        Object.assign(this.params, msg.params);

        let needReinit = false;
        if (msg.params.oversampling !== undefined && msg.params.oversampling !== prevOversample) {
          this.oversamplingFactor = msg.params.oversampling;
          this.internalFs = this.baseFs * this.oversamplingFactor;
          this.setupAntiAliasFilter();
          needReinit = true;
        }

        if (needReinit || (msg.params.preamp !== undefined && msg.params.preamp !== prevPreamp)) {
          this.initStage1(this.params.preamp);
          this.initStage2();
        }
        this.updateCachedCoeffs();
      } else if (msg.type === 'SET_SOURCE') {
        this.params.currentSource = msg.source;
        this.synthPhase = 0;
        this.riffSampleCounter = 0;
        this.riffNoteIndex = 0;
        this.vibratoPhase = 0;
      } else if (msg.type === 'SET_GAIN') {
        this.params.inputGain = msg.gain;
      }
    };
  }

  setupAntiAliasFilter() {
    const fcOverFs = 0.45 / this.oversamplingFactor;
    this.aa_c1 = designBiquad(fcOverFs, 0.5411961);
    this.aa_c2 = designBiquad(fcOverFs, 1.306563);
    this.aa_s1_1 = 0;
    this.aa_s1_2 = 0;
    this.aa_s2_1 = 0;
    this.aa_s2_2 = 0;
  }

  processAntiAlias(x) {
    const y1 = this.aa_c1.b0 * x + this.aa_s1_1;
    this.aa_s1_1 = this.aa_c1.b1 * x - this.aa_c1.a1 * y1 + this.aa_s1_2;
    this.aa_s1_2 = this.aa_c1.b2 * x - this.aa_c1.a2 * y1;

    const y2 = this.aa_c2.b0 * y1 + this.aa_s2_1;
    this.aa_s2_1 = this.aa_c2.b1 * y1 - this.aa_c2.a1 * y2 + this.aa_s2_2;
    this.aa_s2_2 = this.aa_c2.b2 * y1 - this.aa_c2.a2 * y2;

    return y2;
  }

  // Precomputes all filter and circuit loop parameters when params update
  updateCachedCoeffs() {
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

  // Bilinear Discretization helper for N x N matrix
  discretize(A, b, c, d, dim) {
    const T = 1.0 / this.internalFs;
    const halfT = 0.5 * T;
    const M1 = [];
    const M2 = [];
    for (let i = 0; i < dim; i++) {
      M1[i] = new Array(dim).fill(0);
      M2[i] = new Array(dim).fill(0);
      for (let j = 0; j < dim; j++) {
        const delta = (i === j ? 1 : 0);
        M1[i][j] = delta - halfT * A[i][j];
        M2[i][j] = delta + halfT * A[i][j];
      }
    }

    const aug = [];
    for (let i = 0; i < dim; i++) {
      aug[i] = [...M1[i]];
      for (let j = 0; j < dim; j++) aug[i].push(i === j ? 1 : 0);
    }
    for (let col = 0; col < dim; col++) {
      let maxRow = col;
      let maxVal = Math.abs(aug[col][col]);
      for (let r = col + 1; r < dim; r++) {
        if (Math.abs(aug[r][col]) > maxVal) {
          maxVal = Math.abs(aug[r][col]);
          maxRow = r;
        }
      }
      if (maxRow !== col) {
        const tmp = aug[col]; aug[col] = aug[maxRow]; aug[maxRow] = tmp;
      }
      const pivot = aug[col][col] || 1e-12;
      for (let c_idx = 0; c_idx < 2 * dim; c_idx++) aug[col][c_idx] /= pivot;
      for (let r = 0; r < dim; r++) {
        if (r !== col) {
          const factor = aug[r][col];
          for (let c_idx = 0; c_idx < 2 * dim; c_idx++) {
            aug[r][c_idx] -= factor * aug[col][c_idx];
          }
        }
      }
    }
    const inv = [];
    for (let i = 0; i < dim; i++) inv[i] = aug[i].slice(dim);

    const Ad = [];
    for (let i = 0; i < dim; i++) {
      Ad[i] = new Array(dim).fill(0);
      for (let j = 0; j < dim; j++) {
        let sum = 0;
        for (let k = 0; k < dim; k++) sum += inv[i][k] * M2[k][j];
        Ad[i][j] = sum;
      }
    }
    const bd = new Array(dim).fill(0);
    for (let i = 0; i < dim; i++) {
      let sum = 0;
      for (let k = 0; k < dim; k++) sum += inv[i][k] * (halfT * b[k]);
      bd[i] = sum;
    }
    return { Ad, bd, c, d };
  }

  initStage1(preamp) {
    const Rpreamp = 110.0 + Math.max(10.0, (1.0 - preamp) * 10000.0);
    const c1c2r1r2 = this.s1_C1 * this.s1_C2 * this.s1_R1 * this.s1_R2;
    const term1_2 = (this.s1_C1 * (this.s1_R1 + this.s1_R2) + this.s1_C2 * this.s1_R2) / c1c2r1r2;
    const termR1C1_C4R3 = (this.s1_R1 * this.s1_C1) / (this.s1_C4 * this.s1_R3);

    const A = [
      [0, 1, 0, 0],
      [-1.0 / c1c2r1r2, -term1_2, 0, 0],
      [0, termR1C1_C4R3, -1.0 / (Rpreamp * this.s1_C3), -1.0 / (this.s1_R3 * this.s1_C3)],
      [0, termR1C1_C4R3, 0, -1.0 / (this.s1_R3 * this.s1_C4)]
    ];
    const b = [0, 1.0 / c1c2r1r2, 0, 0];
    const c = [0, this.s1_R1 * this.s1_C1, 1, 0];
    this.s1_disc = this.discretize(A, b, c, 0, 4);

    // Flatten to 1D arrays for maximum JIT speed
    this.s1_AdFlat = this.s1_disc.Ad.flat();
    this.s1_bdFlat = this.s1_disc.bd;
    this.s1_cFlat = this.s1_disc.c;
  }

  initStage2() {
    const r3plusr4 = this.s2_R3 + this.s2_R4;
    const A = [
      [-1.0 / (this.s2_R1 * this.s2_C1), 0, 0],
      [1.0 / (this.s2_R1 * this.s2_C2), -1.0 / (this.s2_R2 * this.s2_C2), 0],
      [1.0 / (this.s2_R1 * this.s2_C3), -1.0 / (this.s2_R2 * this.s2_C3), -1.0 / (r3plusr4 * this.s2_C3)]
    ];
    const b = [
      1.0 / (this.s2_R1 * this.s2_C1),
      -1.0 / (this.s2_R1 * this.s2_C2),
      -1.0 / (this.s2_R1 * this.s2_C3)
    ];
    const c = [0, -this.s2_R4 / r3plusr4, this.s2_R4 / r3plusr4];
    this.s2_disc = this.discretize(A, b, c, 0, 3);

    this.s2_AdFlat = this.s2_disc.Ad.flat();
    this.s2_bdFlat = this.s2_disc.bd;
    this.s2_cFlat = this.s2_disc.c;
  }

  generateSample() {
    const fs = this.baseFs;
    switch (this.params.currentSource) {
      case 'dafx_200hz': {
        const s = 0.65 * Math.sin(this.synthPhase);
        this.synthPhase += (2.0 * Math.PI * 200.0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        return s;
      }

      // --- Monophonic Bass Phrases ---
      case 'bass_funk': {
        // E1, E1, G1, A1, Bb1, B1, D2, E2 (41.2Hz - 82.4Hz)
        const notes = [41.20, 41.20, 49.00, 55.00, 58.27, 61.74, 73.42, 82.41];
        const noteDur = Math.floor(fs * 0.24);
        this.riffSampleCounter++;
        if (this.riffSampleCounter >= noteDur) {
          this.riffSampleCounter = 0;
          this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
        }
        const f0 = notes[this.riffNoteIndex];
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        const t = this.riffSampleCounter / noteDur;
        const env = Math.exp(-3.8 * t) + 0.20 * Math.exp(-28.0 * t);
        const s = Math.sin(this.synthPhase) + 0.55 * Math.sin(2.0 * this.synthPhase) + 0.25 * Math.sin(3.0 * this.synthPhase);
        return 0.70 * env * s;
      }

      case 'bass_walking': {
        // Smooth quarter-note walking bassline: D2, F2, G2, Ab2, A2, C3, B2, Bb2
        const notes = [73.42, 87.31, 98.00, 103.83, 110.00, 130.81, 123.47, 116.54];
        const noteDur = Math.floor(fs * 0.42);
        this.riffSampleCounter++;
        if (this.riffSampleCounter >= noteDur) {
          this.riffSampleCounter = 0;
          this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
        }
        const f0 = notes[this.riffNoteIndex];
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        const t = this.riffSampleCounter / noteDur;
        const env = Math.exp(-2.2 * t);
        const s = Math.sin(this.synthPhase) + 0.35 * Math.sin(2.0 * this.synthPhase) + 0.12 * Math.sin(3.0 * this.synthPhase);
        return 0.65 * env * s;
      }

      case 'bass_doom_sub': {
        // Slow crushing Drop-D sub bass: D1 (36.7Hz), D1, F1, G1, Ab1, G1, F1, D1
        const notes = [36.71, 36.71, 43.65, 49.00, 51.91, 49.00, 43.65, 36.71];
        const noteDur = Math.floor(fs * 0.70);
        this.riffSampleCounter++;
        if (this.riffSampleCounter >= noteDur) {
          this.riffSampleCounter = 0;
          this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
        }
        const f0 = notes[this.riffNoteIndex];
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        const t = this.riffSampleCounter / noteDur;
        const env = Math.exp(-1.1 * t);
        const s = Math.sin(this.synthPhase) + 0.65 * Math.sin(2.0 * this.synthPhase) + 0.40 * Math.sin(3.0 * this.synthPhase) + 0.20 * Math.sin(4.0 * this.synthPhase);
        return 0.70 * env * s;
      }

      case 'bass_slap_octave': {
        // Alternating E1 thumb slap and E2 finger pop, then A1/A2, B1/B2
        const notes = [41.20, 82.41, 41.20, 82.41, 55.00, 110.00, 61.74, 123.47];
        const noteDur = Math.floor(fs * 0.22);
        this.riffSampleCounter++;
        if (this.riffSampleCounter >= noteDur) {
          this.riffSampleCounter = 0;
          this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
        }
        const f0 = notes[this.riffNoteIndex];
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        const t = this.riffSampleCounter / noteDur;
        const isPop = (this.riffNoteIndex % 2 === 1);
        if (isPop) {
          const env = Math.exp(-5.5 * t) + 0.35 * Math.exp(-35.0 * t);
          const s = Math.sin(this.synthPhase) + 0.75 * Math.sin(2.0 * this.synthPhase) + 0.45 * Math.sin(3.0 * this.synthPhase);
          return 0.68 * env * s;
        } else {
          const env = Math.exp(-4.2 * t);
          const s = Math.sin(this.synthPhase) + 0.45 * Math.sin(2.0 * this.synthPhase);
          return 0.68 * env * s;
        }
      }

      // --- Monophonic Guitar Phrases ---
      case 'guitar_blues_lead': {
        // Expressive blues lead in A minor with singing vibrato on sustained notes
        const notes = [220.00, 261.63, 293.66, 311.13, 329.63, 392.00, 440.00, 329.63];
        const noteDur = Math.floor(fs * 0.45);
        this.riffSampleCounter++;
        if (this.riffSampleCounter >= noteDur) {
          this.riffSampleCounter = 0;
          this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
        }
        const t = this.riffSampleCounter / noteDur;
        let f0 = notes[this.riffNoteIndex];
        if (t > 0.25) {
          this.vibratoPhase += (2.0 * Math.PI * 5.5) / fs;
          if (this.vibratoPhase >= 2.0 * Math.PI) this.vibratoPhase -= 2.0 * Math.PI;
          f0 += f0 * 0.025 * Math.sin(this.vibratoPhase);
        }
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        const env = Math.exp(-2.2 * t);
        const s = Math.sin(this.synthPhase) + 0.50 * Math.sin(2.0 * this.synthPhase) + 0.25 * Math.sin(3.0 * this.synthPhase) + 0.15 * Math.sin(4.0 * this.synthPhase);
        return 0.65 * env * s;
      }

      case 'guitar_heavy_riff': {
        // Punchy palm-muted single-note rock riff in Drop D: D2 (73.4Hz), F2, G2, Ab2
        const notes = [73.42, 73.42, 87.31, 98.00, 103.83, 98.00, 87.31, 73.42];
        const noteDur = Math.floor(fs * 0.26);
        this.riffSampleCounter++;
        if (this.riffSampleCounter >= noteDur) {
          this.riffSampleCounter = 0;
          this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
        }
        const f0 = notes[this.riffNoteIndex];
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        const t = this.riffSampleCounter / noteDur;
        const env = Math.exp(-3.5 * t) + 0.20 * Math.exp(-20.0 * t);
        const s = Math.sin(this.synthPhase) + 0.60 * Math.sin(2.0 * this.synthPhase) + 0.35 * Math.sin(3.0 * this.synthPhase) + 0.20 * Math.sin(4.0 * this.synthPhase);
        return 0.68 * env * s;
      }

      case 'guitar_fast_shred': {
        // Fast neo-classical arpeggio sweep across 3 octaves
        const notes = [164.81, 196.00, 246.94, 329.63, 392.00, 493.88, 659.25, 493.88, 392.00, 329.63, 246.94, 196.00];
        const noteDur = Math.floor(fs * 0.115);
        this.riffSampleCounter++;
        if (this.riffSampleCounter >= noteDur) {
          this.riffSampleCounter = 0;
          this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
        }
        const f0 = notes[this.riffNoteIndex];
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        const t = this.riffSampleCounter / noteDur;
        const env = Math.exp(-5.0 * t) + 0.15 * Math.exp(-30.0 * t);
        const s = Math.sin(this.synthPhase) + 0.45 * Math.sin(2.0 * this.synthPhase) + 0.25 * Math.sin(3.0 * this.synthPhase);
        return 0.65 * env * s;
      }

      case 'guitar_staccato_funk': {
        // Single-note clean Strat chops
        const notes = [196.00, 220.00, 246.94, 293.66, 329.63, 293.66, 246.94, 220.00];
        const noteDur = Math.floor(fs * 0.16);
        this.riffSampleCounter++;
        if (this.riffSampleCounter >= noteDur) {
          this.riffSampleCounter = 0;
          this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
        }
        const f0 = notes[this.riffNoteIndex];
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        const t = this.riffSampleCounter / noteDur;
        const env = Math.exp(-6.5 * t) + 0.25 * Math.exp(-35.0 * t);
        const s = Math.sin(this.synthPhase) + 0.60 * Math.sin(2.0 * this.synthPhase) + 0.35 * Math.sin(3.0 * this.synthPhase);
        return 0.65 * env * s;
      }

      case 'guitar_riff': {
        const notes = [82.41, 82.41, 98.0, 110.0, 116.54, 123.47, 110.0, 98.0];
        const noteDurationSamples = Math.floor(fs * 0.28);
        this.riffSampleCounter++;
        if (this.riffSampleCounter >= noteDurationSamples) {
          this.riffSampleCounter = 0;
          this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
        }
        const f0 = notes[this.riffNoteIndex];
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        const env = Math.exp(-3.5 * (this.riffSampleCounter / noteDurationSamples));
        const s = Math.sin(this.synthPhase) + 0.5 * Math.sin(2.0 * this.synthPhase) + 0.3 * Math.sin(3.0 * this.synthPhase);
        return 0.65 * env * s;
      }

      case 'guitar_chords': {
        const chordDuration = Math.floor(fs * 1.5);
        this.riffSampleCounter = (this.riffSampleCounter + 1) % chordDuration;
        const env = Math.exp(-1.8 * (this.riffSampleCounter / chordDuration));
        this.synthPhase += (2.0 * Math.PI * 82.41) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        const s = Math.sin(this.synthPhase) + 0.4 * Math.sin(2 * this.synthPhase) + 0.3 * Math.sin(this.synthPhase * 1.5);
        return 0.55 * env * s;
      }

      case 'guitar_solo': {
        const period = Math.floor(fs * 2.0);
        this.riffSampleCounter = (this.riffSampleCounter + 1) % period;
        const bend = 0.5 * (1 + Math.sin((2.0 * Math.PI * this.riffSampleCounter) / period));
        const f0 = 220.0 + bend * 26.94;
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        return 0.6 * (Math.sin(this.synthPhase) + 0.3 * Math.sin(2 * this.synthPhase));
      }

      case 'freq_sweep': {
        const sweepDuration = fs * 4.0;
        this.riffSampleCounter = (this.riffSampleCounter + 1) % sweepDuration;
        const t = this.riffSampleCounter / sweepDuration;
        const f0 = 100.0 * Math.pow(8.0, t);
        this.synthPhase += (2.0 * Math.PI * f0) / fs;
        if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
        return 0.6 * Math.sin(this.synthPhase);
      }

      default:
        return 0;
    }
  }

  processCoreSample(inRaw) {
    const Vin = inRaw * 0.7;

    // 1. Stage 1 State-Space (Unrolled scalar computation with zero allocation)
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
      const pulseWidth = Math.max(2, Math.round(2 * (this.oversamplingFactor / 8)));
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

    this.lockWindow++;
    if (this.lockWindow >= this.lockWindowSamples) {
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
        const pfdRatio = this.pfdActiveSamples / this.lockWindow;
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

      this.lockWindow = 0;
      this.pfdActiveSamples = 0;
    }

    this.lastInputVoltage = Vin;
    this.lastPreampOutVoltage = out2;
    this.lastSaturatedVoltage = voutComp;
    this.lastSigInDigital = sigIn > 0 ? 1 : 0;
    this.lastMultDigital = multVoiceRaw;
    this.lastDivDigital = divVoiceRaw;
    this.lastFeedbackPulse = this.multOutputState;

    return y;
  }

  processSample(inRaw) {
    if (!this.params.active) {
      this.prevInputSample = inRaw;
      this.lastFinalOutputVoltage = inRaw;
      return inRaw;
    }

    const OVERSAMPLE = this.oversamplingFactor;
    let rawOut = 0;
    if (OVERSAMPLE === 1) {
      rawOut = this.processCoreSample(inRaw);
    } else {
      const uPrev = this.prevInputSample;
      const uDiff = inRaw - uPrev;

      for (let k = 1; k <= OVERSAMPLE; k++) {
        const interpolatedIn = uPrev + uDiff * (k / OVERSAMPLE);
        const subOut = this.processCoreSample(interpolatedIn);
        const filtered = this.processAntiAlias(subOut);
        if (k === OVERSAMPLE) {
          rawOut = filtered;
        }
      }
    }

    this.prevInputSample = inRaw;
    const dcBlocked = rawOut - this.dcPrevIn + this.dcBlockerR * this.dcPrevOut;
    this.dcPrevIn = rawOut;
    this.dcPrevOut = dcBlocked;
    const finalOut = Math.max(-1.0, Math.min(1.0, dcBlocked));
    this.lastFinalOutputVoltage = finalOut;
    return finalOut;
  }

  process(inputs, outputs) {
    try {
      const outputChannel = outputs[0] && outputs[0][0];
      if (!outputChannel) return true;

      const inputChannel = inputs[0] && inputs[0][0];
      const isSynthetic = (this.params.currentSource !== 'microphone' && this.params.currentSource !== 'file');
      const gain = (typeof this.params.inputGain === 'number' && Number.isFinite(this.params.inputGain))
        ? Math.max(0, this.params.inputGain)
        : 1.0;

      for (let i = 0; i < outputChannel.length; i++) {
        let inSample = 0;
        if (isSynthetic) {
          inSample = this.generateSample() * gain;
        } else if (inputChannel) {
          inSample = inputChannel[i] * gain;
        }
        outputChannel[i] = this.processSample(inSample);
      }

      // Telemetry reporting throttled to ~20 Hz (within 15-30 Hz target)
      const throttleBlocks = Math.max(1, Math.round(this.baseFs / (128 * 20)));
      this.telemetryCounter++;
      if (this.telemetryCounter >= throttleBlocks) {
        this.telemetryCounter = 0;
        this.port.postMessage({
          type: 'TELEMETRY',
          telemetry: {
            inputVoltage: this.lastInputVoltage,
            preampOutVoltage: this.lastPreampOutVoltage,
            saturatedVoltage: this.lastSaturatedVoltage,
            sigInDigital: this.lastSigInDigital,
            vcoOutDigital: this.vcoOut,
            multDigital: this.lastMultDigital,
            divDigital: this.lastDivDigital,
            pfdVcontrol: this.pfdVcontrol,
            pfdHiZ: this.pfdHiZ,
            vcoInVoltage: this.vcoIn,
            vcoFrequencyHz: this.vcoFreqHz,
            isPhaseLocked: this.phaseLocked,
            finalOutputVoltage: this.lastFinalOutputVoltage,
            feedbackPulse: this.lastFeedbackPulse,
            inputFrequencyEstimateHz: this.inputFreqEstHz,
            multiplierFrequencyEstimateHz: this.multFreqEstHz,
            dividerFrequencyEstimateHz: this.divFreqEstHz,
            lockConfidence: this.lockConfidence,
            lockState: this.lockState
          }
        });
      }

      return true;
    } catch (e) {
      // Guard against audio worklet termination
      return true;
    }
  }
}

registerProcessor('schumann-pll-processor', SchumannPllWorkletProcessor);
`;
