import { describe, expect, it } from 'vitest';
import { autoThresholds, despeckle, findIslands, quantize, stencilMasks, stretch, toGray, type Gray } from '../src/core/stencil';

function gray(values: number[], width: number): Gray {
  return { data: Uint8Array.from(values), width, height: values.length / width };
}

describe('toGray', () => {
  it('wandelt Farbe in Helligkeit und macht Transparenz weiß', () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 0]);
    expect(Array.from(toGray(rgba, 3, 1).data)).toEqual([255, 0, 255]);
  });
});

describe('autoThresholds', () => {
  it('findet die Grenze zwischen zwei klar getrennten Tönen', () => {
    const img = gray([...Array(50).fill(20), ...Array(50).fill(220)], 10);
    const [t] = autoThresholds(img, 2);
    expect(t).toBeGreaterThan(20);
    expect(t).toBeLessThanOrEqual(220);
  });

  it('liefert für n Stufen n-1 aufsteigende Grenzen', () => {
    const img = gray(Array.from({ length: 256 }, (_, i) => i), 16);
    const t = autoThresholds(img, 5);
    expect(t).toHaveLength(4);
    for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
  });
});

describe('quantize und stencilMasks', () => {
  it('schneidet in jeder späteren Schablone weniger aus', () => {
    const img = gray([10, 100, 200, 250], 4);
    const levels = quantize(img, [50, 150]);
    expect(Array.from(levels)).toEqual([0, 1, 2, 2]);
    const masks = stencilMasks(levels, 3);
    expect(masks).toHaveLength(2);
    expect(Array.from(masks[0])).toEqual([1, 1, 0, 0]);
    expect(Array.from(masks[1])).toEqual([1, 0, 0, 0]);
  });
});

describe('despeckle', () => {
  it('entfernt einen einzelnen Fleck', () => {
    const levels = Uint8Array.from([1, 1, 1, 1, 0, 1, 1, 1, 1]);
    expect(Array.from(despeckle(levels, 3, 3, 2))).toEqual(Array(9).fill(1));
  });
});

describe('findIslands', () => {
  it('erkennt den Mittelpunkt eines Rings als Insel', () => {
    // 5x5: Ring aus Ausschnitt (1) um ein Stück Schablone (0) in der Mitte
    const m = Uint8Array.from([
      0, 0, 0, 0, 0,
      0, 1, 1, 1, 0,
      0, 1, 0, 1, 0,
      0, 1, 1, 1, 0,
      0, 0, 0, 0, 0,
    ]);
    const { islands, count } = findIslands(m, 5, 5);
    expect(count).toBe(1);
    expect(islands[12]).toBe(1);
    expect(islands[0]).toBe(0);
  });
});

describe('stretch', () => {
  it('spreizt ein flaues Bild auf den vollen Tonwertumfang', () => {
    const img = gray(Array.from({ length: 100 }, (_, i) => 100 + i), 10);
    const out = stretch(img, 0, 0);
    expect(out.data[0]).toBe(0);
    expect(out.data[99]).toBe(255);
  });
});
