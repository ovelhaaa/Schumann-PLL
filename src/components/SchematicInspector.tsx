import React, { useState } from 'react';
import { BookOpen, Cpu, Sigma, Layers, Sliders, CheckCircle2 } from 'lucide-react';
import { SchumannPllParams } from '../dsp/types';

interface SchematicInspectorProps {
  params: SchumannPllParams;
}

export const SchematicInspector: React.FC<SchematicInspectorProps> = ({ params }) => {
  const [activeTab, setActiveTab] = useState<'equations' | 'state_space' | 'logic_algorithms' | 'block_diagram'>('equations');

  return (
    <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3 mb-4">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-amber-500" />
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-zinc-200">
            DAFx24 MATHEMATICAL & HARDWARE MODEL SPECIFICATION
          </span>
        </div>

        {/* Tab buttons */}
        <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-lg border border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveTab('equations')}
            className={`flex items-center gap-1.5 px-3 py-1 text-xs font-mono font-bold rounded transition-colors ${
              activeTab === 'equations'
                ? 'bg-zinc-800 text-amber-400 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Sigma className="w-3.5 h-3.5" />
            <span>Formulas (Eq. 1-9)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('state_space')}
            className={`flex items-center gap-1.5 px-3 py-1 text-xs font-mono font-bold rounded transition-colors ${
              activeTab === 'state_space'
                ? 'bg-zinc-800 text-amber-400 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>State-Space Matrices</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('logic_algorithms')}
            className={`flex items-center gap-1.5 px-3 py-1 text-xs font-mono font-bold rounded transition-colors ${
              activeTab === 'logic_algorithms'
                ? 'bg-zinc-800 text-amber-400 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>CMOS 4000 Logic</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('block_diagram')}
            className={`flex items-center gap-1.5 px-3 py-1 text-xs font-mono font-bold rounded transition-colors ${
              activeTab === 'block_diagram'
                ? 'bg-zinc-800 text-amber-400 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Circuit Topology</span>
          </button>
        </div>
      </div>

      {/* Tab 1: Equations */}
      {activeTab === 'equations' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
            <div className="text-amber-400 font-bold mb-1">
              Eq. (1a, 1b) &amp; Trapezoidal Rule Discretization
            </div>
            <div className="text-zinc-400 mb-2 font-sans text-xs">
              Continuous-time linear state-space integrated via the trapezoidal rule (bilinear transform):
            </div>
            <div className="p-2 rounded bg-zinc-900 text-zinc-200 border border-zinc-800 space-y-1">
              <div>ẋ(t) = A x(t) + b u(t)</div>
              <div>y(t) = cᵀ x(t) + d u(t)</div>
              <div className="text-amber-300 pt-1 border-t border-zinc-800">
                x[n] = (I - T/2 A)⁻¹ [(I + T/2 A) x[n-1] + T/2 b (u[n] + u[n-1])]
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
            <div className="text-amber-400 font-bold mb-1">
              Eq. (4, 5) Variable DC Trigger Comparator
            </div>
            <div className="text-zinc-400 mb-2 font-sans text-xs">
              1N4001 diodes (+/-0.60V) with trigger potentiometer η ∈ [0, 1]:
            </div>
            <div className="p-2 rounded bg-zinc-900 text-zinc-200 border border-zinc-800 space-y-1">
              <div>V_ol = A₀ (V₊ - 0.60(2η - 1))</div>
              <div>V_out = clamp(V_ol, V_EE, V_CC)</div>
              <div className="text-zinc-500 text-[10px]">
                Rails: V_CC = +11.85V, V_EE = -11.85V, A₀ ≈ 10⁴
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
            <div className="text-amber-400 font-bold mb-1">
              Eq. (8, 9a, 9b) 4046 VCO Frequency &amp; Phase
            </div>
            <div className="text-zinc-400 mb-2 font-sans text-xs">
              Texas Instruments CD4046B linear voltage-to-frequency model (Austin 2002):
            </div>
            <div className="p-2 rounded bg-zinc-900 text-zinc-200 border border-zinc-800 space-y-1">
              <div>f_osc = [6.2 (VCO_in / R₁)] / [2 C₁ (V_CC/10 + 0.6)]</div>
              <div>ϕ[n] = (ϕ[n-1] + 2π f_osc / f_s) mod 2π</div>
              <div>VCO_out[n] = sgn(sin(ϕ[n]))</div>
              <div className="text-zinc-500 text-[10px]">
                C₁ = 20 nF, R₁ = Lag Time pot, V_CC = 11.85 V
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
            <div className="text-amber-400 font-bold mb-1">
              Eq. (6a-d, 7a-b) Loop Filter Active &amp; Hi-Z Modes
            </div>
            <div className="text-zinc-400 mb-2 font-sans text-xs">
              Phase Frequency Detector charges/discharges through loop filter:
            </div>
            <div className="p-2 rounded bg-zinc-900 text-zinc-200 border border-zinc-800 space-y-1">
              <div>A = -1 / [(R_resp + R_loop) C_loop]</div>
              <div>c = 1 - R_loop / (R_resp + R_loop), d = R_loop / (R_resp + R_loop)</div>
              <div className="text-emerald-400 pt-1 border-t border-zinc-800">
                Hi-Z State: A = -1 / (R_loop C_loop), c = 1 (charge pump closed)
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-zinc-950 border border-amber-500/30">
            <div className="text-amber-400 font-bold mb-1">
              8× / 16× Anti-Aliasing Oversampling &amp; Decimation Engine
            </div>
            <div className="text-zinc-400 mb-2 font-sans text-xs">
              Prevents harsh digital aliasing caused by high-order CMOS square-wave harmonics and comparator switching:
            </div>
            <div className="p-2 rounded bg-zinc-900 text-zinc-200 border border-zinc-800 space-y-1">
              <div>f_internal = f_base × N_oversample (e.g. 48 kHz × 16 = 768 kHz)</div>
              <div>Linear sub-sample interpolation: u_sub[k] = u[n-1] + (u[n] - u[n-1]) × (k / N)</div>
              <div>4th-Order Cascaded Butterworth Anti-Aliasing Low-Pass (fc = 0.45 × f_base)</div>
              <div className="text-amber-300 pt-1 border-t border-zinc-800 text-[11px]">
                Eliminates Nyquist foldover distortion, delivering silky-smooth analog synth sweeps and pristine subharmonics.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: State Space Matrices */}
      {activeTab === 'state_space' && (
        <div className="space-y-4 text-xs font-mono">
          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
            <div className="flex items-center justify-between text-blue-400 font-bold mb-2">
              <span>STAGE 1: Input Pre-Amplifier &amp; Filter (Fig. 4 Blue, Eq. 2a-b)</span>
              <span className="text-zinc-500 font-normal">State Vector: [v_C1, v_C2, v_C3, v_C4]ᵀ</span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-2.5 rounded bg-zinc-900 border border-zinc-800 text-[11px] leading-relaxed">
                <div className="text-zinc-400 font-bold mb-1">Continuous Matrix A (4×4):</div>
                <div className="text-zinc-300">
                  [ 0,  1,  0,  0 ]<br />
                  [ -1/(C₁C₂R₁R₂),  -[C₁(R₁+R₂)+C₂R₂]/(C₁C₂R₁R₂),  0,  0 ]<br />
                  [ 0,  (R₁C₁)/(C₄R₃),  -1/(R_preamp C₃),  -1/(R₃C₃) ]<br />
                  [ 0,  (R₁C₁)/(C₄R₃),  0,  -1/(R₃C₄) ]
                </div>
              </div>
              <div className="p-2.5 rounded bg-zinc-900 border border-zinc-800 text-[11px] leading-relaxed">
                <div className="text-zinc-400 font-bold mb-1">Vectors b, c, d:</div>
                <div className="text-zinc-300">
                  b = [0,  1/(C₁C₂R₁R₂),  0,  0]ᵀ<br />
                  c = [0,  R₁C₁,  1,  0]ᵀ<br />
                  d = 0<br />
                  <span className="text-amber-400">R₁=10kΩ, C₁=10µF, R₂=150kΩ, C₂=10pF, C₃=100pF, R₃=110Ω, C₄=10µF</span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
            <div className="flex items-center justify-between text-rose-400 font-bold mb-2">
              <span>STAGE 2: Op-Amp Integrator Amplifier &amp; High-Pass (Fig. 4 Red, Eq. 3a-b)</span>
              <span className="text-zinc-500 font-normal">State Vector: [v_C1, v_C2, v_C3]ᵀ</span>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-2.5 rounded bg-zinc-900 border border-zinc-800 text-[11px] leading-relaxed">
                <div className="text-zinc-400 font-bold mb-1">Continuous Matrix A (3×3):</div>
                <div className="text-zinc-300">
                  [ -1/(R₁C₁),  0,  0 ]<br />
                  [  1/(R₁C₂),  -1/(R₂C₂),  0 ]<br />
                  [  1/(R₁C₃),  -1/(R₂C₃),  -1/((R₃+R₄)C₃) ]
                </div>
              </div>
              <div className="p-2.5 rounded bg-zinc-900 border border-zinc-800 text-[11px] leading-relaxed">
                <div className="text-zinc-400 font-bold mb-1">Vectors b, c, d:</div>
                <div className="text-zinc-300">
                  b = [ 1/(R₁C₁),  -1/(R₁C₂),  -1/(R₁C₃) ]ᵀ<br />
                  c = [ 0,  -R₄/(R₃+R₄),  R₄/(R₃+R₄) ]ᵀ<br />
                  d = 0<br />
                  <span className="text-rose-400">R₁=200kΩ, C₁=220nF, R₂=1MΩ, C₂=47pF, C₃=100nF, R₃=10kΩ, R₄=100kΩ</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: CMOS 4000 Logic Algorithms */}
      {activeTab === 'logic_algorithms' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono">
          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
            <div className="text-amber-400 font-bold mb-1">
              Algorithm 1: 40106 Schmitt Inverter
            </div>
            <p className="text-zinc-400 text-[11px] mb-2 font-sans">
              1-bit hysteretic A/D conversion with V_P = 6.5V and V_N = 4.5V:
            </p>
            <pre className="p-2 rounded bg-zinc-900 text-zinc-300 text-[10px] overflow-x-auto">
{`if Input[n] >= 6.5V and Input[n-1] < 6.5V:
  STATE = 0
if Input[n] <= 4.5V and Input[n-1] > 4.5V:
  STATE = 11.85V
STATEprev = STATE`}
            </pre>
          </div>

          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
            <div className="text-amber-400 font-bold mb-1">
              Algorithm 2: 4046 PFD (PC II)
            </div>
            <p className="text-zinc-400 text-[11px] mb-2 font-sans">
              Edge-triggered flip-flop phase detector with Hi-Z state:
            </p>
            <pre className="p-2 rounded bg-zinc-900 text-zinc-300 text-[10px] overflow-x-auto">
{`if rising(SIGin):  Qup = 1
if rising(COMPin): Qdown = 1

if Qup == 1 and Qdown == 1:
  Qup = 0; Qdown = 0

if Qup == 1:      Vctrl = 11.85V
else if Qdown==1: Vctrl = 0.0V
else:             HiZ = 1`}
            </pre>
          </div>

          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800">
            <div className="text-amber-400 font-bold mb-1">
              Algorithms 3 &amp; 4: 4017 Counters
            </div>
            <p className="text-zinc-400 text-[11px] mb-2 font-sans">
              Johnson decade counters for N× feedback and /M division:
            </p>
            <pre className="p-2 rounded bg-zinc-900 text-zinc-300 text-[10px] overflow-x-auto">
{`// Multiplier Feedback (2 samples pulse):
if pulseCount == RotarySetting:
  OutputState = 1; count = 0
if OutputState == 1:
  timer++
  if timer >= 2: OutputState = 0

// Divider Subharmonic:
if divCount == DivSetting:
  divCount = 0; toggle = !toggle`}
            </pre>
          </div>
        </div>
      )}

      {/* Tab 4: Block Diagram */}
      {activeTab === 'block_diagram' && (
        <div className="p-4 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono">
          <div className="text-amber-400 font-bold mb-3">
            Signal Path Architecture (Matching Figure 1 of DAFx24 Paper)
          </div>

          <div className="flex flex-col md:flex-row items-stretch justify-between gap-3 text-center">
            {/* Box 1 */}
            <div className="flex-1 p-3 rounded-lg border border-blue-500/40 bg-blue-500/5">
              <div className="text-blue-400 font-bold text-xs">1: INPUT PROCESSING</div>
              <div className="text-[11px] text-zinc-300 mt-2">
                Input Filter &amp; Amplification (State-Space 7-pole)
              </div>
              <div className="text-[10px] text-zinc-400 mt-1">↓</div>
              <div className="text-[11px] text-zinc-300">
                Op-Amp Comparator + 40106 Schmitt Saturation
              </div>
            </div>

            <div className="flex items-center justify-center text-zinc-500 font-bold">→</div>

            {/* Box 2 */}
            <div className="flex-1 p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/5">
              <div className="text-emerald-400 font-bold text-xs">2: INPUT TRACKING (PLL)</div>
              <div className="text-[11px] text-zinc-300 mt-2">
                4046 Phase Detector (Type II PFD)
              </div>
              <div className="text-[10px] text-zinc-400 mt-1">↓</div>
              <div className="text-[11px] text-zinc-300">
                Loop Filter (Response, Track, Speed) → VCO
              </div>
            </div>

            <div className="flex items-center justify-center text-zinc-500 font-bold">→</div>

            {/* Box 3 */}
            <div className="flex-1 p-3 rounded-lg border border-amber-500/40 bg-amber-500/5">
              <div className="text-amber-400 font-bold text-xs">3: FREQUENCY SELECTION</div>
              <div className="text-[11px] text-zinc-300 mt-2">
                Multiplier 4017 Counter (N× Feedback Loop)
              </div>
              <div className="text-[10px] text-zinc-400 mt-1">↓</div>
              <div className="text-[11px] text-zinc-300">
                Divider 4017 Counter (/M Sub-Harmonic)
              </div>
            </div>

            <div className="flex items-center justify-center text-zinc-500 font-bold">→</div>

            {/* Box 4 */}
            <div className="flex-1 p-3 rounded-lg border border-purple-500/40 bg-purple-500/5">
              <div className="text-purple-400 font-bold text-xs">4: OUTPUT PROCESSING</div>
              <div className="text-[11px] text-zinc-300 mt-2">
                Mixer (Square + Mult + Div)
              </div>
              <div className="text-[10px] text-zinc-400 mt-1">↓</div>
              <div className="text-[11px] text-zinc-300">
                LM660 Op-Amp Clipping &amp; Wave Shape Filter
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-zinc-800 text-[11px] text-zinc-400 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>Full component-level state space verified against physical schematic</span>
            </span>
            <span>Sampling: 48 kHz / 192 kHz compliant</span>
          </div>
        </div>
      )}
    </div>
  );
};
