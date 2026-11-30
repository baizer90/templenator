import './style.css';
import {
  autoThresholds,
  blur,
  despeckle,
  findIslands,
  previewTones,
  quantize,
  stencilMasks,
  toGray,
  type Gray,
} from './core/stencil';
import { downloadCanvas, renderSheet } from './core/export';

const MAX_SIDE = 1600;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const start = $('start');
const editor = $('editor');
const fileInput = $<HTMLInputElement>('file');
const preview = $<HTMLCanvasElement>('preview');
const sheetsEl = $('sheets');
const thresholdsEl = $('thresholds');
const downloadsEl = $('downloads');
const orderEl = $('order');

const sliders = {
  brightness: $<HTMLInputElement>('brightness'),
  contrast: $<HTMLInputElement>('contrast'),
  smooth: $<HTMLInputElement>('smooth'),
  levels: $<HTMLInputElement>('levels'),
  speck: $<HTMLInputElement>('speck'),
};
const islandsBox = $<HTMLInputElement>('islands');

interface State {
  source: ImageData | null;
  gray: Gray | null;
  thresholds: number[];
  view: 'result' | 'original';
  masks: Uint8Array[];
  islands: { islands: Uint8Array; count: number }[];
}
const state: State = { source: null, gray: null, thresholds: [], view: 'result', masks: [], islands: [] };

// ---------- Bild laden ----------

function loadFile(file: File) {
  if (!file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file);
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
    URL.revokeObjectURL(url);
    state.source = ctx.getImageData(0, 0, w, h);
    start.hidden = true;
    editor.hidden = false;
    prepare(true);
  };
  img.onerror = () => alert('Dieses Bild konnte nicht geöffnet werden.');
  img.src = url;
}

fileInput.addEventListener('change', () => fileInput.files?.[0] && loadFile(fileInput.files[0]));
for (const ev of ['dragover', 'dragenter']) {
  document.addEventListener(ev, (e) => {
    e.preventDefault();
    start.classList.add('over');
  });
}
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

// ---------- Verarbeitung ----------

/** Graustufenbild neu berechnen (bei Helligkeit, Kontrast, Glätten). */
function prepare(resetThresholds: boolean) {
  const src = state.source;
  if (!src) return;
  const gray = toGray(src.data, src.width, src.height, +sliders.brightness.value, +sliders.contrast.value);
  state.gray = blur(gray, +sliders.smooth.value);
  if (resetThresholds || state.thresholds.length !== +sliders.levels.value - 1) {
    state.thresholds = autoThresholds(state.gray, +sliders.levels.value);
    buildThresholdSliders();
  }
  compute();
}

function buildThresholdSliders() {
  thresholdsEl.innerHTML = '';
  state.thresholds.forEach((t, i) => {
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
      state.thresholds[i] = +input.value;
      out.textContent = input.value;
      schedule(compute);
    });
    label.append(out, input);
    thresholdsEl.append(label);
  });
}

function compute() {
  const g = state.gray;
  if (!g) return;
  const levelCount = state.thresholds.length + 1;
  const levels = despeckle(quantize(g, state.thresholds), g.width, g.height, +sliders.speck.value);
  state.masks = stencilMasks(levels, levelCount);
  state.islands = state.masks.map((m) => findIslands(m, g.width, g.height));
  drawPreview(levels, levelCount);
  drawSheets();
}

// ---------- Anzeige ----------

let lastLevels: Uint8Array | null = null;
let lastLevelCount = 0;

function drawPreview(levels: Uint8Array, levelCount: number) {
  lastLevels = levels;
  lastLevelCount = levelCount;
  const src = state.source!;
  preview.width = src.width;
  preview.height = src.height;
  const ctx = preview.getContext('2d')!;
  if (state.view === 'original') {
    ctx.putImageData(src, 0, 0);
  } else {
    const tones = previewTones(levelCount);
    const img = ctx.createImageData(src.width, src.height);
    for (let i = 0; i < levels.length; i++) {
      const v = tones[levels[i]];
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  orderEl.textContent =
    `So sprühst du: Zuerst die ganze Fläche im hellsten Ton, dann Schablone 1 bis ${levelCount - 1} ` +
    `nacheinander, jeweils dunkler. Richte jede Schablone an den Passermarken in den Ecken aus.`;
}

function drawSheets() {
  const g = state.gray!;
  sheetsEl.innerHTML = '';
  downloadsEl.innerHTML = '';
  const total = state.masks.length;
  state.masks.forEach((mask, i) => {
    const { islands, count } = state.islands[i];
    const sheet = renderSheet({ mask, width: g.width, height: g.height, index: i + 1, total, islands }, islandsBox.checked);
    const fig = document.createElement('figure');
    sheet.className = 'sheet';
    const cap = document.createElement('figcaption');
    cap.innerHTML =
      `<strong>Schablone ${i + 1}</strong> ` +
      (count === 0
        ? '<span class="ok">keine Inseln</span>'
        : `<span class="warn">${count === 1 ? '1 Insel fällt' : `${count} Inseln fallen`} beim Ausschneiden heraus</span>`);
    fig.append(sheet, cap);
    sheetsEl.append(fig);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `Schablone ${i + 1} als PNG`;
    btn.addEventListener('click', () => download(i));
    downloadsEl.append(btn);
  });
  const all = document.createElement('button');
  all.type = 'button';
  all.className = 'primary';
  all.textContent = 'Alle Schablonen herunterladen';
  all.addEventListener('click', async () => {
    for (let i = 0; i < state.masks.length; i++) {
      await download(i);
      await new Promise((r) => setTimeout(r, 300));
    }
  });
  downloadsEl.prepend(all);
}

function download(i: number) {
  const g = state.gray!;
  // Im Download keine roten Markierungen: sauberes Schwarz-Weiß zum Drucken.
  const sheet = renderSheet(
    { mask: state.masks[i], width: g.width, height: g.height, index: i + 1, total: state.masks.length },
    false,
  );
  return downloadCanvas(sheet, `templenator-schablone-${i + 1}-von-${state.masks.length}.png`);
}

// ---------- Bedienelemente ----------

let pending = 0;
function schedule(fn: () => void) {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(fn);
}

function bindOutput(input: HTMLInputElement, outId: string) {
  const out = $(outId);
  const sync = () => (out.textContent = input.value);
  sync();
  input.addEventListener('input', sync);
}
bindOutput(sliders.brightness, 'brightnessOut');
bindOutput(sliders.contrast, 'contrastOut');
bindOutput(sliders.smooth, 'smoothOut');
bindOutput(sliders.levels, 'levelsOut');
bindOutput(sliders.speck, 'speckOut');

for (const s of [sliders.brightness, sliders.contrast, sliders.smooth]) {
  s.addEventListener('input', () => schedule(() => prepare(false)));
}
sliders.levels.addEventListener('input', () => schedule(() => prepare(true)));
sliders.speck.addEventListener('input', () => schedule(compute));
islandsBox.addEventListener('change', () => state.gray && drawSheets());
$('auto').addEventListener('click', () => prepare(true));

document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => {
  b.addEventListener('click', () => {
    state.view = b.dataset.view as State['view'];
    document.querySelectorAll('.tabs button').forEach((o) => o.setAttribute('aria-selected', String(o === b)));
    if (lastLevels) drawPreview(lastLevels, lastLevelCount);
  });
});
