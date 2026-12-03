// Brücke zur abatehate.art-App (Andy, 03.12.2026): Läuft der Templenator dort eingebettet
// als „Stencla“, kann man sein Werk im Atelier der App speichern und später weitermachen.
//
// So reden App und Templenator miteinander (window.postMessage, nur zwischen bekannten Adressen):
//   Templenator → App  { quelle: 'stencla', typ: 'bereit' }             nach dem Start
//   App → Templenator  { an: 'stencla', typ: 'stand-holen' }            App-Knopf „Speichern“
//   Templenator → App  { quelle: 'stencla', typ: 'stand', stand, vorschau }  (oder leer: true)
//   Templenator → App  { quelle: 'stencla', typ: 'speichern', stand, vorschau }  eigener Knopf
//   App → Templenator  { an: 'stencla', typ: 'laden', stand }           Werk aus dem Atelier öffnen
//
// Das Foto verlässt dabei nicht das Gerät: Die App speichert es wie jedes andere Werk.

/** Alles, was man zum Weitermachen braucht. */
export interface Stand {
  version: 1;
  /** Das (verkleinerte) Foto als JPEG-Daten-Adresse */
  bild: string;
  /** Ausschnitt als Anteile (0–1), damit er auch auf anderen Geräten passt */
  ausschnitt: { x: number; y: number; w: number; h: number } | null;
  grenzen: number[] | null;
  format: string;
  /** Werte der Regler und Schalter, nach id */
  einstellungen: Record<string, string | boolean>;
}

/** Wer darf mit uns reden? Die App (heute auf GitHub Pages, später app.abatehate.art) und die Entwicklung am Computer. */
export function erlaubt(origin: string): boolean {
  return origin === 'https://baizer90.github.io'
    || origin === 'https://app.abatehate.art'
    || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

export const eingebettet = typeof window !== 'undefined' && window.parent !== window;

/** Adresse der App, in der wir stecken (falls erlaubt). */
function elternAdresse(): string | null {
  const kandidaten: string[] = [];
  const vorfahren = (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  if (vorfahren?.length) kandidaten.push(vorfahren[0]);
  try { if (document.referrer) kandidaten.push(new URL(document.referrer).origin); } catch { /* ohne */ }
  return kandidaten.find(erlaubt) ?? null;
}

export function bruckeAnbinden(o: {
  standHolen: () => { stand: Stand; vorschau: string } | null;
  standLaden: (s: Stand) => void;
}): { speichern: () => void } {
  if (!eingebettet) return { speichern: () => undefined };
  const senden = (nachricht: Record<string, unknown>, ziel = elternAdresse()) => {
    if (ziel) window.parent.postMessage({ quelle: 'stencla', ...nachricht }, ziel);
  };
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || !erlaubt(e.origin)) return;
    const d = e.data as { an?: string; typ?: string; stand?: Stand };
    if (d?.an !== 'stencla') return;
    if (d.typ === 'stand-holen') {
      const s = o.standHolen();
      senden(s ? { typ: 'stand', ...s } : { typ: 'stand', leer: true }, e.origin);
    } else if (d.typ === 'laden' && d.stand?.version === 1 && typeof d.stand.bild === 'string') {
      o.standLaden(d.stand);
    }
  });
  senden({ typ: 'bereit' });
  return {
    speichern: () => {
      const s = o.standHolen();
      if (s) senden({ typ: 'speichern', ...s });
    },
  };
}
