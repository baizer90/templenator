// Seitenaufteilung (ohne PDF-Bibliothek, damit die App schnell lädt).

export type Paper = 'A4' | 'A3';
export const PAPER_MM: Record<Paper, [number, number]> = { A4: [210, 297], A3: [297, 420] };
export const MM = 72 / 25.4; // PDF-Punkte pro Millimeter

/** Rand um das Motiv mit den Passermarken, in mm. */
export const FRAME_MM = 15;
/** Nicht bedruckbarer Rand der meisten Drucker, in mm. */
export const PRINT_MARGIN_MM = 8;
/** Überlappung zwischen Kacheln, in mm. */
export const OVERLAP_MM = 10;

export interface Layout {
  paper: Paper;
  landscape: boolean;
  cols: number;
  rows: number;
  pages: number;
}

/** Größe des Bogens (Motiv + Rahmen) in mm. */
export function sheetSizeMm(imgW: number, imgH: number, widthMm: number): [number, number] {
  const heightMm = (widthMm * imgH) / imgW;
  return [widthMm + 2 * FRAME_MM, heightMm + 2 * FRAME_MM];
}

/** Hoch- oder Querformat wählen, je nachdem, was weniger Seiten braucht. */
export function planLayout(totalW: number, totalH: number, paper: Paper): Layout {
  const option = (landscape: boolean): Layout => {
    const [pw, ph] = landscape ? [PAPER_MM[paper][1], PAPER_MM[paper][0]] : PAPER_MM[paper];
    const uw = pw - 2 * PRINT_MARGIN_MM;
    const uh = ph - 2 * PRINT_MARGIN_MM;
    const cols = totalW <= uw ? 1 : Math.ceil((totalW - OVERLAP_MM) / (uw - OVERLAP_MM));
    const rows = totalH <= uh ? 1 : Math.ceil((totalH - OVERLAP_MM) / (uh - OVERLAP_MM));
    return { paper, landscape, cols, rows, pages: cols * rows };
  };
  const a = option(false);
  const b = option(true);
  return b.pages < a.pages ? b : a;
}

