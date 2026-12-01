// Kacheldruck: ein großes Bild (z. B. A1) auf viele A4-Blätter verteilen.
// Gemeinsamer Baustein für Rastara (abatehate-app) und Stencla (Repo templenator).
// Die Datei liegt in beiden Repos gleich. Wer sie ändert, ändert sie bitte in beiden.
//
// Hier steht nur die Rechnung (ohne PDF), damit sie getestet werden kann.
// Alle Maße in Millimetern. Ursprung oben links, y nach unten.

export type Papier = 'A4' | 'A3';
export type Zielformat = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';

/** DIN-Formate im Hochformat (Breite, Höhe). Jede Stufe verdoppelt die Fläche. */
export const FORMAT_MM: Record<Zielformat, [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  A1: [594, 841],
  A0: [841, 1189],
};

/** Rand, den die meisten Drucker frei lassen. Darin stehen Schnittmarken und Blattnamen. */
export const RAND_MM = 8;
/** Breite der Klebekante: So weit überlappen sich zwei Nachbarblätter. */
export const KLEBEKANTE_MM = 8;
/** PDF-Punkte pro Millimeter */
export const PT = 72 / 25.4;

export interface KachelOptionen {
  papier?: Papier;
  klebekante?: boolean;
}

export interface KachelPlan {
  /** Größe der ganzen Fläche (Motiv), die verteilt wird */
  gesamtMm: [number, number];
  papier: Papier;
  /** Blätter quer statt hoch */
  quer: boolean;
  /** Papiergröße eines Blatts, so wie es im Drucker liegt */
  blattMm: [number, number];
  /** Bedruckbare Fläche eines Blatts */
  nutzMm: [number, number];
  /** Überlappung zwischen Nachbarblättern (Klebekante), 0 = Blätter stoßen aneinander */
  ueberlappMm: number;
  spalten: number;
  zeilen: number;
  blaetter: number;
}

export interface Ausschnitt {
  spalte: number;
  zeile: number;
  /** Blattname wie auf dem Stadtplan: Spalte als Buchstabe, Reihe als Zahl (A1, B3 …) */
  name: string;
  /** Welcher Teil der Fläche auf der bedruckbaren Fläche dieses Blatts landet */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Blattname wie auf dem Stadtplan: Spalte als Buchstabe, Reihe als Zahl (A1, B3 …). */
export function blattName(spalte: number, zeile: number): string {
  let s = '';
  let n = spalte;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `${s}${zeile + 1}`;
}

/**
 * Größte Fläche mit dem Seitenverhältnis des Bildes, die in das Zielformat passt.
 * Das Format wird gedreht, wenn das Bild quer ist. `rahmenMm` bleibt rundherum frei
 * (Stencla braucht dort Platz für die Passermarken).
 */
export function aufFormat(bildB: number, bildH: number, format: Zielformat, rahmenMm = 0): [number, number] {
  const [kurz, lang] = FORMAT_MM[format];
  const [fb, fh] = bildB > bildH ? [lang, kurz] : [kurz, lang];
  const f = Math.min((fb - 2 * rahmenMm) / bildB, (fh - 2 * rahmenMm) / bildH);
  return [bildB * f, bildH * f];
}

/** Verteilt eine Fläche auf Blätter. Hoch oder quer: was weniger Blätter braucht. */
export function planeKacheln(breiteMm: number, hoeheMm: number, opt: KachelOptionen = {}): KachelPlan {
  const papier = opt.papier ?? 'A4';
  const ueberlappMm = opt.klebekante === false ? 0 : KLEBEKANTE_MM;
  const variante = (quer: boolean): KachelPlan => {
    const [a, b] = FORMAT_MM[papier];
    const blattMm: [number, number] = quer ? [b, a] : [a, b];
    const nutzMm: [number, number] = [blattMm[0] - 2 * RAND_MM, blattMm[1] - 2 * RAND_MM];
    const anzahl = (gesamt: number, nutz: number) =>
      gesamt <= nutz + 1e-6 ? 1 : Math.ceil((gesamt - ueberlappMm) / (nutz - ueberlappMm) - 1e-6);
    const spalten = anzahl(breiteMm, nutzMm[0]);
    const zeilen = anzahl(hoeheMm, nutzMm[1]);
    return { gesamtMm: [breiteMm, hoeheMm], papier, quer, blattMm, nutzMm, ueberlappMm, spalten, zeilen, blaetter: spalten * zeilen };
  };
  const hoch = variante(false);
  const quer = variante(true);
  return quer.blaetter < hoch.blaetter ? quer : hoch;
}

/** Der Teil der Fläche, der auf ein bestimmtes Blatt gedruckt wird. */
export function ausschnitt(plan: KachelPlan, spalte: number, zeile: number): Ausschnitt {
  const [nw, nh] = plan.nutzMm;
  return {
    spalte,
    zeile,
    name: blattName(spalte, zeile),
    x: spalte * (nw - plan.ueberlappMm),
    y: zeile * (nh - plan.ueberlappMm),
    w: nw,
    h: nh,
  };
}

/** Alle Blätter, Reihe für Reihe (A1, B1, C1, dann A2 …). */
export function alleAusschnitte(plan: KachelPlan): Ausschnitt[] {
  const liste: Ausschnitt[] = [];
  for (let z = 0; z < plan.zeilen; z++) for (let s = 0; s < plan.spalten; s++) liste.push(ausschnitt(plan, s, z));
  return liste;
}

/**
 * Blätter sparen: Oft liegt das Motiv knapp über einer Blattgrenze.
 * Dann reicht es, das Motiv ein wenig kleiner zu machen (höchstens 10 %).
 * Gesucht wird die kleinste Blattzahl, und dafür das größte Motiv.
 * `rahmenMm` wird nicht mitverkleinert. Gibt den Faktor fürs Motiv zurück, oder null.
 */
export function sparVorschlag(
  breiteMm: number,
  hoeheMm: number,
  opt: KachelOptionen = {},
  rahmenMm = 0,
): { faktor: number; plan: KachelPlan } | null {
  const mb = breiteMm - 2 * rahmenMm;
  const mh = hoeheMm - 2 * rahmenMm;
  let bester: { faktor: number; plan: KachelPlan } | null = null;
  let wenigste = planeKacheln(breiteMm, hoeheMm, opt).blaetter;
  // in kleinen Schritten verkleinern; nur ein echter Gewinn zählt
  for (let i = 1; i <= 100; i++) {
    const f = 1 - i * 0.001;
    const plan = planeKacheln(mb * f + 2 * rahmenMm, mh * f + 2 * rahmenMm, opt);
    if (plan.blaetter < wenigste) {
      wenigste = plan.blaetter;
      bester = { faktor: Math.round(f * 1000) / 1000, plan };
    }
  }
  return bester;
}
