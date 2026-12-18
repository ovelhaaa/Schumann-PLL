/**
 * Schumann PLL Analog Harmonizer - Main Application
 * Digitizing the Schumann Electronics PLL Analog Harmonizer (DAFx24)
 * Authors: Isaiah Farrell & Stefan Bilbao (University of Edinburgh)
 */

import React, { useState, useEffect, useCallback } from 'react';
import { audioEngine } from './dsp/AudioEngine';
import { SchumannPllParams, TelemetryFrame, DEFAULT_PLL_PARAMS } from './dsp/types';
import { PRESETS, Preset } from './dsp/presets';
import { PedalChassis } from './components/PedalChassis';
import { OscilloscopeView } from './components/OscilloscopeView';
import { AudioSourceBar } from './components/AudioSourceBar';
import { PresetsBar } from './components/PresetsBar';
import { SchematicInspector } from './components/SchematicInspector';
import { RotateCcw, Volume2, ShieldCheck, Activity, Info } from 'lucide-react';

export default function App() {
  const [params, setParams] = useState<SchumannPllParams>(DEFAULT_PLL_PARAMS);
  const [isAudioRunning, setIsAudioRunning] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'pedal' | 'oscilloscope' | 'schematics' | 'all'>('all');
  const [activePresetId, setActivePresetId] = useState<string>('dafx13');
  const [telemetry, setTelemetry] = useState<TelemetryFrame>({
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
    lockState: 'no_signal',
  });

  // Sync telemetry updates and audio running state
  useEffect(() => {
    audioEngine.setTelemetryCallback((t) => {
      setTelemetry({ ...t });
    });
    const unsub = audioEngine.onStateChange((running) => {
      setIsAudioRunning(running);
    });
    return unsub;
  }, []);

  const handleChangeParam = useCallback((key: keyof SchumannPllParams, val: any) => {
    setParams((prev) => {
      const updated = { ...prev, [key]: val };
      audioEngine.setParams(updated);
      audioEngine.ensureRunningIfActive();
      return updated;
    });
    setActivePresetId(''); // custom setting
  }, []);

  const handleSelectPreset = useCallback((preset: Preset) => {
    setActivePresetId(preset.id);
    setParams((prev) => {
      const updated = { ...prev, ...preset.params } as SchumannPllParams;
      audioEngine.setParams(updated);
      audioEngine.ensureRunningIfActive();
      return updated;
    });
  }, []);

  const handleReset = useCallback(() => {
    setParams(DEFAULT_PLL_PARAMS);
    audioEngine.setParams(DEFAULT_PLL_PARAMS);
    audioEngine.resetEngine();
    setActivePresetId('dafx13');
  }, []);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-['Plus_Jakarta_Sans',sans-serif]">
      {/* ========================================================================= */}
      {/* 1. TOP BAR CONTRACT: Exactly 3 Zones (Brand, Nav links, Primary Actions) */}
      {/* ========================================================================= */}
      <header className="flex items-center justify-between px-6 py-3.5 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur sticky top-0 z-50">
        {/* Zone 1: Wordmark */}
        <div className="flex items-center gap-3">
          <span className="text-base font-black tracking-wider uppercase font-['Chakra_Petch'] text-zinc-100">
            SCHUMANN <span className="text-amber-500">PLL</span>
          </span>
          <span className="hidden sm:inline text-xs font-mono text-zinc-500 border-l border-zinc-800 pl-3">
            DAFx24 Virtual Analog Model
          </span>
        </div>

        {/* Zone 2: Navigation views */}
        <nav className="hidden md:flex items-center gap-1 bg-zinc-900/90 p-1 rounded-lg border border-zinc-800 text-xs font-mono">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`px-3 py-1 rounded font-medium transition-colors cursor-pointer ${
              activeTab === 'all'
                ? 'bg-zinc-800 text-amber-400 font-bold shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Studio Console
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pedal')}
            className={`px-3 py-1 rounded font-medium transition-colors cursor-pointer ${
              activeTab === 'pedal'
                ? 'bg-zinc-800 text-amber-400 font-bold shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Pedal Interface
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('oscilloscope')}
            className={`px-3 py-1 rounded font-medium transition-colors cursor-pointer ${
              activeTab === 'oscilloscope'
                ? 'bg-zinc-800 text-amber-400 font-bold shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Oscilloscope &amp; FFT
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('schematics')}
            className={`px-3 py-1 rounded font-medium transition-colors cursor-pointer ${
              activeTab === 'schematics'
                ? 'bg-zinc-800 text-amber-400 font-bold shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Circuit &amp; Math
          </button>
        </nav>

        {/* Zone 3: Primary Actions */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-medium rounded-lg text-zinc-400 hover:text-zinc-200 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors cursor-pointer"
            title="Reset parameters to DAFx24 defaults"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const running = await audioEngine.togglePlayback();
              setIsAudioRunning(running);
            }}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-mono font-bold transition-all cursor-pointer ${
              isAudioRunning
                ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                : 'bg-amber-500 hover:bg-amber-400 border-amber-400 text-zinc-950 shadow-md animate-pulse'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isAudioRunning ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-zinc-950'
              }`}
            />
            <span>
              {isAudioRunning
                ? `${48 * params.oversampling} kHz (${params.oversampling}x HD)`
                : 'CLICK TO START AUDIO'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Workspace Layout */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
        {/* Audio Source Bar */}
        <AudioSourceBar
          isRunning={isAudioRunning}
          onAudioStateChange={(running) => setIsAudioRunning(running)}
        />

        {/* Presets & Benchmark Bar */}
        <PresetsBar
          currentPresetId={activePresetId}
          onSelectPreset={handleSelectPreset}
        />

        {/* Dynamic Views */}
        {(activeTab === 'all' || activeTab === 'pedal') && (
          <div className="w-full">
            <PedalChassis
              params={params}
              onChangeParam={handleChangeParam}
              isPhaseLocked={telemetry.isPhaseLocked}
            />
          </div>
        )}

        {(activeTab === 'all' || activeTab === 'oscilloscope') && (
          <div className="w-full">
            <OscilloscopeView telemetry={telemetry} params={params} />
          </div>
        )}

        {(activeTab === 'all' || activeTab === 'schematics') && (
          <div className="w-full">
            <SchematicInspector params={params} />
          </div>
        )}
      </main>

      {/* Academic Citation Footer */}
      <footer className="border-t border-zinc-800/80 bg-zinc-950 py-6 px-6 text-zinc-500 font-mono text-xs">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-center sm:text-left space-y-1">
            <div className="text-zinc-300 font-bold">
              Digitizing the Schumann Electronics PLL Analog Harmonizer
            </div>
            <div>
              Isaiah Farrell &amp; Stefan Bilbao · Acoustics and Audio Group, University of Edinburgh · DAFx24
            </div>
          </div>

          <div className="text-center sm:text-right text-[11px] text-zinc-500">
            <span>Model: Linear State-Space (Trapezoidal) + CMOS 4046/4017/40106 Logic</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
