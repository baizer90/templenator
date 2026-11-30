// Vektorisierung: wandelt eine Pixelmaske (1 = ausschneiden) in Umrisse um.
// Umrisse folgen den Pixelkanten und werden danach geglättet und vereinfacht.
// Löcher entstehen als eigene Umrisse; gefüllt wird mit der Regel "evenodd".

export type Point = [number, number];
export type Polygon = Point[];

/** Alle Umrisse einer Maske finden (in Pixelkoordinaten, Ecken der Pixel). */
export function traceMask(mask: Uint8Array, width: number, height: number): Polygon[] {
  const W = width + 1;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] === 1;
  // Ausgehende Kanten je Gitterpunkt (höchstens 2 an Sattelpunkten).
  const out = new Map<number, number[]>();
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    const k = y0 * W + x0;
    const v = y1 * W + x1;
    const list = out.get(k);
    if (list) list.push(v);
    else out.set(k, [v]);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) add(x, y, x + 1, y);
      if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!on(x - 1, y)) add(x, y + 1, x, y);
    }
  }
  const polys: Polygon[] = [];
  for (const startKey of out.keys()) {
    while ((out.get(startKey)?.length ?? 0) > 0) {
      const poly: Polygon = [];
      let prev = -1;
      let cur = startKey;
      for (let guard = 0; guard < 4 * W * (height + 1); guard++) {
        const list = out.get(cur);
        if (!list || list.length === 0) break;
        let idx = 0;
        if (list.length > 1 && prev !== -1) idx = pickTurn(prev, cur, list, W);
        const next = list.splice(idx, 1)[0];
        poly.push([cur % W, (cur / W) | 0]);
        prev = cur;
        cur = next;
        if (cur === startKey) break;
      }
      if (poly.length >= 3) polys.push(poly);
    }
  }
  return polys;
}

/** An Sattelpunkten nach rechts abbiegen, damit diagonale Pixel getrennt bleiben. */
function pickTurn(prev: number, cur: number, list: number[], W: number): number {
  const dx = (cur % W) - (prev % W);
  const dy = ((cur / W) | 0) - ((prev / W) | 0);
  let best = 0;
  let bestScore = -Infinity;
  list.forEach((n, i) => {
    const nx = (n % W) - (cur % W);
    const ny = ((n / W) | 0) - ((cur / W) | 0);
    // Kreuzprodukt > 0 = Rechtskurve im y-nach-unten-System
    const score = dx * ny - dy * nx;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** Treppenstufen glätten: Kantenmittelpunkte verwenden, dann vereinfachen. */
export function smoothPolygon(poly: Polygon, tolerance = 0.8): Polygon {
  const mids: Polygon = poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length];
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  });
  const simple = simplifyClosed(mids, tolerance);
  return simple.length >= 3 ? simple : mids;
}

function simplifyClosed(poly: Polygon, tol: number): Polygon {
  if (poly.length < 4) return poly;
  // An zwei weit entfernten Punkten teilen und beide Hälften vereinfachen.
  let far = 0;
  let farD = -1;
  for (let i = 1; i < poly.length; i++) {
    const d = (poly[i][0] - poly[0][0]) ** 2 + (poly[i][1] - poly[0][1]) ** 2;
    if (d > farD) {
      farD = d;
      far = i;
    }
  }
  const a = douglasPeucker(poly.slice(0, far + 1), tol);
  const b = douglasPeucker([...poly.slice(far), poly[0]], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

function douglasPeucker(pts: Polygon, tol: number): Polygon {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = -1;
    let idx = -1;
    const [x1, y1] = pts[s];
    const [x2, y2] = pts[e];
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    for (let i = s + 1; i < e; i++) {
      const d = Math.abs((x2 - x1) * (y1 - pts[i][1]) - (x1 - pts[i][0]) * (y2 - y1)) / len;
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > tol && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Umrisse als SVG-Pfaddaten, skaliert und verschoben. */
export function toPathData(polys: Polygon[], scale = 1, dx = 0, dy = 0, digits = 2): string {
  const f = (v: number) => +v.toFixed(digits);
  return polys
    .map((poly) => 'M' + poly.map(([x, y]) => `${f(x * scale + dx)} ${f(y * scale + dy)}`).join('L') + 'Z')
    .join('');
}

/** Begrenzungsrahmen eines Umrisses. */
export function bbox(poly: Polygon): [number, number, number, number] {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of poly) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

/** Komplettes Vektorergebnis einer Schablone. */
export function vectorize(mask: Uint8Array, width: number, height: number, tolerance = 0.8): Polygon[] {
  return traceMask(mask, width, height).map((p) => smoothPolygon(p, tolerance));
}
