import React from 'react';
import { SchumannPllParams } from '../dsp/types';
import { Knob } from './Knob';
import { RotarySwitch } from './RotarySwitch';
import { ToggleSwitch } from './ToggleSwitch';
import { StompSwitch } from './StompSwitch';
import { Sparkles, Layers } from 'lucide-react';

interface PedalChassisProps {
  params: SchumannPllParams;
  onChangeParam: (key: keyof SchumannPllParams, value: any) => void;
  isPhaseLocked?: boolean;
}

export const PedalChassis: React.FC<PedalChassisProps> = ({
  params,
  onChangeParam,
  isPhaseLocked = false,
}) => {
  return (
    <div
      className="relative rounded-2xl p-6 select-none shadow-2xl border border-zinc-700/80"
      style={{
        background: 'linear-gradient(145deg, #18181b 0%, #09090b 100%)',
        boxShadow:
          '0 25px 50px -12px rgba(0, 0, 0, 0.9), inset 0 1px 0 rgba(255, 255, 255, 0.1), inset 0 -2px 0 rgba(0, 0, 0, 0.8)',
      }}
    >
      {/* Decorative corner mounting hex screws */}
      <div className="absolute top-3 left-3 w-3 h-3 rounded-full bg-zinc-600 border border-zinc-400 flex items-center justify-center shadow-inner">
        <div className="w-1.5 h-0.5 bg-zinc-800 rotate-45" />
      </div>
      <div className="absolute top-3 right-3 w-3 h-3 rounded-full bg-zinc-600 border border-zinc-400 flex items-center justify-center shadow-inner">
        <div className="w-1.5 h-0.5 bg-zinc-800 -rotate-45" />
      </div>
      <div className="absolute bottom-3 left-3 w-3 h-3 rounded-full bg-zinc-600 border border-zinc-400 flex items-center justify-center shadow-inner">
        <div className="w-1.5 h-0.5 bg-zinc-800 -rotate-30" />
      </div>
      <div className="absolute bottom-3 right-3 w-3 h-3 rounded-full bg-zinc-600 border border-zinc-400 flex items-center justify-center shadow-inner">
        <div className="w-1.5 h-0.5 bg-zinc-800 rotate-30" />
      </div>

      {/* Header plate */}
      <div className="text-center pb-5 mb-5 border-b border-zinc-800/80">
        <div className="flex items-center justify-between px-2">
          <span className="text-[10px] font-mono tracking-widest text-zinc-500 uppercase">
            SCHUMANN ELECTRONICS
          </span>
          <div className="flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full transition-all duration-200 ${
                isPhaseLocked
                  ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                  : 'bg-zinc-700'
              }`}
            />
            <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-400">
              {isPhaseLocked ? 'PLL LOCKED' : 'HUNTING'}
            </span>
          </div>
          <span className="text-[10px] font-mono tracking-widest text-zinc-500 uppercase">
            ANALOG HARMONIZER
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-zinc-100 font-['Chakra_Petch'] mt-1">
          PLL <span className="text-amber-500">PHASE-LOCKED LOOP</span>
        </h1>
        <p className="text-[11px] text-zinc-400 font-mono mt-0.5">
          Fractional Frequency Synthesizer & CMOS 1-Bit Fuzz (DAFx24 Virtual Analog Model)
        </p>

        {/* Anti-Aliasing Oversampling Control Selector */}
        <div className="mt-3.5 inline-flex items-center gap-2 p-1 rounded-xl bg-zinc-950/80 border border-zinc-800 shadow-inner">
          <div className="flex items-center gap-1.5 px-2 text-[10px] font-mono text-zinc-400 font-semibold uppercase tracking-wider">
            <Layers className="w-3 h-3 text-amber-400" />
            <span>Anti-Aliasing:</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChangeParam('oversampling', 1)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer ${
                params.oversampling === 1
                  ? 'bg-zinc-800 text-zinc-200 border border-zinc-700 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'
              }`}
              title="Standard 1x rate (48 kHz) - RAW CMOS harmonics"
            >
              1x (Off)
            </button>
            <button
              type="button"
              onClick={() => onChangeParam('oversampling', 8)}
              className={`flex items-center gap-1 px-3 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer ${
                params.oversampling === 8
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/60 shadow-[0_0_10px_rgba(245,158,11,0.2)]'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
              }`}
              title="8x Oversampling (384 kHz) with 4th-order Butterworth anti-aliasing decimation"
            >
              <Sparkles className="w-2.5 h-2.5 text-amber-400" />
              <span>8x Hi-Fi (Recomendado)</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeParam('oversampling', 16)}
              className={`flex items-center gap-1 px-3 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer ${
                params.oversampling === 16
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/60 shadow-[0_0_10px_rgba(16,185,129,0.2)]'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
              }`}
              title="16x Ultra Oversampling (768 kHz) - Purest analog CMOS curve, virtually zero aliasing"
            >
              <Sparkles className="w-2.5 h-2.5 text-emerald-400" />
              <span>16x Ultra HD</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Grid of 4 Pedal Sections matching Figure 1 & Figure 3 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* ======================================================== */}
        {/* SECTION 1: INPUT PROCESSING (Blue/Pink outlined in Fig. 3) */}
        {/* ======================================================== */}
        <div className="p-4 rounded-xl bg-zinc-900/60 border border-blue-500/30 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3 border-b border-blue-500/20 pb-1.5">
            <span className="text-[11px] font-bold font-mono text-blue-400 tracking-wider">
              1: INPUT PROCESSING
            </span>
            <span className="text-[9px] font-mono text-zinc-500">
              STATE-SPACE & SCHMITT
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 items-center justify-center my-auto">
            <Knob
              label="PRE AMP"
              sublabel="A10kΩ · Filtering & Boost"
              value={params.preamp}
              color="#60a5fa"
              onChange={(v) => onChangeParam('preamp', v)}
            />
            <Knob
              label="TRIGGER"
              sublabel="B10kΩ · DC Offset & Duty"
              value={params.trigger}
              color="#60a5fa"
              onChange={(v) => onChangeParam('trigger', v)}
            />
          </div>

          <div className="mt-3 text-[9px] text-zinc-500 font-mono border-t border-zinc-800/80 pt-1.5 flex justify-between">
            <span>Stage 1 (4 states) + Stage 2 (3 states)</span>
            <span>Ao = 10⁴ · Vp=6.5V Vn=4.5V</span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* SECTION 2: INPUT TRACKING (Red outlined in Fig. 3) */}
        {/* ======================================================== */}
        <div className="p-4 rounded-xl bg-zinc-900/60 border border-emerald-500/30 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3 border-b border-emerald-500/20 pb-1.5">
            <span className="text-[11px] font-bold font-mono text-emerald-400 tracking-wider">
              2: INPUT TRACKING (PLL)
            </span>
            <span className="text-[9px] font-mono text-zinc-500">
              CD4046B & LOOP FILTER
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 items-center justify-center my-auto">
            <Knob
              label="RESPONSE"
              sublabel="B2MΩ pot"
              value={params.response}
              color="#34d399"
              size="sm"
              onChange={(v) => onChangeParam('response', v)}
            />
            <Knob
              label="LOOP TRACK"
              sublabel="A500kΩ pot"
              value={params.loopTrack}
              color="#34d399"
              size="sm"
              onChange={(v) => onChangeParam('loopTrack', v)}
            />
            <Knob
              label="LAG TIME"
              sublabel="B10kΩ pot"
              value={params.lagTime}
              color="#34d399"
              size="sm"
              onChange={(v) => onChangeParam('lagTime', v)}
            />
            <ToggleSwitch
              label="LOOP SPEED"
              sublabel="Capacitance"
              options={[
                { value: 1, label: '1 (Fast)' },
                { value: 2, label: '2 (Med)' },
                { value: 3, label: '3 (Slow)' },
              ]}
              value={params.loopSpeed}
              onChange={(v) => onChangeParam('loopSpeed', v)}
            />
          </div>

          <div className="mt-3 text-[9px] text-zinc-500 font-mono border-t border-zinc-800/80 pt-1.5 flex justify-between">
            <span>C₁ = 470nF / 2.67µF / 33.47µF</span>
            <span>PC II Phase-Frequency Detector</span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* SECTION 3: FREQUENCY SELECTION (Yellow outlined in Fig. 3) */}
        {/* ======================================================== */}
        <div className="p-4 rounded-xl bg-zinc-900/60 border border-amber-500/30 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3 border-b border-amber-500/20 pb-1.5">
            <span className="text-[11px] font-bold font-mono text-amber-400 tracking-wider">
              3: FREQUENCY SELECTION
            </span>
            <span className="text-[9px] font-mono text-zinc-500">
              CD4017 DECADE COUNTERS
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 items-center justify-center my-auto">
            {/* Multiplier group */}
            <div className="flex flex-col items-center p-2 rounded-lg bg-zinc-950/40 border border-zinc-800">
              <RotarySwitch
                label="MULTIPLIER"
                sublabel="Harmonic (Feedback N)"
                options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]}
                prefix="×"
                value={params.multiplier}
                onChange={(v) => onChangeParam('multiplier', v)}
              />
              <div className="mt-3">
                <ToggleSwitch
                  label="MULT PHASE"
                  options={[
                    { value: 1, label: '[+] Norm' },
                    { value: -1, label: '[-] Invert' },
                  ]}
                  value={params.multiplierPhase}
                  onChange={(v) => onChangeParam('multiplierPhase', v)}
                />
              </div>
            </div>

            {/* Divider group */}
            <div className="flex flex-col items-center p-2 rounded-lg bg-zinc-950/40 border border-zinc-800">
              <RotarySwitch
                label="DIVIDER"
                sublabel="Sub-harmonic (Div M)"
                options={[2, 3, 4, 5, 6, 7, 8, 9, 10]}
                prefix="/"
                value={params.divider}
                onChange={(v) => onChangeParam('divider', v)}
              />
              <div className="mt-3">
                <ToggleSwitch
                  label="DIV PHASE"
                  options={[
                    { value: 1, label: '[+] Norm' },
                    { value: -1, label: '[-] Invert' },
                  ]}
                  value={params.dividerPhase}
                  onChange={(v) => onChangeParam('dividerPhase', v)}
                />
              </div>
            </div>
          </div>

          <div className="mt-3 text-[9px] text-zinc-500 font-mono border-t border-zinc-800/80 pt-1.5 flex justify-between">
            <span>Feedback Pulse: 2 samples</span>
            <span>No Unison on Divider (2..10)</span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* SECTION 4: OUTPUT PROCESSING (Green outlined in Fig. 3) */}
        {/* ======================================================== */}
        <div className="p-4 rounded-xl bg-zinc-900/60 border border-purple-500/30 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3 border-b border-purple-500/20 pb-1.5">
            <span className="text-[11px] font-bold font-mono text-purple-400 tracking-wider">
              4: OUTPUT PROCESSING
            </span>
            <span className="text-[9px] font-mono text-zinc-500">
              SUMMING & LM660 FILTER
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 items-center justify-center my-auto">
            <Knob
              label="SQUARE"
              sublabel="Fundamental"
              value={params.squareWaveLevel}
              color="#c084fc"
              size="sm"
              onChange={(v) => onChangeParam('squareWaveLevel', v)}
            />
            <Knob
              label="MULTIPLIER"
              sublabel="Harmonic"
              value={params.multiplierLevel}
              color="#c084fc"
              size="sm"
              onChange={(v) => onChangeParam('multiplierLevel', v)}
            />
            <Knob
              label="DIVIDER"
              sublabel="Sub-Harmonic"
              value={params.dividerLevel}
              color="#c084fc"
              size="sm"
              onChange={(v) => onChangeParam('dividerLevel', v)}
            />
          </div>

          <div className="grid grid-cols-2 gap-4 mt-3 pt-3 border-t border-zinc-800/80 items-center">
            <Knob
              label="WAVE SHAPE"
              sublabel="B250kΩ · Low-Pass"
              value={params.waveShape}
              color="#f43f5e"
              size="md"
              onChange={(v) => onChangeParam('waveShape', v)}
            />
            <Knob
              label="MASTER"
              sublabel="A100kΩ · Output"
              value={params.master}
              color="#f59e0b"
              size="md"
              onChange={(v) => onChangeParam('master', v)}
            />
          </div>

          <div className="mt-3 text-[9px] text-zinc-500 font-mono border-t border-zinc-800/80 pt-1.5 flex justify-between">
            <span>Single Supply LM660 CMOS Op-Amp</span>
            <span>R=10kΩ, C=10nF Filter</span>
          </div>
        </div>
      </div>

      {/* Bottom Footswitch Console */}
      <div className="mt-6 pt-5 border-t border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="text-zinc-500 font-mono text-xs max-w-sm text-center sm:text-left">
          <span className="text-zinc-300 font-bold">100% True Bypass</span>: Relay switching routes original instrument signal directly when disengaged.
        </div>

        <StompSwitch
          active={params.active}
          onToggle={() => onChangeParam('active', !params.active)}
        />

        <div className="text-right text-[10px] font-mono text-zinc-500 hidden sm:block">
          <div>Supply Rails: ±11.85 VDC</div>
          <div>Reference: DAFx24 Farrell & Bilbao</div>
        </div>
      </div>
    </div>
  );
};
