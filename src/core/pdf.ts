// Export als SVG und als gekacheltes PDF in echter Größe.
// Das Kacheln (Blätter, Klebekante, Schnittmarken, Deckblatt mit Lageplan)
// übernimmt der gemeinsame Baustein ./kacheldruck.

import { rgb } from 'pdf-lib';
import { bbox, toPathData, type Polygon } from './vector';
import { FRAME_MM, MM, registrationPoints, sheetSizeMm } from './layout';
import { planeKacheln, type Papier } from './kacheldruck/plan';
import { grundAnleitung, kachelPdf } from './kacheldruck/pdf';

export { sheetSizeMm } from './layout';
export type Paper = Papier;

export interface SheetVector {
  polys: Polygon[];
  index: number; // 1-basiert
  total: number;
}

export interface PdfOptions {
  paper: Paper;
  /** Blätter überlappen (Klebekante). Standard: an */
  glueEdge?: boolean;
  /** Schnittmarken im Rand. Standard: an */
  cropMarks?: boolean;
  /** Nur Umrisse drucken statt schwarzer Flächen (spart Tinte) */
  outline?: boolean;
  title?: string;
}

/** Passermarken (Kreis mit Kreuz) als SVG-Pfad in mm. */
function registrationPath(totalW: number, totalH: number): string {
  const r = 3.5;
  return registrationPoints(totalW, totalH)
    .map(
      ([x, y]) =>
        `M${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}` +
        `M${x - r * 1.7} ${y}L${x + r * 1.7} ${y}M${x} ${y - r * 1.7}L${x} ${y + r * 1.7}`,
    )
    .join('');
}

/** SVG-Datei einer Schablone in echter Größe (mm). Schwarz = ausschneiden. */
export function buildSvg(sheet: SheetVector, imgW: number, imgH: number, widthMm: number): string {
  const [tw, th] = sheetSizeMm(imgW, imgH, widthMm);
  const s = widthMm / imgW;
  const d = toPathData(sheet.polys, s, FRAME_MM, FRAME_MM, 3);
  const heightMm = th - 2 * FRAME_MM;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${tw.toFixed(2)}mm" height="${th.toFixed(2)}mm" viewBox="0 0 ${tw.toFixed(3)} ${th.toFixed(3)}">
  <title>Stencla Schablone ${sheet.index} von ${sheet.total}</title>
  <g id="ausschnitt" fill="#000" fill-rule="evenodd" stroke="none"><path d="${d}"/></g>
  <g id="passermarken" fill="none" stroke="#000" stroke-width="0.3"><path d="${registrationPath(tw, th)}"/></g>
  <rect id="motivrahmen" x="${FRAME_MM}" y="${FRAME_MM}" width="${widthMm.toFixed(3)}" height="${heightMm.toFixed(3)}" fill="none" stroke="#999" stroke-width="0.2"/>
  <text x="${FRAME_MM + 9}" y="${(FRAME_MM / 2 + 1.2).toFixed(2)}" font-family="sans-serif" font-size="3.5">Stencla · Schablone ${sheet.index} von ${sheet.total}</text>
</svg>
`;
}

/**
 * PDF mit allen Schablonen: Deckblatt mit Lageplan, dann jede Schablone
 * auf Blätter verteilt, mit Klebekante, Schnittmarken, Blattnamen und Passermarken.
 */
export async function buildPdf(
  sheets: SheetVector[],
  imgW: number,
  imgH: number,
  widthMm: number,
  opts: PdfOptions,
): Promise<Uint8Array> {
  const [tw, th] = sheetSizeMm(imgW, imgH, widthMm);
  const plan = planeKacheln(tw, th, { papier: opts.paper, klebekante: opts.glueEdge !== false });
  const s = widthMm / imgW;
  const reg = registrationPath(tw, th);
  const n = sheets.length;

  // Umrisse mit Begrenzungsrahmen in mm, damit jede Seite nur ihre Teile enthält.
  const items = sheets.map((sheet) =>
    sheet.polys.map((p) => {
      const [x0, y0, x1, y1] = bbox(p);
      return { p, box: [x0 * s + FRAME_MM, y0 * s + FRAME_MM, x1 * s + FRAME_MM, y1 * s + FRAME_MM] };
    }),
  );

  const anleitung = grundAnleitung(plan);
  anleitung.push(
    'Wichtig: Erst alle Blätter einer Schablone zusammenkleben, dann ausschneiden. So bleiben Stege, die über eine Blattkante laufen, ganz.',
    opts.outline
      ? 'Die schwarzen Linien sind die Schnittkanten: innen ausschneiden. Die Stege (schmale Brücken) stehen lassen.'
      : 'Schwarze Flächen ausschneiden. Die Stege (schmale Brücken) stehen lassen.',
    `Sprühen: zuerst die ganze Fläche im hellsten Ton, dann Schablone 1, 2 … bis ${n}, jeweils dunkler.`,
    'Jede Schablone an den Passermarken (Kreis mit Kreuz) im Rahmen ausrichten. Sie sitzen auf allen Schablonen an derselben Stelle.',
  );

  return kachelPdf({
    plan,
    werkzeug: 'Stencla',
    titel: opts.title ?? `${n} ${n === 1 ? 'Schablone' : 'Schablonen'}`,
    schnittmarken: opts.cropMarks !== false,
    anleitung,
    durchgaenge: n,
    durchgangName: (i) => `Schablone ${i + 1} von ${n}`,
    vorschau: (seite, x, y, w, h) => {
      // Alle Schablonen übereinander, von hell nach dunkel: so ungefähr sieht das Bild aus.
      const m = w / tw;
      sheets.forEach((sheet, i) => {
        const ton = n === 1 ? 0.1 : 0.75 - (0.65 * i) / (n - 1);
        const chunk = 400;
        for (let k = 0; k < sheet.polys.length; k += chunk) {
          const d = toPathData(sheet.polys.slice(k, k + chunk), 1, FRAME_MM / s, FRAME_MM / s, 2);
          seite.drawSvgPath(d, { x, y: y + h, scale: s * m, color: rgb(ton, ton, ton), borderWidth: 0 });
        }
      });
    },
    inhalt: (seite, a, { durchgang, ox, oy }) => {
      const visible = items[durchgang].filter(
        ({ box }) => box[2] >= a.x && box[0] <= a.x + a.w && box[3] >= a.y && box[1] <= a.y + a.h,
      );
      const chunk = 400;
      for (let i = 0; i < visible.length; i += chunk) {
        const d = toPathData(visible.slice(i, i + chunk).map((v) => v.p), 1, FRAME_MM / s, FRAME_MM / s, 2);
        if (opts.outline) {
          seite.drawSvgPath(d, { x: ox, y: oy, scale: s * MM, borderColor: rgb(0, 0, 0), borderWidth: 0.7 / (s * MM) });
        } else {
          seite.drawSvgPath(d, { x: ox, y: oy, scale: s * MM, color: rgb(0, 0, 0), borderWidth: 0 });
        }
      }
      seite.drawSvgPath(reg, { x: ox, y: oy, scale: MM, borderColor: rgb(0, 0, 0), borderWidth: 1 / MM });
    },
  });
}
