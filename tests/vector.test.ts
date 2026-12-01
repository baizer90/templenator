import { describe, expect, it } from 'vitest';
import { traceMask, vectorize, toPathData } from '../src/core/vector';
import { sheetSizeMm, buildSvg, buildPdf } from '../src/core/pdf';
import { planeKacheln, registrationPoints, FRAME_MM } from '../src/core/layout';
import { PDFDocument } from 'pdf-lib';

describe('traceMask', () => {
  it('findet ein Quadrat als einen Umriss', () => {
    const m = new Uint8Array(16);
    for (const i of [5, 6, 9, 10]) m[i] = 1;
    const polys = traceMask(m, 4, 4);
    expect(polys).toHaveLength(1);
    expect(polys[0]).toHaveLength(8);
  });

  it('findet ein Loch als zweiten Umriss', () => {
    const m = new Uint8Array(25);
    for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) m[y * 5 + x] = 1;
    m[12] = 0;
    expect(traceMask(m, 5, 5)).toHaveLength(2);
  });

  it('trennt diagonal benachbarte Pixel', () => {
    const m = Uint8Array.from([1, 0, 0, 1]);
    expect(traceMask(m, 2, 2)).toHaveLength(2);
  });
});

describe('Export', () => {
  it('erzeugt SVG in Millimetern', () => {
    const m = new Uint8Array(100);
    for (let i = 30; i < 70; i++) m[i] = 1;
    const svg = buildSvg({ polys: vectorize(m, 10, 10), index: 1, total: 2 }, 10, 10, 100);
    expect(svg).toContain('width="130.00mm"');
    expect(svg).toContain('fill-rule="evenodd"');
    expect(toPathData([[[0, 0], [1, 0], [1, 1]]])).toBe('M0 0L1 0L1 1Z');
  });

  it('plant Kacheln: 40 cm breites Motiv braucht mehrere A4-Blätter', () => {
    const [w, h] = sheetSizeMm(1000, 1250, 400);
    const a4 = planeKacheln(w, h, { papier: 'A4' });
    const a3 = planeKacheln(w, h, { papier: 'A3' });
    expect(a4.blaetter).toBeGreaterThan(a3.blaetter);
    expect(a4.blaetter).toBeGreaterThanOrEqual(6);
  });

  it('kleines Motiv passt auf ein Blatt', () => {
    const [w, h] = sheetSizeMm(100, 100, 150);
    expect(planeKacheln(w, h, { papier: 'A4' }).blaetter).toBe(1);
  });

  it('setzt bei großen Schablonen zusätzliche Passermarken am Rahmen', () => {
    expect(registrationPoints(200, 250)).toHaveLength(4);
    const gross = registrationPoints(841, 1189);
    expect(gross.length).toBeGreaterThan(4);
    // alle Marken liegen im Rahmen
    for (const [x, y] of gross) {
      const amRand = x === FRAME_MM / 2 || y === FRAME_MM / 2 || Math.abs(x - (841 - FRAME_MM / 2)) < 1e-9 || Math.abs(y - (1189 - FRAME_MM / 2)) < 1e-9;
      expect(amRand).toBe(true);
    }
  });

  it('PDF: Deckblatt plus alle Blätter jeder Schablone', async () => {
    const m = new Uint8Array(100);
    for (let i = 30; i < 70; i++) m[i] = 1;
    const polys = vectorize(m, 10, 10);
    const sheets = [1, 2].map((index) => ({ polys, index, total: 2 }));
    const [w, h] = sheetSizeMm(10, 10, 500);
    const plan = planeKacheln(w, h, { papier: 'A4' });
    const bytes = await buildPdf(sheets, 10, 10, 500, { paper: 'A4', outline: true });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1 + 2 * plan.blaetter);
  });
});
