// Rechnet im Hintergrund, damit die Oberfläche (vor allem am Handy) flüssig bleibt.

import { autoThresholds, blur, despeckle, findIslands, quantize, stencilMasks, stretch, toGray, type Gray } from './core/stencil';
import { addBridges } from './core/bridges';
import { vectorize } from './core/vector';
import { buildPdf, buildSvg, type PdfOptions, type SheetVector } from './core/pdf';

export interface ProcessParams {
  brightness: number;
  contrast: number;
  smooth: number;
  /** Tonwerte vor dem Teilen automatisch strecken. */
  autoLevels: boolean;
  levelCount: number;
  thresholds: number[] | null; // null = automatisch
  speck: number;
  bridges: boolean;
  bridgeMm: number;
  widthMm: number;
}

export type Request =
  | { type: 'image'; id: number; data: Uint8ClampedArray; width: number; height: number }
  | { type: 'process'; id: number; params: ProcessParams }
  | { type: 'pdf'; id: number; widthMm: number; options: PdfOptions }
  | { type: 'svg'; id: number; index: number; widthMm: number };

export interface ProcessResult {
  type: 'process';
  id: number;
  width: number;
  height: number;
  thresholds: number[];
  levelCount: number;
  /** Ergebnis nach dem Sprühen (Stufe je Pixel, Stege berücksichtigt). */
  sprayed: Uint8Array;
  masks: Uint8Array[];
  /** 1 = Steg (bleibt stehen, wäre ohne Steg ausgeschnitten). */
  bridgePixels: Uint8Array[];
  islandsBefore: number[];
  islandsAfter: number[];
  bridgeCounts: number[];
  /** 1 = Insel, die nach den Stegen noch herausfallen würde. */
  islandMaps: Uint8Array[];
}

let source: { data: Uint8ClampedArray; width: number; height: number } | null = null;
let gray: Gray | null = null;
let grayKey = '';
let lastMasks: Uint8Array[] = [];

const ctx = self as unknown as {
  postMessage(msg: unknown, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<Request>) => void) | null;
};

ctx.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'image') {
      source = { data: msg.data, width: msg.width, height: msg.height };
      gray = null;
      grayKey = '';
      ctx.postMessage({ type: 'image', id: msg.id });
    } else if (msg.type === 'process') {
      const res = process(msg.id, msg.params);
      const transfer = [res.sprayed.buffer, ...res.masks.map((m) => m.buffer), ...res.bridgePixels.map((m) => m.buffer), ...res.islandMaps.map((m) => m.buffer)];
      // Kopien behalten wir für den Export.
      lastMasks = res.masks.map((m) => Uint8Array.from(m));
      ctx.postMessage(res, transfer as ArrayBuffer[]);
    } else if (msg.type === 'pdf') {
      const sheets = vectorSheets();
      const bytes = await buildPdf(sheets, source!.width, source!.height, msg.widthMm, msg.options);
      ctx.postMessage({ type: 'pdf', id: msg.id, bytes }, [bytes.buffer as ArrayBuffer]);
    } else if (msg.type === 'svg') {
      const sheets = vectorSheets([msg.index]);
      const svg = buildSvg(sheets[0], source!.width, source!.height, msg.widthMm);
      ctx.postMessage({ type: 'svg', id: msg.id, svg });
    }
  } catch (err) {
    ctx.postMessage({ type: 'error', id: msg.id, message: String(err) });
  }
};

function process(id: number, p: ProcessParams): ProcessResult {
  if (!source) throw new Error('Kein Bild geladen');
  const { width, height } = source;
  const key = `${p.brightness}|${p.contrast}|${p.smooth}|${p.autoLevels}`;
  if (!gray || key !== grayKey) {
    const g = toGray(source.data, width, height, p.brightness, p.contrast);
    gray = blur(p.autoLevels ? stretch(g) : g, p.smooth);
    grayKey = key;
  }
  const thresholds =
    p.thresholds && p.thresholds.length === p.levelCount - 1 ? p.thresholds : autoThresholds(gray, p.levelCount);
  const levels = despeckle(quantize(gray, thresholds), width, height, p.speck);
  const raw = stencilMasks(levels, p.levelCount);

  const masks: Uint8Array[] = [];
  const bridgePixels: Uint8Array[] = [];
  const islandsBefore: number[] = [];
  const islandsAfter: number[] = [];
  const bridgeCounts: number[] = [];
  const bridgePx = Math.max(1, Math.round((p.bridgeMm * width) / p.widthMm));

  raw.forEach((mask, i) => {
    const before = findIslands(mask, width, height).count;
    islandsBefore.push(before);
    if (p.bridges && before > 0) {
      // Stege dort bevorzugen, wo die nächste (dunklere) Schablone ohnehin sprüht.
      const hidden = raw[i + 1];
      const r = addBridges(mask, width, height, { width: bridgePx, hidden });
      masks.push(r.mask);
      islandsAfter.push(r.remaining);
      bridgeCounts.push(r.bridges);
      const bp = new Uint8Array(mask.length);
      for (let k = 0; k < mask.length; k++) if (mask[k] === 1 && r.mask[k] === 0) bp[k] = 1;
      bridgePixels.push(bp);
    } else {
      masks.push(mask);
      islandsAfter.push(before);
      bridgeCounts.push(0);
      bridgePixels.push(new Uint8Array(mask.length));
    }
  });

  const islandMaps = masks.map((m) => findIslands(m, width, height).islands);

  // Gesprühtes Ergebnis: Jede Schablone, die ein Pixel freigibt, macht es eine Stufe dunkler.
  const sprayed = new Uint8Array(levels.length);
  const top = p.levelCount - 1;
  for (let k = 0; k < sprayed.length; k++) {
    let lv = top;
    for (let s = 0; s < masks.length; s++) if (masks[s][k]) lv = top - 1 - s;
    sprayed[k] = lv;
  }

  return {
    type: 'process',
    id,
    width,
    height,
    thresholds,
    levelCount: p.levelCount,
    sprayed,
    masks,
    bridgePixels,
    islandsBefore,
    islandsAfter,
    bridgeCounts,
    islandMaps,
  };
}

function vectorSheets(only?: number[]): SheetVector[] {
  const { width, height } = source!;
  const total = lastMasks.length;
  const idx = only ?? lastMasks.map((_, i) => i);
  return idx.map((i) => ({ polys: vectorize(lastMasks[i], width, height, 0.8), index: i + 1, total }));
}
