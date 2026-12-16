import React, { useRef, useState, useCallback, useEffect } from 'react';

interface KnobProps {
  label: string;
  sublabel?: string;
  value: number; // 0 to 1 (or normalized)
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  displayValue?: string | number;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  onChange: (value: number) => void;
}

export const Knob: React.FC<KnobProps> = ({
  label,
  sublabel,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  unit = '',
  displayValue,
  color = '#f59e0b', // amber-500
  size = 'md',
  onChange,
}) => {
  const knobRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartY = useRef(0);
  const startVal = useRef(value);

  // Normalize value to 0..1 for angle calculation
  const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));
  // Angle: -135 deg to +135 deg (total 270 deg sweep)
  const angle = -135 + norm * 270;

  const handlePointerDown = (e: React.PointerEvent) => {
    setIsDragging(true);
    dragStartY.current = e.clientY;
    startVal.current = value;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    const dy = dragStartY.current - e.clientY; // drag up = increase
    const range = max - min;
    const delta = (dy / 150) * range;
    let nextVal = startVal.current + delta;
    nextVal = Math.max(min, Math.min(max, nextVal));
    if (step) {
      nextVal = Math.round(nextVal / step) * step;
    }
    onChange(nextVal);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDragging(false);
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const range = max - min;
    const delta = -Math.sign(e.deltaY) * (step || range * 0.02);
    let nextVal = Math.max(min, Math.min(max, value + delta));
    if (step) nextVal = Math.round(nextVal / step) * step;
    onChange(nextVal);
  };

  const formattedDisplay = displayValue !== undefined ? displayValue : (
    max <= 1 ? (value * 10).toFixed(1) : value.toFixed(1)
  );

  const sizeClasses = {
    sm: { dial: 'w-10 h-10', text: 'text-[10px]' },
    md: { dial: 'w-13 h-13', text: 'text-[11px]' },
    lg: { dial: 'w-16 h-16', text: 'text-xs' },
  }[size];

  return (
    <div className="flex flex-col items-center select-none group">
      {/* Knob Label */}
      <span className="text-[11px] font-bold tracking-wider uppercase text-zinc-300 font-mono text-center leading-tight">
        {label}
      </span>
      {sublabel && (
        <span className="text-[9px] text-zinc-500 font-mono -mt-0.5 mb-1 text-center">
          {sublabel}
        </span>
      )}

      {/* Rotary Dial */}
      <div
        ref={knobRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        className={`relative ${sizeClasses.dial} mt-1 rounded-full cursor-ns-resize shadow-md transition-shadow touch-none flex items-center justify-center`}
        style={{
          background: 'radial-gradient(circle at 35% 35%, #3f3f46, #18181b 75%)',
          boxShadow: isDragging
            ? `0 0 0 2px ${color}, inset 0 2px 4px rgba(255,255,255,0.15), inset 0 -2px 4px rgba(0,0,0,0.8)`
            : '0 4px 6px -1px rgba(0,0,0,0.6), inset 0 2px 3px rgba(255,255,255,0.15), inset 0 -2px 4px rgba(0,0,0,0.8)',
          border: '1px solid #52525b',
        }}
      >
        {/* Outer Ring Tick Dots */}
        <div
          className="absolute inset-1 rounded-full pointer-events-none"
          style={{
            transform: `rotate(${angle}deg)`,
            transition: isDragging ? 'none' : 'transform 75ms ease-out',
          }}
        >
          {/* Knob Notch / Pointer Line */}
          <div
            className="w-1 h-3.5 mx-auto rounded-sm"
            style={{ backgroundColor: color, boxShadow: `0 0 4px ${color}` }}
          />
        </div>

        {/* Center Cap */}
        <div className="w-4 h-4 rounded-full bg-zinc-900 border border-zinc-700/80 shadow-inner flex items-center justify-center">
          <div className="w-1.5 h-1.5 rounded-full bg-zinc-800" />
        </div>
      </div>

      {/* Numeric Value Readout */}
      <div className="mt-1 px-1.5 py-0.5 rounded bg-zinc-950/80 border border-zinc-800/80 flex items-center gap-1 font-mono text-[10px] text-zinc-300">
        <span className="tabular-nums font-semibold">{formattedDisplay}</span>
        {unit && <span className="text-zinc-500 text-[9px]">{unit}</span>}
      </div>
    </div>
  );
};
