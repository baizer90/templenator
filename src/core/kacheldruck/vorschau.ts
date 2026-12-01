// Kacheldruck: Vorschau der Druckseiten. Jede Seite so, wie sie aus dem Drucker kommt,
// als kleines Bild. Antippen zeigt sie groß, mit Blättern vor und zurück.
// Gemeinsamer Baustein für Rastara (abatehate-app) und Stencla (Repo templenator).
// Die Datei liegt in beiden Repos gleich. Wer sie ändert, ändert sie bitte in beiden.

import { RAND_MM, alleAusschnitte, type Ausschnitt, type KachelPlan } from './plan';

/** Malt den Inhalt der ganzen Fläche. Der Pinsel rechnet schon in Millimetern der Fläche. */
export type Maler = (ctx: CanvasRenderingContext2D, durchgang: number) => void;

export interface GalerieOptionen {
  durchgaenge?: number;
  durchgangName?: (i: number) => string;
}

/** Zeichnet eine Druckseite auf ein Canvas. `pxProMm` bestimmt die Größe. */
export function blattMalen(cv: HTMLCanvasElement, plan: KachelPlan, a: Ausschnitt, malen: Maler, durchgang: number, pxProMm: number): void {
  const [bw, bh] = plan.blattMm;
  const [nw, nh] = plan.nutzMm;
  cv.width = Math.round(bw * pxProMm);
  cv.height = Math.round(bh * pxProMm);
  const ctx = cv.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.scale(pxProMm, pxProMm);

  // Inhalt nur in der bedruckbaren Fläche
  ctx.save();
  ctx.beginPath();
  ctx.rect(RAND_MM, RAND_MM, nw, nh);
  ctx.clip();
  ctx.translate(RAND_MM - a.x, RAND_MM - a.y);
  malen(ctx, durchgang);
  ctx.restore();

  const linie = Math.max(0.25, 1 / pxProMm);
  ctx.strokeStyle = '#8c8c8c';
  ctx.lineWidth = linie;
  ctx.strokeRect(RAND_MM, RAND_MM, nw, nh);

  // Klebekante gestrichelt
  const k = plan.ueberlappMm;
  if (k > 0) {
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    if (a.spalte > 0) { ctx.moveTo(RAND_MM + k, RAND_MM); ctx.lineTo(RAND_MM + k, RAND_MM + nh); }
    if (a.zeile > 0) { ctx.moveTo(RAND_MM, RAND_MM + k); ctx.lineTo(RAND_MM + nw, RAND_MM + k); }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Blattname oben links im Rand
  ctx.fillStyle = '#ff3333';
  ctx.font = `700 5.5px 'Space Grotesk', sans-serif`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(a.name, RAND_MM + 3, RAND_MM - 1.8);
}

/**
 * Baut in `el` die Vorschau aller Druckseiten (kleine Bilder, nummeriert).
 * Gibt die Zahl der Seiten zurück (ohne Deckblatt).
 */
export function seitenGalerie(el: HTMLElement, plan: KachelPlan, malen: Maler, o: GalerieOptionen = {}): number {
  const n = o.durchgaenge ?? 1;
  const blaetter = alleAusschnitte(plan);
  const seiten: { a: Ausschnitt; d: number; titel: string }[] = [];
  for (let d = 0; d < n; d++) {
    for (const a of blaetter) {
      seiten.push({ a, d, titel: `Blatt ${a.name}${n > 1 ? ` · ${o.durchgangName?.(d) ?? `Durchgang ${d + 1}`}` : ''}` });
    }
  }
  el.innerHTML = '';
  el.classList.add('kachel-galerie');
  let gruppe: HTMLElement | null = null;
  seiten.forEach((s, i) => {
    if (n > 1 && (i === 0 || seiten[i - 1].d !== s.d)) {
      const h = document.createElement('p');
      h.className = 'kachel-galerie-titel';
      h.textContent = o.durchgangName?.(s.d) ?? `Durchgang ${s.d + 1}`;
      el.append(h);
      gruppe = null;
    }
    if (!gruppe) {
      gruppe = document.createElement('div');
      gruppe.className = 'kachel-galerie-raster';
      gruppe.style.gridTemplateColumns = `repeat(${plan.spalten}, minmax(0, 1fr))`;
      el.append(gruppe);
    }
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'kachel-seite';
    knopf.setAttribute('aria-label', `${s.titel} groß zeigen`);
    const cv = document.createElement('canvas');
    blattMalen(cv, plan, s.a, malen, s.d, 0.55);
    const name = document.createElement('span');
    name.textContent = s.a.name;
    knopf.append(cv, name);
    knopf.addEventListener('click', () => grossZeigen(seiten, i, plan, malen));
    gruppe.append(knopf);
  });
  return seiten.length;
}

/** Eine Seite groß, mit vor und zurück. */
function grossZeigen(seiten: { a: Ausschnitt; d: number; titel: string }[], start: number, plan: KachelPlan, malen: Maler) {
  let i = start;
  const dlg = document.createElement('dialog');
  dlg.className = 'kachel-gross';
  dlg.innerHTML = `
    <div class="kachel-gross-kopf"><strong data-titel></strong><button type="button" data-zu aria-label="Schließen">✕</button></div>
    <canvas></canvas>
    <div class="kachel-gross-fuss">
      <button type="button" data-zurueck>← Vorheriges Blatt</button>
      <span data-nr></span>
      <button type="button" data-weiter>Nächstes Blatt →</button>
    </div>`;
  document.body.append(dlg);
  const cv = dlg.querySelector('canvas')!;
  const zeigen = () => {
    const s = seiten[i];
    const [bw, bh] = plan.blattMm;
    const px = Math.max(1, Math.min((window.innerWidth - 48) / bw, (window.innerHeight - 170) / bh, 4));
    blattMalen(cv, plan, s.a, malen, s.d, px);
    dlg.querySelector('[data-titel]')!.textContent = s.titel;
    dlg.querySelector('[data-nr]')!.textContent = `Seite ${i + 1} von ${seiten.length}`;
  };
  const weg = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('[data-zu]')!.addEventListener('click', weg);
  dlg.querySelector('[data-zurueck]')!.addEventListener('click', () => { i = (i - 1 + seiten.length) % seiten.length; zeigen(); });
  dlg.querySelector('[data-weiter]')!.addEventListener('click', () => { i = (i + 1) % seiten.length; zeigen(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) weg(); });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('keydown', (e) => {
    // Escape schließt nur die große Ansicht, nicht das Fenster dahinter
    if (e.key === 'Escape') e.stopPropagation();
    if (e.key === 'ArrowRight') { i = (i + 1) % seiten.length; zeigen(); }
    if (e.key === 'ArrowLeft') { i = (i - 1 + seiten.length) % seiten.length; zeigen(); }
  });
  zeigen();
  dlg.showModal();
}
