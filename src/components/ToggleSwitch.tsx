import React from 'react';

interface ToggleSwitchProps<T extends string | number> {
  label: string;
  sublabel?: string;
  options: { value: T; label: string; detail?: string }[];
  value: T;
  onChange: (val: T) => void;
}

export function ToggleSwitch<T extends string | number>({
  label,
  sublabel,
  options,
  value,
  onChange,
}: ToggleSwitchProps<T>) {
  const currentIdx = options.findIndex((o) => o.value === value);

  // Bat handle physical deflection angle
  // 2 options: -20deg and +20deg
  // 3 options: -25deg, 0deg, +25deg
  const angle = options.length === 2
    ? (currentIdx === 0 ? -22 : 22)
    : (currentIdx === 0 ? -25 : currentIdx === 1 ? 0 : 25);

  const handleNext = () => {
    const nextIdx = (currentIdx + 1) % options.length;
    onChange(options[nextIdx].value);
  };

  return (
    <div className="flex flex-col items-center select-none">
      <span className="text-[11px] font-bold tracking-wider uppercase text-zinc-300 font-mono text-center leading-tight">
        {label}
      </span>
      {sublabel && (
        <span className="text-[9px] text-zinc-500 font-mono -mt-0.5 mb-1 text-center">
          {sublabel}
        </span>
      )}

      {/* Switch mechanism */}
      <div
        onClick={handleNext}
        className="relative my-1 w-12 h-14 bg-zinc-900 border border-zinc-700 rounded-md cursor-pointer flex flex-col items-center justify-center p-1 shadow-inner hover:border-zinc-500 transition-colors"
      >
        {/* Metal nut / collar */}
        <div className="w-8 h-4 rounded-full bg-gradient-to-b from-zinc-400 via-zinc-600 to-zinc-800 border border-zinc-500 flex items-center justify-center shadow">
          <div className="w-4 h-2 rounded-full bg-zinc-950" />
        </div>

        {/* Bat toggle lever */}
        <div
          className="w-2.5 h-7 -mt-2 bg-gradient-to-r from-zinc-300 via-zinc-100 to-zinc-400 rounded-full shadow-lg origin-bottom transition-transform duration-150 ease-out border border-zinc-400"
          style={{ transform: `rotate(${angle}deg)` }}
        />
      </div>

      {/* Segmented option selector */}
      <div className="mt-1 flex items-center gap-1 bg-zinc-950/80 p-0.5 rounded border border-zinc-800">
        {options.map((opt) => {
          const isSelected = opt.value === value;
          return (
            <button
              key={String(opt.value)}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`px-1.5 py-0.5 text-[10px] font-mono font-bold rounded transition-colors ${
                isSelected
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/50'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
