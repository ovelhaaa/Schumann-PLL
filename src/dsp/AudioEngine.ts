/**
 * Web Audio Engine for the Schumann PLL Analog Harmonizer
 * Coordinates AudioContext, AudioWorklet / ScriptProcessor DSP, test signals, mic input, and telemetry buffers.
 * Includes fail-safe auto-recovery, real-time Analyser taps, and keep-alive clocking.
 */

import { SchumannPllDSP } from './SchumannPllDSP';
import { SchumannPllParams, TelemetryFrame, DEFAULT_PLL_PARAMS } from './types';
import { PLL_PROCESSOR_CODE } from './PllWorklet';

export type SignalSourceType =
  | 'bass_funk'
  | 'bass_walking'
  | 'bass_doom_sub'
  | 'bass_slap_octave'
  | 'guitar_blues_lead'
  | 'guitar_heavy_riff'
  | 'guitar_fast_shred'
  | 'guitar_staccato_funk'
  | 'guitar_riff'
  | 'guitar_chords'
  | 'guitar_solo'
  | 'dafx_200hz'
  | 'freq_sweep'
  | 'microphone'
  | 'file';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private dsp: SchumannPllDSP;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private mediaStream: MediaStream | null = null;
  private micSourceNode: MediaStreamAudioSourceNode | null = null;
  private customBufferSource: AudioBufferSourceNode | null = null;
  private customAudioBuffer: AudioBuffer | null = null;
  private keepAliveOsc: OscillatorNode | null = null;
  private keepAliveGain: GainNode | null = null;

  private isRunning: boolean = false;
  private currentSource: SignalSourceType = 'dafx_200hz';
  private inputGain: number = 1.0;
  private inputGainNode: GainNode | null = null;
  private masterGainNode: GainNode | null = null;

  // Analyser nodes for time/frequency visualization
  public inputAnalyser: AnalyserNode | null = null;
  public outputAnalyser: AnalyserNode | null = null;

  // Waveform ring buffer for oscilloscope
  public inputWaveBuffer: Float32Array = new Float32Array(1024);
  public outputWaveBuffer: Float32Array = new Float32Array(1024);
  public vcoWaveBuffer: Float32Array = new Float32Array(1024);
  public pfdWaveBuffer: Float32Array = new Float32Array(1024);
  private ringIndex: number = 0;

  // Synthetic signal generation state
  private synthPhase: number = 0;
  private riffNoteIndex: number = 0;
  private riffSampleCounter: number = 0;
  private vibratoPhase: number = 0;

  // Listeners
  private onTelemetryCallback: ((telemetry: TelemetryFrame) => void) | null = null;
  private onStateChangeCallbacks: Array<(isRunning: boolean) => void> = [];
  private lastTelemetryTime: number = 0;

  constructor() {
    this.dsp = new SchumannPllDSP(48000, DEFAULT_PLL_PARAMS);
  }

  public async initAudio(): Promise<boolean> {
    try {
      if (this.ctx && this.ctx.state !== 'closed') {
        if (this.ctx.state === 'suspended') {
          await this.ctx.resume();
        }
        return true;
      }

      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioContextClass({ latencyHint: 'interactive' });

      // Listen for browser-triggered state changes (e.g. backgrounding, system sleep)
      this.ctx.onstatechange = () => {
        const running = this.ctx?.state === 'running';
        this.isRunning = running;
        this.notifyStateChange(running);
      };

      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      this.dsp.setSampleRate(this.ctx.sampleRate);

      // Create Analysers
      this.inputAnalyser = this.ctx.createAnalyser();
      this.inputAnalyser.fftSize = 2048;
      this.inputAnalyser.smoothingTimeConstant = 0.8;

      this.outputAnalyser = this.ctx.createAnalyser();
      this.outputAnalyser.fftSize = 2048;
      this.outputAnalyser.smoothingTimeConstant = 0.8;

      this.inputGainNode = this.ctx.createGain();
      this.inputGainNode.gain.value = 1.0;

      this.masterGainNode = this.ctx.createGain();
      this.masterGainNode.gain.value = 0.9;

      // Master output connection
      this.masterGainNode.connect(this.outputAnalyser);
      this.outputAnalyser.connect(this.ctx.destination);

      // Connect inputAnalyser to monitor what enters the pedal
      this.inputGainNode.connect(this.inputAnalyser);

      // Keep-Alive Driver Oscillator (imperceptible 40Hz at 1e-5 volume)
      // Guarantees that Chrome / WebKit will never throttle or idle the graph
      try {
        this.keepAliveOsc = this.ctx.createOscillator();
        this.keepAliveGain = this.ctx.createGain();
        this.keepAliveOsc.frequency.setValueAtTime(40, this.ctx.currentTime);
        this.keepAliveGain.gain.setValueAtTime(0.00001, this.ctx.currentTime);
        this.keepAliveOsc.connect(this.keepAliveGain);
        this.keepAliveGain.connect(this.inputGainNode);
        this.keepAliveOsc.start();
      } catch (err) {
        console.warn('Keep-alive oscillator error:', err);
      }

      // Try AudioWorklet first using Blob URL or data URI
      let workletLoaded = false;
      if (this.ctx.audioWorklet) {
        try {
          let workletUri: string;
          try {
            const blob = new Blob([PLL_PROCESSOR_CODE], { type: 'application/javascript' });
            workletUri = URL.createObjectURL(blob);
          } catch {
            workletUri = 'data:application/javascript;charset=utf-8,' + encodeURIComponent(PLL_PROCESSOR_CODE);
          }

          await this.ctx.audioWorklet.addModule(workletUri);
          this.workletNode = new AudioWorkletNode(this.ctx, 'schumann-pll-processor', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [1],
          });

          this.workletNode.port.onmessage = (e) => {
            if (e.data.type === 'TELEMETRY') {
              const tel = e.data.telemetry;
              this.dsp.latestTelemetry = tel;

              // Populate ring buffer for scopes
              for (let k = 0; k < 16; k++) {
                this.vcoWaveBuffer[this.ringIndex] = tel.vcoOutDigital > 0 ? 1 : -1;
                this.pfdWaveBuffer[this.ringIndex] = (tel.vcoInVoltage / 11.85) * 2 - 1;
                this.ringIndex = (this.ringIndex + 1) % 1024;
              }

              // Throttle React UI telemetry to max 20Hz
              const now = performance.now();
              if (now - this.lastTelemetryTime >= 50 && this.onTelemetryCallback) {
                this.lastTelemetryTime = now;
                this.onTelemetryCallback(tel);
              }
            }
          };

          // Route: inputGain -> workletNode -> masterGain
          this.inputGainNode.connect(this.workletNode);
          this.workletNode.connect(this.masterGainNode);

          // Update initial params to worklet
          this.workletNode.port.postMessage({
            type: 'UPDATE_PARAMS',
            params: this.dsp.getParams(),
          });
          this.workletNode.port.postMessage({
            type: 'SET_SOURCE',
            source: this.currentSource,
          });
          this.workletNode.port.postMessage({
            type: 'SET_GAIN',
            gain: this.inputGain,
          });

          workletLoaded = true;
        } catch (workletErr) {
          console.warn('AudioWorklet initialization fallback to ScriptProcessor:', workletErr);
        }
      }

      // Fallback: ScriptProcessorNode if AudioWorklet unavailable
      if (!workletLoaded) {
        // Optimize fallback DSP for ScriptProcessor real-time safety
        const bufferSize = 1024;
        this.scriptNode = this.ctx.createScriptProcessor(bufferSize, 1, 1);
        this.scriptNode.onaudioprocess = (e) => {
          const input = e.inputBuffer.getChannelData(0);
          const output = e.outputBuffer.getChannelData(0);

          if (this.currentSource !== 'microphone' && this.currentSource !== 'file') {
            this.generateSyntheticSignal(input, e.inputBuffer.length);
          }

          const len = input.length;
          const gainVal = this.inputGain;

          for (let i = 0; i < len; i++) {
            const inSample = input[i] * gainVal;
            const outSample = this.dsp.processSample(inSample);
            output[i] = outSample;

            this.inputWaveBuffer[this.ringIndex] = inSample;
            this.outputWaveBuffer[this.ringIndex] = outSample;
            this.vcoWaveBuffer[this.ringIndex] = this.dsp.latestTelemetry.vcoOutDigital > 0 ? 1 : -1;
            this.pfdWaveBuffer[this.ringIndex] = (this.dsp.latestTelemetry.vcoInVoltage / 11.85) * 2 - 1;
            this.ringIndex = (this.ringIndex + 1) % 1024;
          }

          const now = performance.now();
          if (now - this.lastTelemetryTime >= 50 && this.onTelemetryCallback) {
            this.lastTelemetryTime = now;
            this.onTelemetryCallback(this.dsp.latestTelemetry);
          }
        };

        this.inputGainNode.connect(this.scriptNode);
        this.scriptNode.connect(this.masterGainNode);
      }

      return true;
    } catch (err) {
      console.error('Audio initialization error:', err);
      return false;
    }
  }

  public onStateChange(cb: (isRunning: boolean) => void): () => void {
    this.onStateChangeCallbacks.push(cb);
    return () => {
      this.onStateChangeCallbacks = this.onStateChangeCallbacks.filter((c) => c !== cb);
    };
  }

  private notifyStateChange(running: boolean) {
    this.onStateChangeCallbacks.forEach((cb) => {
      try {
        cb(running);
      } catch {
        // ignore
      }
    });
  }

  public async startAudio(): Promise<boolean> {
    await this.initAudio();
    if (!this.ctx) return false;

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.isRunning = this.ctx.state === 'running';
    this.notifyStateChange(this.isRunning);
    return this.isRunning;
  }

  public async stopAudio(): Promise<boolean> {
    if (this.ctx && this.ctx.state === 'running') {
      await this.ctx.suspend();
    }
    this.isRunning = false;
    this.notifyStateChange(false);
    return false;
  }

  public async togglePlayback(): Promise<boolean> {
    if (!this.ctx || this.ctx.state !== 'running' || !this.isRunning) {
      return await this.startAudio();
    } else {
      return await this.stopAudio();
    }
  }

  public isAudioRunning(): boolean {
    return this.isRunning && this.ctx?.state === 'running';
  }

  public async ensureRunningIfActive() {
    if (this.isRunning && this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // ignore
      }
    }
  }

  public setTelemetryCallback(cb: (telemetry: TelemetryFrame) => void) {
    this.onTelemetryCallback = cb;
  }

  public setParams(params: Partial<SchumannPllParams>) {
    this.dsp.setParams(params);
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'UPDATE_PARAMS',
        params,
      });
    }
  }

  public getParams(): SchumannPllParams {
    return this.dsp.getParams();
  }

  public setInputGain(val: number) {
    const safeGain = Number.isFinite(val) ? Math.max(0, val) : 1.0;
    this.inputGain = safeGain;
    // Keep inputGainNode at unity (1.0) so gain is applied exactly once inside the DSP processor
    if (this.inputGainNode && this.ctx) {
      this.inputGainNode.gain.setValueAtTime(1.0, this.ctx.currentTime);
    }
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'SET_GAIN',
        gain: safeGain,
      });
    }
  }

  public getInputGain(): number {
    return this.inputGain;
  }

  public async setSource(source: SignalSourceType, fileBuffer?: AudioBuffer): Promise<void> {
    this.currentSource = source;
    this.synthPhase = 0;
    this.riffSampleCounter = 0;
    this.riffNoteIndex = 0;
    this.vibratoPhase = 0;

    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'SET_SOURCE',
        source,
      });
    }

    if (this.micSourceNode) {
      this.micSourceNode.disconnect();
      this.micSourceNode = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.customBufferSource) {
      try {
        this.customBufferSource.stop();
        this.customBufferSource.disconnect();
      } catch {
        // ignore
      }
      this.customBufferSource = null;
    }

    if (source === 'microphone') {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Microphone access is not supported by your browser.');
        }
        this.mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        if (this.ctx && this.inputGainNode) {
          this.micSourceNode = this.ctx.createMediaStreamSource(this.mediaStream);
          this.micSourceNode.connect(this.inputGainNode);
        }
      } catch (micErr: any) {
        console.warn('Microphone permission not granted:', micErr);
        this.currentSource = 'dafx_200hz';
        if (this.workletNode) {
          this.workletNode.port.postMessage({
            type: 'SET_SOURCE',
            source: 'dafx_200hz',
          });
        }
        throw new Error('Microfone não autorizado. Alternando para o sinal DAFx 200 Hz.');
      }
    } else if (source === 'file' && fileBuffer && this.ctx && this.inputGainNode) {
      this.customAudioBuffer = fileBuffer;
      this.startLoopingFileBuffer();
    }
  }

  private startLoopingFileBuffer() {
    if (!this.ctx || !this.customAudioBuffer || !this.inputGainNode) return;
    this.customBufferSource = this.ctx.createBufferSource();
    this.customBufferSource.buffer = this.customAudioBuffer;
    this.customBufferSource.loop = true;
    this.customBufferSource.connect(this.inputGainNode);
    this.customBufferSource.start();
  }

  public async loadAudioFile(file: File): Promise<void> {
    await this.startAudio();
    if (!this.ctx) return;
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await this.ctx.decodeAudioData(arrayBuffer);
    await this.setSource('file', audioBuffer);
  }

  // Returns live waveform data using AnalyserNodes directly
  public getLiveWaveformData(inputTarget: Float32Array, outputTarget: Float32Array): void {
    if (this.inputAnalyser) {
      this.inputAnalyser.getFloatTimeDomainData(inputTarget as any);
    }
    if (this.outputAnalyser) {
      this.outputAnalyser.getFloatTimeDomainData(outputTarget as any);
    }
  }

  private generateSyntheticSignal(buffer: Float32Array, len: number) {
    const fs = this.ctx ? this.ctx.sampleRate : 48000;

    switch (this.currentSource) {
      case 'dafx_200hz': {
        const freq = 200.0;
        const phaseInc = (2.0 * Math.PI * freq) / fs;
        for (let i = 0; i < len; i++) {
          buffer[i] = 0.65 * Math.sin(this.synthPhase);
          this.synthPhase += phaseInc;
          if (this.synthPhase >= 2.0 * Math.PI) {
            this.synthPhase -= 2.0 * Math.PI;
          }
        }
        break;
      }

      // --- Monophonic Bass Phrases ---
      case 'bass_funk': {
        const notes = [41.20, 41.20, 49.00, 55.00, 58.27, 61.74, 73.42, 82.41];
        const noteDurationSamples = Math.floor(fs * 0.24);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter++;
          if (this.riffSampleCounter >= noteDurationSamples) {
            this.riffSampleCounter = 0;
            this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
          }
          const f0 = notes[this.riffNoteIndex];
          this.synthPhase += (2.0 * Math.PI * f0) / fs;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          const t = this.riffSampleCounter / noteDurationSamples;
          const env = Math.exp(-3.8 * t) + 0.20 * Math.exp(-28.0 * t);
          const s = Math.sin(this.synthPhase) + 0.55 * Math.sin(2.0 * this.synthPhase) + 0.25 * Math.sin(3.0 * this.synthPhase);
          buffer[i] = 0.70 * env * s;
        }
        break;
      }

      case 'bass_walking': {
        const notes = [73.42, 87.31, 98.00, 103.83, 110.00, 130.81, 123.47, 116.54];
        const noteDurationSamples = Math.floor(fs * 0.42);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter++;
          if (this.riffSampleCounter >= noteDurationSamples) {
            this.riffSampleCounter = 0;
            this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
          }
          const f0 = notes[this.riffNoteIndex];
          this.synthPhase += (2.0 * Math.PI * f0) / fs;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          const t = this.riffSampleCounter / noteDurationSamples;
          const env = Math.exp(-2.2 * t);
          const s = Math.sin(this.synthPhase) + 0.35 * Math.sin(2.0 * this.synthPhase) + 0.12 * Math.sin(3.0 * this.synthPhase);
          buffer[i] = 0.65 * env * s;
        }
        break;
      }

      case 'bass_doom_sub': {
        const notes = [36.71, 36.71, 43.65, 49.00, 51.91, 49.00, 43.65, 36.71];
        const noteDurationSamples = Math.floor(fs * 0.70);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter++;
          if (this.riffSampleCounter >= noteDurationSamples) {
            this.riffSampleCounter = 0;
            this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
          }
          const f0 = notes[this.riffNoteIndex];
          this.synthPhase += (2.0 * Math.PI * f0) / fs;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          const t = this.riffSampleCounter / noteDurationSamples;
          const env = Math.exp(-1.1 * t);
          const s = Math.sin(this.synthPhase) + 0.65 * Math.sin(2.0 * this.synthPhase) + 0.40 * Math.sin(3.0 * this.synthPhase) + 0.20 * Math.sin(4.0 * this.synthPhase);
          buffer[i] = 0.70 * env * s;
        }
        break;
      }

      case 'bass_slap_octave': {
        const notes = [41.20, 82.41, 41.20, 82.41, 55.00, 110.00, 61.74, 123.47];
        const noteDurationSamples = Math.floor(fs * 0.22);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter++;
          if (this.riffSampleCounter >= noteDurationSamples) {
            this.riffSampleCounter = 0;
            this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
          }
          const f0 = notes[this.riffNoteIndex];
          this.synthPhase += (2.0 * Math.PI * f0) / fs;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          const t = this.riffSampleCounter / noteDurationSamples;
          const isPop = (this.riffNoteIndex % 2 === 1);
          if (isPop) {
            const env = Math.exp(-5.5 * t) + 0.35 * Math.exp(-35.0 * t);
            const s = Math.sin(this.synthPhase) + 0.75 * Math.sin(2.0 * this.synthPhase) + 0.45 * Math.sin(3.0 * this.synthPhase);
            buffer[i] = 0.68 * env * s;
          } else {
            const env = Math.exp(-4.2 * t);
            const s = Math.sin(this.synthPhase) + 0.45 * Math.sin(2.0 * this.synthPhase);
            buffer[i] = 0.68 * env * s;
          }
        }
        break;
      }

      // --- Monophonic Guitar Phrases ---
      case 'guitar_blues_lead': {
        const notes = [220.00, 261.63, 293.66, 311.13, 329.63, 392.00, 440.00, 329.63];
        const noteDurationSamples = Math.floor(fs * 0.45);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter++;
          if (this.riffSampleCounter >= noteDurationSamples) {
            this.riffSampleCounter = 0;
            this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
          }
          const t = this.riffSampleCounter / noteDurationSamples;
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
          buffer[i] = 0.65 * env * s;
        }
        break;
      }

      case 'guitar_heavy_riff': {
        const notes = [73.42, 73.42, 87.31, 98.00, 103.83, 98.00, 87.31, 73.42];
        const noteDurationSamples = Math.floor(fs * 0.26);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter++;
          if (this.riffSampleCounter >= noteDurationSamples) {
            this.riffSampleCounter = 0;
            this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
          }
          const f0 = notes[this.riffNoteIndex];
          this.synthPhase += (2.0 * Math.PI * f0) / fs;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          const t = this.riffSampleCounter / noteDurationSamples;
          const env = Math.exp(-3.5 * t) + 0.20 * Math.exp(-20.0 * t);
          const s = Math.sin(this.synthPhase) + 0.60 * Math.sin(2.0 * this.synthPhase) + 0.35 * Math.sin(3.0 * this.synthPhase) + 0.20 * Math.sin(4.0 * this.synthPhase);
          buffer[i] = 0.68 * env * s;
        }
        break;
      }

      case 'guitar_fast_shred': {
        const notes = [164.81, 196.00, 246.94, 329.63, 392.00, 493.88, 659.25, 493.88, 392.00, 329.63, 246.94, 196.00];
        const noteDurationSamples = Math.floor(fs * 0.115);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter++;
          if (this.riffSampleCounter >= noteDurationSamples) {
            this.riffSampleCounter = 0;
            this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
          }
          const f0 = notes[this.riffNoteIndex];
          this.synthPhase += (2.0 * Math.PI * f0) / fs;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          const t = this.riffSampleCounter / noteDurationSamples;
          const env = Math.exp(-5.0 * t) + 0.15 * Math.exp(-30.0 * t);
          const s = Math.sin(this.synthPhase) + 0.45 * Math.sin(2.0 * this.synthPhase) + 0.25 * Math.sin(3.0 * this.synthPhase);
          buffer[i] = 0.65 * env * s;
        }
        break;
      }

      case 'guitar_staccato_funk': {
        const notes = [196.00, 220.00, 246.94, 293.66, 329.63, 293.66, 246.94, 220.00];
        const noteDurationSamples = Math.floor(fs * 0.16);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter++;
          if (this.riffSampleCounter >= noteDurationSamples) {
            this.riffSampleCounter = 0;
            this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
          }
          const f0 = notes[this.riffNoteIndex];
          this.synthPhase += (2.0 * Math.PI * f0) / fs;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          const t = this.riffSampleCounter / noteDurationSamples;
          const env = Math.exp(-6.5 * t) + 0.25 * Math.exp(-35.0 * t);
          const s = Math.sin(this.synthPhase) + 0.60 * Math.sin(2.0 * this.synthPhase) + 0.35 * Math.sin(3.0 * this.synthPhase);
          buffer[i] = 0.65 * env * s;
        }
        break;
      }

      case 'guitar_riff': {
        const notes = [82.41, 82.41, 98.0, 110.0, 116.54, 123.47, 110.0, 98.0];
        const noteDurationSamples = Math.floor(fs * 0.28);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter++;
          if (this.riffSampleCounter >= noteDurationSamples) {
            this.riffSampleCounter = 0;
            this.riffNoteIndex = (this.riffNoteIndex + 1) % notes.length;
          }
          const f0 = notes[this.riffNoteIndex];
          const phaseInc = (2.0 * Math.PI * f0) / fs;
          this.synthPhase += phaseInc;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          const env = Math.exp(-3.5 * (this.riffSampleCounter / noteDurationSamples));
          const s =
            Math.sin(this.synthPhase) +
            0.5 * Math.sin(2.0 * this.synthPhase) +
            0.3 * Math.sin(3.0 * this.synthPhase);
          buffer[i] = 0.65 * env * s;
        }
        break;
      }

      case 'guitar_chords': {
        const chordDuration = Math.floor(fs * 1.5);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter = (this.riffSampleCounter + 1) % chordDuration;
          const env = Math.exp(-1.8 * (this.riffSampleCounter / chordDuration));
          this.synthPhase += (2.0 * Math.PI * 82.41) / fs;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          const s =
            Math.sin(this.synthPhase) +
            0.4 * Math.sin(2 * this.synthPhase) +
            0.3 * Math.sin(this.synthPhase * 1.5);
          buffer[i] = 0.55 * env * s;
        }
        break;
      }

      case 'guitar_solo': {
        const period = Math.floor(fs * 2.0);
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter = (this.riffSampleCounter + 1) % period;
          const bend = 0.5 * (1 + Math.sin((2.0 * Math.PI * this.riffSampleCounter) / period));
          const f0 = 220.0 + bend * 26.94;
          this.synthPhase += (2.0 * Math.PI * f0) / fs;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          buffer[i] = 0.6 * (Math.sin(this.synthPhase) + 0.3 * Math.sin(2 * this.synthPhase));
        }
        break;
      }

      case 'freq_sweep': {
        const sweepDuration = fs * 4.0;
        for (let i = 0; i < len; i++) {
          this.riffSampleCounter = (this.riffSampleCounter + 1) % sweepDuration;
          const t = this.riffSampleCounter / sweepDuration;
          const f0 = 100.0 * Math.pow(8.0, t);
          this.synthPhase += (2.0 * Math.PI * f0) / fs;
          if (this.synthPhase >= 2.0 * Math.PI) this.synthPhase -= 2.0 * Math.PI;
          buffer[i] = 0.6 * Math.sin(this.synthPhase);
        }
        break;
      }

      default:
        buffer.fill(0);
    }
  }

  public resetEngine() {
    this.dsp.reset();
  }
}

export const audioEngine = new AudioEngine();
