// Druckbilder für einzelne Schablonen: weißes Blatt, schwarz = ausschneiden,
// Passermarken in den vier Ecken und eine Beschriftung.

export interface SheetOptions {
  mask: Uint8Array;
  width: number;
  height: number;
  index: number; // 1-basiert
  total: number;
  islands?: Uint8Array;
}

export const SHEET_MARGIN = 60;

/** Zeichnet eine Schablone auf ein neues Canvas und gibt es zurück. */
export function renderSheet(opts: SheetOptions, markIslands: boolean): HTMLCanvasElement {
  const { mask, width, height, index, total, islands } = opts;
  const m = SHEET_MARGIN;
  const canvas = document.createElement('canvas');
  canvas.width = width + 2 * m;
  canvas.height = height + 2 * m;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const img = ctx.createImageData(width, height);
  for (let i = 0; i < mask.length; i++) {
    let r = 255,
      g = 255,
      b = 255;
    if (mask[i]) r = g = b = 0;
    else if (markIslands && islands && islands[i]) {
      r = 230;
      g = 40;
      b = 40;
    }
    const o = i * 4;
    img.data[o] = r;
    img.data[o + 1] = g;
    img.data[o + 2] = b;
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, m, m);

  // Rahmen um den Motivbereich
  ctx.strokeStyle = '#999';
  ctx.lineWidth = 1;
  ctx.strokeRect(m - 0.5, m - 0.5, width + 1, height + 1);

  // Passermarken: Fadenkreuz mit Kreis, an allen Ebenen an derselben Stelle.
  const r = m * 0.28;
  const cs = [
    [m / 2, m / 2],
    [canvas.width - m / 2, m / 2],
    [m / 2, canvas.height - m / 2],
    [canvas.width - m / 2, canvas.height - m / 2],
  ];
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 2;
  for (const [x, y] of cs) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.moveTo(x - r * 1.6, y);
    ctx.lineTo(x + r * 1.6, y);
    ctx.moveTo(x, y - r * 1.6);
    ctx.lineTo(x, y + r * 1.6);
    ctx.stroke();
  }

  ctx.fillStyle = '#000';
  ctx.font = `${Math.round(m * 0.3)}px sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText(`Templenator · Schablone ${index} von ${total}`, m * 1.1, m / 2);
  return canvas;
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) return resolve();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      resolve();
    }, 'image/png');
  });
}
