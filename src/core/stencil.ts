// Kern der Bildverarbeitung: reine Funktionen ohne DOM, damit sie testbar sind.
// Ein Graustufenbild ist ein Uint8Array (0 = schwarz, 255 = weiß), Zeile für Zeile.

export interface Gray {
  data: Uint8Array;
  width: number;
  height: number;
}

/** RGBA-Pixel in Graustufen wandeln, dabei Helligkeit (-100..100) und Kontrast (-100..100) anwenden. */
export function toGray(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  brightness = 0,
  contrast = 0,
): Gray {
  const out = new Uint8Array(width * height);
  const c = contrast * 2.55;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  const b = brightness * 2.55;
  for (let i = 0, p = 0; p < out.length; i += 4, p++) {
    const a = rgba[i + 3] / 255;
    // Transparente Bereiche werden weiß.
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    const v = lum * a + 255 * (1 - a);
    out[p] = clamp(factor * (v - 128) + 128 + b);
  }
  return { data: out, width, height };
}

function clamp(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/** Weichzeichnen mit drei Box-Blur-Durchgängen (nähert einen Gauß-Filter an). */
export function blur(img: Gray, radius: number): Gray {
  if (radius < 1) return img;
  const { width: w, height: h } = img;
  let src = Float32Array.from(img.data);
  let tmp = new Float32Array(src.length);
  const r = Math.round(radius);
  for (let pass = 0; pass < 3; pass++) {
    boxH(src, tmp, w, h, r);
    boxV(tmp, src, w, h, r);
  }
  const out = new Uint8Array(src.length);
  for (let i = 0; i < out.length; i++) out[i] = clamp(src[i]);
  tmp = new Float32Array(0);
  return { data: out, width: w, height: h };
}

function boxH(src: Float32Array, dst: Float32Array, w: number, h: number, r: number) {
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      dst[row + x] = sum / (2 * r + 1);
      sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
}

function boxV(src: Float32Array, dst: Float32Array, w: number, h: number, r: number) {
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += src[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / (2 * r + 1);
      sum += src[Math.min(h - 1, y + r + 1) * w + x] - src[Math.max(0, y - r) * w + x];
    }
  }
}

/**
 * Schwellen für `levels` Tonwertstufen automatisch bestimmen
 * (k-Means in einer Dimension auf dem Histogramm, deterministisch).
 * Ergebnis: aufsteigend sortierte Schwellen, Länge levels - 1.
 */
export function autoThresholds(img: Gray, levels: number): number[] {
  const hist = new Float64Array(256);
  for (const v of img.data) hist[v]++;
  // Startzentren gleichmäßig über die belegten Quantile verteilen.
  const total = img.data.length;
  const centers: number[] = [];
  let acc = 0;
  let next = 0;
  for (let v = 0; v < 256 && centers.length < levels; v++) {
    acc += hist[v];
    while (centers.length < levels && acc >= ((next + 0.5) / levels) * total) {
      centers.push(v);
      next++;
    }
  }
  while (centers.length < levels) centers.push(255);
  for (let iter = 0; iter < 50; iter++) {
    const bounds = boundsOf(centers);
    const sums = new Float64Array(levels);
    const counts = new Float64Array(levels);
    let k = 0;
    for (let v = 0; v < 256; v++) {
      while (k < levels - 1 && v >= bounds[k]) k++;
      sums[k] += v * hist[v];
      counts[k] += hist[v];
    }
    let moved = false;
    for (let i = 0; i < levels; i++) {
      if (counts[i] === 0) continue;
      const c = sums[i] / counts[i];
      if (Math.abs(c - centers[i]) > 0.01) moved = true;
      centers[i] = c;
    }
    centers.sort((a, b) => a - b);
    if (!moved) break;
  }
  const t = boundsOf(centers).map((v) => Math.round(v));
  // Doppelte Schwellen auseinanderziehen, damit jede Stufe existieren kann.
  for (let i = 1; i < t.length; i++) if (t[i] <= t[i - 1]) t[i] = Math.min(255, t[i - 1] + 1);
  return t;
}

function boundsOf(centers: number[]): number[] {
  const b: number[] = [];
  for (let i = 0; i < centers.length - 1; i++) b.push((centers[i] + centers[i + 1]) / 2);
  return b;
}

/** Jedem Pixel eine Stufe zuordnen: 0 = dunkelste, thresholds.length = hellste. */
export function quantize(img: Gray, thresholds: number[]): Uint8Array {
  const sorted = [...thresholds].sort((a, b) => a - b);
  const out = new Uint8Array(img.data.length);
  for (let i = 0; i < out.length; i++) {
    const v = img.data[i];
    let k = 0;
    while (k < sorted.length && v >= sorted[k]) k++;
    out[i] = k;
  }
  return out;
}

/**
 * Flecken kleiner als `minArea` Pixel entfernen: Sie bekommen die Stufe,
 * die an ihrem Rand am häufigsten vorkommt. So bleibt alles schneidbar.
 */
export function despeckle(levels: Uint8Array, width: number, height: number, minArea: number): Uint8Array {
  if (minArea <= 1) return levels;
  const out = Uint8Array.from(levels);
  const label = new Int32Array(out.length).fill(-1);
  const stack = new Int32Array(out.length);
  const members: number[] = [];
  let next = 0;
  for (let start = 0; start < out.length; start++) {
    if (label[start] !== -1) continue;
    const lv = out[start];
    const id = next++;
    members.length = 0;
    let sp = 0;
    stack[sp++] = start;
    label[start] = id;
    const neighbourCount = new Map<number, number>();
    while (sp > 0) {
      const p = stack[--sp];
      members.push(p);
      const x = p % width;
      const y = (p / width) | 0;
      const ns = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1];
      for (const n of ns) {
        if (n < 0) continue;
        if (out[n] === lv) {
          if (label[n] === -1) {
            label[n] = id;
            stack[sp++] = n;
          }
        } else {
          neighbourCount.set(out[n], (neighbourCount.get(out[n]) ?? 0) + 1);
        }
      }
    }
    if (members.length < minArea && neighbourCount.size > 0) {
      let best = lv;
      let bestCount = -1;
      for (const [k, c] of neighbourCount) if (c > bestCount) [best, bestCount] = [k, c];
      for (const p of members) out[p] = best;
    }
  }
  return out;
}

/**
 * Schablonen-Masken erzeugen. Gesprüht wird von hell nach dunkel:
 * Zuerst die ganze Fläche im hellsten Ton (keine Schablone nötig),
 * dann Schablone 1 für alles bis zur zweithellsten Stufe usw.,
 * die letzte Schablone nur für die dunkelste Stufe.
 * Rückgabe: pro Schablone eine Maske, 1 = ausschneiden (Farbe geht durch).
 */
export function stencilMasks(levels: Uint8Array, levelCount: number): Uint8Array[] {
  const masks: Uint8Array[] = [];
  for (let s = levelCount - 2; s >= 0; s--) {
    const m = new Uint8Array(levels.length);
    for (let i = 0; i < m.length; i++) m[i] = levels[i] <= s ? 1 : 0;
    masks.push(m);
  }
  return masks;
}

/**
 * Inseln finden: Teile der Schablone (Maske = 0), die rundum von Ausschnitt
 * umgeben sind und deshalb beim Schneiden herausfallen würden.
 * Rückgabe: 1 = Pixel gehört zu einer Insel.
 */
export function findIslands(mask: Uint8Array, width: number, height: number): { islands: Uint8Array; count: number } {
  const connected = new Uint8Array(mask.length);
  const stack = new Int32Array(mask.length);
  let sp = 0;
  const push = (p: number) => {
    if (mask[p] === 0 && connected[p] === 0) {
      connected[p] = 1;
      stack[sp++] = p;
    }
  };
  // Alles, was den Rand berührt, hält von selbst.
  for (let x = 0; x < width; x++) {
    push(x);
    push((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    push(y * width);
    push(y * width + width - 1);
  }
  while (sp > 0) {
    const p = stack[--sp];
    const x = p % width;
    const y = (p / width) | 0;
    if (x > 0) push(p - 1);
    if (x < width - 1) push(p + 1);
    if (y > 0) push(p - width);
    if (y < height - 1) push(p + width);
  }
  const islands = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) if (mask[i] === 0 && connected[i] === 0) islands[i] = 1;
  // Inseln zählen (zusammenhängende Gruppen).
  let count = 0;
  const seen = new Uint8Array(mask.length);
  for (let i = 0; i < islands.length; i++) {
    if (!islands[i] || seen[i]) continue;
    count++;
    sp = 0;
    stack[sp++] = i;
    seen[i] = 1;
    while (sp > 0) {
      const p = stack[--sp];
      const x = p % width;
      const y = (p / width) | 0;
      const ns = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1];
      for (const n of ns) {
        if (n >= 0 && islands[n] && !seen[n]) {
          seen[n] = 1;
          stack[sp++] = n;
        }
      }
    }
  }
  return { islands, count };
}

/** Graustufen-Farben für die Vorschau: dunkelste Stufe zuerst. */
export function previewTones(levelCount: number): number[] {
  const tones: number[] = [];
  for (let i = 0; i < levelCount; i++) tones.push(Math.round(20 + (215 * i) / Math.max(1, levelCount - 1)));
  return tones;
}

/**
 * Tonwerte strecken: die dunkelsten `lowPct` % werden schwarz, die hellsten
 * `highPct` % weiß, dazwischen linear. Hilft bei flauen Porträtfotos.
 */
export function stretch(img: Gray, lowPct = 1, highPct = 1): Gray {
  const hist = new Uint32Array(256);
  for (const v of img.data) hist[v]++;
  const n = img.data.length;
  let lo = 0;
  let acc = 0;
  while (lo < 255 && (acc += hist[lo]) <= (n * lowPct) / 100) lo++;
  let hi = 255;
  acc = 0;
  while (hi > 0 && (acc += hist[hi]) <= (n * highPct) / 100) hi--;
  if (hi - lo < 10) return img;
  const out = new Uint8Array(n);
  const f = 255 / (hi - lo);
  for (let i = 0; i < n; i++) out[i] = clamp((img.data[i] - lo) * f);
  return { data: out, width: img.width, height: img.height };
}
