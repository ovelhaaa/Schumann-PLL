import React, { useRef, useEffect, useState } from 'react';
import { audioEngine } from '../dsp/AudioEngine';
import { TelemetryFrame, SchumannPllParams } from '../dsp/types';

interface OscilloscopeViewProps {
  telemetry: TelemetryFrame;
  params: SchumannPllParams;
}

export const OscilloscopeView: React.FC<OscilloscopeViewProps> = ({
  telemetry,
  params,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);

  const [viewMode, setViewMode] = useState<'wave' | 'spectrum' | 'pll_lock'>('wave');
  const [timeScale, setTimeScale] = useState<number>(1);

  // Animation frame loop for rendering canvas
  useEffect(() => {
    let animId: number;

    const render = () => {
      // 1. Render Oscilloscope / Waveform
      if (canvasRef.current && (viewMode === 'wave' || viewMode === 'pll_lock')) {
        const cvs = canvasRef.current;
        const ctx = cvs.getContext('2d');
        if (ctx) {
          const w = cvs.width;
          const h = cvs.height;

          // Clear
          ctx.fillStyle = '#09090b';
          ctx.fillRect(0, 0, w, h);

          // Grid lines
          ctx.strokeStyle = '#27272a';
          ctx.lineWidth = 1;

          // Horizontal grid
          for (let y = 0; y < h; y += h / 6) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }
          // Vertical grid
          for (let x = 0; x < w; x += w / 8) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          }

          // Center line
          ctx.strokeStyle = '#3f3f46';
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();
          ctx.setLineDash([]);

          const inBuf = audioEngine.inputWaveBuffer;
          const outBuf = audioEngine.outputWaveBuffer;
          const vcoBuf = audioEngine.vcoWaveBuffer;
          const pfdBuf = audioEngine.pfdWaveBuffer;

          // Fetch actual live audio from Web Audio analysers
          audioEngine.getLiveWaveformData(inBuf, outBuf);

          const bufLen = inBuf.length;

          if (viewMode === 'wave') {
            // Trace 1: Input Signal (Cyan)
            ctx.strokeStyle = '#06b6d4';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (let i = 0; i < w; i++) {
              const bufIdx = Math.floor((i / w) * (bufLen / timeScale)) % bufLen;
              const val = inBuf[bufIdx] || 0;
              const y = h / 2 - val * (h * 0.35);
              if (i === 0) ctx.moveTo(i, y);
              else ctx.lineTo(i, y);
            }
            ctx.stroke();

            // Trace 2: Output Saturated / Harmonized Signal (Amber)
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < w; i++) {
              const bufIdx = Math.floor((i / w) * (bufLen / timeScale)) % bufLen;
              const val = outBuf[bufIdx] || 0;
              const y = h / 2 - val * (h * 0.35);
              if (i === 0) ctx.moveTo(i, y);
              else ctx.lineTo(i, y);
            }
            ctx.stroke();
          } else if (viewMode === 'pll_lock') {
            // PLL Tracking Scope: VCO out vs VCO Control Voltage
            // Trace 1: VCO Digital Output Square Wave (Purple)
            ctx.strokeStyle = '#c084fc';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (let i = 0; i < w; i++) {
              const bufIdx = Math.floor((i / w) * (bufLen / timeScale)) % bufLen;
              const val = vcoBuf[bufIdx] || 0;
              const y = h * 0.35 - val * (h * 0.2);
              if (i === 0) ctx.moveTo(i, y);
              else ctx.lineTo(i, y);
            }
            ctx.stroke();

            // Trace 2: Loop Filter Output VCO Control Voltage (Emerald)
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < w; i++) {
              const bufIdx = Math.floor((i / w) * (bufLen / timeScale)) % bufLen;
              const val = pfdBuf[bufIdx] || 0;
              const y = h * 0.75 - val * (h * 0.2);
              if (i === 0) ctx.moveTo(i, y);
              else ctx.lineTo(i, y);
            }
            ctx.stroke();
          }
        }
      }

      // 2. Render FFT Spectrum Analyzer
      if (spectrumCanvasRef.current && viewMode === 'spectrum') {
        const cvs = spectrumCanvasRef.current;
        const ctx = cvs.getContext('2d');
        const analyser = audioEngine.outputAnalyser;

        if (ctx && analyser) {
          const w = cvs.width;
          const h = cvs.height;
          const freqData = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(freqData);

          // Clear
          ctx.fillStyle = '#09090b';
          ctx.fillRect(0, 0, w, h);

          // Grid lines (dB)
          ctx.strokeStyle = '#27272a';
          ctx.lineWidth = 1;
          for (let y = 0; y < h; y += h / 5) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }

          // Spectrum Bars / Curve
          ctx.fillStyle = 'rgba(245, 158, 11, 0.15)';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.5;

          ctx.beginPath();
          ctx.moveTo(0, h);

          const binCount = Math.min(freqData.length, 512);
          for (let i = 0; i < binCount; i++) {
            const x = (i / binCount) * w;
            const mag = freqData[i] / 255.0;
            const y = h - mag * (h * 0.9);
            ctx.lineTo(x, y);
          }
          ctx.lineTo(w, h);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // DAFx Fig. 13 frequency reference markers
          // Peak marker for expected Multiplied frequency
          const sampleRate = 48000;
          const nyquist = sampleRate / 2;
          const vcoFreq = telemetry.vcoFrequencyHz;
          if (vcoFreq > 20 && vcoFreq < nyquist) {
            const x = (vcoFreq / (nyquist * (binCount / analyser.frequencyBinCount))) * w;
            if (x >= 0 && x <= w) {
              ctx.strokeStyle = '#38bdf8';
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              ctx.moveTo(x, 0);
              ctx.lineTo(x, h);
              ctx.stroke();
              ctx.setLineDash([]);

              ctx.fillStyle = '#38bdf8';
              ctx.font = '10px monospace';
              ctx.fillText(`Target Mult: ${Math.round(vcoFreq)}Hz`, Math.min(w - 110, Math.max(10, x + 4)), 20);
            }
          }
        }
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [viewMode, timeScale, telemetry]);

  return (
    <div className="p-4 rounded-xl bg-zinc-900/90 border border-zinc-800 shadow-xl flex flex-col gap-3">
      {/* Scope Navigation Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-zinc-300">
            PRECISION TELEMETRY & OSCILLOSCOPE
          </span>
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800">
            <span
              className={`w-2 h-2 rounded-full ${
                telemetry.isPhaseLocked ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-amber-400 animate-pulse'
              }`}
            />
            <span className="text-[10px] font-mono font-bold text-zinc-300 uppercase">
              {telemetry.isPhaseLocked ? 'PLL LOCKED' : 'HUNTING PHASE'}
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-[10px] font-mono text-zinc-400">
            <span className="text-zinc-500">ENGINE:</span>
            <span className={params.oversampling > 1 ? 'text-amber-400 font-bold' : 'text-zinc-400'}>
              {params.oversampling}x ({48 * params.oversampling} kHz)
            </span>
          </div>
        </div>

        {/* View mode buttons */}
        <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
          <button
            type="button"
            onClick={() => setViewMode('wave')}
            className={`px-3 py-1 text-xs font-mono font-bold rounded transition-colors ${
              viewMode === 'wave'
                ? 'bg-zinc-800 text-amber-400 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Dual Waveform
          </button>
          <button
            type="button"
            onClick={() => setViewMode('spectrum')}
            className={`px-3 py-1 text-xs font-mono font-bold rounded transition-colors ${
              viewMode === 'spectrum'
                ? 'bg-zinc-800 text-amber-400 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            FFT Spectrum (Fig. 13)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('pll_lock')}
            className={`px-3 py-1 text-xs font-mono font-bold rounded transition-colors ${
              viewMode === 'pll_lock'
                ? 'bg-zinc-800 text-amber-400 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            PFD Tracking (Fig. 14)
          </button>
        </div>
      </div>

      {/* Main Visual Display Canvas */}
      <div className="relative w-full h-56 bg-zinc-950 rounded-lg overflow-hidden border border-zinc-800">
        {viewMode !== 'spectrum' ? (
          <canvas
            ref={canvasRef}
            width={800}
            height={224}
            className="w-full h-full block"
          />
        ) : (
          <canvas
            ref={spectrumCanvasRef}
            width={800}
            height={224}
            className="w-full h-full block"
          />
        )}

        {/* Oscilloscope Legend Overlay */}
        <div className="absolute top-2 left-2 flex items-center gap-3 bg-zinc-950/80 backdrop-blur px-2.5 py-1 rounded border border-zinc-800/80 text-[10px] font-mono">
          {viewMode === 'wave' && (
            <>
              <div className="flex items-center gap-1.5 text-cyan-400 font-semibold">
                <span className="w-2.5 h-0.5 bg-cyan-400 inline-block" />
                <span>Input Signal</span>
              </div>
              <div className="flex items-center gap-1.5 text-amber-400 font-semibold">
                <span className="w-2.5 h-0.5 bg-amber-400 inline-block" />
                <span>PLL Output (Fuzz + Mult + Div)</span>
              </div>
            </>
          )}

          {viewMode === 'spectrum' && (
            <>
              <div className="flex items-center gap-1.5 text-amber-400 font-semibold">
                <span className="w-2.5 h-0.5 bg-amber-400 inline-block" />
                <span>Harmonic Peaks (dB)</span>
              </div>
              <div className="flex items-center gap-1.5 text-sky-400 font-semibold">
                <span className="w-2.5 h-0.5 border-t border-dashed border-sky-400 inline-block" />
                <span>Target Dotted Line (Fig. 13)</span>
              </div>
            </>
          )}

          {viewMode === 'pll_lock' && (
            <>
              <div className="flex items-center gap-1.5 text-purple-400 font-semibold">
                <span className="w-2.5 h-0.5 bg-purple-400 inline-block" />
                <span>VCO Output Clock</span>
              </div>
              <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <span className="w-2.5 h-0.5 bg-emerald-400 inline-block" />
                <span>VCOin Control Voltage</span>
              </div>
            </>
          )}
        </div>

        {/* Time scale zoom selector */}
        {viewMode !== 'spectrum' && (
          <div className="absolute bottom-2 right-2 flex items-center gap-1 bg-zinc-950/80 backdrop-blur px-2 py-0.5 rounded border border-zinc-800/80 text-[9px] font-mono">
            <span className="text-zinc-500">ZOOM:</span>
            {[1, 2, 4].map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setTimeScale(z)}
                className={`px-1 rounded ${
                  timeScale === z ? 'bg-zinc-800 text-amber-400 font-bold' : 'text-zinc-400'
                }`}
              >
                {z}x
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Numerical Telemetry Metrics Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
        <div className="p-2 rounded bg-zinc-950 border border-zinc-800/80">
          <div className="text-[10px] text-zinc-500 uppercase tracking-wider">
            VCO FREQ (fosc)
          </div>
          <div className="text-base font-bold text-amber-400 tabular-nums">
            {Math.round(telemetry.vcoFrequencyHz)}{' '}
            <span className="text-[10px] font-normal text-zinc-500">Hz</span>
          </div>
        </div>

        <div className="p-2 rounded bg-zinc-950 border border-zinc-800/80">
          <div className="text-[10px] text-zinc-500 uppercase tracking-wider">
            VCO CONTROL (VCOin)
          </div>
          <div className="text-base font-bold text-emerald-400 tabular-nums">
            {telemetry.vcoInVoltage.toFixed(3)}{' '}
            <span className="text-[10px] font-normal text-zinc-500">/ 11.85V</span>
          </div>
        </div>

        <div className="p-2 rounded bg-zinc-950 border border-zinc-800/80">
          <div className="text-[10px] text-zinc-500 uppercase tracking-wider">
            PFD CHARGE PUMP
          </div>
          <div className="text-base font-bold text-sky-400 tabular-nums">
            {telemetry.pfdHiZ ? (
              <span className="text-zinc-400">Hi-Z (Floating)</span>
            ) : telemetry.pfdVcontrol > 5 ? (
              <span className="text-emerald-400">UP (+11.85V)</span>
            ) : (
              <span className="text-rose-400">DOWN (0.00V)</span>
            )}
          </div>
        </div>

        <div className="p-2 rounded bg-zinc-950 border border-zinc-800/80">
          <div className="text-[10px] text-zinc-500 uppercase tracking-wider">
            RATIO (MULT / DIV)
          </div>
          <div className="text-base font-bold text-purple-400 tabular-nums">
            ×{params.multiplier} · /{params.divider}
          </div>
        </div>
      </div>
    </div>
  );
};
