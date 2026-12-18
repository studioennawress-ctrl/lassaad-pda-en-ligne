/**
 * Generates an SVG barcode pattern based on string characters (Code 128 / EAN simulation)
 * Produces crisp, scalable, vector barcode bars.
 */
export function generateBarcodeBars(code: string): { width: number; x: number; height: number }[] {
  const bars: { width: number; x: number; height: number }[] = [];
  let currentX = 10;
  const barHeight = 44;

  // Quiet zone at start
  // Start pattern (2 wide, 1 narrow, 1 wide)
  bars.push({ x: currentX, width: 3, height: barHeight + 6 });
  currentX += 5;
  bars.push({ x: currentX, width: 1.5, height: barHeight + 6 });
  currentX += 4;
  bars.push({ x: currentX, width: 2, height: barHeight + 6 });
  currentX += 4;

  // Encode each char deterministically
  for (let i = 0; i < code.length; i++) {
    const charCode = code.charCodeAt(i);
    // Derive 3 to 4 bar sequences from char code
    const pattern = [
      (charCode % 3) + 1,
      ((charCode >> 1) % 2) + 1,
      ((charCode >> 2) % 3) + 1,
      ((charCode >> 3) % 2) + 1,
    ];

    pattern.forEach((p, idx) => {
      const isBar = idx % 2 === 0;
      if (isBar) {
        bars.push({ x: currentX, width: p * 1.5, height: barHeight });
      }
      currentX += p * 1.5 + 1.2;
    });
  }

  // Stop pattern
  currentX += 2;
  bars.push({ x: currentX, width: 2, height: barHeight + 6 });
  currentX += 4;
  bars.push({ x: currentX, width: 1.5, height: barHeight + 6 });
  currentX += 3;
  bars.push({ x: currentX, width: 3, height: barHeight + 6 });
  currentX += 10;

  return bars;
}

export function getTotalBarcodeWidth(code: string): number {
  return Math.max(160, 20 + code.length * 14 + 30);
}
