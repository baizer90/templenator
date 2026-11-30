import { describe, expect, it } from 'vitest';
import { traceMask, vectorize, toPathData } from '../src/core/vector';
import { planLayout, sheetSizeMm, buildSvg } from '../src/core/pdf';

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
    const a4 = planLayout(w, h, 'A4');
    const a3 = planLayout(w, h, 'A3');
    expect(a4.pages).toBeGreaterThan(a3.pages);
    expect(a4.pages).toBeGreaterThanOrEqual(6);
  });

  it('kleines Motiv passt auf ein Blatt', () => {
    const [w, h] = sheetSizeMm(100, 100, 150);
    expect(planLayout(w, h, 'A4').pages).toBe(1);
  });
});
