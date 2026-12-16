import React from 'react';

interface RotarySwitchProps {
  label: string;
  sublabel?: string;
  options: number[]; // e.g. [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  value: number;
  prefix?: string;
  onChange: (val: number) => void;
}

export const RotarySwitch: React.FC<RotarySwitchProps> = ({
  label,
  sublabel,
  options,
  value,
  prefix = '',
  onChange,
}) => {
  const currentIndex = options.indexOf(value);
  const total = options.length;

  // Distribute angles evenly between -120 and +120
  const angleStep = 240 / (total - 1);
  const currentAngle = -120 + currentIndex * angleStep;

  const handleStep = (direction: number) => {
    const nextIdx = Math.max(0, Math.min(total - 1, currentIndex + direction));
    onChange(options[nextIdx]);
  };

  return (
    <div className="flex flex-col items-center select-none">
      <span className="text-[11px] font-bold tracking-wider uppercase text-amber-400 font-mono text-center leading-tight">
        {label}
      </span>
      {sublabel && (
        <span className="text-[9px] text-zinc-500 font-mono -mt-0.5 mb-1 text-center">
          {sublabel}
        </span>
      )}

      {/* Dial with tick numbers arranged radially */}
      <div className="relative w-24 h-24 flex items-center justify-center">
        {/* Tick labels */}
        {options.map((opt, i) => {
          const tickAngle = -120 + i * angleStep;
          const rad = (tickAngle - 90) * (Math.PI / 180);
          const r = 38; // radius from center
          const x = 48 + r * Math.cos(rad);
          const y = 48 + r * Math.sin(rad);
          const isSelected = opt === value;

          return (
            <button
              key={opt}
              type="button"
              onClick={() => onChange(opt)}
              className={`absolute -translate-x-1/2 -translate-y-1/2 text-[9px] font-mono font-bold transition-colors ${
                isSelected
                  ? 'text-amber-400 scale-110 drop-shadow-[0_0_4px_rgba(245,158,11,0.8)]'
                  : 'text-zinc-600 hover:text-zinc-400'
              }`}
              style={{ left: `${x}px`, top: `${y}px` }}
            >
              {prefix}{opt}
            </button>
          );
        })}

        {/* Pointer Knob (Chicken-head style) */}
        <div
          onClick={() => handleStep(1)}
          className="relative w-12 h-12 rounded-full cursor-pointer flex items-center justify-center transition-transform duration-100 ease-out"
          style={{
            transform: `rotate(${currentAngle}deg)`,
            background: 'radial-gradient(circle at 40% 40%, #27272a, #09090b)',
            boxShadow: '0 4px 8px rgba(0,0,0,0.8), inset 0 1px 2px rgba(255,255,255,0.2)',
            border: '2px solid #52525b',
          }}
        >
          {/* Pointer beak */}
          <div
            className="absolute -top-3 w-2.5 h-5 bg-gradient-to-t from-zinc-700 to-amber-500 rounded-t-sm shadow-md"
            style={{ clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)' }}
          />
          {/* Inner circle */}
          <div className="w-4 h-4 rounded-full bg-zinc-950 border border-zinc-700 flex items-center justify-center">
            <div className="w-1.5 h-1.5 rounded-full bg-amber-400" />
          </div>
        </div>
      </div>

      {/* Current selection button indicator */}
      <div className="mt-1 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleStep(-1)}
          disabled={currentIndex === 0}
          className="w-5 h-5 flex items-center justify-center rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-30 disabled:pointer-events-none text-xs font-mono font-bold"
        >
          -
        </button>
        <span className="px-2 py-0.5 rounded bg-zinc-950 border border-amber-500/40 text-amber-400 font-mono text-xs font-bold tabular-nums min-w-[38px] text-center">
          {prefix}{value}
        </span>
        <button
          type="button"
          onClick={() => handleStep(1)}
          disabled={currentIndex === total - 1}
          className="w-5 h-5 flex items-center justify-center rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 disabled:opacity-30 disabled:pointer-events-none text-xs font-mono font-bold"
        >
          +
        </button>
      </div>
    </div>
  );
};
