import React, { useMemo } from 'react';
import { generateBarcodeBars, getTotalBarcodeWidth } from '../utils/barcode';

interface BarcodeDisplayProps {
  code: string;
  className?: string;
  height?: number;
  showText?: boolean;
}

export const BarcodeDisplay: React.FC<BarcodeDisplayProps> = React.memo(({
  code,
  className = '',
  height = 42,
  showText = true,
}) => {
  const { bars, totalWidth } = useMemo(
    () => ({
      bars: generateBarcodeBars(code),
      totalWidth: getTotalBarcodeWidth(code),
    }),
    [code]
  );

  return (
    <div className={`inline-flex flex-col items-center bg-white p-2 rounded border border-slate-200 select-none ${className}`}>
      <svg
        viewBox={`0 0 ${totalWidth} 52`}
        className="w-full"
        style={{ maxHeight: height }}
        preserveAspectRatio="xMidYMid meet"
      >
        {bars.map((bar, i) => (
          <rect
            key={i}
            x={bar.x}
            y={2}
            width={bar.width}
            height={bar.height}
            fill="#0f172a"
          />
        ))}
      </svg>
      {showText && (
        <span className="font-mono text-[11px] font-semibold text-slate-700 tracking-widest mt-1">
          {code}
        </span>
      )}
    </div>
  );
});
