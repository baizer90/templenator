import { schritteAnbinden } from './schritte';
import { previewTones } from './core/stencil';
import { downloadBlob, renderSheet } from './core/export';
import { seitenGalerie } from './core/kacheldruck/vorschau';
import { FRAME_MM, registrationPoints, formatBreiteMm, planeKacheln, sheetSizeMm, sparVorschlag, type Papier, type Zielformat } from './core/layout';
import type { ProcessParams, ProcessResult } from './worker';
import { bruckeAnbinden, eingebettet, type Stand } from './app-bruecke';

// Am Handy kleiner rechnen, damit alles flüssig bleibt.
const SMALL_DEVICE =
  matchMedia('(max-width: 860px)').matches || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
const MAX_SIDE = SMALL_DEVICE ? 1200 : 1600;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const start = $('start');
const editor = $('editor');
const fileInput = $<HTMLInputElement>('file');
const preview = $<HTMLCanvasElement>('preview');
const overlay = $<HTMLCanvasElement>('cropOverlay');
const sheetsEl = $('sheets');
const thresholdsEl = $('thresholds');
const downloadsEl = $('downloads');
const orderEl = $('order');
const busyEl = $('busy');
const pageInfo = $('pageInfo');
const saveInfo = $('saveInfo');
const pagesEl = $('pages');
let format: Zielformat | 'eigen' = 'eigen';
const formatButtons = document.querySelectorAll<HTMLButtonElement>('[data-format]');
function setFormat(f: Zielformat | 'eigen') {
  format = f;
  formatButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.format === f)));
}
const pdfBtn = $<HTMLButtonElement>('pdf');

const inputs = {
  brightness: $<HTMLInputElement>('brightness'),
  contrast: $<HTMLInputElement>('contrast'),
  smooth: $<HTMLInputElement>('smooth'),
  levels: $<HTMLInputElement>('levels'),
  speck: $<HTMLInputElement>('speck'),
  widthCm: $<HTMLInputElement>('widthCm'),
  bridges: $<HTMLInputElement>('bridges'),
  bridgeMm: $<HTMLInputElement>('bridgeMm'),
  paper: $<HTMLSelectElement>('paper'),
  glueEdge: $<HTMLInputElement>('glueEdge'),
  cropMarks: $<HTMLInputElement>('cropMarks'),
  outline: $<HTMLInputElement>('outline'),
  autoLevels: $<HTMLInputElement>('autoLevels'),
};

// ---------- Hintergrund-Rechner ----------

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let nextId = 1;
const waiting = new Map<number, (msg: any) => void>();
worker.onmessage = (e) => {
  const cb = waiting.get(e.data.id);
  waiting.delete(e.data.id);
  if (e.data.type === 'error') {
    console.error(e.data.message);
    alert('Da ist etwas schiefgelaufen: ' + e.data.message);
  }
  cb?.(e.data);
};
function ask<T>(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve as (m: unknown) => void);
    worker.postMessage({ ...msg, id }, transfer);
  });
}

// ---------- Zustand ----------

let original: ImageData | null = null; // geladenes Bild (verkleinert)
let crop: { x: number; y: number; w: number; h: number } | null = null;
let current: ImageData | null = null; // zugeschnittenes Bild, mit dem gerechnet wird
let result: ProcessResult | null = null;
let thresholds: number[] | null = null;
let view: 'result' | 'original' = 'result';

// ---------- Bild laden ----------

function loadFile(file: File) {
  if (!file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file);
  bildLaden(url, () => URL.revokeObjectURL(url));
}

/** Bild öffnen (Datei oder gespeicherter Stand). "danach" kann Ausschnitt und Regler wiederherstellen. */
function bildLaden(url: string, aufraeumen?: () => void, danach?: () => void) {
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0, w, h);
    aufraeumen?.();
    original = ctx.getImageData(0, 0, w, h);
    crop = null;
    thresholds = null;
    start.hidden = true;
    editor.hidden = false;
    if (danach) danach();
    else applyCrop();
  };
  img.onerror = () => alert('Dieses Bild konnte nicht geöffnet werden.');
  img.src = url;
}

fileInput.addEventListener('change', () => fileInput.files?.[0] && loadFile(fileInput.files[0]));
document.addEventListener('dragover', (e) => {
  e.preventDefault();
  start.classList.add('over');
});
document.addEventListener('dragleave', () => start.classList.remove('over'));
document.addEventListener('drop', (e) => {
  e.preventDefault();
  start.classList.remove('over');
  const f = e.dataTransfer?.files?.[0];
  if (f) loadFile(f);
});
$('newImage').addEventListener('click', () => {
  fileInput.value = '';
  fileInput.click();
});

// ---------- Zuschneiden ----------

async function applyCrop(grenzenBehalten: number[] | null = null) {
  if (!original) return;
  const r = crop ?? { x: 0, y: 0, w: original.width, h: original.height };
  const c = document.createElement('canvas');
  c.width = original.width;
  c.height = original.height;
  c.getContext('2d')!.putImageData(original, 0, 0);
  const out = document.createElement('canvas');
  out.width = r.w;
  out.height = r.h;
  const octx = out.getContext('2d')!;
  octx.drawImage(c, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  current = octx.getImageData(0, 0, r.w, r.h);
  const copy = new Uint8ClampedArray(current.data);
  await ask({ type: 'image', data: copy, width: r.w, height: r.h }, [copy.buffer]);
  thresholds = grenzenBehalten;
  if (grenzenBehalten) buildThresholdSliders();
  run();
}

let cropping = false;
let drag: { x0: number; y0: number; x1: number; y1: number } | null = null;

function enterCrop() {
  if (!original) return;
  cropping = true;
  setView('original');
  preview.width = original.width;
  preview.height = original.height;
  preview.getContext('2d')!.putImageData(original, 0, 0);
  overlay.width = original.width;
  overlay.height = original.height;
  overlay.hidden = false;
  drag = crop ? { x0: crop.x, y0: crop.y, x1: crop.x + crop.w, y1: crop.y + crop.h } : null;
  drawOverlay();
  $('cropActions').hidden = false;
}
function leaveCrop() {
  cropping = false;
  overlay.hidden = true;
  $('cropActions').hidden = true;
  setView('result');
}
function drawOverlay() {
  const ctx = overlay.getContext('2d')!;
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  if (!drag) return;
  const x = Math.min(drag.x0, drag.x1);
  const y = Math.min(drag.y0, drag.y1);
  const w = Math.abs(drag.x1 - drag.x0);
  const h = Math.abs(drag.y1 - drag.y0);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, overlay.width, overlay.height);
  ctx.clearRect(x, y, w, h);
  ctx.strokeStyle = '#ff3333';
  ctx.lineWidth = Math.max(2, overlay.width / 300);
  ctx.strokeRect(x, y, w, h);
}
function toImageCoords(e: PointerEvent) {
  const r = overlay.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(overlay.width, ((e.clientX - r.left) / r.width) * overlay.width)),
    y: Math.max(0, Math.min(overlay.height, ((e.clientY - r.top) / r.height) * overlay.height)),
  };
}
overlay.addEventListener('pointerdown', (e) => {
  overlay.setPointerCapture(e.pointerId);
  const p = toImageCoords(e);
  drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
  drawOverlay();
});
overlay.addEventListener('pointermove', (e) => {
  if (!drag || !overlay.hasPointerCapture(e.pointerId)) return;
  const p = toImageCoords(e);
  drag.x1 = p.x;
  drag.y1 = p.y;
  requestAnimationFrame(drawOverlay);
});
$('cropStart').addEventListener('click', enterCrop);
$('cropCancel').addEventListener('click', leaveCrop);
$('cropApply').addEventListener('click', () => {
  if (drag && Math.abs(drag.x1 - drag.x0) > 20 && Math.abs(drag.y1 - drag.y0) > 20) {
    crop = {
      x: Math.round(Math.min(drag.x0, drag.x1)),
      y: Math.round(Math.min(drag.y0, drag.y1)),
      w: Math.round(Math.abs(drag.x1 - drag.x0)),
      h: Math.round(Math.abs(drag.y1 - drag.y0)),
    };
  }
  leaveCrop();
  applyCrop();
});
$('cropReset').addEventListener('click', () => {
  crop = null;
  if (cropping) leaveCrop();
  applyCrop();
});

// ---------- Rechnen ----------

function params(): ProcessParams {
  const levelCount = +inputs.levels.value;
  return {
    brightness: +inputs.brightness.value,
    contrast: +inputs.contrast.value,
    smooth: +inputs.smooth.value,
    autoLevels: inputs.autoLevels.checked,
    levelCount,
    thresholds: thresholds && thresholds.length === levelCount - 1 ? thresholds : null,
    speck: +inputs.speck.value,
    bridges: inputs.bridges.checked,
    bridgeMm: +inputs.bridgeMm.value,
    widthMm: widthMm(),
  };
}
function widthMm() {
  const v = +inputs.widthCm.value;
  return Math.max(50, Math.min(5000, (isFinite(v) && v > 0 ? v : 40) * 10));
}

// Immer nur eine Rechnung gleichzeitig; neue Wünsche ersetzen wartende.
let running = false;
let again = false;
async function run() {
  if (!current) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  busyEl.hidden = false;
  do {
    again = false;
    syncFormatWidth();
    const p = params();
    const res = await ask<ProcessResult>({ type: 'process', params: p });
    if (res.type !== 'process') break;
    const hadThresholds = thresholds?.length === res.thresholds.length;
    thresholds = res.thresholds;
    if (!hadThresholds) buildThresholdSliders();
    result = res;
    if (!again) render();
  } while (again);
  busyEl.hidden = true;
  running = false;
}

function buildThresholdSliders() {
  thresholdsEl.innerHTML = '';
  (thresholds ?? []).forEach((t, i) => {
    const label = document.createElement('label');
    label.textContent = `Grenze ${i + 1} `;
    const out = document.createElement('output');
    out.textContent = String(t);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '1';
    input.max = '254';
    input.value = String(t);
    input.addEventListener('input', () => {
      if (!thresholds) return;
      thresholds[i] = +input.value;
      out.textContent = input.value;
      run();
    });
    label.append(out, input);
    thresholdsEl.append(label);
  });
}

// ---------- Anzeige ----------

function setView(v: typeof view) {
  view = v;
  document.querySelectorAll('.tabs button').forEach((b) => {
    b.setAttribute('aria-selected', String((b as HTMLElement).dataset.view === v));
  });
  if (!cropping) drawPreview();
}

function drawPreview() {
  if (!current) return;
  preview.width = current.width;
  preview.height = current.height;
  const ctx = preview.getContext('2d')!;
  if (view === 'original' || !result) {
    ctx.putImageData(current, 0, 0);
    return;
  }
  const tones = previewTones(result.levelCount);
  const img = ctx.createImageData(result.width, result.height);
  const d = img.data;
  for (let i = 0; i < result.sprayed.length; i++) {
    const v = tones[result.sprayed[i]];
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

function render() {
  if (!result) return;
  drawPreview();
  const n = result.masks.length;
  orderEl.textContent =
    `So sprühst du: zuerst die ganze Fläche im hellsten Ton, dann Schablone 1 bis ${n}, jeweils dunkler. ` +
    `Die Vorschau zeigt das Ergebnis inklusive Stegen.`;
  sheetsEl.innerHTML = '';
  downloadsEl.innerHTML = '';
  result.masks.forEach((mask, i) => {
    const fig = document.createElement('figure');
    fig.append(thumbnail(mask, result!.bridgePixels[i], result!.islandMaps[i], result!.width, result!.height));
    const cap = document.createElement('figcaption');
    const left = result!.islandsAfter[i];
    const bridges = result!.bridgeCounts[i];
    let status: string;
    if (left > 0) status = `<span class="warn">${left === 1 ? '1 Insel fällt' : `${left} Inseln fallen`} heraus</span>`;
    else if (bridges > 0) status = `<span class="ok">${bridges} ${bridges === 1 ? 'Steg' : 'Stege'}, hält zusammen</span>`;
    else status = '<span class="ok">hält zusammen</span>';
    cap.innerHTML = `<strong>Schablone ${i + 1}</strong> · ${status}`;
    fig.append(cap);
    sheetsEl.append(fig);

    const svg = button(`SVG ${i + 1}`, () => downloadSvg(i));
    const png = button(`PNG ${i + 1}`, () => downloadPng(i));
    downloadsEl.append(svg, png);
  });
  updatePageInfo();
}

function button(text: string, onClick: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn btn-ghost';
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

/** Verkleinerte Vorschau einer Schablone: schwarz = ausschneiden, rot = Steg, gelb = fällt heraus. */
function thumbnail(mask: Uint8Array, bridge: Uint8Array, islands: Uint8Array, w: number, h: number) {
  const maxW = 420;
  const s = Math.min(1, maxW / w);
  const tw = Math.max(1, Math.round(w * s));
  const th = Math.max(1, Math.round(h * s));
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(tw, th);
  const d = img.data;
  for (let y = 0; y < th; y++) {
    const sy = Math.min(h - 1, Math.floor(y / s));
    for (let x = 0; x < tw; x++) {
      const sx = Math.min(w - 1, Math.floor(x / s));
      // Stege in der Umgebung sichtbar machen, auch wenn sie dünner als ein Vorschaupixel sind.
      let isBridge = false;
      const step = Math.ceil(1 / s);
      for (let yy = sy; yy < Math.min(h, sy + step) && !isBridge; yy++) {
        for (let xx = sx; xx < Math.min(w, sx + step); xx++) if (bridge[yy * w + xx]) { isBridge = true; break; }
      }
      const k = sy * w + sx;
      let r = 255, g = 255, b = 255;
      if (isBridge) [r, g, b] = [255, 51, 51];
      else if (islands[k]) [r, g, b] = [255, 196, 0];
      else if (mask[k]) r = g = b = 0;
      const o = (y * tw + x) * 4;
      d[o] = r;
      d[o + 1] = g;
      d[o + 2] = b;
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function updatePageInfo() {
  if (!result) return;
  const [tw, th] = sheetSizeMm(result.width, result.height, widthMm());
  const opt = { papier: inputs.paper.value as Papier, klebekante: inputs.glueEdge.checked };
  const plan = planeKacheln(tw, th, opt);
  const n = result.masks.length;
  const cm = (mm: number) => (mm / 10).toFixed(1).replace('.', ',').replace(',0', '');
  pageInfo.textContent =
    `Motiv ${cm(widthMm())} × ${cm((widthMm() * result.height) / result.width)} cm. ` +
    `Pro Schablone ${plan.blaetter} ${plan.blaetter === 1 ? 'Blatt' : 'Blätter'} ${plan.papier} ` +
    `${plan.quer ? 'quer' : 'hoch'} (${plan.spalten} × ${plan.zeilen}), insgesamt ${plan.blaetter * n + 1} Seiten mit Deckblatt.` +
    (inputs.glueEdge.checked ? '' : ' Tipp: Mit Klebekante halten Stege an den Blattkanten besser.');
  // Blätter sparen: Liegt das Motiv knapp über einer Blattgrenze, reicht oft ein etwas kleineres Motiv.
  const spar = sparVorschlag(tw, th, opt, FRAME_MM);
  if (spar) {
    const neueBreite = Math.floor((spar.plan.gesamtMm[0] - 2 * FRAME_MM)) / 10;
    saveInfo.hidden = false;
    saveInfo.innerHTML = `Tipp: Mit ${cm(neueBreite * 10)} cm Breite reichen ${spar.plan.blaetter} statt ${plan.blaetter} Blätter pro Schablone. <button type="button" class="btn btn-ghost" id="saveSheets">Blätter sparen</button>`;
    $('saveSheets').addEventListener('click', () => {
      inputs.widthCm.value = String(neueBreite);
      setFormat('eigen');
      run();
    });
  } else saveInfo.hidden = true;
  drawPrintPages(plan);
}

// Druckseiten-Vorschau: jede Schablone als Bild in Bildgröße, einmal pro Ergebnis
let maskCanvases: HTMLCanvasElement[] = [];
let maskSource: ProcessResult | null = null;
function drawPrintPages(plan: ReturnType<typeof planeKacheln>) {
  if (!result) return;
  if (maskSource !== result) {
    maskSource = result;
    maskCanvases = result.masks.map((mask) => {
      const c = document.createElement('canvas');
      c.width = result!.width;
      c.height = result!.height;
      const cx = c.getContext('2d')!;
      const img = cx.createImageData(c.width, c.height);
      for (let i = 0; i < mask.length; i++) if (mask[i]) img.data[i * 4 + 3] = 255; // schwarz = ausschneiden
      cx.putImageData(img, 0, 0);
      return c;
    });
  }
  const wMm = widthMm();
  const hMm = (wMm * result.height) / result.width;
  const [tw, th] = sheetSizeMm(result.width, result.height, wMm);
  const marks = registrationPoints(tw, th);
  const n = maskCanvases.length;
  seitenGalerie(
    pagesEl,
    plan,
    (ctx, d) => {
      ctx.drawImage(maskCanvases[d], FRAME_MM, FRAME_MM, wMm, hMm);
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 0.5;
      for (const [x, y] of marks) {
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.moveTo(x - 6, y);
        ctx.lineTo(x + 6, y);
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x, y + 6);
        ctx.stroke();
      }
    },
    { durchgaenge: n, durchgangName: (i) => `Schablone ${i + 1} von ${n}` },
  );
}

/** Zielgröße gewählt: Motivbreite so setzen, dass Motiv + Rahmen in das Format passen. */
function syncFormatWidth() {
  if (!current || format === 'eigen') return;
  inputs.widthCm.value = String(formatBreiteMm(current.width, current.height, format) / 10);
}
function applyFormat() {
  syncFormatWidth();
  run();
}

// ---------- Export ----------

async function downloadPdf() {
  if (!result) return;
  pdfBtn.disabled = true;
  const old = pdfBtn.textContent;
  pdfBtn.textContent = 'PDF wird erstellt …';
  try {
    const res = await ask<{ type: string; bytes: Uint8Array }>({
      type: 'pdf',
      widthMm: widthMm(),
      options: {
        paper: inputs.paper.value,
        glueEdge: inputs.glueEdge.checked,
        cropMarks: inputs.cropMarks.checked,
        outline: inputs.outline.checked,
      },
    });
    if (res.type === 'pdf') {
      downloadBlob(new Blob([res.bytes as BlobPart], { type: 'application/pdf' }), 'templenator-schablonen.pdf');
    }
  } finally {
    pdfBtn.disabled = false;
    pdfBtn.textContent = old;
  }
}

async function downloadSvg(i: number) {
  if (!result) return;
  const res = await ask<{ type: string; svg: string }>({ type: 'svg', index: i, widthMm: widthMm() });
  if (res.type === 'svg') {
    downloadBlob(new Blob([res.svg], { type: 'image/svg+xml' }), `templenator-schablone-${i + 1}-von-${result.masks.length}.svg`);
  }
}

function downloadPng(i: number) {
  if (!result) return;
  const sheet = renderSheet(
    { mask: result.masks[i], width: result.width, height: result.height, index: i + 1, total: result.masks.length },
    false,
  );
  sheet.toBlob((blob) => blob && downloadBlob(blob, `templenator-schablone-${i + 1}-von-${result!.masks.length}.png`), 'image/png');
}

pdfBtn.addEventListener('click', downloadPdf);

// ---------- Bedienelemente verbinden ----------

document.querySelectorAll<HTMLOutputElement>('output[data-for]').forEach((out) => {
  const input = inputs[out.dataset.for as keyof typeof inputs] as HTMLInputElement;
  const sync = () => (out.textContent = input.value);
  sync();
  input.addEventListener('input', sync);
  input.addEventListener('sync', sync);
});

for (const el of [inputs.brightness, inputs.contrast, inputs.smooth, inputs.speck, inputs.bridgeMm]) {
  el.addEventListener('input', run);
}
inputs.bridges.addEventListener('change', run);
inputs.autoLevels.addEventListener('change', run);

// ---------- Voreinstellungen ----------

const PRESETS: Record<string, Partial<Record<'brightness' | 'contrast' | 'smooth' | 'levels' | 'speck', number>> & { autoLevels: boolean }> = {
  // Gesichter: flaue Fotos strecken, Haut glätten, 4 Stufen für Licht, Halbschatten, Schatten, Tiefen
  portrait: { brightness: 0, contrast: 15, smooth: 3, levels: 4, speck: 80, autoLevels: true },
  // Logos und Schrift: harte Kanten, zwei Stufen
  logo: { brightness: 0, contrast: 60, smooth: 1, levels: 2, speck: 20, autoLevels: true },
  standard: { brightness: 0, contrast: 20, smooth: 2, levels: 3, speck: 40, autoLevels: false },
};
document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => {
  b.addEventListener('click', () => {
    const preset = PRESETS[b.dataset.preset!];
    for (const key of ['brightness', 'contrast', 'smooth', 'levels', 'speck'] as const) {
      const v = preset[key];
      if (v === undefined) continue;
      inputs[key].value = String(v);
      inputs[key].dispatchEvent(new Event('sync'));
    }
    inputs.autoLevels.checked = preset.autoLevels;
    document.querySelectorAll('[data-preset]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    thresholds = null;
    run();
  });
});
inputs.widthCm.addEventListener('change', () => {
  setFormat('eigen');
  run();
});
formatButtons.forEach((b) =>
  b.addEventListener('click', () => {
    setFormat(b.dataset.format as Zielformat | 'eigen');
    applyFormat();
  }),
);
inputs.glueEdge.addEventListener('change', updatePageInfo);
inputs.levels.addEventListener('input', () => {
  thresholds = null;
  run();
});
inputs.paper.addEventListener('change', updatePageInfo);
$('auto').addEventListener('click', () => {
  thresholds = null;
  run();
});
document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => {
  b.addEventListener('click', () => {
    if (cropping) leaveCrop();
    setView(b.dataset.view as typeof view);
  });
});

// Schritte als Reiter am Handy (src/schritte.ts)
schritteAnbinden();

// ---------- Im Atelier der App speichern (nur eingebettet als Stencla) ----------

/** Regler und Schalter, die zum Stand gehören (ohne Papier-Optionen, die sind Geschmack). */
const STAND_FELDER = Object.keys(inputs) as (keyof typeof inputs)[];

function standHolen(): { stand: Stand; vorschau: string } | null {
  if (!original || !current || !result) return null;
  const c = document.createElement('canvas');
  c.width = original.width;
  c.height = original.height;
  c.getContext('2d')!.putImageData(original, 0, 0);
  const einstellungen: Stand['einstellungen'] = {};
  for (const k of STAND_FELDER) {
    const el = inputs[k];
    einstellungen[k] = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
  }
  return {
    stand: {
      version: 1,
      bild: c.toDataURL('image/jpeg', 0.85),
      ausschnitt: crop
        ? { x: crop.x / original.width, y: crop.y / original.height, w: crop.w / original.width, h: crop.h / original.height }
        : null,
      grenzen: thresholds ? [...thresholds] : null,
      format,
      einstellungen,
    },
    vorschau: ergebnisBild(),
  };
}

/** Vorschau fürs Atelier: das gesprühte Ergebnis, höchstens 900 px breit. */
function ergebnisBild(): string {
  const r = result!;
  const tones = previewTones(r.levelCount);
  const voll = document.createElement('canvas');
  voll.width = r.width;
  voll.height = r.height;
  const vctx = voll.getContext('2d')!;
  const img = vctx.createImageData(r.width, r.height);
  for (let i = 0; i < r.sprayed.length; i++) {
    const v = tones[r.sprayed[i]];
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  vctx.putImageData(img, 0, 0);
  const s = Math.min(1, 900 / Math.max(r.width, r.height));
  const klein = document.createElement('canvas');
  klein.width = Math.round(r.width * s);
  klein.height = Math.round(r.height * s);
  klein.getContext('2d')!.drawImage(voll, 0, 0, klein.width, klein.height);
  return klein.toDataURL('image/jpeg', 0.85);
}

function standLaden(st: Stand) {
  bildLaden(st.bild, undefined, () => {
    for (const k of STAND_FELDER) {
      const v = st.einstellungen?.[k];
      if (v === undefined) continue;
      const el = inputs[k];
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = !!v;
      else el.value = String(v);
      el.dispatchEvent(new Event('sync'));
    }
    setFormat((st.format as Zielformat | 'eigen') || 'eigen');
    const a = st.ausschnitt;
    crop = a && original
      ? { x: Math.round(a.x * original.width), y: Math.round(a.y * original.height), w: Math.round(a.w * original.width), h: Math.round(a.h * original.height) }
      : null;
    const grenzen = st.grenzen && st.grenzen.length === +inputs.levels.value - 1 ? st.grenzen : null;
    applyCrop(grenzen);
  });
}

const bruecke = bruckeAnbinden({ standHolen, standLaden });
const atelierKnopf = document.getElementById('atelier');
if (atelierKnopf && eingebettet) {
  atelierKnopf.hidden = false;
  atelierKnopf.addEventListener('click', () => bruecke.speichern());
}
