// Raft foundation on bamboo piles (móng bè cọc tre), owner's choice for the 3D model (the old pad footings stay
// available behind "Chi tiết"). Shared by house.ts (3D) and exportPdf.ts (KC-04B…D) so both place the same piles.
//
// Raft slab 250 (top −1.200) over the house + ancestor room + porch columns, 300 past the outer walls; ribs DS 300 × 700
// (to −1.900) under every frame line, on 100 lean concrete + 100 sand; bamboo piles Ø60–80, L 2.5 m, exactly `total`
// of them where the load is: a 5 × 5 cluster (200 c/c) under every column and three rows under every rib at the pitch
// that makes the total exact; the slab between the ribs bears on the compacted sand.
import { PORCH_COL, PORCH_NZ, PORCH_SZ, THO_X } from './layout';

export const RAFT = { top: -1.2, slab: 0.25, rib: 0.7, ribW: 0.3, edge: 0.3, pileL: 2.5, pileTop: -2.1, total: 1500 };

/** Raft outline as rectangles in DEFAULT plan coords [x0, z0, x1, z1] (main house, ancestor room, porch columns). */
export const RAFT_RECTS: [number, number, number, number][] = [
  [1.0 - RAFT.edge, -RAFT.edge, 14 + RAFT.edge, 9 + RAFT.edge],
  [THO_X - RAFT.edge, 4.95 - RAFT.edge, 1.0, 9 + RAFT.edge],
  [PORCH_COL - 0.5, PORCH_SZ - 0.5, 1.0, PORCH_NZ + 0.5],
];

type Pt = [number, number];
export interface RaftRib { x0: number; z0: number; x1: number; z1: number; porch: boolean; id: string; L: number; edge: boolean }

/** Ribs (one per frame beam) and the pile layout, in the coords the columns / beams are given in (EDITED plan coords). */
export function raftLayout(cols: { x: number; z: number }[], beams: { x0: number; z0: number; x1: number; z1: number; porch: boolean }[]) {
  const ribs: RaftRib[] = beams.map((b, i) => ({ ...b, id: `DS${i + 1}`, L: Math.hypot(b.x1 - b.x0, b.z1 - b.z0), edge: false }));
  const xs = ribs.flatMap(b => [b.x0, b.x1]), zs = ribs.flatMap(b => [b.z0, b.z1]);
  const mnx = Math.min(...xs), mxx = Math.max(...xs), mnz = Math.min(...zs), mxz = Math.max(...zs);
  for (const b of ribs) b.edge = (Math.abs(b.z0 - b.z1) < 0.01 && (Math.abs(b.z0 - mnz) < 0.3 || Math.abs(b.z0 - mxz) < 0.3)) || (Math.abs(b.x0 - b.x1) < 0.01 && (Math.abs(b.x0 - mnx) < 0.3 || Math.abs(b.x0 - mxx) < 0.3)) || b.porch;
  const colPiles: Pt[] = cols.flatMap(c => { const o: Pt[] = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) o.push([c.x + i * 0.2, c.z + j * 0.2]); return o; });
  const at = (s: number) => { const out: { p: Pt; rib: string }[] = [], all: Pt[] = [...colPiles];
    for (const b of ribs) { const ux = (b.x1 - b.x0) / b.L, uz = (b.z1 - b.z0) / b.L;
      for (let a = 0.1; a <= b.L - 0.1 + 1e-6; a += s) for (const o of [-0.2, 0, 0.2]) { const p: Pt = [b.x0 + ux * a - uz * o, b.z0 + uz * a + ux * o];
        if (cols.some(c => Math.abs(c.x - p[0]) < 0.5 && Math.abs(c.z - p[1]) < 0.5) || all.some(q => Math.abs(q[0] - p[0]) < 0.12 && Math.abs(q[1] - p[1]) < 0.12)) continue;
        all.push(p); out.push({ p, rib: b.id }); } }
    return out; };
  // the largest pitch giving at least the piles needed, then the extras trimmed evenly → exactly RAFT.total
  const need = RAFT.total - colPiles.length;
  let lo = 0.1, hi = 1.2; for (let it = 0; it < 22; it++) { const m = (lo + hi) / 2; if (at(m).length >= need) lo = m; else hi = m; }
  const pitch = lo, r = at(pitch), extra = r.length - need;
  const drop = new Set<number>(); for (let k = 0; k < extra; k++) drop.add(Math.floor((k + 0.5) * r.length / extra));
  const ribPiles = extra > 0 ? r.filter((_, i) => !drop.has(i)) : r;
  const pilesByRib = new Map<string, number>(); for (const q of ribPiles) pilesByRib.set(q.rib, (pilesByRib.get(q.rib) ?? 0) + 1);
  return { ribs, colPiles, ribPiles, pitch, pilesByRib, ribLen: ribs.reduce((a, b) => a + b.L, 0) };
}
