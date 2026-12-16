import React, { useState, useMemo } from 'react';
import { PRESETS, Preset } from '../dsp/presets';
import { Sliders, Sparkles, Filter } from 'lucide-react';

interface PresetsBarProps {
  currentPresetId?: string;
  onSelectPreset: (preset: Preset) => void;
}

export const PresetsBar: React.FC<PresetsBarProps> = ({
  currentPresetId,
  onSelectPreset,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const categories = useMemo(() => {
    const cats = ['All', 'Bass Focus', 'Guitar Leads', 'Classic Tone', 'Harmonizer', 'Experimental', 'Paper Reference'];
    return cats;
  }, []);

  const filteredPresets = useMemo(() => {
    if (selectedCategory === 'All') return PRESETS;
    return PRESETS.filter((p) => p.category === selectedCategory);
  }, [selectedCategory]);

  return (
    <div className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 shadow-md flex flex-col gap-3">
      {/* Header and Category Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-amber-500" />
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-zinc-200">
            PRESETS & CALIBRATION BENCHMARKS
          </span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-800 text-amber-400 font-bold">
            {PRESETS.length} Profiles
          </span>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1 overflow-x-auto py-0.5">
          {categories.map((cat) => {
            const count = cat === 'All' ? PRESETS.length : PRESETS.filter(p => p.category === cat).length;
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-amber-500 text-zinc-950 font-bold shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80'
                }`}
              >
                <span>{cat}</span>
                <span className={`text-[9px] px-1 rounded ${isSelected ? 'bg-zinc-950/20 text-zinc-900' : 'bg-zinc-800 text-zinc-400'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Preset Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 max-h-[260px] overflow-y-auto pr-1">
        {filteredPresets.map((p) => {
          const isSelected = p.id === currentPresetId;
          const isBass = p.category === 'Bass Focus';
          const isGuitar = p.category === 'Guitar Leads';

          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPreset(p)}
              className={`p-2.5 rounded-lg text-left transition-all border flex flex-col justify-between cursor-pointer group select-none min-h-[95px] ${
                isSelected
                  ? 'bg-amber-500/15 border-amber-500/70 shadow-sm ring-1 ring-amber-500/40'
                  : 'bg-zinc-950/70 border-zinc-800/90 hover:border-zinc-700 hover:bg-zinc-950'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded font-bold ${
                    isBass
                      ? 'bg-sky-950 text-sky-400 border border-sky-800/60'
                      : isGuitar
                      ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/60'
                      : 'bg-zinc-800/90 text-zinc-400'
                  }`}>
                    {p.category}
                  </span>
                  {isSelected && (
                    <span className="flex h-1.5 w-1.5 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-500" />
                    </span>
                  )}
                </div>

                <div
                  className={`text-xs font-mono font-bold leading-tight ${
                    isSelected ? 'text-amber-400' : 'text-zinc-200 group-hover:text-amber-300/90'
                  }`}
                >
                  {p.name}
                </div>
              </div>

              <div className="text-[10px] text-zinc-400 font-sans mt-1 line-clamp-2 leading-tight">
                {p.description}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
