import React from 'react';

interface StompSwitchProps {
  active: boolean;
  onToggle: () => void;
}

export const StompSwitch: React.FC<StompSwitchProps> = ({ active, onToggle }) => {
  return (
    <div className="flex flex-col items-center select-none">
      {/* Vintage LED Indicator */}
      <div className="flex items-center gap-2 mb-2">
        <div
          className={`w-3.5 h-3.5 rounded-full border border-zinc-700 transition-all duration-150 ${
            active
              ? 'bg-amber-400 shadow-[0_0_12px_#f59e0b,0_0_4px_#ffffff]'
              : 'bg-zinc-800 shadow-inner'
          }`}
        />
        <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
          {active ? 'ENGAGED' : 'BYPASS'}
        </span>
      </div>

      {/* Mechanical Footswitch Button */}
      <button
        type="button"
        onClick={onToggle}
        className="group relative w-16 h-16 rounded-full flex items-center justify-center p-1 cursor-pointer active:scale-95 transition-transform"
        style={{
          background: 'radial-gradient(circle at 45% 45%, #71717a, #27272a 75%)',
          boxShadow: '0 6px 12px rgba(0,0,0,0.7), inset 0 2px 3px rgba(255,255,255,0.4)',
          border: '2px solid #a1a1aa',
        }}
      >
        {/* Hex Nut collar */}
        <div
          className="w-13 h-13 rounded-full flex items-center justify-center"
          style={{
            background: 'conic-gradient(from 0deg, #52525b, #71717a, #3f3f46, #71717a, #52525b)',
            boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.6)',
          }}
        >
          {/* Inner Plunger */}
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center group-active:translate-y-0.5"
            style={{
              background: 'radial-gradient(circle at 35% 35%, #e4e4e7, #52525b)',
              boxShadow: '0 2px 4px rgba(0,0,0,0.5), inset 0 1px 2px rgba(255,255,255,0.8)',
            }}
          >
            <div className="w-5 h-5 rounded-full border border-zinc-500/60 bg-zinc-300/30" />
          </div>
        </div>
      </button>

      <span className="mt-2 text-[10px] font-mono uppercase tracking-widest text-zinc-400 font-bold">
        FOOTSWITCH
      </span>
    </div>
  );
};
