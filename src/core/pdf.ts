// Export als SVG und als gekacheltes PDF in echter Größe.

import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from 'pdf-lib';
import { bbox, toPathData, type Polygon } from './vector';
import { FRAME_MM, MM, OVERLAP_MM, PAPER_MM, PRINT_MARGIN_MM, planLayout, sheetSizeMm, type Layout, type Paper } from './layout';

export { planLayout, sheetSizeMm, type Paper } from './layout';

export interface SheetVector {
  polys: Polygon[];
  index: number; // 1-basiert
  total: number;
}


/** Passermarken (Kreis mit Kreuz) an den vier Ecken, als SVG-Pfad in mm. */
function registrationPath(totalW: number, totalH: number): string {
  const r = 3.5;
  const c = FRAME_MM / 2;
  const pts: [number, number][] = [
    [c, c],
    [totalW - c, c],
    [c, totalH - c],
    [totalW - c, totalH - c],
  ];
  return pts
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
  <title>Templenator Schablone ${sheet.index} von ${sheet.total}</title>
  <g id="ausschnitt" fill="#000" fill-rule="evenodd" stroke="none"><path d="${d}"/></g>
  <g id="passermarken" fill="none" stroke="#000" stroke-width="0.3"><path d="${registrationPath(tw, th)}"/></g>
  <rect id="motivrahmen" x="${FRAME_MM}" y="${FRAME_MM}" width="${widthMm.toFixed(3)}" height="${heightMm.toFixed(3)}" fill="none" stroke="#999" stroke-width="0.2"/>
  <text x="${FRAME_MM + 9}" y="${(FRAME_MM / 2 + 1.2).toFixed(2)}" font-family="sans-serif" font-size="3.5">Templenator · Schablone ${sheet.index} von ${sheet.total}</text>
</svg>
`;
}

/**
 * PDF mit allen Schablonen. Jede Schablone wird auf Kacheln verteilt,
 * mit Überlappung, Schnittlinien, Seitenbeschriftung und 50-mm-Prüfbalken.
 */
export async function buildPdf(
  sheets: SheetVector[],
  imgW: number,
  imgH: number,
  widthMm: number,
  paper: Paper,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Templenator Schablonen');
  doc.setCreator('Templenator');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [tw, th] = sheetSizeMm(imgW, imgH, widthMm);
  const layout = planLayout(tw, th, paper);
  const s = widthMm / imgW;
  const reg = registrationPath(tw, th);

  addInfoPage(doc, font, layout, tw, th, sheets.length);

  for (const sheet of sheets) {
    // Umrisse mit Begrenzungsrahmen in mm, damit jede Seite nur ihre Teile enthält.
    const items = sheet.polys.map((p) => {
      const [x0, y0, x1, y1] = bbox(p);
      return { p, box: [x0 * s + FRAME_MM, y0 * s + FRAME_MM, x1 * s + FRAME_MM, y1 * s + FRAME_MM] };
    });
    const [pw, ph] = layout.landscape
      ? [PAPER_MM[paper][1], PAPER_MM[paper][0]]
      : PAPER_MM[paper];
    const uw = pw - 2 * PRINT_MARGIN_MM;
    const uh = ph - 2 * PRINT_MARGIN_MM;
    for (let r = 0; r < layout.rows; r++) {
      for (let c = 0; c < layout.cols; c++) {
        const page = doc.addPage([pw * MM, ph * MM]);
        // Ausschnitt dieses Blatts im Bogen (mm)
        const ox = c * (uw - OVERLAP_MM);
        const oy = r * (uh - OVERLAP_MM);
        const visible = items.filter(
          ({ box }) => box[2] >= ox && box[0] <= ox + uw && box[3] >= oy && box[1] <= oy + uh,
        );
        // drawSvgPath: Ursprung oben links, y nach unten. Wir verschieben so,
        // dass der Bogenpunkt (ox, oy) am Druckrand oben links landet.
        const x = (PRINT_MARGIN_MM - ox) * MM;
        const y = (ph - PRINT_MARGIN_MM + oy) * MM;
        const pathScale = s * MM;
        const chunk = 400;
        for (let i = 0; i < visible.length; i += chunk) {
          const d = toPathData(visible.slice(i, i + chunk).map((v) => v.p), 1, FRAME_MM / s, FRAME_MM / s, 2);
          page.drawSvgPath(d, { x, y, scale: pathScale, color: rgb(0, 0, 0), borderWidth: 0 });
        }
        page.drawSvgPath(reg, { x, y, scale: MM, borderColor: rgb(0, 0, 0), borderWidth: 0.8 });
        drawPageFurniture(page, font, pw, ph, uw, uh, sheet, r, c, layout, ox, oy, tw, th);
      }
    }
  }
  return doc.save();
}

function tileName(r: number, c: number) {
  return `${String.fromCharCode(65 + r)}${c + 1}`;
}

function drawPageFurniture(
  page: PDFPage,
  font: PDFFont,
  pw: number,
  ph: number,
  uw: number,
  uh: number,
  sheet: SheetVector,
  r: number,
  c: number,
  layout: Layout,
  ox: number,
  oy: number,
  tw: number,
  th: number,
) {
  const grey = rgb(0.55, 0.55, 0.55);
  const m = PRINT_MARGIN_MM;
  // Weißer Rand außerhalb des Druckbereichs abdecken (Motiv kann hineinragen).
  const white = rgb(1, 1, 1);
  page.drawRectangle({ x: 0, y: 0, width: pw * MM, height: m * MM, color: white });
  page.drawRectangle({ x: 0, y: (ph - m) * MM, width: pw * MM, height: m * MM, color: white });
  page.drawRectangle({ x: 0, y: 0, width: m * MM, height: ph * MM, color: white });
  page.drawRectangle({ x: (pw - m) * MM, y: 0, width: m * MM, height: ph * MM, color: white });

  // Druckbereich und Überlappungslinien (gestrichelt): hier überlappen die Nachbarblätter.
  const dash = { dashArray: [3, 3], thickness: 0.5, color: grey };
  const top = (ph - m) * MM;
  const bottom = m * MM;
  const left = m * MM;
  const right = (pw - m) * MM;
  if (c > 0) page.drawLine({ start: { x: left + OVERLAP_MM * MM, y: bottom }, end: { x: left + OVERLAP_MM * MM, y: top }, ...dash });
  if (r > 0) page.drawLine({ start: { x: left, y: top - OVERLAP_MM * MM }, end: { x: right, y: top - OVERLAP_MM * MM }, ...dash });
  page.drawRectangle({ x: left, y: bottom, width: uw * MM, height: uh * MM, borderColor: grey, borderWidth: 0.3 });

  const label =
    `Templenator · Schablone ${sheet.index} von ${sheet.total} · Blatt ${tileName(r, c)} ` +
    `(${layout.rows} Reihen × ${layout.cols} Spalten) · mit 100 % drucken`;
  page.drawText(label, { x: left, y: bottom - 5.5 * MM, size: 7, font, color: rgb(0, 0, 0) });

  // Prüfbalken 50 mm: nach dem Druck nachmessen.
  const barY = bottom - 6.5 * MM;
  const barX = right - 50 * MM;
  page.drawRectangle({ x: barX, y: barY, width: 50 * MM, height: 2 * MM, color: rgb(0, 0, 0) });
  page.drawText('50 mm', { x: barX - 22, y: barY + 0.4 * MM, size: 6, font, color: rgb(0, 0, 0) });

  void ox;
  void oy;
  void tw;
  void th;
}

function addInfoPage(doc: PDFDocument, font: PDFFont, layout: Layout, tw: number, th: number, count: number) {
  const [pw, ph] = PAPER_MM[layout.paper];
  const page = doc.addPage([pw * MM, ph * MM]);
  let y = (ph - 25) * MM;
  const line = (text: string, size = 11) => {
    page.drawText(text, { x: 20 * MM, y, size, font, color: rgb(0, 0, 0) });
    y -= size * 1.7;
  };
  line('Templenator – Schablonen drucken', 18);
  y -= 6;
  line(`${count} Schablonen, Bogengröße ${tw.toFixed(0)} × ${th.toFixed(0)} mm (mit Rand für Passermarken).`);
  line(`Jede Schablone: ${layout.rows} × ${layout.cols} Blätter ${layout.paper} ${layout.landscape ? 'quer' : 'hoch'}.`);
  y -= 6;
  line('1. Mit 100 % bzw. "Tatsächliche Größe" drucken, nicht "An Seite anpassen".');
  line('2. Den 50-mm-Balken unten rechts nachmessen.');
  line('3. Blätter nach Namen ordnen: A1, A2 … in der ersten Reihe, B1, B2 … darunter.');
  line('4. Blätter an der gestrichelten Linie überlappen (10 mm) und zusammenkleben.');
  line('5. Schwarze Flächen ausschneiden. Die Stege (schmale Brücken) stehen lassen.');
  line('6. Sprühen: zuerst die ganze Fläche im hellsten Ton, dann Schablone 1, 2 … ');
  line('   jeweils dunkler. Jede Schablone an den Passermarken ausrichten.');
}
