// Kacheldruck als PDF: Deckblatt mit Lageplan, dann ein A4-Blatt nach dem anderen.
// Gemeinsamer Baustein für Rastara (abatehate-app) und Stencla (Repo templenator).
// Die Datei liegt in beiden Repos gleich. Wer sie ändert, ändert sie bitte in beiden.
//
// Was das Werkzeug auf die Blätter malt (Foto, Umriss, Schablone), gibt es selbst
// über `inhalt` vor. Dieser Baustein kümmert sich um alles drumherum:
// weißer Rand, Schnittmarken, Klebekante, Blattname, Nachbarn, Deckblatt.

import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { FORMAT_MM, PT, RAND_MM, alleAusschnitte, ausschnitt, type Ausschnitt, type KachelPlan } from './plan';

const SCHWARZ = rgb(0.067, 0.067, 0.067);
const ROT = rgb(1, 0.2, 0.2);
const GRAU = rgb(0.55, 0.55, 0.55);
const WEISS = rgb(1, 1, 1);

export interface Hilfe {
  doc: PDFDocument;
  /** Nummer des Durchgangs (z. B. Schablone), ab 0 */
  durchgang: number;
  /** Lage des Punkts (0, 0) der Fläche auf dem Blatt, in Punkten (für drawSvgPath, y nach unten) */
  ox: number;
  oy: number;
}

export interface KachelPdfOptionen {
  plan: KachelPlan;
  /** Name des Werkzeugs, z. B. „Rastara“ */
  werkzeug: string;
  titel: string;
  schnittmarken: boolean;
  /** Schritte auf dem Deckblatt */
  anleitung: string[];
  /** Mehrere Durchgänge, z. B. eine Schablone pro Farbe. Standard: 1 */
  durchgaenge?: number;
  durchgangName?: (i: number) => string;
  /** Kleines Bild der Fläche für den Lageplan. Rechteck in Punkten, Ursprung unten links. */
  vorschau?: (seite: PDFPage, x: number, y: number, w: number, h: number, doc: PDFDocument) => void | Promise<void>;
  /** Malt den Inhalt eines Blatts. Alles außerhalb der bedruckbaren Fläche wird danach weiß abgedeckt. */
  inhalt: (seite: PDFPage, a: Ausschnitt, hilfe: Hilfe) => void | Promise<void>;
}

/** Die Standardschrift im PDF kennt nur westeuropäische Zeichen. Alles andere fällt weg. */
export function pdfText(t: string): string {
  return t.replace(/[^\x20-\x7E\xA0-\xFF„“”‚‘’–—…•€]/g, '').trim();
}

/** Erzeugt das ganze PDF. */
export async function kachelPdf(o: KachelPdfOptionen): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfText(`${o.werkzeug}: ${o.titel}`));
  doc.setCreator('abatehate.art');
  const schrift = await doc.embedFont(StandardFonts.Helvetica);
  const fett = await doc.embedFont(StandardFonts.HelveticaBold);

  await deckblatt(doc, schrift, fett, o);

  const n = o.durchgaenge ?? 1;
  const [bw, bh] = o.plan.blattMm;
  for (let d = 0; d < n; d++) {
    for (const a of alleAusschnitte(o.plan)) {
      const seite = doc.addPage([bw * PT, bh * PT]);
      const ox = (RAND_MM - a.x) * PT;
      const oy = (bh - RAND_MM + a.y) * PT;
      await o.inhalt(seite, a, { doc, durchgang: d, ox, oy });
      drumherum(seite, schrift, fett, o, a, d);
    }
  }
  return doc.save();
}

/** Rand, Schnittmarken, Klebekante und Beschriftung eines Blatts. */
function drumherum(seite: PDFPage, schrift: PDFFont, fett: PDFFont, o: KachelPdfOptionen, a: Ausschnitt, d: number) {
  const { plan } = o;
  const [bw, bh] = plan.blattMm;
  const [nw, nh] = plan.nutzMm;
  const r = RAND_MM * PT;
  const W = bw * PT;
  const H = bh * PT;
  // Weißer Rand (das Motiv darf nicht hineinragen)
  // (etwas über das Blatt hinaus, damit am Papierrand kein Streifen bleibt)
  const ue = 20;
  seite.drawRectangle({ x: -ue, y: -ue, width: W + 2 * ue, height: r + ue, color: WEISS });
  seite.drawRectangle({ x: -ue, y: H - r, width: W + 2 * ue, height: r + ue, color: WEISS });
  seite.drawRectangle({ x: -ue, y: -ue, width: r + ue, height: H + 2 * ue, color: WEISS });
  seite.drawRectangle({ x: W - r, y: -ue, width: r + ue, height: H + 2 * ue, color: WEISS });

  const links = r;
  const rechts = r + nw * PT;
  const unten = r;
  const oben = r + nh * PT;

  // Feine Linie um die bedruckbare Fläche, damit man sieht, wo das Bild endet
  seite.drawRectangle({ x: links, y: unten, width: nw * PT, height: nh * PT, borderColor: GRAU, borderWidth: 0.25 });

  // Schnittmarken: kurze Striche im Rand, genau in Verlängerung der Bildkanten
  if (o.schnittmarken) {
    const a1 = 1.5 * PT;
    const a2 = 6.5 * PT;
    const strich = (x1: number, y1: number, x2: number, y2: number) =>
      seite.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.5, color: SCHWARZ });
    for (const x of [links, rechts]) {
      strich(x, unten - a1, x, unten - a2);
      strich(x, oben + a1, x, oben + a2);
    }
    for (const y of [unten, oben]) {
      strich(links - a1, y, links - a2, y);
      strich(rechts + a1, y, rechts + a2, y);
    }
  }

  // Klebekante: Streifen links und oben. Hier kommt das Nachbarblatt darüber.
  const k = plan.ueberlappMm * PT;
  if (k > 0) {
    const strich = { thickness: 0.5, color: GRAU, dashArray: [3, 3] };
    const klein = 5.5;
    if (a.spalte > 0) {
      seite.drawLine({ start: { x: links + k, y: unten }, end: { x: links + k, y: oben }, ...strich });
      seite.drawText('Klebekante: hier liegt das Blatt links drüber', {
        x: links + k / 2 + klein / 3, y: unten + 20, size: klein, font: schrift, color: GRAU, rotate: degrees(90),
      });
    }
    if (a.zeile > 0) {
      seite.drawLine({ start: { x: links, y: oben - k }, end: { x: rechts, y: oben - k }, ...strich });
      seite.drawText('Klebekante: hier liegt das Blatt darüber', {
        x: links + 20, y: oben - k / 2 - klein / 3, size: klein, font: schrift, color: GRAU,
      });
    }
  }

  // Blattname groß oben links, dazu was es ist
  const durch = o.durchgaenge && o.durchgaenge > 1 ? ` · ${o.durchgangName?.(d) ?? `Durchgang ${d + 1}`}` : '';
  const ty = H - r + 2.2 * PT;
  seite.drawText(a.name, { x: links + 3 * PT, y: ty, size: 11, font: fett, color: ROT });
  seite.drawText(
    pdfText(`${o.werkzeug} · ${o.titel}${durch} · Spalte ${a.spalte + 1} von ${plan.spalten}, Reihe ${a.zeile + 1} von ${plan.zeilen} · mit 100 % drucken`),
    { x: links + 3 * PT + fett.widthOfTextAtSize(a.name, 11) + 6, y: ty, size: 6.5, font: schrift, color: SCHWARZ },
  );

  // Nachbarn an den Rändern: So weiß man beim Zusammenlegen, was wohin gehört
  const groesse = 6.5;
  const nachbar = (s: number, z: number) =>
    s >= 0 && z >= 0 && s < plan.spalten && z < plan.zeilen ? ausschnitt(plan, s, z).name : '';
  const unterText = nachbar(a.spalte, a.zeile + 1);
  if (unterText) {
    const t = `unten: ${unterText}`;
    seite.drawText(t, { x: W / 2 - schrift.widthOfTextAtSize(t, groesse) / 2, y: r - 5 * PT, size: groesse, font: schrift, color: SCHWARZ });
  }
  const rechtsText = nachbar(a.spalte + 1, a.zeile);
  if (rechtsText) {
    const t = `rechts: ${rechtsText}`;
    seite.drawText(t, { x: W - r + 5 * PT, y: H / 2 - schrift.widthOfTextAtSize(t, groesse) / 2, size: groesse, font: schrift, color: SCHWARZ, rotate: degrees(90) });
  }
  const linksText = nachbar(a.spalte - 1, a.zeile);
  if (linksText) {
    const t = `links: ${linksText}`;
    seite.drawText(t, { x: r - 3 * PT, y: H / 2 - schrift.widthOfTextAtSize(t, groesse) / 2, size: groesse, font: schrift, color: SCHWARZ, rotate: degrees(90) });
  }
}

/** Deckblatt: Größe, Anzahl Blätter, Lageplan mit allen Blattnamen, Anleitung, Prüfbalken. */
async function deckblatt(doc: PDFDocument, schrift: PDFFont, fett: PDFFont, o: KachelPdfOptionen) {
  const { plan } = o;
  const [pw, ph] = FORMAT_MM.A4;
  const seite = doc.addPage([pw * PT, ph * PT]);
  const rand = 18 * PT;
  let y = (ph - 22) * PT;
  const breite = (pw - 36) * PT;
  const zeile = (t: string, groesse = 10, f = schrift, farbe = SCHWARZ) => {
    // lange Zeilen selbst umbrechen
    for (const teil of umbrechen(pdfText(t), f, groesse, breite)) {
      seite.drawText(teil, { x: rand, y, size: groesse, font: f, color: farbe });
      y -= groesse * 1.45;
    }
    y -= groesse * 0.15;
  };
  zeile(`${o.werkzeug} · Großformat drucken`, 18, fett, ROT);
  zeile(o.titel, 12, fett);
  y -= 4;
  const [gb, gh] = plan.gesamtMm;
  const n = o.durchgaenge ?? 1;
  zeile(`Fertige Größe: ${(gb / 10).toFixed(1).replace('.', ',')} × ${(gh / 10).toFixed(1).replace('.', ',')} cm`);
  zeile(
    `${plan.blaetter} ${plan.blaetter === 1 ? 'Blatt' : 'Blätter'} ${plan.papier} ${plan.quer ? 'quer' : 'hoch'} ` +
      `(${plan.spalten} Spalten × ${plan.zeilen} Reihen)` +
      (n > 1 ? `, das ${n}-mal: ${n * plan.blaetter} Blätter insgesamt` : '') +
      (plan.ueberlappMm > 0 ? `, mit ${plan.ueberlappMm} mm Klebekante` : ', ohne Klebekante'),
  );
  y -= 8;

  // Lageplan
  const step = [plan.nutzMm[0] - plan.ueberlappMm, plan.nutzMm[1] - plan.ueberlappMm];
  const deckB = plan.spalten * step[0] + plan.ueberlappMm;
  const deckH = plan.zeilen * step[1] + plan.ueberlappMm;
  const platzB = (pw - 36) * PT;
  const platzH = 110 * PT;
  const m = Math.min(platzB / deckB, platzH / deckH);
  const x0 = rand;
  const yOben = y;
  if (o.vorschau) await o.vorschau(seite, x0, yOben - gh * m, gb * m, gh * m, doc);
  for (let z = 0; z < plan.zeilen; z++) {
    for (let s = 0; s < plan.spalten; s++) {
      const bx = s * step[0];
      const by = z * step[1];
      const bb = step[0] + (s === plan.spalten - 1 ? plan.ueberlappMm : 0);
      const bhh = step[1] + (z === plan.zeilen - 1 ? plan.ueberlappMm : 0);
      seite.drawRectangle({
        x: x0 + bx * m, y: yOben - (by + bhh) * m, width: bb * m, height: bhh * m,
        borderColor: ROT, borderWidth: 0.8,
      });
      const name = ausschnitt(plan, s, z).name;
      const g = Math.max(6, Math.min(14, (Math.min(bb, bhh) * m) / 3));
      const tb = fett.widthOfTextAtSize(name, g);
      seite.drawRectangle({ x: x0 + (bx + bb / 2) * m - tb / 2 - 2, y: yOben - (by + bhh / 2) * m - g / 2 - 1, width: tb + 4, height: g + 2, color: WEISS });
      seite.drawText(name, { x: x0 + (bx + bb / 2) * m - tb / 2, y: yOben - (by + bhh / 2) * m - g / 2 + 1, size: g, font: fett, color: ROT });
    }
  }
  y = yOben - deckH * m - 22;

  zeile('So geht es', 12, fett, ROT);
  o.anleitung.forEach((t, i) => zeile(`${i + 1}. ${t}`, 9.5));

  // Prüfbalken: nach dem Druck nachmessen
  const balkenY = 16 * PT;
  seite.drawRectangle({ x: rand, y: balkenY, width: 50 * PT, height: 2.5 * PT, color: SCHWARZ });
  seite.drawText('Dieser Balken muss genau 5 cm lang sein. Sonst nicht mit 100 % gedruckt.', {
    x: rand + 54 * PT, y: balkenY + 1, size: 8, font: schrift, color: SCHWARZ,
  });
}

/** Teilt einen Text in Zeilen, die nicht breiter als `max` Punkte sind. */
function umbrechen(text: string, f: PDFFont, groesse: number, max: number): string[] {
  const zeilen: string[] = [];
  let jetzt = '';
  for (const wort of text.split(' ')) {
    const probe = jetzt ? `${jetzt} ${wort}` : wort;
    if (jetzt && f.widthOfTextAtSize(probe, groesse) > max) {
      zeilen.push(jetzt);
      jetzt = wort;
    } else jetzt = probe;
  }
  if (jetzt) zeilen.push(jetzt);
  return zeilen;
}

/** Die üblichen Schritte für das Deckblatt. Werkzeuge hängen eigene an. */
export function grundAnleitung(plan: KachelPlan): string[] {
  const schritte = [
    'Drucken mit 100 % oder „Tatsächliche Größe“, nicht „An Seite anpassen“. Den 5-cm-Balken unten nachmessen.',
    'Blätter nach dem Lageplan auslegen: Buchstabe = Spalte von links, Zahl = Reihe von oben. Am Rand steht jeweils, welches Blatt daneben kommt.',
  ];
  if (plan.ueberlappMm > 0) {
    schritte.push(
      'Bei jedem Blatt den weißen Rand rechts und unten an den Schnittmarken abschneiden.',
      `Das Blatt dann so über den rechten bzw. unteren Nachbarn legen, dass die Kante auf der gestrichelten Linie liegt (${plan.ueberlappMm} mm Klebekante). Festkleben.`,
    );
  } else {
    schritte.push('Den weißen Rand an den Schnittmarken abschneiden, wo zwei Blätter aneinanderstoßen. Blätter Kante an Kante legen und hinten mit Klebeband verbinden.');
  }
  return schritte;
}
