import { describe, expect, it } from 'vitest';
import { KLEBEKANTE_MM, RAND_MM, aufFormat, ausschnitt, blattName, planeKacheln, sparVorschlag } from '../src/core/kacheldruck/plan';
import { pdfText } from '../src/core/kacheldruck/pdf';

describe('Kacheldruck', () => {
  it('benennt Blätter wie einen Stadtplan', () => {
    expect(blattName(0, 0)).toBe('A1');
    expect(blattName(1, 2)).toBe('B3');
    expect(blattName(26, 0)).toBe('AA1');
  });

  it('bringt ein Bild in ein DIN-Format, quer bleibt quer', () => {
    const [b, h] = aufFormat(1000, 1414, 'A1');
    expect(b).toBeCloseTo(594, 0);
    expect(h).toBeLessThanOrEqual(841 + 1e-6);
    const [qb, qh] = aufFormat(1414, 1000, 'A0');
    expect(qb).toBeGreaterThan(qh);
    expect(qb).toBeLessThanOrEqual(1189 + 1e-6);
  });

  it('A4 passt auf ein Blatt, wenn es kleiner als die Druckfläche ist', () => {
    expect(planeKacheln(190, 270).blaetter).toBe(1);
  });

  it('rechnet die Blätter für A1 mit und ohne Klebekante', () => {
    const mit = planeKacheln(594, 841);
    const ohne = planeKacheln(594, 841, { klebekante: false });
    expect(mit.ueberlappMm).toBe(KLEBEKANTE_MM);
    expect(ohne.ueberlappMm).toBe(0);
    expect(ohne.blaetter).toBeLessThanOrEqual(mit.blaetter);
    // Die Blätter decken die ganze Fläche ab
    for (const p of [mit, ohne]) {
      const letzte = ausschnitt(p, p.spalten - 1, p.zeilen - 1);
      expect(letzte.x + letzte.w).toBeGreaterThanOrEqual(594 - 1e-6);
      expect(letzte.y + letzte.h).toBeGreaterThanOrEqual(841 - 1e-6);
      expect(p.nutzMm[0]).toBe(p.blattMm[0] - 2 * RAND_MM);
    }
  });

  it('A0 braucht mehr Blätter als A1', () => {
    expect(planeKacheln(841, 1189).blaetter).toBeGreaterThan(planeKacheln(594, 841).blaetter);
  });

  it('Nachbarblätter überlappen genau um die Klebekante', () => {
    const p = planeKacheln(594, 841);
    const a = ausschnitt(p, 0, 0);
    const b = ausschnitt(p, 1, 0);
    expect(a.x + a.w - b.x).toBeCloseTo(KLEBEKANTE_MM);
  });

  it('schlägt vor, wie man mit etwas kleinerem Motiv Blätter spart', () => {
    const s = sparVorschlag(594, 841);
    expect(s).not.toBeNull();
    expect(s!.plan.blaetter).toBeLessThan(planeKacheln(594, 841).blaetter);
    expect(s!.faktor).toBeGreaterThanOrEqual(0.9);
    // Wenn es schon knapp passt, gibt es keinen Vorschlag
    expect(sparVorschlag(150, 200)).toBeNull();
  });

  it('PDF-Text ohne Zeichen, die die Standardschrift nicht kennt', () => {
    expect(pdfText('Mein Bild 🎨 „groß“ – ÄÖÜß')).toBe('Mein Bild  „groß“ – ÄÖÜß');
  });
});
