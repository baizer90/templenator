import { describe, expect, it } from 'vitest';
import { addBridges } from '../src/core/bridges';
import { findIslands } from '../src/core/stencil';

// 9x9: Ring aus Ausschnitt (1) um eine Insel (0) in der Mitte
function ring(): Uint8Array {
  const w = 9;
  const m = new Uint8Array(w * w);
  for (let y = 2; y <= 6; y++) for (let x = 2; x <= 6; x++) m[y * w + x] = 1;
  m[4 * w + 4] = 0;
  return m;
}

describe('addBridges', () => {
  it('verbindet eine Insel mit dem Rand', () => {
    const m = ring();
    expect(findIslands(m, 9, 9).count).toBe(1);
    const r = addBridges(m, 9, 9, { width: 1 });
    expect(r.remaining).toBe(0);
    expect(r.bridges).toBe(1);
    expect(findIslands(r.mask, 9, 9).count).toBe(0);
  });

  it('legt den Steg bevorzugt dorthin, wo später übersprüht wird', () => {
    const m = ring();
    const hidden = new Uint8Array(81);
    // nur die Spalte x=4 unterhalb der Insel wird später übersprüht
    for (let y = 5; y <= 6; y++) hidden[y * 9 + 4] = 1;
    const r = addBridges(m, 9, 9, { width: 1, hidden });
    expect(r.remaining).toBe(0);
    expect(r.mask[5 * 9 + 4]).toBe(0);
    expect(r.mask[6 * 9 + 4]).toBe(0);
  });

  it('lässt Masken ohne Inseln unverändert', () => {
    const m = new Uint8Array(25);
    m[12] = 1;
    const r = addBridges(m, 5, 5, { width: 2 });
    expect(Array.from(r.mask)).toEqual(Array.from(m));
    expect(r.bridges).toBe(0);
  });
});
