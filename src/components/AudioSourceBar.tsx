import React, { useRef, useState, useMemo } from 'react';
import { audioEngine, SignalSourceType } from '../dsp/AudioEngine';
import { Volume2, Play, Pause, Mic, Upload, Music, Disc3, Radio, Zap, Activity } from 'lucide-react';

interface AudioSourceBarProps {
  onAudioStateChange: (isRunning: boolean) => void;
  isRunning: boolean;
}

interface SourceItem {
  id: SignalSourceType;
  label: string;
  category: 'bass' | 'guitar' | 'test' | 'input';
  categoryLabel: string;
  frequencyBadge: string;
  isMono: boolean;
  description: string;
  icon: React.ReactNode;
}

export const AudioSourceBar: React.FC<AudioSourceBarProps> = ({
  onAudioStateChange,
  isRunning,
}) => {
  const [currentSource, setCurrentSource] = useState<SignalSourceType>('bass_funk');
  const [inputGain, setInputGain] = useState<number>(1.0);
  const [fileName, setFileName] = useState<string>('');
  const [filterCategory, setFilterCategory] = useState<'all' | 'bass' | 'guitar' | 'test'>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [errorMessage, setErrorMessage] = useState<string>('');

  const sources: SourceItem[] = useMemo(() => [
    // --- Monophonic Bass Phrases ---
    {
      id: 'bass_funk',
      label: 'Funk Bass Groove',
      category: 'bass',
      categoryLabel: 'Baixo Mono',
      frequencyBadge: 'E1–B1 (41–82Hz)',
      isMono: true,
      description: 'Groove sincopado funk 16ths com ataque percussivo e fundamental forte.',
      icon: <Music className="w-3.5 h-3.5 text-sky-400" />,
    },
    {
      id: 'bass_walking',
      label: 'Walking Jazz Bass',
      category: 'bass',
      categoryLabel: 'Baixo Mono',
      frequencyBadge: 'D2–C3 (73–131Hz)',
      isMono: true,
      description: 'Linha de contrabaixo acústico em swing com notas articuladas suaves.',
      icon: <Music className="w-3.5 h-3.5 text-sky-400" />,
    },
    {
      id: 'bass_doom_sub',
      label: 'Doom Sub Bass (Drop D)',
      category: 'bass',
      categoryLabel: 'Baixo Mono',
      frequencyBadge: 'Drop-D1 (36.7Hz)',
      isMono: true,
      description: 'Graves profundos e sustentados para teste de divisores sub-harmônicos.',
      icon: <Disc3 className="w-3.5 h-3.5 text-sky-400" />,
    },
    {
      id: 'bass_slap_octave',
      label: 'Slap Bass Octaves',
      category: 'bass',
      categoryLabel: 'Baixo Mono',
      frequencyBadge: 'E1/E2–B1/B2',
      isMono: true,
      description: 'Saltos rápidos de oitava (polegar + puxada) testando o chaveamento do PLL.',
      icon: <Zap className="w-3.5 h-3.5 text-sky-400" />,
    },

    // --- Monophonic Guitar Phrases ---
    {
      id: 'guitar_blues_lead',
      label: 'Blues Solo Lead',
      category: 'guitar',
      categoryLabel: 'Guitarra Mono',
      frequencyBadge: 'A3–A4 c/ Vibrato',
      isMono: true,
      description: 'Frase de blues expressiva com bends e vibrato vocal de 5.5 Hz.',
      icon: <Zap className="w-3.5 h-3.5 text-emerald-400" />,
    },
    {
      id: 'guitar_heavy_riff',
      label: 'Heavy Rock Riff',
      category: 'guitar',
      categoryLabel: 'Guitarra Mono',
      frequencyBadge: 'D2–Ab2 (73–104Hz)',
      isMono: true,
      description: 'Riff pesado com palm-muting e saturação rica para o Schmitt Trigger.',
      icon: <Music className="w-3.5 h-3.5 text-emerald-400" />,
    },
    {
      id: 'guitar_fast_shred',
      label: 'Fast Shred Arpeggios',
      category: 'guitar',
      categoryLabel: 'Guitarra Mono',
      frequencyBadge: 'E3–E5 (165–659Hz)',
      isMono: true,
      description: 'Varredura neoclássica rápida testando o tempo de resposta e travamento.',
      icon: <Activity className="w-3.5 h-3.5 text-emerald-400" />,
    },
    {
      id: 'guitar_staccato_funk',
      label: 'Staccato Funk Chops',
      category: 'guitar',
      categoryLabel: 'Guitarra Mono',
      frequencyBadge: 'G3–E4 (196–330Hz)',
      isMono: true,
      description: 'Chops limpos de Stratocaster com envelopes rápidos de decaimento.',
      icon: <Music className="w-3.5 h-3.5 text-emerald-400" />,
    },
    {
      id: 'guitar_riff',
      label: 'Classic Rock Riff',
      category: 'guitar',
      categoryLabel: 'Guitarra Mono',
      frequencyBadge: 'E2–B2 (82–123Hz)',
      isMono: true,
      description: 'Riff pentatônico clássico com afinação e dinâmica de corda aberta.',
      icon: <Music className="w-3.5 h-3.5 text-emerald-400" />,
    },
    {
      id: 'guitar_solo',
      label: 'Melodic Bend Solo',
      category: 'guitar',
      categoryLabel: 'Guitarra Mono',
      frequencyBadge: '220Hz + Bend',
      isMono: true,
      description: 'Sinal contínuo modulado em frequência demonstrando portamento analógico.',
      icon: <Zap className="w-3.5 h-3.5 text-emerald-400" />,
    },
    {
      id: 'guitar_chords',
      label: 'Power Chords',
      category: 'guitar',
      categoryLabel: 'Polifônico',
      frequencyBadge: 'E2 + B2 + E3',
      isMono: false,
      description: 'Acorde com múltiplas frequências para observar intermodulação e jitter.',
      icon: <Disc3 className="w-3.5 h-3.5 text-amber-400" />,
    },

    // --- Benchmark & Inputs ---
    {
      id: 'dafx_200hz',
      label: '200Hz DAFx Sine',
      category: 'test',
      categoryLabel: 'Bancada',
      frequencyBadge: '200.0 Hz Puro',
      isMono: true,
      description: 'Senoide de calibração padronizada utilizada no artigo DAFx24.',
      icon: <Radio className="w-3.5 h-3.5 text-amber-400" />,
    },
    {
      id: 'freq_sweep',
      label: 'Frequency Sweep',
      category: 'test',
      categoryLabel: 'Bancada',
      frequencyBadge: '100Hz ➔ 800Hz',
      isMono: true,
      description: 'Varredura exponencial demonstrando o tracking e desenlace do PLL.',
      icon: <Radio className="w-3.5 h-3.5 text-amber-400" />,
    },
  ], []);

  const filteredSources = useMemo(() => {
    if (filterCategory === 'all') return sources;
    return sources.filter((s) => s.category === filterCategory);
  }, [filterCategory, sources]);

  const handleTogglePlay = async () => {
    setErrorMessage('');
    const running = await audioEngine.togglePlayback();
    onAudioStateChange(running);
  };

  const handleSelectSource = async (source: SignalSourceType) => {
    setErrorMessage('');
    try {
      await audioEngine.setSource(source);
      setCurrentSource(source);
      if (!isRunning) {
        const running = await audioEngine.startAudio();
        onAudioStateChange(running);
      }
    } catch (err: any) {
      console.warn('Failed to change audio source:', err);
      setCurrentSource('dafx_200hz');
      setErrorMessage(err?.message || 'Permissão bloqueada pelo navegador no iFrame. Reproduzindo sinal 200 Hz.');
      setTimeout(() => setErrorMessage(''), 6000);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setCurrentSource('file');
    await audioEngine.loadAudioFile(file);
    if (!isRunning) {
      const running = await audioEngine.startAudio();
      onAudioStateChange(running);
    }
  };

  const handleGainChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const g = parseFloat(e.target.value);
    setInputGain(g);
    audioEngine.setInputGain(g);
  };

  return (
    <div className="flex flex-col gap-2.5">
      {errorMessage && (
        <div className="px-3 py-1.5 rounded-lg bg-amber-950/80 border border-amber-500/50 text-amber-200 text-xs font-mono flex items-center justify-between animate-fade-in">
          <span>⚠️ {errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage('')}
            className="text-amber-400 hover:text-amber-100 text-xs font-bold px-1 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Control Strip */}
      <div className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 shadow-md flex flex-col gap-3">
        {/* Top Controls: Audio Power, Input Level & Category Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-2.5">
          {/* Master Audio Run / Stop */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTogglePlay}
              className={`relative z-10 flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs font-bold transition-all shadow-md cursor-pointer select-none active:scale-95 ${
                isRunning
                  ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-amber-500/25 ring-2 ring-amber-400/50'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-amber-400 border border-amber-500/40 hover:border-amber-400'
              }`}
            >
              {isRunning ? (
                <>
                  <Pause className="w-4 h-4 fill-current text-zinc-950" />
                  <span>STOP AUDIO ENGINE</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current text-amber-400" />
                  <span>START AUDIO ENGINE</span>
                </>
              )}
            </button>

            {/* Input Level Slider */}
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800">
              <Volume2 className="w-3.5 h-3.5 text-zinc-400" />
              <span className="text-[10px] font-mono text-zinc-400 uppercase">INPUT DRIVE:</span>
              <input
                type="range"
                min="0"
                max="2.5"
                step="0.05"
                value={inputGain}
                onChange={handleGainChange}
                className="w-20 accent-amber-500 cursor-pointer"
              />
              <span className="text-[10px] font-mono font-bold text-amber-400 tabular-nums w-8">
                {inputGain.toFixed(1)}x
              </span>
            </div>
          </div>

          {/* Source Category Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto py-0.5">
            <button
              type="button"
              onClick={() => setFilterCategory('all')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-all whitespace-nowrap cursor-pointer ${
                filterCategory === 'all'
                  ? 'bg-amber-500 text-zinc-950 font-bold shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80'
              }`}
            >
              Todos ({sources.length})
            </button>

            <button
              type="button"
              onClick={() => setFilterCategory('bass')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                filterCategory === 'bass'
                  ? 'bg-sky-500 text-zinc-950 font-bold shadow-sm'
                  : 'text-zinc-400 hover:text-sky-300 hover:bg-sky-950/40'
              }`}
            >
              <span>🎸 Baixo Mono</span>
              <span className={`text-[9px] px-1 rounded ${filterCategory === 'bass' ? 'bg-zinc-950/20 text-zinc-900' : 'bg-zinc-800 text-sky-400'}`}>
                4
              </span>
            </button>

            <button
              type="button"
              onClick={() => setFilterCategory('guitar')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                filterCategory === 'guitar'
                  ? 'bg-emerald-500 text-zinc-950 font-bold shadow-sm'
                  : 'text-zinc-400 hover:text-emerald-300 hover:bg-emerald-950/40'
              }`}
            >
              <span>⚡ Guitarra Mono</span>
              <span className={`text-[9px] px-1 rounded ${filterCategory === 'guitar' ? 'bg-zinc-950/20 text-zinc-900' : 'bg-zinc-800 text-emerald-400'}`}>
                7
              </span>
            </button>

            <button
              type="button"
              onClick={() => setFilterCategory('test')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-all whitespace-nowrap cursor-pointer ${
                filterCategory === 'test'
                  ? 'bg-amber-500 text-zinc-950 font-bold shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80'
              }`}
            >
              🔬 Bancada (2)
            </button>
          </div>
        </div>

        {/* Audio Signals Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {filteredSources.map((item) => {
            const isSelected = currentSource === item.id;
            const isBass = item.category === 'bass';
            const isGuitar = item.category === 'guitar';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSource(item.id)}
                className={`p-2.5 rounded-lg text-left transition-all border flex flex-col justify-between cursor-pointer group select-none ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-500/70 shadow-sm ring-1 ring-amber-500/40'
                    : 'bg-zinc-950/70 border-zinc-800/90 hover:border-zinc-700 hover:bg-zinc-950'
                }`}
                title={item.description}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <div className="flex items-center gap-1.5">
                      {item.icon}
                      <span className={`text-[9px] font-mono uppercase px-1 py-0.5 rounded font-bold ${
                        isBass
                          ? 'bg-sky-950 text-sky-300 border border-sky-800/60'
                          : isGuitar
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}>
                        {item.categoryLabel}
                      </span>
                    </div>

                    {isSelected && (
                      <span className="flex h-1.5 w-1.5 relative">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-500" />
                      </span>
                    )}
                  </div>

                  <div className={`text-xs font-mono font-bold leading-tight ${
                    isSelected ? 'text-amber-400' : 'text-zinc-200 group-hover:text-amber-300/90'
                  }`}>
                    {item.label}
                  </div>
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-zinc-400">
                  <span className="text-zinc-400 truncate max-w-[110px]">{item.frequencyBadge}</span>
                  {item.isMono && (
                    <span className="text-[9px] px-1 rounded bg-amber-500/10 text-amber-400 font-bold border border-amber-500/20">
                      MONO
                    </span>
                  )}
                </div>
              </button>
            );
          })}

          {/* Real Live Hardware Input Buttons (Mic / Pickup and File Upload) */}
          <button
            type="button"
            onClick={() => handleSelectSource('microphone')}
            className={`p-2.5 rounded-lg text-left transition-all border flex flex-col justify-between cursor-pointer group select-none ${
              currentSource === 'microphone'
                ? 'bg-emerald-500/15 border-emerald-500/70 shadow-sm ring-1 ring-emerald-500/40'
                : 'bg-zinc-950/70 border-zinc-800/90 hover:border-zinc-700 hover:bg-zinc-950'
            }`}
            title="Conecte sua guitarra, contrabaixo ou microfone real diretamente pela interface de áudio"
          >
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <div className="flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-[9px] font-mono uppercase px-1 py-0.5 rounded font-bold bg-emerald-950 text-emerald-300 border border-emerald-800/60">
                    Ao Vivo
                  </span>
                </div>
                {currentSource === 'microphone' && (
                  <span className="flex h-1.5 w-1.5 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                  </span>
                )}
              </div>
              <div className={`text-xs font-mono font-bold leading-tight ${
                currentSource === 'microphone' ? 'text-emerald-400' : 'text-zinc-200 group-hover:text-emerald-300'
              }`}>
                Mic / Captador Real
              </div>
            </div>
            <div className="mt-1.5 text-[10px] font-mono text-emerald-400/80">
              Interface / Entrada P10
            </div>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`p-2.5 rounded-lg text-left transition-all border flex flex-col justify-between cursor-pointer group select-none ${
              currentSource === 'file'
                ? 'bg-amber-500/15 border-amber-500/70 shadow-sm ring-1 ring-amber-500/40'
                : 'bg-zinc-950/70 border-zinc-800/90 hover:border-zinc-700 hover:bg-zinc-950'
            }`}
            title="Carregue uma faixa gravada de guitarra ou contrabaixo em WAV/MP3"
          >
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <div className="flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-[9px] font-mono uppercase px-1 py-0.5 rounded font-bold bg-zinc-800 text-zinc-400">
                    Arquivo
                  </span>
                </div>
                {currentSource === 'file' && (
                  <span className="flex h-1.5 w-1.5 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-500" />
                  </span>
                )}
              </div>
              <div className={`text-xs font-mono font-bold leading-tight truncate ${
                currentSource === 'file' ? 'text-amber-400' : 'text-zinc-200 group-hover:text-amber-300'
              }`}>
                {fileName ? fileName : 'Carregar WAV/MP3'}
              </div>
            </div>
            <div className="mt-1.5 text-[10px] font-mono text-zinc-400">
              Áudio Personalizado
            </div>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>
      </div>
    </div>
  );
};
