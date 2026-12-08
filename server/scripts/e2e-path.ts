// Test tooling for the e2e round: shortest walkable path for a bot through the house.
// Same idea as the flood fill in shared/test/map.test.ts: a grid of avatar centres that
// don't touch a wall, plus a small margin so bots don't scrape corners.
import { AVATAR_SIZE, boxAround, rectsOverlap, type MapData, type Vec2 } from '@yjgh/shared';

const STEP = 0.125; // grid spacing (m)
const MARGIN = 0.08; // extra clearance (m) around the avatar box

export function makeGrid(map: MapData) {
  const cols = Math.round(map.width / STEP);
  const rows = Math.round(map.height / STEP);
  const free = new Uint8Array((cols + 1) * (rows + 1));
  const key = (c: number, r: number) => r * (cols + 1) + c;
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const box = boxAround({ x: c * STEP, y: r * STEP }, AVATAR_SIZE + 2 * MARGIN);
      if (!map.walls.some((w) => rectsOverlap(box, w))) free[key(c, r)] = 1;
    }
  }
  /** Nearest free cell to a point (spiral search). */
  const snap = (p: Vec2): [number, number] => {
    const c0 = Math.round(p.x / STEP), r0 = Math.round(p.y / STEP);
    for (let rad = 0; rad < 24; rad++) {
      let best: [number, number] | null = null;
      let bestD = Infinity;
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.max(Math.abs(dc), Math.abs(dr)) !== rad) continue;
          const c = c0 + dc, r = r0 + dr;
          if (c < 0 || r < 0 || c > cols || r > rows || !free[key(c, r)]) continue;
          const d = Math.hypot(c * STEP - p.x, r * STEP - p.y);
          if (d < bestD) { bestD = d; best = [c, r]; }
        }
      }
      if (best) return best;
    }
    throw new Error(`no free cell near (${p.x}, ${p.y})`);
  };

  /** Waypoints (metres) from `from` to `to`, thinned to where the direction changes. */
  const findPath = (from: Vec2, to: Vec2): Vec2[] => {
    const [sc, sr] = snap(from);
    const [gc, gr] = snap(to);
    const prev = new Int32Array((cols + 1) * (rows + 1)).fill(-1);
    const start = key(sc, sr), goal = key(gc, gr);
    prev[start] = start;
    const queue = [start];
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
    for (let qi = 0; qi < queue.length && prev[goal] === -1; qi++) {
      const k = queue[qi]!;
      const c = k % (cols + 1), r = Math.floor(k / (cols + 1));
      for (const [dc, dr] of dirs) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc > cols || nr > rows) continue;
        const nk = key(nc, nr);
        if (prev[nk] !== -1 || !free[nk]) continue;
        if (dc && dr && (!free[key(c + dc, r)] || !free[key(c, r + dr)])) continue; // no cutting corners
        prev[nk] = k;
        queue.push(nk);
      }
    }
    if (prev[goal] === -1) throw new Error(`no path from (${from.x.toFixed(2)}, ${from.y.toFixed(2)}) to (${to.x.toFixed(2)}, ${to.y.toFixed(2)})`);
    const cells: number[] = [];
    for (let k = goal; k !== start; k = prev[k]!) cells.push(k);
    cells.reverse();
    const pts = cells.map((k) => ({ x: (k % (cols + 1)) * STEP, y: Math.floor(k / (cols + 1)) * STEP }));
    // Keep only the corners (and the end).
    return pts.filter((p, i) => {
      const a = pts[i - 1], b = pts[i + 1];
      if (!a || !b) return true;
      return Math.sign(p.x - a.x) !== Math.sign(b.x - p.x) || Math.sign(p.y - a.y) !== Math.sign(b.y - p.y);
    });
  };

  return { findPath };
}
