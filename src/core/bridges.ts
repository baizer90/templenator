// Stege (Bridges): verbinden Inseln mit dem Rest der Schablone,
// damit sie beim Ausschneiden nicht herausfallen.
//
// Maske: 1 = ausschneiden, 0 = Schablone bleibt stehen.
// Ein Steg ist ein schmaler Streifen, der im Ausschnitt stehen bleibt.
// Wo eine spätere (dunklere) Schablone ohnehin sprüht, ist ein Steg
// im fertigen Bild unsichtbar. Solche Pixel kosten deshalb nichts.

import { findIslands } from './stencil';

export interface BridgeOptions {
  /** Stegbreite in Pixeln (mindestens 1). */
  width: number;
  /** Optional: 1 = Pixel wird von einer späteren Schablone übersprüht. */
  hidden?: Uint8Array;
  /** Höchstens so viele Durchgänge (verschachtelte Inseln). */
  maxRounds?: number;
}

export interface BridgeResult {
  mask: Uint8Array;
  bridges: number;
  /** Inseln, die nicht verbunden werden konnten (sollte 0 sein). */
  remaining: number;
}

export function addBridges(mask: Uint8Array, width: number, height: number, opts: BridgeOptions): BridgeResult {
  const out = Uint8Array.from(mask);
  const n = out.length;
  const half = Math.max(0, (Math.max(1, opts.width) - 1) / 2);
  let bridges = 0;
  const maxRounds = opts.maxRounds ?? 6;

  for (let round = 0; round < maxRounds; round++) {
    const { islands, count } = findIslands(out, width, height);
    if (count === 0) return { mask: out, bridges, remaining: 0 };

    // Kürzeste Wege (Dial-Algorithmus) vom gehaltenen Teil der Schablone durch den Ausschnitt.
    // Ein Pixel kostet 4, ein später übersprühtes nur 1: Stege werden kurz und möglichst unsichtbar.
    const dist = new Int32Array(n).fill(-1);
    const parent = new Int32Array(n).fill(-1);
    const done = new Uint8Array(n);
    const buckets: number[][] = [[], [], [], [], []];
    let pending = 0;
    for (let i = 0; i < n; i++) {
      if (out[i] === 0 && islands[i] === 0) {
        dist[i] = 0;
        buckets[0].push(i);
        pending++;
      }
    }
    const cost = (p: number) => (opts.hidden && opts.hidden[p] ? 1 : 4);
    const reachedIsland = new Int32Array(n).fill(-1);
    for (let d = 0; pending > 0; d++) {
      const bucket = buckets[d % 5];
      while (bucket.length > 0) {
        const p = bucket.pop()!;
        pending--;
        if (done[p] || dist[p] !== d) continue;
        done[p] = 1;
        const x = p % width;
        const y = (p / width) | 0;
        const ns = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1];
        for (const q of ns) {
          if (q < 0) continue;
          if (islands[q]) {
            if (reachedIsland[q] === -1 && out[p] === 1) reachedIsland[q] = p;
            continue;
          }
          if (out[q] !== 1 || done[q]) continue;
          const nd = d + cost(q);
          if (dist[q] === -1 || nd < dist[q]) {
            dist[q] = nd;
            parent[q] = p;
            buckets[nd % 5].push(q);
            pending++;
          }
        }
      }
    }

    // Für jede Insel die günstigste Stelle suchen, an der sie erreicht wurde.
    const label = labelIslands(islands, width, height);
    const best = new Map<number, { from: number; d: number }>();
    for (let i = 0; i < n; i++) {
      if (!islands[i] || reachedIsland[i] === -1) continue;
      const from = reachedIsland[i];
      const d = dist[from];
      const id = label[i];
      const cur = best.get(id);
      if (!cur || d < cur.d) best.set(id, { from, d });
    }
    if (best.size === 0) return { mask: out, bridges, remaining: count };

    for (const { from } of best.values()) {
      // Rückwärts bis zum gehaltenen Teil der Schablone (Startpunkte haben keinen Vorgänger).
      let p = from;
      while (p !== -1) {
        stamp(out, width, height, p, half);
        p = parent[p];
      }
      bridges++;
    }
  }
  const { count } = findIslands(out, width, height);
  return { mask: out, bridges, remaining: count };
}

/** Einen Punkt des Stegs in der gewünschten Breite stehen lassen. */
function stamp(mask: Uint8Array, width: number, height: number, p: number, half: number) {
  const cx = p % width;
  const cy = (p / width) | 0;
  const r = Math.ceil(half);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > half * half + 0.25) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x >= 0 && y >= 0 && x < width && y < height) mask[y * width + x] = 0;
    }
  }
}

function labelIslands(islands: Uint8Array, width: number, height: number): Int32Array {
  const label = new Int32Array(islands.length).fill(-1);
  const stack = new Int32Array(islands.length);
  let next = 0;
  for (let i = 0; i < islands.length; i++) {
    if (!islands[i] || label[i] !== -1) continue;
    let sp = 0;
    stack[sp++] = i;
    label[i] = next;
    while (sp > 0) {
      const p = stack[--sp];
      const x = p % width;
      const y = (p / width) | 0;
      const ns = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1];
      for (const q of ns) {
        if (q >= 0 && islands[q] && label[q] === -1) {
          label[q] = next;
          stack[sp++] = q;
        }
      }
    }
    next++;
  }
  return label;
}
