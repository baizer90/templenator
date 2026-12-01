// Seitenaufteilung (ohne PDF-Bibliothek, damit die App schnell lädt).
// Die eigentliche Kachel-Rechnung steckt im gemeinsamen Baustein ./kacheldruck
// (dieselbe Datei nutzt Rastara in der abatehate-App).

export { planeKacheln, sparVorschlag, aufFormat, type KachelPlan, type Papier, type Zielformat } from './kacheldruck/plan';

export const MM = 72 / 25.4; // PDF-Punkte pro Millimeter

/** Rand um das Motiv mit den Passermarken, in mm. */
export const FRAME_MM = 15;

/** Größe des Bogens (Motiv + Rahmen) in mm. */
export function sheetSizeMm(imgW: number, imgH: number, widthMm: number): [number, number] {
  const heightMm = (widthMm * imgH) / imgW;
  return [widthMm + 2 * FRAME_MM, heightMm + 2 * FRAME_MM];
}

/**
 * Wo die Passermarken sitzen (Mitte des Rahmens, in mm).
 * An allen vier Ecken und bei großen Schablonen zusätzlich etwa alle 25 cm am Rand.
 * Jede Schablone hat sie an genau derselben Stelle: So lassen sich auch große,
 * zusammengeklebte Schablonen genau übereinanderlegen.
 */
export function registrationPoints(totalW: number, totalH: number, abstandMm = 250): [number, number][] {
  const c = FRAME_MM / 2;
  const teile = (laenge: number) => {
    const n = Math.max(1, Math.ceil((laenge - 2 * c) / abstandMm));
    return Array.from({ length: n + 1 }, (_, i) => c + ((laenge - 2 * c) * i) / n);
  };
  const xs = teile(totalW);
  const ys = teile(totalH);
  const pts: [number, number][] = [];
  for (const x of xs) pts.push([x, c], [x, totalH - c]);
  for (const y of ys.slice(1, -1)) pts.push([c, y], [totalW - c, y]);
  return pts;
}
