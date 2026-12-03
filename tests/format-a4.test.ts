import { describe, expect, it } from 'vitest';
import { formatBreiteMm, planeKacheln, sheetSizeMm } from '../src/core/layout';

describe('Zielgröße A4 (ein einzelnes Blatt)', () => {
  for (const [w, h, name] of [[1000, 1400, 'hoch'], [1400, 1000, 'quer'], [1000, 1000, 'quadratisch']] as const) {
    it(`passt ${name} auf genau ein A4-Blatt`, () => {
      const [tw, th] = sheetSizeMm(w, h, formatBreiteMm(w, h, 'A4'));
      expect(planeKacheln(tw, th, { papier: 'A4', klebekante: true }).blaetter).toBe(1);
    });
  }
  it('A3 bleibt größer als A4', () => {
    expect(formatBreiteMm(1000, 1400, 'A3')).toBeGreaterThan(formatBreiteMm(1000, 1400, 'A4'));
  });
});
