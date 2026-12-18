/**
 * Parameter types and configurations for the Schumann Electronics PLL
 * Exactly matching the 15 user-accessible hardware controls from DAFx24 paper.
 */

export type PllVoiceMode = 'authentic' | 'legacy_subharmonic';

export type PllLockState = 'no_signal' | 'acquiring' | 'locked' | 'unlocked';

export interface SchumannPllParams {
  // --- Group 1: Input Processing ---
  /** Preamp gain/filtering knob (A10kΩ pot). Range [0.0, 1.0]. Affects Rpreamp in Stage 1 */
  preamp: number;
  /** Trigger DC offset knob (B10kΩ pot). Range [0.0, 1.0]. Determines comparator threshold & duty cycle */
  trigger: number;

  // --- Group 2: Input Tracking (PLL Loop) ---
  /** Response variable resistor (B2MΩ pot). Range [0.0, 1.0]. Controls PLL tracking rate/smoothness */
  response: number;
  /** Loop Track variable resistor (A500kΩ pot). Range [0.0, 1.0]. Controls feedthrough & damping */
  loopTrack: number;
  /** Lag Time variable resistor (B10kΩ pot). Range [0.0, 1.0]. Adjusts internal gain/center frequency of VCO */
  lagTime: number;
  /** Loop Speed 3-way toggle. 1: 470nF (Fast), 2: 2.67uF (Medium), 3: 33.47uF (Slow) */
  loopSpeed: 1 | 2 | 3;

  // --- Group 3: Frequency Selection ---
  /** Multiplier decade counter setting N ∈ [1, 10]. Integer clock multiplier via feedback loop */
  multiplier: number;
  /** Multiplier Phase switch: 1 for normal [+], -1 for inverted [-] */
  multiplierPhase: 1 | -1;
  /** Divider decade counter setting M ∈ [2, 10] (or 1..10). Sub-harmonic frequency division */
  divider: number;
  /** Divider Phase switch: 1 for normal [+], -1 for inverted [-] */
  dividerPhase: 1 | -1;

  // --- Group 4: Output Processing ---
  /** Square Wave volume (A100kΩ pot). Range [0.0, 1.0] */
  squareWaveLevel: number;
  /** Multiplier volume (A100kΩ pot). Range [0.0, 1.0] */
  multiplierLevel: number;
  /** Divider volume (A100kΩ pot). Range [0.0, 1.0] */
  dividerLevel: number;
  /** Wave Shape output low-pass filter (B250kΩ pot). Range [0.0, 1.0] */
  waveShape: number;
  /** Master output volume (A100kΩ pot). Range [0.0, 1.0] */
  master: number;

  // Global bypass & DSP engine
  /** True bypass stomp switch (true = effect active, false = bypassed) */
  active: boolean;
  /** Anti-aliasing oversampling factor: 1 (off), 8 (8x), or 16 (16x) */
  oversampling: 1 | 8 | 16;
  /** Voice routing mode: 'authentic' (DAFx24 circuit) or 'legacy_subharmonic' (v1 toggle behavior) */
  voiceMode?: PllVoiceMode;
}

export const DEFAULT_PLL_PARAMS: SchumannPllParams = {
  // Input processing
  preamp: 0.5,
  trigger: 0.5,

  // Input tracking
  response: 0.5, // ~1MΩ
  loopTrack: 0.1, // ~50kΩ
  lagTime: 0.5, // ~15kΩ
  loopSpeed: 1, // Fast (470nF) for responsive tracking

  // Frequency selection
  multiplier: 4, // As in paper Fig. 13 benchmark!
  multiplierPhase: 1,
  divider: 6, // As in paper Fig. 13 benchmark!
  dividerPhase: 1,

  // Output processing
  squareWaveLevel: 0.7,
  multiplierLevel: 0.8,
  dividerLevel: 0.75,
  waveShape: 0.5,
  master: 0.8,

  active: true,
  oversampling: 8,
  voiceMode: 'authentic',
};

export interface TelemetryFrame {
  // Signal waveforms (instantaneous normalized or V)
  inputVoltage: number;
  preampOutVoltage: number;
  saturatedVoltage: number;
  sigInDigital: number;
  vcoOutDigital: number;
  multDigital: number;
  divDigital: number;
  pfdVcontrol: number;
  pfdHiZ: boolean;
  vcoInVoltage: number;
  vcoFrequencyHz: number;
  isPhaseLocked: boolean;
  finalOutputVoltage: number;
  feedbackPulse: number;
  inputFrequencyEstimateHz: number;
  multiplierFrequencyEstimateHz: number;
  dividerFrequencyEstimateHz: number;
  lockConfidence: number;
  lockState: PllLockState;
}
