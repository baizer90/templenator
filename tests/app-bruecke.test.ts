import { describe, expect, it } from 'vitest';
import { erlaubt } from '../src/app-bruecke';

describe('Brücke zur App: wer darf mit Stencla reden?', () => {
  it('die App und die Entwicklung am Computer', () => {
    expect(erlaubt('https://baizer90.github.io')).toBe(true);
    expect(erlaubt('https://app.abatehate.art')).toBe(true);
    expect(erlaubt('http://localhost:5173')).toBe(true);
    expect(erlaubt('http://127.0.0.1:4173')).toBe(true);
  });
  it('fremde Seiten nicht', () => {
    expect(erlaubt('https://boese.example')).toBe(false);
    expect(erlaubt('https://baizer90.github.io.boese.example')).toBe(false);
    expect(erlaubt('http://localhost.boese.example')).toBe(false);
    expect(erlaubt('null')).toBe(false);
  });
});
