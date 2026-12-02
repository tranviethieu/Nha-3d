// "Bản vẽ KT": a black-and-white architectural drawing set laid out after the owner's reference hồ sơ
// (pdf-kien-truc-nha): drawing list, furnished plan, setting-out plan, roof plan, four elevations, two sections, floor
// tiles, ceilings + lights, doors / windows with their details, WC and porch details. Pure line drawings computed from
// the live model (no renders), so every dimension comes from the same plan data as the 3D house. Each sheet is an SVG
// in millimetres on A3 landscape; the app rasterises them at 300 dpi into a PDF (they also print as vectors).
import type { Game } from './Game';
import type { ObjInfo } from './house';
import { FLAT_ROOF, ROOF_ACCESS, GROUND, MAIN_SIDE, MAIN_TRANSOM, PORCH_COL, PORCH_DROP, PORCH_FLOOR, PORCH_NZ, PORCH_SZ, RISE, RISERS, ROOM_DIMS, THO_SCREEN, THO_X, WALL_H, type Dir } from './layout';
import { FLOOR_DRAINS, MANHOLES, PIPES, RAIN_PITS, ROOF_DRAIN, SEPTIC, SHAFT, SOLAR, TANK, TAPS, VALVES, type PipeKind } from './plumbing';
import { CIRCUITS, ELEC, ELEC_NAMES, LOCAL_BREAKERS, MAIN_BREAKER, SERVICE_IN, type ElecItem, type ElecKind } from './electrical';
import { RAFT as RAFT_CFG, RAFT_RECTS, raftLayout } from './raft';

type Pt = [number, number];
type P3 = [number, number, number];
type R4 = [number, number, number, number];
type Data = ReturnType<Game['designData']>;

// ---------------------------------------------------------------- SVG writer (units: mm on the sheet)
const SW = 420, SH = 297;
const FONT = 'Arial, Helvetica, sans-serif';
const nf = (n: number) => String(Math.round(n * 100) / 100);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
interface St { w?: number; fill?: string; dash?: string; stroke?: string; close?: boolean }
class Svg {
  o: string[] = [];
  line(a: Pt, b: Pt, w = 0.18, dash = '') { this.o.push(`<line x1="${nf(a[0])}" y1="${nf(a[1])}" x2="${nf(b[0])}" y2="${nf(b[1])}" stroke="#000" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linecap="round"/>`); }
  poly(p: Pt[], s: St = {}) {
    if (p.length < 2) return;
    if (s.fill?.startsWith('url(#')) { this.hatch(p, s.fill.slice(5, -1)); s = { ...s, fill: 'none' }; if (s.stroke === 'none' || s.w === 0) return; }
    const tag = s.close === false ? 'polyline' : 'polygon';
    this.o.push(`<${tag} points="${p.map(q => nf(q[0]) + ',' + nf(q[1])).join(' ')}" fill="${s.fill ?? 'none'}" stroke="${s.stroke ?? '#000'}" stroke-width="${s.w ?? 0.18}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round"/>`);
  }
  rect(x: number, y: number, w: number, h: number, s: St = {}) { this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], s); }
  circle(c: Pt, r: number, s: St = {}) { this.o.push(`<circle cx="${nf(c[0])}" cy="${nf(c[1])}" r="${nf(r)}" fill="${s.fill ?? 'none'}" stroke="${s.stroke ?? '#000'}" stroke-width="${s.w ?? 0.18}"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`); }
  ellipse(c: Pt, rx: number, ry: number, s: St = {}) { this.o.push(`<ellipse cx="${nf(c[0])}" cy="${nf(c[1])}" rx="${nf(Math.abs(rx))}" ry="${nf(Math.abs(ry))}" fill="${s.fill ?? 'none'}" stroke="#000" stroke-width="${s.w ?? 0.18}"/>`); }
  text(p: Pt, s: string, sz = 2.2, o: { a?: 'start' | 'middle' | 'end'; rot?: number; b?: boolean; i?: boolean; bg?: boolean } = {}) {
    const tr = o.rot ? ` transform="rotate(${o.rot} ${nf(p[0])} ${nf(p[1])})"` : '';
    const attrs = `x="${nf(p[0])}" y="${nf(p[1])}" font-family="${FONT}" font-size="${nf(sz)}" text-anchor="${o.a ?? 'start'}"${o.b ? ' font-weight="bold"' : ''}${o.i ? ' font-style="italic"' : ''}${tr}`;
    if (o.bg) this.o.push(`<text ${attrs} fill="#fff" stroke="#fff" stroke-width="${nf(sz * 0.35)}" stroke-linejoin="round">${esc(s)}</text>`);
    this.o.push(`<text ${attrs} fill="#000">${esc(s)}</text>`);
  }
  raw(s: string) { this.o.push(s); }
  /** hatching drawn as clipped vector lines (SVG patterns turn into images in a printed PDF) */
  hatch(p: Pt[], kind: string) {
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (x1 - x0 < 0.05 || y1 - y0 < 0.05) return;
    const id = 'h' + (++hatchN), pts = p.map(q => nf(q[0]) + ',' + nf(q[1])).join(' ');
    const sp = kind === 'hl' ? 1.6 : kind === 'hs' ? 2.4 : kind === 'hd' ? 1.2 : 0.9, d: string[] = [];
    const diag = (sg: 1 | -1) => { const st = sp * Math.SQRT2; if (sg > 0) for (let c = x0 - (y1 - y0); c <= x1; c += st) d.push(`M${nf(c)} ${nf(y1)}L${nf(c + (y1 - y0))} ${nf(y0)}`); else for (let c = x0 - (y1 - y0); c <= x1; c += st) d.push(`M${nf(c)} ${nf(y0)}L${nf(c + (y1 - y0))} ${nf(y1)}`); };
    if (kind === 'hd') for (let y = y0 + sp / 2; y < y1; y += sp) d.push(`M${nf(x0)} ${nf(y)}L${nf(x1)} ${nf(y)}`);
    else { diag(1); if (kind === 'hc') diag(-1); }
    const st = kind === 'hd' ? ` stroke-width="0.24" stroke-linecap="round" stroke-dasharray="0.01 ${sp}"` : ` stroke-width="${kind === 'hl' ? 0.09 : kind === 'hs' ? 0.1 : 0.13}"`;
    this.o.push(`<clipPath id="${id}"><polygon points="${pts}"/></clipPath><polygon points="${pts}" fill="#fff" stroke="none"/><path clip-path="url(#${id})" d="${d.join('')}" stroke="#000" fill="none"${st}/>`);
  }
  done() {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}mm" height="${SH}mm" viewBox="0 0 ${SW} ${SH}">${DEFS}<rect width="${SW}" height="${SH}" fill="#fff"/>${this.o.join('')}</svg>`;
  }
}
let hatchN = 0;
const DEFS = `<defs>
<pattern id="hw" patternUnits="userSpaceOnUse" width="0.9" height="0.9" patternTransform="rotate(45)"><rect width="0.9" height="0.9" fill="#fff"/><line x1="0" y1="0" x2="0" y2="0.9" stroke="#000" stroke-width="0.13"/></pattern>
<pattern id="hc" patternUnits="userSpaceOnUse" width="0.9" height="0.9" patternTransform="rotate(45)"><rect width="0.9" height="0.9" fill="#fff"/><line x1="0" y1="0" x2="0" y2="0.9" stroke="#000" stroke-width="0.14"/><line x1="0" y1="0" x2="0.9" y2="0" stroke="#000" stroke-width="0.14"/></pattern>
<pattern id="hl" patternUnits="userSpaceOnUse" width="1.6" height="1.6" patternTransform="rotate(45)"><rect width="1.6" height="1.6" fill="#fff"/><line x1="0" y1="0" x2="0" y2="1.6" stroke="#000" stroke-width="0.09"/></pattern>
<pattern id="hd" patternUnits="userSpaceOnUse" width="1.2" height="1.2"><rect width="1.2" height="1.2" fill="#fff"/><circle cx="0.6" cy="0.6" r="0.12" fill="#000"/></pattern>
<pattern id="hs" patternUnits="userSpaceOnUse" width="2.4" height="2.4"><rect width="2.4" height="2.4" fill="#fff"/><line x1="0" y1="2.4" x2="1.2" y2="1.2" stroke="#000" stroke-width="0.1"/><circle cx="1.8" cy="0.6" r="0.15" fill="#000"/></pattern>
</defs>`;

// ---------------------------------------------------------------- sheet frame + title block (no company branding)
const FR = { x0: 20, y0: 8, x1: 412, y1: 289 };   // frame (binding margin on the left)
const TBX = 357;                                    // title block strip on the right
const DA = { x0: 24, y0: 12, x1: TBX - 4, y1: FR.y1 - 4 };   // drawing area
interface Meta { project: string; size: string; date: string; total: number; part: string }
function wrap(s: string, n: number) { const out: string[] = []; let cur = ''; for (const w of s.split(' ')) { if ((cur + ' ' + w).trim().length > n && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) out.push(cur); return out; }
function sheet(code: string, title: string, scale: string, n: number, m: Meta) {
  const s = new Svg();
  s.rect(FR.x0, FR.y0, FR.x1 - FR.x0, FR.y1 - FR.y0, { w: 0.6 });
  s.line([TBX, FR.y0], [TBX, FR.y1], 0.5);
  const X0 = TBX, X1 = FR.x1, cx = (X0 + X1) / 2;
  const hr = (y: number, w = 0.3) => s.line([X0, y], [X1, y], w);
  let y = FR.y0;
  s.text([cx, y + 8], 'HỒ SƠ THIẾT KẾ', 3.4, { a: 'middle', b: true }); s.text([cx, y + 13], m.part, 3.4, { a: 'middle', b: true });
  s.text([cx, y + 18.5], 'Dựng từ mô hình 3D — chuẩn kích thước', 1.7, { a: 'middle', i: true });
  y += 22; hr(y);
  s.text([X0 + 2, y + 4], 'CÔNG TRÌNH:', 1.7); s.text([cx, y + 10], m.project, 2.6, { a: 'middle', b: true }); s.text([cx, y + 15], m.size, 2.0, { a: 'middle' });
  y += 19; hr(y);
  s.text([X0 + 2, y + 4], 'CHỦ ĐẦU TƯ:', 1.7); s.line([X0 + 2, y + 10], [X1 - 2, y + 10], 0.1, '0.5 0.5');
  s.text([X0 + 2, y + 15], 'ĐỊA ĐIỂM:', 1.7); s.line([X0 + 2, y + 21], [X1 - 2, y + 21], 0.1, '0.5 0.5');
  y += 24; hr(y);
  for (const r of ['CHỦ TRÌ', 'THIẾT KẾ', 'VẼ', 'KIỂM TRA']) { s.text([X0 + 2, y + 6], r, 1.8); s.line([X0 + 19, y], [X0 + 19, y + 10], 0.2); s.line([X0 + 42, y], [X0 + 42, y + 10], 0.2); y += 10; hr(y, 0.2); }
  s.text([X0 + 2, y + 4.5], 'GHI CHÚ:', 1.7, { b: true });
  ['Kích thước ghi bằng mm.', 'Cao độ ghi bằng m.', '±0.000 = mặt sàn hoàn thiện', 'tầng 1.', 'Kiểm tra kích thước thực tế', 'trước khi thi công.'].forEach((t, i) => s.text([X0 + 2, y + 9 + i * 3.4], t, 1.7));
  y = FR.y1 - 68; hr(y, 0.4);
  s.text([X0 + 2, y + 4], 'TÊN BẢN VẼ:', 1.7);
  wrap(title, 17).forEach((l, i) => s.text([cx, y + 11 + i * 5], l, 3.0, { a: 'middle', b: true }));
  y = FR.y1 - 34; hr(y, 0.4);
  s.line([cx, y], [cx, FR.y1], 0.3);
  s.text([X0 + 2, y + 4], 'TỈ LỆ:', 1.6); s.text([X0 + 13.5, y + 11], scale, 2.4, { a: 'middle', b: true });
  s.text([cx + 2, y + 4], 'NGÀY:', 1.6); s.text([cx + 13.5, y + 11], m.date, 2.0, { a: 'middle' });
  y += 15; hr(y, 0.3);
  s.text([X0 + 2, y + 4], 'KÝ HIỆU:', 1.6); s.text([X0 + 13.5, y + 13], code, 4.2, { a: 'middle', b: true });
  s.text([cx + 2, y + 4], 'TỜ SỐ:', 1.6); s.text([cx + 13.5, y + 13], `${n}/${m.total}`, 3.4, { a: 'middle', b: true });
  return s;
}

// ---------------------------------------------------------------- drawing helpers (sheet coords)
/** a dimension between two page points (horizontal or vertical), dimension line offset to `at` (page y or x). */
function dim(s: Svg, a: Pt, b: Pt, at: number, label: string, o: { ext?: boolean; row?: number; sz?: number } = {}) {
  const horiz = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
  const A: Pt = horiz ? [a[0], at] : [at, a[1]], B: Pt = horiz ? [b[0], at] : [at, b[1]];
  s.line(A, B, 0.13);
  if (o.ext !== false) for (const [p, q] of [[a, A], [b, B]] as [Pt, Pt][]) {
    const d = horiz ? Math.sign(q[1] - p[1]) : Math.sign(q[0] - p[0]);
    if (horiz) { if (Math.abs(q[1] - p[1]) > 1.2) s.line([p[0], p[1] + d * 1.0], [q[0], q[1] + d * 1.2], 0.1); }
    else if (Math.abs(q[0] - p[0]) > 1.2) s.line([p[0] + d * 1.0, p[1]], [q[0] + d * 1.2, q[1]], 0.1);
  }
  for (const p of [A, B]) s.line([p[0] - 0.75, p[1] + 0.75], [p[0] + 0.75, p[1] - 0.75], 0.3);
  const len = horiz ? Math.abs(B[0] - A[0]) : Math.abs(B[1] - A[1]), sz = o.sz ?? 1.8, tw = label.length * sz * 0.55;
  const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
  // a label that does not fit goes one row up or just under the line (chains alternate them)
  const row = o.row ?? (tw > len - 0.6 ? 1 : 0), d = row === 1 ? 0.7 + sz * 0.95 : row === -1 ? -(sz + 0.5) : 0.7;
  if (horiz) s.text([mx, my - d], label, sz, { a: 'middle' });
  else s.text([mx - d, my], label, sz, { a: 'middle', rot: -90 });
}
/** chain of dimensions through page positions `ps` (sorted along the axis), labels = model lengths in mm. */
function chain(s: Svg, ps: Pt[], vals: number[], at: number, horiz: boolean, sz = 1.8) {
  const idx = ps.map((_, i) => i).sort((i, j) => horiz ? ps[i][0] - ps[j][0] : ps[i][1] - ps[j][1]);
  let small = 0;
  for (let k = 0; k + 1 < idx.length; k++) {
    const i = idx[k], j = idx[k + 1], v = Math.abs(vals[j] - vals[i]);
    if (v < 0.004) continue;
    const len = horiz ? Math.abs(ps[j][0] - ps[i][0]) : Math.abs(ps[j][1] - ps[i][1]);
    const lab = String(Math.round(v * 1000)), tw = lab.length * sz * 0.55, fits = tw <= len - 0.6;
    dim(s, ps[i], ps[j], at, lab, { sz, row: fits ? 0 : (small++ % 2 ? -1 : 1) });
    if (fits) small = 0;
  }
}
function level(s: Svg, p: Pt, v: number, side: 1 | -1 = 1, note = '') {
  const t = v === 0 ? '±0.000' : (v > 0 ? '+' : '') + v.toFixed(3);
  s.poly([[p[0], p[1]], [p[0] - 1.2, p[1] - 1.8], [p[0] + 1.2, p[1] - 1.8]], { w: 0.18, fill: '#fff' });
  s.poly([[p[0], p[1]], [p[0] - 1.2, p[1] - 1.8], [p[0], p[1] - 1.8]], { w: 0.01, fill: '#000' });
  s.line([p[0], p[1] - 1.8], [p[0] + side * 9, p[1] - 1.8], 0.15);
  s.text([p[0] + side * 1.5, p[1] - 2.4], t, 1.9, { a: side > 0 ? 'start' : 'end', b: true });
  if (note) s.text([p[0] + side * 1.5, p[1] + 0.2], note, 1.5, { a: side > 0 ? 'start' : 'end' });
}
function bubble(s: Svg, c: Pt, id: string) { s.circle(c, 3, { w: 0.25, fill: '#fff' }); s.text([c[0], c[1] + 1.05], id, 2.8, { a: 'middle', b: true }); }
function heading(s: Svg, p: Pt, t: string, sub = '') {
  s.text(p, t, 4.0, { a: 'middle', b: true }); const w = t.length * 2.25;
  s.line([p[0] - w / 2, p[1] + 1.2], [p[0] + w / 2, p[1] + 1.2], 0.35); s.line([p[0] - w / 2, p[1] + 2.0], [p[0] + w / 2, p[1] + 2.0], 0.15);
  if (sub) s.text([p[0], p[1] + 5.6], sub, 2.0, { a: 'middle', i: true });
}
function table(s: Svg, x: number, y: number, cols: { t: string; w: number; a?: 'start' | 'middle' | 'end' }[], rows: string[][], rh = 5, sz = 1.8) {
  const W = cols.reduce((a, c) => a + c.w, 0), all = [cols.map(c => c.t), ...rows];
  s.rect(x, y, W, rh * all.length, { w: 0.35 });
  all.forEach((r, i) => {
    const yy = y + i * rh; if (i) s.line([x, yy], [x + W, yy], i === 1 ? 0.3 : 0.1);
    let cx = x;
    r.forEach((c, j) => { const col = cols[j], a = i === 0 ? 'middle' : col.a ?? 'start';
      const tx = a === 'middle' ? cx + col.w / 2 : a === 'end' ? cx + col.w - 1 : cx + 1;
      s.text([tx, yy + rh * 0.68], c, sz, { a, b: i === 0 }); cx += col.w; if (j < r.length - 1) s.line([cx, y], [cx, y + rh * all.length], 0.1); });
  });
  return y + rh * all.length;
}
/** clip-path wrapper: draw into a rectangle only */
let clipN = 0;
function clipped(s: Svg, x: number, y: number, w: number, h: number, draw: () => void) {
  const id = 'c' + (++clipN); s.raw(`<clipPath id="${id}"><rect x="${nf(x)}" y="${nf(y)}" width="${nf(w)}" height="${nf(h)}"/></clipPath><g clip-path="url(#${id})">`); draw(); s.raw('</g>');
}

// ---------------------------------------------------------------- 2D polygon tools (roof envelope)
const area = (p: Pt[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; };
function clipHP(p: Pt[], f: (q: Pt) => number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
function subtract(P: Pt[], C: Pt[]): Pt[][] {
  const out: Pt[][] = [], sg = area(C) > 0 ? 1 : -1; let rest = P;
  for (let k = 0; k < C.length && rest.length >= 3; k++) {
    const p = C[k], q = C[(k + 1) % C.length];
    const side = (r: Pt) => sg * ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    const o = clipHP(rest, r => -side(r)); if (o.length >= 3 && Math.abs(area(o)) > 1e-6) out.push(o);
    rest = clipHP(rest, side);
  }
  return out;
}
const inside = (p: Pt[], q: Pt) => { const sg = area(p) > 0 ? 1 : -1; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if (sg * ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) < -1e-7) return false; } return true; };
interface Facet { poly: Pt[]; a: number; b: number; c: number; key: string; roof: string }
interface Piece extends Facet { edges: [Pt, Pt][] }

// ---------------------------------------------------------------- 3D faces for elevations / sections (painter's algorithm)
type Nrm = '+x' | '-x' | '+z' | '-z' | 'up';
interface Face { pts: P3[]; n: Nrm; fill?: string; w?: number; lines?: [P3, P3][]; deco?: (s: Svg, pr: (p: P3) => Pt) => void; tag?: 'roof' | 'wall' | 'porch' | 'site'; noOutline?: boolean }
type ViewK = 'S' | 'N' | 'E' | 'W';
const VIEW: Record<ViewK, { u: (p: P3) => number; dep: (p: P3) => number; sees: Nrm }> = {
  S: { u: p => -p[0], dep: p => p[2], sees: '-z' }, N: { u: p => p[0], dep: p => -p[2], sees: '+z' },
  E: { u: p => p[2], dep: p => p[0], sees: '-x' }, W: { u: p => -p[2], dep: p => -p[0], sees: '+x' },
};

// ================================================================================================ main
export function buildCadSheets(game: Game, part: 'all' | 'kt' | 'kc' | 'dn' = 'all'): string[] {
  const d: Data = game.designData(), map = d.map, mx = map.mx, mz = map.mz;
  const E1 = WALL_H, E3 = WALL_H - PORCH_DROP, PC = E3 - 0.5, CEIL = 3.2, WC_CEIL = 2.4;
  const T = THO_SCREEN, SE = 1.0 - PORCH_FLOOR, SX0 = SE - RISERS * 0.3, S0 = PORCH_SZ + 0.4, S1 = PORCH_NZ - 0.4, CX0 = Math.min(SX0 - 0.05, PORCH_COL - 0.45);
  const FX = mx(FLAT_ROOF.x0), FZ = mz(FLAT_ROOF.z0), FZ1 = mz(FLAT_ROOF.z1);
  const meta: Meta = { project: 'NHÀ Ở GIA ĐÌNH 1 TẦNG', size: `${(map.houseW).toFixed(2).replace('.', ',')} × ${map.houseD.toFixed(2).replace('.', ',')} m`, date: new Date().toLocaleDateString('vi-VN'), total: 0, part: 'KIẾN TRÚC' };
  const mm = (v: number) => String(Math.round(v * 1000));
  const ER = (r: number[]): R4 => [mx(r[0]), mz(r[1]), mx(r[2]), mz(r[3])];

  // ---------- openings
  const doors = map.doors.filter(x => !x.hidden).map((x, i) => ({ ...x, code: `D${i + 1}` }));
  const wins = map.windows.filter(x => !x.hidden).map((x, i) => ({ ...x, code: `S${i + 1}`, alongX: x.rect[2] - x.rect[0] > x.rect[3] - x.rect[1] }));
  type DoorX = typeof doors[number]; type WinX = typeof wins[number];
  const doorRect = (o: DoorX): R4 => o.spec.axis === 'x' ? [o.span[0], o.spec.at - 0.13, o.span[1], o.spec.at + 0.13] : [o.spec.at - 0.13, o.span[0], o.spec.at + 0.13, o.span[1]];
  const doorTop = (o: DoorX) => o.h + (o.spec.kind === 'main' ? MAIN_TRANSOM : 0);
  const ovl = (a: R4, b: R4) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1e-4 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1e-4;
  const holes: R4[] = [...doors.map(doorRect), ...wins.map(w => w.rect.slice(0, 4) as R4)];

  // ---------- walls (default coords) and their pieces with the openings cut out
  const WALLS = d.walls.map(w => w.slice(0, 4) as R4);
  const isSpine = (w: R4) => Math.abs(w[0] - THO_X) < 1e-6 && Math.abs(w[1] - 4.95) < 1e-6 && Math.abs(w[2] - 11.45) < 1e-6;
  const wallTop = (w: R4) => (Math.abs(w[0] - 12.46) < 1e-6 && Math.abs(w[2] - 12.56) < 1e-6 ? 2.5 : E1);
  const pieces = (w: R4): R4[] => {
    const ax = w[2] - w[0] >= w[3] - w[1];
    let iv: [number, number][] = [[ax ? w[0] : w[1], ax ? w[2] : w[3]]];
    const cuts = holes.filter(h => ovl(h, w)).map(h => (ax ? [h[0], h[2]] : [h[1], h[3]]) as [number, number]);
    if (isSpine(w)) cuts.push([T.x0, T.x1]);
    for (const [c0, c1] of cuts) iv = iv.flatMap(([a, b]) => c1 <= a || c0 >= b ? [[a, b] as [number, number]] : ([[a, Math.max(a, c0)], [Math.min(b, c1), b]] as [number, number][]).filter(([p, q]) => q - p > 1e-4));
    return iv.map(([a, b]) => (ax ? [a, w[1], b, w[3]] : [w[0], a, w[2], b]) as R4);
  };
  const wallPieces = WALLS.flatMap(pieces).map(ER);

  // ---------- grid axes from the column centres (as KC-01: numbered west → east on the page left → right, lettered from the facade)
  const merge = (v: number[]) => [...v].sort((a, b) => a - b).filter((x, i, a) => i === 0 || x - a[i - 1] > 0.3);
  const axX = merge(d.structure.cols.map(c => c.x)).sort((a, b) => b - a).map((x, i) => ({ x, id: String(i + 1) }));
  const axZ = merge(d.structure.cols.map(c => c.z)).map((z, i) => ({ z, id: 'ABCDEFGH'[i] }));

  // ---------- roofs: the top surface (upper envelope of every hip facet), its pieces and the real edges
  const RF = d.roofFrame;
  const facets: Facet[] = [];
  for (const r of RF.roofs) {
    const { X0, X1, Z0, Z1, E, t, hl, hr } = r, h = (Z1 - Z0) / 2, zm = (Z0 + Z1) / 2, L = hl ? X0 + h : X0, R = hr ? X1 - h : X1;
    const add = (poly: Pt[], a: number, b: number, c: number) => {
      const parts = r.k === 'main' ? [clipHP(poly, q => FX - q[0]), clipHP(clipHP(poly, q => q[0] - FX), q => FZ - q[1]), clipHP(clipHP(poly, q => q[0] - FX), q => q[1] - FZ1)] : [poly];
      for (const p of parts) if (p.length >= 3 && Math.abs(area(p)) > 1e-5) facets.push({ poly: p, a, b, c, key: `${a.toFixed(4)},${b.toFixed(4)},${c.toFixed(3)}`, roof: r.k });
    };
    add([[X0, Z0], [X1, Z0], [R, zm], [L, zm]], 0, t, E - t * Z0);
    add([[L, zm], [R, zm], [X1, Z1], [X0, Z1]], 0, -t, E + t * Z1);
    if (hl) add([[X0, Z0], [L, zm], [X0, Z1]], t, 0, E - t * X0);
    if (hr) add([[X1, Z0], [X1, Z1], [R, zm]], -t, 0, E + t * X1);
  }
  const roofPieces: Piece[] = [];
  facets.forEach((f, i) => {
    let list: Pt[][] = [f.poly];
    facets.forEach((g, j) => {
      if (i === j || !list.length) return;
      if (g.key === f.key) { if (j < i) list = list.flatMap(p => subtract(p, g.poly)); return; }
      const C = clipHP(g.poly, q => (g.a - f.a) * q[0] + (g.b - f.b) * q[1] + (g.c - f.c) - 1e-6);
      if (C.length >= 3 && Math.abs(area(C)) > 1e-6) list = list.flatMap(p => subtract(p, C));
    });
    for (const p of list) if (Math.abs(area(p)) > 1e-4) roofPieces.push({ ...f, poly: p, edges: [] });
  });
  // real edges: drop the parts of an edge shared with another piece of the same plane (decomposition seams)
  for (const pc of roofPieces) {
    for (let k = 0; k < pc.poly.length; k++) {
      const p = pc.poly[k], q = pc.poly[(k + 1) % pc.poly.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 1e-4) continue;
      const ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, cov: [number, number][] = [];
      for (const o of roofPieces) {
        if (o === pc || o.key !== pc.key) continue;
        for (let m = 0; m < o.poly.length; m++) {
          const r = o.poly[m], s2 = o.poly[(m + 1) % o.poly.length];
          const dr = (r[0] - p[0]) * uz - (r[1] - p[1]) * ux, ds = (s2[0] - p[0]) * uz - (s2[1] - p[1]) * ux;
          if (Math.abs(dr) > 1e-4 || Math.abs(ds) > 1e-4) continue;
          const tr = ((r[0] - p[0]) * ux + (r[1] - p[1]) * uz) / L, ts = ((s2[0] - p[0]) * ux + (s2[1] - p[1]) * uz) / L;
          const a = Math.max(0, Math.min(tr, ts)), b = Math.min(1, Math.max(tr, ts)); if (b - a > 1e-5) cov.push([a, b]);
        }
      }
      cov.sort((a, b) => a[0] - b[0]);
      let t0 = 0;
      for (const [a, b] of cov) { if (a > t0 + 1e-5) pc.edges.push([[p[0] + (q[0] - p[0]) * t0, p[1] + (q[1] - p[1]) * t0], [p[0] + (q[0] - p[0]) * a, p[1] + (q[1] - p[1]) * a]]); t0 = Math.max(t0, b); }
      if (t0 < 1 - 1e-5) pc.edges.push([[p[0] + (q[0] - p[0]) * t0, p[1] + (q[1] - p[1]) * t0], q]);
    }
  }
  const yOf = (f: Facet, x: number, z: number) => f.a * x + f.b * z + f.c;
  const roofTop = (x: number, z: number) => { let h = -Infinity; for (const p of roofPieces) if (inside(p.poly, [x, z])) h = Math.max(h, yOf(p, x, z)); return h; };
  const ridgeY = Math.max(...roofPieces.flatMap(p => p.poly.map(q => yOf(p, q[0], q[1]))));
  const RM = RF.roofs.find(r => r.k === 'main')!;

  // ---------- 3D faces of the whole house (edited coords)
  const faces: Face[] = [];
  const boxF = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, o: Partial<Face> & { deco4?: Partial<Record<Nrm, Face['deco']>> } = {}) => {
    const sides: [Nrm, P3[]][] = [
      ['-z', [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]], ['+z', [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
      ['-x', [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]], ['+x', [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]]]];
    for (const [n, pts] of sides) faces.push({ pts, n, fill: o.fill, tag: o.tag, w: o.w, deco: o.deco4?.[n] ?? o.deco, lines: o.lines });
  };
  const DB = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, o: Parameters<typeof boxF>[6] = {}) => boxF(mx(x0), mz(z0), mx(x1), mz(z1), y0, y1, o);
  // openings drawn on a wall face: (along, y) -> page
  type VFn = (a: number, y: number) => Pt;
  const winElev = (s: Svg, V: VFn, A0: number, A1: number, y0: number, y1: number, style: string, surround: boolean, flip: boolean) => {
    const R = (a0: number, a1: number, b0: number, b1: number, w = 0.18, fill?: string) => s.poly([V(a0, b0), V(a1, b0), V(a1, b1), V(a0, b1)], { w, fill });
    if (surround) { R(A0 - 0.1, A1 + 0.1, y0, y1 + 0.1, 0.18, '#fff'); R(A0 - 0.1, A1 + 0.1, y1 + 0.1, y1 + 0.16, 0.18, '#fff'); R(A0 - 0.15, A1 + 0.15, y0 - 0.06, y0, 0.18, '#fff'); }
    const fw = 0.05, h = y1 - y0, tH = h >= 1.6 ? 0.45 - 2 * fw : h >= 1.1 ? 0.28 : 0, yb = y0 + fw, yt = tH ? y1 - fw - tH - fw : y1 - fw;
    R(A0, A1, y0, y1, 0.3, '#fff'); R(A0 + fw, A1 - fw, y0 + fw, y1 - fw, 0.13);
    if (tH) { R(A0 + fw, A1 - fw, yt, yt + fw, 0.13); const m = (A0 + A1) / 2; s.line(V(m - 0.12, yt + fw + 0.08), V(m - 0.02, yt + fw + 0.18), 0.1); s.line(V(m, yt + fw + 0.08), V(m + 0.1, yt + fw + 0.18), 0.1); }
    const sash: [number, number, 'a0' | 'a1' | 'top'][] = [];
    if (style === 'awning') sash.push([A0 + fw, A1 - fw, 'top']);
    else if (style === 'triple') { const sw = (A1 - A0 - 4 * fw) * 0.28; sash.push([A0 + fw, A0 + fw + sw, 'a0'], [A0 + 2 * fw + sw, A1 - 2 * fw - sw, 'top'], [A1 - fw - sw, A1 - fw, 'a1']); R(A0 + fw + sw, A0 + 2 * fw + sw, yb, yt, 0.13); R(A1 - 2 * fw - sw, A1 - fw - sw, yb, yt, 0.13); }
    else if (style === 'quad') { const len = (A1 - A0 - 3 * fw) / 4, am = (A0 + A1) / 2; sash.push([A0 + fw, A0 + fw + len, 'a0'], [am - fw / 2 - len, am - fw / 2, 'a1'], [am + fw / 2, am + fw / 2 + len, 'a0'], [A1 - fw - len, A1 - fw, 'a1']); R(am - fw / 2, am + fw / 2, yb, yt, 0.13); }
    else { const len = (A1 - A0 - 2 * fw) / 2; sash.push([A0 + fw, A0 + fw + len, 'a0'], [A1 - fw - len, A1 - fw, 'a1']); }
    for (const [a0, a1, hg] of sash) {
      R(a0, a1, yb, yt, 0.18); R(a0 + 0.04, a1 - 0.04, yb + 0.04, yt - 0.04, 0.1);
      const hingeA = hg === 'top' ? null : (hg === 'a0') !== flip ? a0 : a1, freeA = hingeA === null ? null : hingeA === a0 ? a1 : a0;
      if (hingeA === null) { s.line(V(a0 + 0.04, yb + 0.04), V((a0 + a1) / 2, yt - 0.04), 0.1, '0.8 0.5'); s.line(V(a1 - 0.04, yb + 0.04), V((a0 + a1) / 2, yt - 0.04), 0.1, '0.8 0.5'); }
      else { s.line(V(freeA!, yb + 0.04), V(hingeA, (yb + yt) / 2), 0.1, '0.8 0.5'); s.line(V(freeA!, yt - 0.04), V(hingeA, (yb + yt) / 2), 0.1, '0.8 0.5'); }
    }
  };
  const doorElev = (s: Svg, V: VFn, A0: number, A1: number, o: DoorX, surround: boolean, flip: boolean) => {
    const R = (a0: number, a1: number, b0: number, b1: number, w = 0.18, fill?: string) => s.poly([V(a0, b0), V(a1, b0), V(a1, b1), V(a0, b1)], { w, fill });
    const top = doorTop(o);
    if (surround) { R(A0 - 0.1, A1 + 0.1, 0, top + 0.1, 0.18, '#fff'); R(A0 - 0.1, A1 + 0.1, top + 0.1, top + 0.16, 0.18, '#fff'); }
    R(A0, A1, 0, top, 0.3, '#fff');
    if (o.spec.kind === 'main') {
      const sd = MAIN_SIDE, L0 = A0 + sd, L1 = A1 - sd, h = o.h, lw = (L1 - L0) / 2;
      R(A0 + 0.04, L0, 0, h, 0.15); R(L1, A1 - 0.04, 0, h, 0.15); R(A0 + 0.04, A1 - 0.04, h, top - 0.04, 0.15);
      // transom: one light over the leaves + a small one over each side panel
      R(L0 + 0.06, L1 - 0.06, h + 0.06, top - 0.1, 0.1); R(A0 + 0.1, L0 - 0.06, h + 0.06, top - 0.1, 0.1); R(L1 + 0.06, A1 - 0.1, h + 0.06, top - 0.1, 0.1);
      const rows = [75, 275, 65, 740, 65, 745, 65, 305, 65], rs = rows.reduce((a, b) => a + b, 0), cols = [100, 530, 100, 220, 100], cs = cols.reduce((a, b) => a + b, 0);
      const ry: number[] = [0]; rows.forEach(r => ry.push(ry[ry.length - 1] + r / rs * h));
      // side panels: four lights on the leaf rows
      for (const [p0, p1] of [[A0 + 0.04, L0], [L1, A1 - 0.04]]) for (const k of [1, 3, 5, 7]) R(p0 + 0.08, p1 - 0.08, h - ry[k + 1], h - ry[k], 0.1);
      for (let lf = 0; lf < 2; lf++) {
        const a0 = L0 + lf * lw, a1 = a0 + lw, fromHinge = (u: number) => lf === 0 ? a0 + u / cs * lw : a1 - u / cs * lw;
        R(a0, a1, 0, h, 0.25);
        const cx: number[] = [0]; cols.forEach(c => cx.push(cx[cx.length - 1] + c));
        for (const k of [1, 3, 5, 7]) for (const c of [1, 3]) { const u0 = fromHinge(cx[c]), u1 = fromHinge(cx[c + 1]); R(Math.min(u0, u1), Math.max(u0, u1), h - ry[k + 1], h - ry[k], 0.13); R(Math.min(u0, u1) + 0.025, Math.max(u0, u1) - 0.025, h - ry[k + 1] + 0.025, h - ry[k] - 0.025, 0.08); }
        const hx = lf === 0 ? a1 - 0.06 : a0 + 0.06; s.line(V(hx, 0.95), V(hx, 1.25), 0.3);
      }
      return;
    }
    const hingeA0 = (o.spec.cd[0] === '+') !== flip;
    R(A0, A1, 0, top, 0.25); R(A0 + 0.05, A1 - 0.05, 0, top - 0.05, 0.13);
    const a0 = A0 + 0.05, a1 = A1 - 0.05, hT = top - 0.05;
    if (o.spec.kind === 'wc') { R(a0 + 0.1, a1 - 0.1, 0.25, hT - 0.25, 0.1); for (let y = 0.1; y < 0.22; y += 0.04) s.line(V(a0 + 0.1, y), V(a1 - 0.1, y), 0.08); }
    else { R(a0 + 0.1, a1 - 0.1, 0.15, 0.95, 0.1); R(a0 + 0.1, a1 - 0.1, 1.1, hT - 0.15, 0.1); }
    const hA = hingeA0 ? a0 : a1, fA = hingeA0 ? a1 : a0;
    s.line(V(fA, 0.02), V(hA, hT / 2), 0.1, '0.8 0.5'); s.line(V(fA, hT - 0.02), V(hA, hT / 2), 0.1, '0.8 0.5');
    s.line(V(fA + (hingeA0 ? -0.06 : 0.06), 0.95), V(fA + (hingeA0 ? -0.06 : 0.06), 1.1), 0.3);
  };
  // the outside wall faces (plan coordinate of the face, normal) get the mouldings and the surrounds
  const OUT: { n: Nrm; at: number; a0: number; a1: number; y0: number }[] = [
    { n: '-z', at: 0, a0: 1.0, a1: 14, y0: -0.01 }, { n: '+x', at: 14, a0: 0, a1: 9, y0: -0.01 }, { n: '+z', at: 9, a0: THO_X, a1: 14, y0: GROUND },
    { n: '-x', at: THO_X, a0: 4.95, a1: 9, y0: GROUND }, { n: '-z', at: 4.95, a0: THO_X, a1: 1.0, y0: 0 }, { n: '-x', at: 1.0, a0: 0, a1: 4.95, y0: 0 }];
  for (const w of WALLS) {
    const ax = w[2] - w[0] >= w[3] - w[1], top = wallTop(w), [X0, Z0, X1, Z1] = ER(w);
    const sideFaces: [Nrm, number][] = ax ? [['-z', w[1]], ['+z', w[3]]] : [['-x', w[0]], ['+x', w[2]]];
    for (const [n, at] of sideFaces) {
      const out = OUT.find(o => o.n === n && Math.abs(o.at - at) < 1e-6);
      const full = out && !isSpine(w), a0 = full ? (ax ? mx(out!.a0) : mz(out!.a0)) : ax ? X0 : Z0, a1 = full ? (ax ? mx(out!.a1) : mz(out!.a1)) : ax ? X1 : Z1, y0 = out ? out.y0 : 0, fc = ax ? mz(at) : mx(at);
      const P = (a: number, y: number): P3 => ax ? [a, y, fc] : [fc, y, a];
      const myDoors = doors.filter(o => o.spec.axis === (ax ? 'x' : 'z') && o.spec.at > (ax ? w[1] : w[0]) - 1e-6 && o.spec.at < (ax ? w[3] : w[2]) + 1e-6 && o.span[0] >= (ax ? w[0] : w[1]) - 1e-6 && o.span[1] <= (ax ? w[2] : w[3]) + 1e-6);
      const myWins = wins.filter(o => o.alongX === ax && ovl(o.rect.slice(0, 4) as R4, w));
      const flip = n === '+z' || n === '-x';   // the viewer sees this face with the along axis running right → left
      faces.push({ pts: [P(a0, y0), P(a1, y0), P(a1, top), P(a0, top)], n, fill: '#fff', tag: 'wall', w: 0.3, deco: (s, pr) => {
        const V: VFn = (a, y) => pr(P(a, y));
        if (out) {
          const b0 = Math.max(a0, ax ? mx(out.a0) : mz(out.a0)), b1 = Math.min(a1, ax ? mx(out.a1) : mz(out.a1));
          if (b1 > b0) { for (const y of [E1 - 0.88, E1 - 0.73, E1 - 0.65, E1 - 0.15]) s.line(V(b0, y), V(b1, y), 0.13); if (y0 < -0.02) s.line(V(b0, 0), V(b1, 0), 0.13); }
        }
        if (isSpine(w) && n === '-z') {   // the slatted wooden partition of the ancestor room, with its passage
          const p0 = mx(T.x0), p1 = mx(T.x1), o0 = mx(T.open[0]), o1 = mx(T.open[1]);
          s.poly([V(p0, 0), V(p1, 0), V(p1, T.top), V(p0, T.top)], { w: 0.25, fill: '#fff' });
          for (let x = T.x0 + 0.1; x < T.x1 - 0.06; x += 0.1) { const X = mx(x), inO = X > o0 - 0.05 && X < o1 + 0.05; s.line(V(X, inO ? T.openH : 0.08), V(X, T.top - 0.08), 0.08); }
          s.poly([V(o0, 0), V(o1, 0), V(o1, T.openH), V(o0, T.openH)], { w: 0.2, fill: '#fff' });
        }
        for (const o of myDoors) doorElev(s, V, mx_(o, 0), mx_(o, 1), o, !!out, flip);
        for (const o of myWins) { const r = ER(o.rect); winElev(s, V, ax ? r[0] : r[1], ax ? r[2] : r[3], o.rect[4], o.rect[5], o.spec.style, !!out, flip); }
      } });
    }
    // the wall ends
    const endFaces: [Nrm, number][] = ax ? [['-x', X0], ['+x', X1]] : [['-z', Z0], ['+z', Z1]];
    for (const [n, c] of endFaces) { if (OUT.some(o => o.n === n && !(o.at === 4.95) && Math.abs((n[1] === 'x' ? mx(o.at) : mz(o.at)) - c) < 1e-6)) continue; const pts: P3[] = ax ? [[c, 0, Z0], [c, 0, Z1], [c, top, Z1], [c, top, Z0]] : [[X0, 0, c], [X1, 0, c], [X1, top, c], [X0, top, c]]; faces.push({ pts, n, fill: '#fff', tag: 'wall', w: 0.25 }); }
  }
  function mx_(o: DoorX, k: 0 | 1) { return o.spec.axis === 'x' ? mx(o.span[k]) : mz(o.span[k]); }
  // the raised side apron (−0.010) and its ramp down to the yard
  DB(0.6, -1.5, 15.5, 0, GROUND, -0.01, { fill: '#fff', tag: 'site' }); DB(14, 0, 15.5, 9.6, GROUND, -0.01, { fill: '#fff', tag: 'site' });
  { const x0 = mx(-2.4), x1 = mx(0.6), z0 = mz(-1.5), z1 = mz(0);
    faces.push({ pts: [[x0, GROUND, z0], [x1, GROUND, z0], [x1, -0.01, z0]], n: '-z', fill: '#fff', tag: 'site' }, { pts: [[x0, GROUND, z1], [x1, GROUND, z1], [x1, -0.01, z1]], n: '+z', fill: '#fff', tag: 'site' }); }
  // porch: cheek walls, steps, floor, columns, pilasters, beams, arches
  DB(SE, 0, 1.0, 4.95, GROUND, 0, { fill: '#fff', tag: 'porch' });
  for (let k = 0; k < RISERS; k++) DB(SE - (RISERS - k) * 0.3, S0, SE, S1, GROUND + k * RISE, GROUND + (k + 1) * RISE, { fill: '#fff', tag: 'porch', deco4: { '-x': (s, pr) => { const y0 = GROUND + k * RISE, y1 = y0 + RISE, x = mx(SE - (RISERS - k) * 0.3); for (const z of [S0 + 0.3, S1 - 0.3]) s.line(pr([x, y0, mz(z)]), pr([x, y1, mz(z)]), 0.1); } } });
  for (const [z0, z1] of [[PORCH_SZ - 0.4, S0], [S1, PORCH_NZ + 0.4]]) { DB(CX0, z0, SE, z1, GROUND, -0.02, { fill: '#fff', tag: 'porch' }); DB(CX0 - 0.02, z0 - 0.02, SE, z1 + 0.02, -0.02, 0, { fill: '#fff', tag: 'porch' }); }
  const column = (x0: number, x1: number, zc: number, half: boolean) => {
    const fl = (s: Svg, pr: (p: P3) => Pt, p: (a: number, y: number) => P3, a0: number, a1: number) => { const w = a1 - a0; for (const f of [0.25, 0.5, 0.75]) { s.line(pr(p(a0 + w * f - 0.025, 0.9)), pr(p(a0 + w * f - 0.025, PC - 0.38)), 0.08); s.line(pr(p(a0 + w * f + 0.025, 0.9)), pr(p(a0 + w * f + 0.025, PC - 0.38)), 0.08); } };
    const X = (v: number) => mx(v), Zc = mz(zc);
    const bx0 = half ? x1 - 0.35 : (x0 + x1) / 2 - 0.35, sx0 = half ? x1 - 0.24 : (x0 + x1) / 2 - 0.24, cx0 = half ? x1 - 0.32 : (x0 + x1) / 2 - 0.32, xe = half ? x1 : (x0 + x1) / 2 + 0.35;
    boxF(X(bx0), Zc - 0.35, X(xe), Zc + 0.35, 0, 0.8, { fill: '#fff', tag: 'porch' });
    boxF(X(bx0 + 0.04), Zc - 0.31, X(half ? x1 : xe - 0.04), Zc + 0.31, 0.62, 0.8, { fill: '#fff', tag: 'porch' });
    boxF(X(sx0), Zc - 0.24, X(half ? x1 : (x0 + x1) / 2 + 0.24), Zc + 0.24, 0.8, PC - 0.3, { fill: '#fff', tag: 'porch', deco4: {
      '-x': (s, pr) => fl(s, pr, (a, y) => [X(sx0), y, a], Zc - 0.24, Zc + 0.24), '-z': (s, pr) => fl(s, pr, (a, y) => [a, y, Zc - 0.24], X(sx0), X(half ? x1 : (x0 + x1) / 2 + 0.24)),
      '+z': (s, pr) => fl(s, pr, (a, y) => [a, y, Zc + 0.24], X(sx0), X(half ? x1 : (x0 + x1) / 2 + 0.24)) } });
    boxF(X(cx0), Zc - 0.32, X(half ? x1 : (x0 + x1) / 2 + 0.32), Zc + 0.32, PC - 0.3, PC, { fill: '#fff', tag: 'porch' });
  };
  for (const zc of [PORCH_SZ, PORCH_NZ]) { column(PORCH_COL, PORCH_COL, zc, false); column(0.0, 1.0, zc, true); }
  // beams: front (along z) and the two sides (along x) up to the door wall; quarter-round arches under them
  DB(PORCH_COL - 0.32, PORCH_SZ - 0.32, PORCH_COL + 0.32, PORCH_NZ + 0.32, PC, E3 - 0.1, { fill: '#fff', tag: 'porch', deco4: { '-x': (s, pr) => {
    const x = mx(PORCH_COL - 0.32), arc = (zs: number, dir: number) => {
      const z = mz(zs), Q: Pt[] = [pr([x, PC, z])];
      for (let i = 0; i <= 12; i++) { const t = i / 12 * Math.PI / 2; Q.push(pr([x, PC - 0.45 + 0.45 * Math.sin(t), z + dir * 0.45 * (1 - Math.cos(t))])); }
      s.poly(Q, { w: 0.18, fill: '#fff' }); };
    arc(PORCH_SZ + 0.24, 1); arc(PORCH_NZ - 0.24, -1);
  } } });
  for (const zc of [PORCH_SZ, PORCH_NZ]) DB(PORCH_COL - 0.32, zc - 0.32, 1.0, Math.min(zc + 0.32, 4.95), PC, E3 - 0.1, { fill: '#fff', tag: 'porch' });
  // roof slabs (BTCT) and the cornices on their edges, flat WC roof, parapets, gables, water tank
  for (const q of RF.slabs) boxF(Math.min(q.x0, q.x1), Math.min(q.z0, q.z1), Math.max(q.x0, q.x1), Math.max(q.z0, q.z1), q.y - 0.1, q.y, { fill: '#fff', tag: 'roof', w: 0.15 });
  const corn = (x0: number, z0: number, x1: number, z1: number, E: number) => boxF(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), E - 0.19, E, { fill: '#fff', tag: 'roof', w: 0.2, deco: (s, pr) => {
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    const lines: [P3, P3][] = alongX ? [E - 0.04, E - 0.15].flatMap(y => [[[x0, y, z0], [x1, y, z0]], [[x0, y, z1], [x1, y, z1]]] as [P3, P3][]) : [E - 0.04, E - 0.15].flatMap(y => [[[x0, y, z0], [x0, y, z1]], [[x1, y, z0], [x1, y, z1]]] as [P3, P3][]);
    for (const [a, b] of lines) s.line(pr(a), pr(b), 0.08);
  } });
  { const TI = 0.08;
    for (const r of RF.roofs) {
      const { X0, X1, Z0, Z1, E, hl, hr } = r, xe = hr ? X1 - TI : X1;
      if (r.k === 'main') { corn(X0 + TI, Z0 + TI, X1 - TI, Z0 + TI + 0.06, E); corn(X0 + TI, Z1 - TI - 0.06, X1 - TI, Z1 - TI, E); corn(X1 - TI - 0.06, Z0 + TI, X1 - TI, Z1 - TI, E); corn(X0 + TI, Z0 + TI, X0 + TI + 0.06, mz(0.3), E); continue; }
      if (r.k === 'tho') { corn(X0 + TI, Z0 + TI, X0 + TI + 0.06, Z1 - TI, E); corn(X0 + TI, Z1 - TI - 0.06, mx(1.0), Z1 - TI, E); corn(X0 + TI, Z0 + TI, mx(0.4), Z0 + TI + 0.06, E); continue; }
      if (hl) corn(X0 + TI, Z0 + TI, X0 + TI + 0.06, Z1 - TI, E);
      corn(X0 + TI, Z0 + TI, Math.min(xe, mx(1.0)), Z0 + TI + 0.06, E); corn(X0 + TI, Z1 - TI - 0.06, mx(THO_X - 0.6), Z1 - TI, E);
    }
    // the flat-roof notch in the west hip (FLAT_ROOF): parapets on its three open sides, gables on the cut faces
    const X1 = RM.X1;
    boxF(X1 - 0.1, FZ, X1, FZ1, E1 - 0.12, E1 + 0.3, { fill: '#fff', tag: 'roof' }); boxF(FX, FZ, X1 - 0.1, FZ + 0.1, E1 - 0.12, E1 + 0.3, { fill: '#fff', tag: 'roof' }); boxF(FX, FZ1 - 0.1, X1 - 0.1, FZ1, E1 - 0.12, E1 + 0.3, { fill: '#fff', tag: 'roof' });
    const hR = (x: number, z: number) => E1 + Math.max(0, Math.min(x - RM.X0, z - RM.Z0, RM.Z1 - z, RM.X1 - x)) * RM.t;
    for (const [zg, n] of [[FZ, '+z'], [FZ1, '-z']] as [number, Nrm][]) { const gz: P3[] = [[FX, E1, zg], [X1, E1, zg]]; for (let i = 40; i >= 0; i--) { const x = FX + (X1 - FX) * i / 40; gz.push([x, hR(x, zg), zg]); }
      faces.push({ pts: gz, n, fill: '#fff', tag: 'roof', w: 0.25 }); }
    const gx: P3[] = [[FX, E1, FZ], [FX, E1, FZ1]]; for (let i = 40; i >= 0; i--) { const z = FZ + (FZ1 - FZ) * i / 40; gx.push([FX, hR(FX, z), z]); }
    faces.push({ pts: gx, n: '+x', fill: '#fff', tag: 'roof', w: 0.25 });
    // water tank (horizontal cylinder, lying along z)
    const tz0 = mz(TANK.z0), tz1 = mz(TANK.z1), tx = mx(TANK.x), r = 0.57, yb = TANK.bottom;
    for (const [n, xf] of [['-x', tx - r], ['+x', tx + r]] as [Nrm, number][]) faces.push({ pts: [[xf, yb, tz0], [xf, yb, tz1], [xf, yb + 2 * r, tz1], [xf, yb + 2 * r, tz0]], n, fill: '#fff', tag: 'roof', w: 0.25, deco: (s, pr) => { for (const z of [tz0 + 0.15, tz1 - 0.15]) s.line(pr([xf, yb, z]), pr([xf, yb + 2 * r, z]), 0.1); } });
    for (const [n, zf] of [['-z', tz0], ['+z', tz1]] as [Nrm, number][]) { const pts: P3[] = []; for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; pts.push([tx + Math.cos(a) * r, yb + r + Math.sin(a) * r, zf]); } faces.push({ pts, n, fill: '#fff', tag: 'roof', w: 0.25 }); }
    for (const z of [tz0 + 0.075, tz1 - 0.075]) for (const xx of [tx - 0.55, tx + 0.55]) boxF(xx - 0.03, z - 0.03, xx + 0.03, z + 0.03, E1, yb, { fill: '#fff', tag: 'roof', w: 0.15 });
    // solar heater (facing west): its tank along z, the tube panel sloping down west
    { const sx = mx(SOLAR.tankX), fx = mx(SOLAR.footX), sz0 = mz(SOLAR.z0), sz1 = mz(SOLAR.z1), sy = SOLAR.tankY, fy = E1 + 0.35;
      for (const [n, zf] of [['-z', sz0], ['+z', sz1]] as [Nrm, number][]) faces.push({ pts: [[sx - 0.235, sy - 0.235, zf], [sx + 0.12, sy - 0.12, zf], [fx, fy, zf], [fx, E1, zf], [sx - 0.235, E1, zf]], n, fill: '#fff', tag: 'roof', w: 0.2 }); }
  }
  // roof pieces as faces (always seen from the side)
  for (const pc of roofPieces) faces.push({ pts: pc.poly.map(q => [q[0], yOf(pc, q[0], q[1]), q[1]] as P3), n: 'up', fill: '#fff', tag: 'roof', noOutline: true,
    lines: pc.edges.map(([a, b]) => [[a[0], yOf(pc, a[0], a[1]), a[1]], [b[0], yOf(pc, b[0], b[1]), b[1]]] as [P3, P3]) });

  /** draw the faces seen in view k with the painter's algorithm; `keep` filters (sections). */
  const paint = (s: Svg, k: ViewK, pr: (p: P3) => Pt, keep: (f: Face, dep: number) => boolean = () => true) => {
    const v = VIEW[k];
    const list = faces.filter(f => f.n === 'up' || f.n === v.sees).map(f => ({ f, dep: f.pts.reduce((a, p) => a + v.dep(p), 0) / f.pts.length })).filter(o => keep(o.f, o.dep));
    list.sort((a, b) => b.dep - a.dep);
    for (const { f } of list) {
      const P = f.pts.map(pr);
      if (Math.abs(area(P)) < 1e-3 && f.n === 'up') continue;
      s.poly(P, { w: f.noOutline ? 0 : f.w ?? 0.2, fill: f.fill ?? '#fff', stroke: f.noOutline ? 'none' : '#000' });
      if (f.lines) for (const [a, b] of f.lines) s.line(pr(a), pr(b), 0.25);
      f.deco?.(s, pr);
    }
  };

  // ================================================================ plan drawing
  type PF = (x: number, z: number) => Pt;
  const planFn = (cx: number, cy: number, xc: number, zc: number, k: number): PF => (x, z) => [cx - (x - xc) * k, cy - (z - zc) * k];
  const roomOf = (key: string) => ROOM_DIMS.find(r => r.room === key);
  const doorPlan = (s: Svg, P: PF, o: DoorX, tag: boolean) => {
    const sp = o.spec, [a0, a1] = o.span;
    const DIRV: Record<Dir, Pt> = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
    const leaves: { h: number; len: number; cd: Dir }[] = sp.kind === 'main' ? [{ h: sp.hinge - o.w / 2, len: o.w / 2, cd: '+z' }, { h: sp.hinge + o.w / 2, len: o.w / 2, cd: '-z' }] : [{ h: sp.hinge, len: o.w, cd: sp.cd }];
    for (const lf of leaves) {
      const H: Pt = sp.axis === 'x' ? [lf.h, sp.at] : [sp.at, lf.h], cv = DIRV[lf.cd], ov = DIRV[sp.od];
      const pt = (t: number) => { const vx = cv[0] * Math.cos(t) + ov[0] * Math.sin(t), vz = cv[1] * Math.cos(t) + ov[1] * Math.sin(t); return P(mx(H[0] + vx * lf.len), mz(H[1] + vz * lf.len)); };
      const h = P(mx(H[0]), mz(H[1]));
      const tip = pt(Math.PI / 2), nv: Pt = [cv[0] * 0.04, cv[1] * 0.04];
      s.poly([h, tip, P(mx(H[0] + ov[0] * lf.len + nv[0]), mz(H[1] + ov[1] * lf.len + nv[1])), P(mx(H[0] + nv[0]), mz(H[1] + nv[1]))], { w: 0.25, fill: '#fff' });
      const arc: Pt[] = []; for (let i = 0; i <= 18; i++) arc.push(pt(Math.PI / 2 * i / 18)); s.poly(arc, { w: 0.1, close: false });
    }
    if (sp.kind === 'main') for (const [z0, z1] of [[a0, a0 + MAIN_SIDE], [a1 - MAIN_SIDE, a1]]) { for (const dx of [-0.02, 0.02]) s.line(P(mx(sp.at + dx), mz(z0)), P(mx(sp.at + dx), mz(z1)), 0.13); }
    // jamb lines
    for (const a of [a0, a1]) { const p = sp.axis === 'x' ? [P(mx(a), mz(sp.at - 0.1)), P(mx(a), mz(sp.at + 0.1))] : [P(mx(sp.at - 0.1), mz(a)), P(mx(sp.at + 0.1), mz(a))]; s.line(p[0] as Pt, p[1] as Pt, 0.2); }
    if (tag) {
      const mid = (a0 + a1) / 2, off = (sp.od[0] === '+' ? -1 : 1) * 0.42;
      const c = sp.axis === 'x' ? P(mx(mid), mz(sp.at + off)) : P(mx(sp.at + off), mz(mid));
      s.rect(c[0] - 3, c[1] - 1.7, 6, 3.4, { w: 0.2, fill: '#fff' }); s.text([c[0], c[1] + 0.7], o.code, 2.0, { a: 'middle', b: true });
    }
  };
  const winPlan = (s: Svg, P: PF, o: WinX, tag: boolean) => {
    const r = o.rect, [x0, z0, x1, z1] = ER([r[0], r[1] + 0.02, r[2], r[3] - 0.02]);
    const a = P(x0, z0), b = P(x1, z1);
    s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.15, fill: '#fff' });
    for (const f of [0.42, 0.58]) { const [p, q] = o.alongX ? [P(x0, z0 + (z1 - z0) * f), P(x1, z0 + (z1 - z0) * f)] : [P(x0 + (x1 - x0) * f, z0), P(x0 + (x1 - x0) * f, z1)]; s.line(p, q, 0.13); }
    if (tag) {
      const out = o.alongX ? (r[1] < 4.5 ? -0.62 : 0.62) : (r[0] < 7 ? -0.62 : 0.62);
      const c = o.alongX ? P((x0 + x1) / 2, mz((r[1] + r[3]) / 2) + out) : P(mx((r[0] + r[2]) / 2) + out, (z0 + z1) / 2);
      s.ellipse(c, 3.2, 1.8, { w: 0.2 }); s.text([c[0], c[1] + 0.7], o.code, 2.0, { a: 'middle', b: true });
    }
  };
  /** furniture symbols in default coords, moved with their wall + scaled like the 3D object */
  const objT = (o: ObjInfo) => {
    const [x0, z0, x1, z1] = o.box, ov = map.layout.objects[o.id] ?? {};
    const sx = o.scalable && ov.w ? ov.w / (x1 - x0) : 1, sz = o.scalable && ov.d ? ov.d / (z1 - z0) : 1, ax = map.x.anchor(x0, x1), az = map.z.anchor(z0, z1);
    return (x: number, z: number): Pt => [ax.to + (ov.dx ?? 0) + sx * (x - ax.pivot), az.to + (ov.dz ?? 0) + sz * (z - az.pivot)];
  };
  const furniture = (s: Svg, P: PF, o: ObjInfo) => {
    const Tf = objT(o), Q = (x: number, z: number) => P(...Tf(x, z));
    const R = (x0: number, z0: number, x1: number, z1: number, w = 0.18, dash = '', fill = '#fff') => s.poly([Q(x0, z0), Q(x1, z0), Q(x1, z1), Q(x0, z1)], { w, dash, fill: dash ? 'none' : fill });
    const L = (x0: number, z0: number, x1: number, z1: number, w = 0.12, dash = '') => s.line(Q(x0, z0), Q(x1, z1), w, dash);
    const [x0, z0, x1, z1] = o.box, cxm = (x0 + x1) / 2, czm = (z0 + z1) / 2;
    const rm = roomOf(o.room)?.rect ?? [x0, z0, x1, z1];
    const gaps: [string, number][] = [['x0', x0 - rm[0]], ['x1', rm[2] - x1], ['z0', z0 - rm[1]], ['z1', rm[3] - z1]];
    const back = gaps.sort((a, b) => a[1] - b[1])[0][0];
    const strip = (dp: number): R4 => back === 'x0' ? [x0, z0, x0 + dp, z1] : back === 'x1' ? [x1 - dp, z0, x1, z1] : back === 'z0' ? [x0, z0, x1, z0 + dp] : [x0, z1 - dp, x1, z1];
    const front = (dp: number): R4 => back === 'x0' ? [x1 - dp, z0, x1, z1] : back === 'x1' ? [x0, z0, x0 + dp, z1] : back === 'z0' ? [x0, z1 - dp, x1, z1] : [x0, z0, x1, z0 + dp];
    const ell = (cx: number, cz: number, rx: number, rz: number) => { const pts: Pt[] = []; for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; pts.push(Q(cx + Math.cos(a) * rx, cz + Math.sin(a) * rz)); } s.poly(pts, { w: 0.15, fill: '#fff' }); };
    const label = (t: string) => { const c = Q(cxm, czm); s.text([c[0], c[1] + 0.6], t, 1.6, { a: 'middle' }); };
    const bed = (bx0: number, bz0: number, bx1: number, bz1: number, tabs: R4[]) => {
      R(bx0, bz0, bx1, bz1, 0.2); const len = bz1 - bz0, w = bx1 - bx0;
      const n = w >= 1.4 ? 2 : 1, pw = (w - 0.3) / n;
      for (let i = 0; i < n; i++) R(bx0 + 0.1 + i * (pw + 0.1), bz0 + 0.08, bx0 + 0.1 + i * (pw + 0.1) + pw, bz0 + 0.42, 0.12);
      L(bx0, bz0 + len * 0.36, bx1, bz0 + len * 0.36, 0.12); L(bx0, bz0 + len * 0.36, bx0 + w * 0.3, bz0 + len * 0.36 + 0.25, 0.1);
      for (const t of tabs) { R(...t, 0.15); const c = Q((t[0] + t[2]) / 2, (t[1] + t[3]) / 2); s.circle(c, 0.12 * Math.abs(P(1, 0)[0] - P(0, 0)[0]), { w: 0.1 }); }
    };
    const id = o.id;
    if (id === 'banAn') { R(6.05, 2.1, 7.65, 3.0, 0.2); for (const x of [6.16, 6.64, 7.13]) { R(x, 1.6, x + 0.42, 2.02, 0.15); R(x, 1.6, x + 0.42, 1.66, 0.12); R(x, 3.08, x + 0.42, 3.5, 0.15); R(x, 3.44, x + 0.42, 3.5, 0.12); } return; }
    if (id === 'ketBep') { s.poly([Q(7.89, 0.2), Q(9.95, 0.2), Q(9.95, 2.76), Q(9.35, 2.76), Q(9.35, 0.8), Q(7.89, 0.8)], { w: 0.2, fill: '#fff' });
      R(8.0, 0.26, 8.8, 0.72, 0.15); for (const [x, z] of [[8.2, 0.49], [8.6, 0.49]]) ell(x, z, 0.1, 0.1);
      R(9.42, 1.15, 9.88, 2.1, 0.15); R(9.47, 1.2, 9.83, 1.55, 0.12); R(9.47, 1.7, 9.83, 2.05, 0.12); label(''); return; }
    if (id === 'giuong1') return bed(2.6, 5.05, 4.4, 7.05, [[4.4, 5.05, 4.85, 5.5]]);
    if (id === 'giuong2') return bed(6.5, 5.05, 8.3, 7.05, [[8.3, 5.05, 8.75, 5.5]]);
    if (id === 'giuong3') return bed(12.0, 0.2, 13.8, 2.2, [[11.55, 0.2, 12.0, 0.65]]);
    if (id === 'sofa' || id.startsWith('gheDon')) {
      R(x0, z0, x1, z1, 0.2); R(...strip(0.2), 0.15);
      const arm = 0.16, alongX = back[0] === 'z';
      if (alongX) { R(x0, z0, x0 + arm, z1, 0.15); R(x1 - arm, z0, x1, z1, 0.15); } else { R(x0, z0, x1, z0 + arm, 0.15); R(x0, z1 - arm, x1, z1, 0.15); }
      if (id === 'sofa') { const n = 3; for (let i = 1; i < n; i++) { if (alongX) { const x = x0 + arm + (x1 - x0 - 2 * arm) * i / n; L(x, z0, x, z1); } else { const z = z0 + arm + (z1 - z0 - 2 * arm) * i / n; L(x0, z, x1, z); } } }
      return;
    }
    if (id === 'banTra') { R(x0, z0, x1, z1, 0.2); R(x0 + 0.08, z0 + 0.08, x1 - 0.08, z1 - 0.08, 0.1); return; }
    if (id === 'banGoc') { R(x0, z0, x1, z1, 0.2); ell(cxm, czm, (x1 - x0) * 0.3, (z1 - z0) * 0.3); return; }
    if (id === 'tuBep') { R(x0, z0, x1, z1, 0.15, '1.2 0.6'); return; }
    if (id === 'tuLanh') { R(x0, z0, x1, z1, 0.2); L(x0, z0, x1, z1, 0.08); L(x0, z1, x1, z0, 0.08); label('TL'); return; }
    if (id === 'vachTivi') { R(x0, z0, x1, z1, 0.25); R(...front(Math.min(0.05, (x1 - x0) / 3)), 0.15); return; }
    if (id === 'tuRuou') { R(x0, z0, x1, z1, 0.2); L(x0, z0, x1, z1, 0.08); return; }
    if (id === 'lavabo' || id === 'lavaboWc1') { R(x0, z0, x1, z1, 0.2); const f = front((back[0] === 'x' ? x1 - x0 : z1 - z0) * 0.75); ell((f[0] + f[2]) / 2, (f[1] + f[3]) / 2, (f[2] - f[0]) * 0.36, (f[3] - f[1]) * 0.36); return; }
    if (id.startsWith('banHoc')) { const dp = back[0] === 'x' ? Math.min(0.6, (x1 - x0) * 0.55) : Math.min(0.6, (z1 - z0) * 0.55); R(...strip(dp), 0.2); const f = front((back[0] === 'x' ? x1 - x0 : z1 - z0) - dp); const fc: Pt = [(f[0] + f[2]) / 2, (f[1] + f[3]) / 2]; R(fc[0] - 0.21, fc[1] - 0.21, fc[0] + 0.21, fc[1] + 0.21, 0.15); return; }
    if (id === 'banTho') { R(x0, z0, x1, z1, 0.25); R(x0 + 0.06, z0 + 0.06, x1 - 0.06, z1 - 0.06, 0.1); return; }
    if (id === 'doTho') return;
    if (id === 'mayGiat') { R(x0, z0, x1, z1, 0.2); ell(cxm, czm, (x1 - x0) * 0.33, (z1 - z0) * 0.33); return; }
    if (id === 'sen1') { R(x0, z0, x1, z1, 0.2); L(x0, z0, x1, z1, 0.08); L(x0, z1, x1, z0, 0.08); ell(cxm, czm, 0.06, 0.06); return; }
    if (id === 'sen2') { ell(cxm, czm, 0.09, 0.09); label('SEN'); return; }
    if (id.startsWith('bonCau')) { const tk = strip(0.2); R(...tk, 0.18); const f = front((back[0] === 'x' ? x1 - x0 : z1 - z0) - 0.2); ell((f[0] + f[2]) / 2, (f[1] + f[3]) / 2, (f[2] - f[0]) * 0.42, (f[3] - f[1]) * 0.42); return; }
    if (id.startsWith('tuAo')) { R(x0, z0, x1, z1, 0.2); const c = front((back[0] === 'x' ? x1 - x0 : z1 - z0) / 2); if (back[0] === 'x') L(c[0], z0 + 0.05, c[0], z1 - 0.05, 0.1, '1 0.6'); else L(x0 + 0.05, c[1], x1 - 0.05, c[1], 0.1, '1 0.6'); L(x0, z0, x1, z1, 0.07); return; }
    R(x0, z0, x1, z1, 0.15);
  };
  interface PlanOpts { furniture?: boolean; tags?: boolean; labels?: boolean; site?: boolean; light?: boolean }
  const drawPlan = (s: Svg, P: PF, k: number, o: PlanOpts) => {
    const RP = (r: R4, st: St) => { const a = P(r[0], r[1]), b = P(r[2], r[3]); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), st); };
    if (o.site) {   // raised side apron + ramp, outline only
      const ap: R4[] = [[0.6, -1.5, 15.5, 0], [14, 0, 15.5, 9.6]].map(ER), rp = ER([-2.4, -1.5, 0.6, 0]);
      s.poly([P(ap[0][0], ap[0][1]), P(ap[0][2], ap[0][1]), P(ap[1][2], ap[1][3]), P(ap[1][0], ap[1][3]), P(ap[1][0], ap[0][3]), P(ap[0][0], ap[0][3])], { w: 0.15 });
      RP(rp, { w: 0.15 }); for (let i = 1; i < 6; i++) { const x = rp[0] + (rp[2] - rp[0]) * i / 6; s.line(P(x, rp[1]), P(x, rp[3]), 0.06); }
      const c = P((rp[0] + rp[2]) / 2, (rp[1] + rp[3]) / 2); s.text([c[0], c[1] + 0.7], 'DỐC 1:4', 1.6, { a: 'middle', bg: true });
      const c2 = P(mx(8), mz(-0.75)); s.text([c2[0], c2[1] + 0.7], 'HÈ BÊ TÔNG CAO −0.010', 1.6, { a: 'middle', bg: true });
      const c3 = P(mx(14.75), mz(7.5)); s.text([c3[0], c3[1]], 'HÈ −0.010', 1.6, { a: 'middle', rot: -90, bg: true });
    }
    // porch floor, steps, cheek walls
    RP(ER([SE, 0, 1.0, 4.95]), { w: 0.2 });
    for (let i = 0; i <= RISERS; i++) { const x = mx(SX0 + i * 0.3); s.line(P(x, mz(S0)), P(x, mz(S1)), i === RISERS ? 0.2 : 0.15); }
    for (const z of [S0 + 0.3, S1 - 0.3]) s.line(P(mx(SX0), mz(z)), P(mx(SE), mz(z)), 0.08, '0.6 0.4');
    for (const [z0, z1] of [[PORCH_SZ - 0.4, S0], [S1, PORCH_NZ + 0.4]]) RP(ER([CX0, z0, SE, z1]), { w: 0.2, fill: 'url(#hl)' });
    { const a = P(mx(SX0 + 0.1), mz(2.475)), b = P(mx(SE - 0.05), mz(2.475)); s.line(a, b, 0.15); s.poly([b, [b[0] - 1.6 * Math.sign(b[0] - a[0]), b[1] - 0.7], [b[0] - 1.6 * Math.sign(b[0] - a[0]), b[1] + 0.7]], { w: 0.1, fill: '#000' }); s.circle(a, 0.5, { w: 0.15 }); s.text([(a[0] + b[0]) / 2, a[1] - 0.8], 'LÊN', 1.6, { a: 'middle' }); }
    // walls: outline pass, then the hatched fill on top (hides the joints between touching boxes)
    for (const r of wallPieces) RP(r, { w: 0.5 });
    for (const r of wallPieces) RP(r, { w: 0, fill: o.light ? '#fff' : 'url(#hw)', stroke: 'none' });
    // ancestor-room slatted partition
    { const z0 = mz(4.975), z1 = mz(5.025);
      for (const [a, b] of [[T.x0, T.open[0]], [T.open[1], T.x1]]) { RP([mx(a), z0, mx(b), z1], { w: 0.15, fill: '#fff' }); for (let x = a + 0.1; x < b - 0.05; x += 0.1) s.line(P(mx(x), z0), P(mx(x), z1), 0.06); } }
    // columns
    for (const c of d.structure.cols) {
      if (c.porch) continue; const a = P(c.x - 0.11, c.z - 0.11), b = P(c.x + 0.11, c.z + 0.11);
      s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.2, fill: '#000' });
    }
    for (const zc of [PORCH_SZ, PORCH_NZ]) {
      RP(ER([PORCH_COL - 0.35, zc - 0.35, PORCH_COL + 0.35, zc + 0.35]), { w: 0.15, fill: '#fff' }); RP(ER([PORCH_COL - 0.24, zc - 0.24, PORCH_COL + 0.24, zc + 0.24]), { w: 0.4, fill: 'url(#hc)' });
      RP(ER([0.65, zc - 0.35, 1.0, zc + 0.35]), { w: 0.15, fill: '#fff' }); RP(ER([0.76, zc - 0.24, 1.0, zc + 0.24]), { w: 0.4, fill: 'url(#hc)' });
    }
    if (o.furniture) for (const ob of d.objects) furniture(s, P, ob);
    for (const w of wins) winPlan(s, P, w, !!o.tags);
    for (const dd of doors) doorPlan(s, P, dd, !!o.tags);
    if (o.labels) for (const r of d.rooms) {
      const [x0, z0, x1, z1] = map.rect(r.base.rect), c = P((x0 + x1) / 2, (z0 + z1) / 2), small = (x1 - x0) * k < 22;
      const name = r.room === 'Sảnh' ? 'SẢNH' : r.title.toUpperCase();
      const spot: Record<string, Pt> = { 'Phòng khách': [3.6, 2.85], 'Bếp + ăn': [8.6, 1.6], 'Phòng ngủ 1': [5.2, 7.9], 'Phòng ngủ 2': [9.4, 7.9], 'Phòng ngủ 3': [11.1, 2.85], 'Phòng thờ': [1.35, 7.9] };
      const sp = o.furniture && spot[r.room] ? P(mx(spot[r.room][0]), mz(spot[r.room][1])) : c, xx = sp[0], yy = sp[1];
      s.text([xx, yy - 0.5], name, small ? 1.8 : 2.3, { a: 'middle', b: true, bg: true });
      s.text([xx, yy + 2.4], `(${String(r.area).replace('.', ',')} m²)`, small ? 1.5 : 1.8, { a: 'middle', bg: true });
    }
  };
  /** grid axes: lines across the plan, bubbles `off` mm beyond the drawing edges (outside the dimension chains) */
  const axesPlan = (s: Svg, P: PF, off: number, offS = off) => {
    const top = P(0, PZmax)[1] - off, bot = P(0, PZmin)[1] + offS, lef = P(PXmax, 0)[0] - off, rig = P(PXmin, 0)[0] + off;
    for (const a of axX) { const x = P(a.x, 0)[0]; s.line([x, top + 3], [x, bot - 3], 0.1, '6 1 1 1'); bubble(s, [x, top], a.id); bubble(s, [x, bot], a.id); }
    for (const a of axZ) { const y = P(0, a.z)[1]; s.line([lef + 3, y], [rig - 3, y], 0.1, '6 1 1 1'); bubble(s, [lef, y], a.id); bubble(s, [rig, y], a.id); }
  };

  // ---------- shared plan frame (1:75)
  const K75 = 1000 / 75;
  const PXmin = mx(-2.4), PXmax = mx(15.5), PZmin = mz(-1.5), PZmax = mz(9.6);
  const planCX = (DA.x0 + DA.x1) / 2 - 2, planCY = (DA.y0 + DA.y1) / 2 + 5;
  const P75 = planFn(planCX, planCY, (PXmin + PXmax) / 2, (PZmin + PZmax) / 2, K75);
  const hx0 = mx(THO_X), hx1 = mx(14), hz0 = mz(0), hz1 = mz(9);
  /** The flat-roof notch for the tank on the 1:75 plans: outline, tank / solar footprints, its overall size and a pointer
   *  to the 1:30 detail sheet KC-09B (all its dimensions are there). */
  const tankDims = (s: Svg, P: PF, labels = true) => {
    const rect = (x0: number, z0: number, x1: number, z1: number, st: St) => { const a = P(x0, z0), b = P(x1, z1); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), st); };
    rect(FX, FZ, RM.X1, FZ1, { w: 0.45, dash: '2 0.8' });
    rect(mx(TANK.x0), mz(TANK.z0), mx(TANK.x1), mz(TANK.z1), { w: 0.3 }); rect(mx(SOLAR.x0), mz(SOLAR.z0), mx(SOLAR.x1), mz(SOLAR.z1), { w: 0.2, dash: '1 0.5' });
    const c = P((FX + RM.X1) / 2, (FZ + FZ1) / 2); if (!labels) return;
    s.text([c[0], c[1] - 1.2], 'Ô MÁI BẰNG ĐẶT TÉC', 1.6, { a: 'middle', b: true, bg: true });
    s.text([c[0], c[1] + 1.4], `${mm(RM.X1 - FX)} × ${mm(FZ1 - FZ)} · sàn +${E1.toFixed(3)} dày 120`, 1.3, { a: 'middle', bg: true });
    s.text([c[0], c[1] + 3.4], 'chi tiết + kích thước: KC-09B', 1.2, { a: 'middle', bg: true });
  };
  /** the outside dimension chains (3 rings each side) */
  const outerChains = (s: Svg, P: PF, rings: 1 | 2 | 3) => {
    const yS = P(0, PZmin)[1] + 6, yN = P(0, PZmax)[1] - 6, xE = P(PXmin, 0)[0] + 6, xW = P(PXmax, 0)[0] - 6;
    const ch = (vals: number[], side: 'S' | 'N' | 'E' | 'W', ring: number) => {
      const v = [...new Set(vals.map(x => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
      if (side === 'S' || side === 'N') { const z = side === 'S' ? hz0 : hz1; chain(s, v.map(x => P(x, z)), v, side === 'S' ? yS + ring * 6 : yN - ring * 6, true); }
      else { const x = side === 'E' ? hx0 : hx1; chain(s, v.map(z => P(x, z)), v, side === 'E' ? xE + ring * 6 : xW - ring * 6, false); }
    };
    const onWall = (axis: 'x' | 'z', w0: number, w1: number) => {
      const v: number[] = [];
      for (const o of wins) if ((o.alongX ? 'x' : 'z') === axis) { const r = o.rect, c = axis === 'x' ? (r[1] + r[3]) / 2 : (r[0] + r[2]) / 2; if (c > w0 && c < w1) v.push(axis === 'x' ? mx(r[0]) : mz(r[1]), axis === 'x' ? mx(r[2]) : mz(r[3])); }
      for (const o of doors) if (o.spec.axis === axis && o.spec.at > w0 && o.spec.at < w1) v.push(...o.span.map(a => axis === 'x' ? mx(a) : mz(a)));
      return v;
    };
    // walls meeting each outside wall (interior wall faces)
    const meet = (axis: 'x' | 'z', at0: number, at1: number) => WALLS.filter(w => axis === 'x' ? (w[3] - w[1] > w[2] - w[0] && (Math.abs(w[1] - at1) < 0.25 || Math.abs(w[3] - at0) < 0.25)) : (w[2] - w[0] > w[3] - w[1] && (Math.abs(w[0] - at1) < 0.25 || Math.abs(w[2] - at0) < 0.25)))
      .flatMap(w => axis === 'x' ? [mx(w[0]), mx(w[2])] : [mz(w[1]), mz(w[3])]);
    ch([hx0, mx(1.0), ...onWall('x', -0.01, 0.21), ...meet('x', 0, 0.2), mx(1.2), hx1, mx(13.8)].filter(x => x >= mx(1.0) - 1e-6 || x === hx0), 'S', 0);
    ch([hx0, mx(THO_X + 0.2), ...onWall('x', 8.79, 9.01), ...meet('x', 8.8, 9), mx(13.8), hx1], 'N', 0);
    ch([hz0, mz(0.2), ...onWall('z', THO_X - 0.01, 1.21), mz(4.95), mz(5.05), hz1, mz(8.8)], 'E', 0);
    ch([hz0, mz(0.2), ...onWall('z', 13.79, 14.01), ...meet('z', 13.8, 14), mz(8.8), hz1], 'W', 0);
    if (rings >= 2) {
      const ax = axX.map(a => a.x).filter(x => x > hx0 - 0.3), az = axZ.map(a => a.z);
      ch(ax, 'S', 1); ch(ax, 'N', 1); ch(az, 'E', 1); ch(az, 'W', 1);
    }
    if (rings >= 3) { ch([hx0, hx1], 'S', 2); ch([hx0, hx1], 'N', 2); ch([hz0, hz1], 'E', 2); ch([hz0, hz1], 'W', 2);
      // the porch + steps in front of the east wall
      const yS2 = P(0, PZmin)[1] + 6 + 18; chain(s, [P(mx(CX0), hz0), P(mx(SE), hz0), P(hx0, hz0)], [mx(CX0), mx(SE), hx0], yS2, true); }
  };
  const north = (s: Svg, c: Pt) => { s.circle(c, 5, { w: 0.25 }); s.poly([[c[0], c[1] - 6.5], [c[0] + 2, c[1] + 3], [c[0], c[1] + 1.5], [c[0] - 2, c[1] + 3]], { w: 0.15, fill: '#000' }); s.text([c[0], c[1] - 7.5], 'B', 2.6, { a: 'middle', b: true }); };
  const secMark = (s: Svg, P: PF, axis: 'x' | 'z', at: number, a0: number, a1: number, id: string, look: 1 | -1) => {
    const p = axis === 'x' ? P(a0, at) : P(at, a0), q = axis === 'x' ? P(a1, at) : P(at, a1);
    s.line(p, q, 0.25, '6 1.5 1 1.5');
    for (const e of [p, q]) {
      const dir: Pt = axis === 'x' ? [0, -look * 4] : [look * 4 * -1, 0];   // looking +z = page up, looking +x = page left
      s.line(e, [e[0] + dir[0], e[1] + dir[1]], 0.5); s.poly([[e[0] + dir[0] * 1.2, e[1] + dir[1] * 1.2], [e[0] + dir[0] * 0.6 + dir[1] * 0.25, e[1] + dir[1] * 0.6 + dir[0] * 0.25], [e[0] + dir[0] * 0.6 - dir[1] * 0.25, e[1] + dir[1] * 0.6 - dir[0] * 0.25]], { w: 0.1, fill: '#000' });
      s.text([e[0] + dir[0] * 1.6 + (axis === 'x' ? 0 : 0), e[1] + dir[1] * 1.6 + 1], id, 3.0, { a: 'middle', b: true });
    }
  };

  // ================================================================ elevation / section frame
  const elevFrame = (k: ViewK, scale: number, cx: number, baseY: number) => {
    const v = VIEW[k]; const us = faces.flatMap(f => f.pts.map(v.u));
    const u0 = Math.min(...us), u1 = Math.max(...us), kk = 1000 / scale;
    const ox = cx - (u1 - u0) * kk / 2;
    const pr = (p: P3): Pt => [ox + (v.u(p) - u0) * kk, baseY - (p[1] - GROUND) * kk];
    return { pr, u0, u1, kk, ox };
  };
  const levelsSide = (s: Svg, x: number, Y: (y: number) => number, lv: [number, string][], side: 1 | -1) => {
    let last = Infinity, shift = 0;
    for (const [y, n] of [...lv].sort((a, b) => a[0] - b[0])) { const py = Y(y); shift = Math.abs(py - last) < 4.2 ? (shift ? 0 : 1) : 0; last = py;
      const xx = x + side * shift * 14; if (shift) s.line([x, py - 1.8], [xx, py - 1.8], 0.1); level(s, [xx, py], y, side, n); }
  };

  // ================================================================ sheets
  const sheets: { code: string; title: string; scale: string; draw: (s: Svg) => void }[] = [];

  // ---- KT-01 furnished plan
  sheets.push({ code: 'KT-01', title: 'MẶT BẰNG BỐ TRÍ NỘI THẤT TẦNG 1', scale: '1:75', draw: s => {
    drawPlan(s, P75, K75, { furniture: true, labels: true, site: true, tags: false });
    axesPlan(s, P75, 26, 34);
    outerChains(s, P75, 3);
    north(s, [DA.x1 - 10, DA.y0 + 14]);
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'MẶT BẰNG BỐ TRÍ NỘI THẤT TẦNG 1');
    secMark(s, P75, 'x', mz(2.6), mx(-2.6), mx(15.3), '1', 1);
    secMark(s, P75, 'z', mx(4.3), mz(-1.3), mz(9.8), '2', 1);
    const lc = P75(mx(-1.0), mz(2.475)); level(s, [lc[0] + 4, lc[1] + 9], 0, 1);
    const ly = P75(mx(-2.2), mz(-1.0)); level(s, [ly[0], ly[1]], GROUND, 1, 'Sân');
  } });

  // ---- KT-02 setting-out plan (walls)
  sheets.push({ code: 'KT-02', title: 'MẶT BẰNG KÍCH THƯỚC - XÂY TƯỜNG', scale: '1:75', draw: s => {
    drawPlan(s, P75, K75, { tags: true, labels: false, site: false });
    axesPlan(s, P75, 26, 34);
    outerChains(s, P75, 3);
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'MẶT BẰNG KÍCH THƯỚC - XÂY TƯỜNG');
    // interior clear dimensions per room (wall face to wall face) + wall thickness notes
    for (const r of ROOM_DIMS) {
      if (r.room === 'Sảnh' || r.room === 'Lavabo') continue;
      const [x0, z0, x1, z1] = map.rect(r.rect), zc = z0 + (z1 - z0) * 0.3, xc = x0 + (x1 - x0) * 0.72;
      dim(s, P75(x0, zc), P75(x1, zc), P75(0, zc)[1], mm(x1 - x0), { ext: false, sz: 1.7 });
      dim(s, P75(xc, z0), P75(xc, z1), P75(xc, 0)[0], mm(z1 - z0), { ext: false, sz: 1.7 });
      const c = P75((x0 + x1) / 2, (z0 + z1) / 2); s.text([c[0], c[1] + 3], r.title.toUpperCase(), 1.8, { a: 'middle', b: true, bg: true });
    }
    north(s, [DA.x1 - 10, DA.y0 + 14]);
    const nx = DA.x0 + 2; let ny = DA.y1 - 30;
    s.text([nx, ny], 'GHI CHÚ:', 2.0, { b: true });
    ['Tường bao 200, tường ngăn 100 / 160 (gạch, trát 2 mặt).', 'Kích thước trong phòng tính từ mặt tường hoàn thiện.', 'D1… cửa đi, S1… cửa sổ — xem KT-13 … KT-15.', 'Cột BTCT 220×220 (đen), trục định vị theo tâm cột.'].forEach((t, i) => s.text([nx, ny + 4 + i * 3.4], '- ' + t, 1.8));
  } });

  // ---- KT-03 roof plan
  sheets.push({ code: 'KT-03', title: 'MẶT BẰNG MÁI', scale: '1:75', draw: s => {
    const P = P75;
    for (const r of wallPieces) { const a = P(r[0], r[1]), b = P(r[2], r[3]); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.1, dash: '1 0.6' }); }
    // flat roof slab + parapet + tank
    { const a = P(FX, FZ), b = P(RM.X1, FZ1); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.35, fill: 'url(#hd)' });
      s.poly([P(FX, FZ + 0.1), P(RM.X1 - 0.1, FZ + 0.1), P(RM.X1 - 0.1, FZ1 - 0.1), P(FX, FZ1 - 0.1)], { w: 0.2, close: false });
      const t0 = P(mx(TANK.x0), mz(TANK.z0)), t1 = P(mx(TANK.x1), mz(TANK.z1)); s.rect(Math.min(t0[0], t1[0]), Math.min(t0[1], t1[1]), Math.abs(t1[0] - t0[0]), Math.abs(t1[1] - t0[1]), { w: 0.25, fill: '#fff' });
      s.text([(t0[0] + t1[0]) / 2, (t0[1] + t1[1]) / 2 + 0.7], 'TÉC INOX 1500 L', 1.6, { a: 'middle' });
      { const a2 = P(mx(SOLAR.x0), mz(SOLAR.z0)), b2 = P(mx(SOLAR.x1), mz(SOLAR.z1)); s.rect(Math.min(a2[0], b2[0]), Math.min(a2[1], b2[1]), Math.abs(b2[0] - a2[0]), Math.abs(b2[1] - a2[1]), { w: 0.25, fill: '#fff' }); s.text([(a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2 + 0.6], 'NLMT', 1.5, { a: 'middle' }); }
      const dr = P(mx(ROOF_DRAIN.x), mz(ROOF_DRAIN.z)); s.circle(dr, 0.9, { w: 0.2 });
      // roof access: walkway grating along the notch's south side, steel ladder on the west gable, access door into the roof space
      { const RA = ROOF_ACCESS, w0 = P(FX, FZ + 0.1), w1 = P(RM.X1 - 0.1, mz(RA.WALK_Z1)); s.rect(Math.min(w0[0], w1[0]), Math.min(w0[1], w1[1]), Math.abs(w1[0] - w0[0]), Math.abs(w1[1] - w0[1]), { w: 0.15, dash: '0.8 0.5' });
        const lx = mx(14) + 0.78, l0 = P(lx - 0.03, mz(RA.LADDER[0])), l1 = P(lx + 0.03, mz(RA.LADDER[1])); s.rect(Math.min(l0[0], l1[0]), Math.min(l0[1], l1[1]), Math.abs(l1[0] - l0[0]), Math.abs(l1[1] - l0[1]), { w: 0.3, fill: '#000' });
        for (let z = RA.LADDER[0]; z <= RA.LADDER[1] + 1e-6; z += (RA.LADDER[1] - RA.LADDER[0]) / 3) s.line(P(lx - 0.1, mz(z)), P(lx + 0.1, mz(z)), 0.12);
        const h0 = P(mx(RA.HATCH[0]), FZ), h1 = P(mx(RA.HATCH[1]), FZ); s.line(h0, h1, 0.6);
        const wt = P((FX + RM.X1) / 2, (FZ + mz(RA.WALK_Z1)) / 2 + 0.05); s.text(wt, 'LỐI ĐI LƯỚI THÉP 600', 1.2, { a: 'middle', bg: true }); } }
    for (const pc of roofPieces) { s.poly(pc.poly.map(q => P(q[0], q[1])), { w: 0, stroke: 'none', fill: '#fff' }); }
    for (const pc of roofPieces) for (const [a, b] of pc.edges) s.line(P(...a), P(...b), 0.35);
    tankDims(s, P, false);
    // flat-roof notch labels on top of the roof, with leaders out past the west eave
    { const RA = ROOF_ACCESS, ox = RM.X1 + 0.5, tag = (x: number, z: number, zt: number, t: string) => { const a = P(x, z), b = P(ox, zt); s.line(a, b, 0.12); s.circle(a, 0.35, { w: 0.1, fill: '#000' }); s.text([b[0] - 1, b[1] + 0.5], t, 1.4, { a: 'end', bg: true }); };
      tag((FX + mx(SOLAR.tankX)) / 2, (FZ1 + mz(TANK.z1)) / 2, FZ1 + 0.9, 'MÁI BẰNG BTCT +' + E1.toFixed(3) + ', i = 1%');
      tag(mx(14) + 0.78, mz(RA.LADDER[0]), FZ - 0.9, 'THANG THÉP LÊN MÁI');
      tag(mx((RA.HATCH[0] + RA.HATCH[1]) / 2), FZ, FZ - 1.6, `CỬA THĂM MÁI ${mm(RA.HATCH[1] - RA.HATCH[0])}×${mm(RA.HATCH_TOP)}`); }
    // tile hatching hint + slope arrows on the big pieces
    for (const pc of roofPieces) {
      const A = Math.abs(area(pc.poly)); if (A < 1.2) continue;
      const cx = pc.poly.reduce((a, q) => a + q[0], 0) / pc.poly.length, cz = pc.poly.reduce((a, q) => a + q[1], 0) / pc.poly.length;
      const g = Math.hypot(pc.a, pc.b) || 1, dx = -pc.a / g, dz = -pc.b / g, L = 0.9;
      const a = P(cx - dx * L / 2, cz - dz * L / 2), b = P(cx + dx * L / 2, cz + dz * L / 2);
      s.line(a, b, 0.25); const ux = (b[0] - a[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]), uy = (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1]);
      s.poly([b, [b[0] - ux * 2 - uy * 0.8, b[1] - uy * 2 + ux * 0.8], [b[0] - ux * 2 + uy * 0.8, b[1] - uy * 2 - ux * 0.8]], { w: 0.1, fill: '#000' });
      s.text([(a[0] + b[0]) / 2 - uy * 2, (a[1] + b[1]) / 2 + ux * 2], `i=${Math.round(Math.hypot(pc.a, pc.b) * 100)}%`, 1.6, { a: 'middle', bg: true });
    }
    for (const [x, z] of RF.downpipes) { const c = P(x, z); s.circle(c, 0.9, { w: 0.25, fill: '#fff' }); s.circle(c, 0.3, { w: 0.1, fill: '#000' }); }
    axesPlan(s, P, 26, 34);
    // roof outline dimensions + overhangs
    const yS = P(0, PZmin)[1] + 6, yN = P(0, PZmax)[1] - 6, xW = P(PXmax, 0)[0] - 6, xE = P(PXmin, 0)[0] + 6;
    const sanh = RF.roofs.find(r => r.k === 'sanh')!, tho = RF.roofs.find(r => r.k === 'tho')!;
    chain(s, [RM.X0, hx0, hx1, RM.X1].map(x => P(x, hz0)), [RM.X0, hx0, hx1, RM.X1], yS, true);
    chain(s, [sanh.X0, RM.X0, RM.X1].map(x => P(x, hz0)), [sanh.X0, RM.X0, RM.X1], yS + 6, true);
    chain(s, [tho.X0, hx0, hx1, RM.X1].map(x => P(x, hz1)), [tho.X0, hx0, hx1, RM.X1], yN, true);
    chain(s, [RM.Z0, hz0, hz1, RM.Z1].map(z => P(hx1, z)), [RM.Z0, hz0, hz1, RM.Z1], xW, false);
    chain(s, [sanh.Z0, sanh.Z1, tho.Z0, tho.Z1].map(z => P(hx0, z)), [sanh.Z0, sanh.Z1, tho.Z0, tho.Z1], xE, false);
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'MẶT BẰNG MÁI');
    north(s, [DA.x1 - 10, DA.y0 + 14]);
    const nx = DA.x0 + 2, ny = DA.y1 - 30;
    s.text([nx, ny], 'GHI CHÚ:', 2.0, { b: true });
    [`Mái ngói khung thép trên sàn mái BTCT 100, độ dốc i = ${Math.round(RM.t * 100)}%.`, 'Mái đua BTCT 540 + phào 60, ngói vượt mép 80.', `Đỉnh mái chính ${'+' + ridgeY.toFixed(3)}; mép mái chính / P. thờ +${E1.toFixed(3)}; mái sảnh +${E3.toFixed(3)}.`, '○ ống thoát nước mưa (máng xối tôn / inox 400).'].forEach((t, i) => s.text([nx, ny + 4 + i * 3.4], '- ' + t, 1.8));
  } });

  // ---- KT-04 … KT-07 elevations
  const elevSheet = (k: ViewK, code: string, title: string) => sheets.push({ code, title, scale: '1:75', draw: s => {
    const baseY = DA.y1 - 52, cx = (DA.x0 + DA.x1) / 2 + 6, { pr, kk } = elevFrame(k, 75, cx, baseY);
    const Y = (y: number) => baseY - (y - GROUND) * kk;
    // ground
    const us = faces.flatMap(f => f.pts.map(p => pr(p)[0])), gx0 = Math.min(...us) - 8, gx1 = Math.max(...us) + 8;
    s.rect(gx0, Y(GROUND), gx1 - gx0, 2.2, { w: 0, stroke: 'none', fill: 'url(#hs)' }); s.line([gx0, Y(GROUND)], [gx1, Y(GROUND)], 0.6);
    paint(s, k, pr);
    // the apron + ramp along the south / west sides
    // levels on the left, a vertical chain on the right
    const xs = faces.filter(f => f.tag !== 'site').flatMap(f => f.pts.map(p => pr(p)[0])), xl = Math.min(...xs) - 12, xr = Math.max(...xs) + 8;
    const lv: [number, string][] = [[GROUND, 'Sân'], [0, 'Sàn'], [0.9, 'Bậu cửa sổ'], [2.7, 'Đỉnh cửa sổ'], [E1, 'Đỉnh tường'], [Math.round(ridgeY * 1000) / 1000, 'Đỉnh mái']];
    if (k === 'S' || k === 'E') lv.splice(4, 0, [E3, 'Mép mái sảnh']);
    levelsSide(s, xl, Y, lv, -1);
    for (const [y] of lv) s.line([xl, Y(y)], [xl + 6, Y(y)], 0.08, '1 0.6');
    chain(s, lv.map(([y]) => [xr, Y(y)] as Pt), lv.map(([y]) => y), xr + 4, false);
    // axes under the elevation
    const along = k === 'S' || k === 'N' ? axX.map(a => ({ u: pr([a.x, 0, 0])[0], v: a.x, id: a.id })) : axZ.map(a => ({ u: pr([0, 0, a.z])[0], v: a.z, id: a.id }));
    const yb = Y(GROUND) + 6;
    for (const a of along) { s.line([a.u, Y(GROUND) + 2.5], [a.u, yb + 12], 0.1, '6 1 1 1'); bubble(s, [a.u, yb + 15], a.id); }
    chain(s, along.map(a => [a.u, Y(GROUND)] as Pt), along.map(a => a.v), yb + 3, true);
    const ends = k === 'S' || k === 'N' ? [hx0, hx1].map(x => ({ u: pr([x, 0, 0])[0], v: x })) : [hz0, hz1].map(z => ({ u: pr([0, 0, z])[0], v: z }));
    chain(s, ends.map(a => [a.u, Y(GROUND)] as Pt), ends.map(a => a.v), yb + 8, true);
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], title);
    // finishes notes
    const nx = DA.x0 + 2, ny = DA.y0 + 20;
    s.text([nx, ny], 'VẬT LIỆU HOÀN THIỆN:', 2.0, { b: true });
    ['1. Tường sơn nước ngoài trời.', '2. Băng phào trên mái, phào chỉ cửa: vữa đắp, sơn trắng.', '3. Mái ngói, mép mái phào đắp.', '4. Cửa sổ khung nhôm màu ghi đậm, kính xanh ghi.', '5. Chân tường từ sân đến cốt ±0.000.'].forEach((t, i) => s.text([nx, ny + 3.6 + i * 3.2], t, 1.7));
  } });
  elevSheet('S', 'KT-04', 'MẶT ĐỨNG CHÍNH (HƯỚNG NAM)');
  elevSheet('E', 'KT-05', 'MẶT ĐỨNG SẢNH (HƯỚNG ĐÔNG)');
  elevSheet('N', 'KT-06', 'MẶT ĐỨNG SAU (HƯỚNG BẮC)');
  elevSheet('W', 'KT-07', 'MẶT ĐỨNG BÊN (HƯỚNG TÂY)');

  // ---- KT-08 / KT-09 sections
  const sectionSheet = (code: string, title: string, axis: 'x' | 'z', at: number, scale: number) => sheets.push({ code, title, scale: '1:' + scale, draw: s => {
    // axis 'x': the cut runs along x at z = at, looking north (+z, view 'S' projection); 'z': along z at x = at, looking west (view 'E')
    const k: ViewK = axis === 'x' ? 'S' : 'E';
    const baseY = DA.y1 - 42, cx = (DA.x0 + DA.x1) / 2 + 4, { pr, kk } = elevFrame(k, scale, cx, baseY);
    const Y = (y: number) => baseY - (y - GROUND) * kk;
    const U = (a: number) => axis === 'x' ? pr([a, 0, at])[0] : pr([at, 0, a])[0];
    const cutDep = axis === 'x' ? at : at;
    const R = (a0: number, a1: number, y0: number, y1: number, st: St) => { const x0 = Math.min(U(a0), U(a1)), x1 = Math.max(U(a0), U(a1)); s.rect(x0, Y(y1), x1 - x0, Y(y0) - Y(y1), st); };
    // what lies beyond the cut
    clipped(s, DA.x0, DA.y0 + 10, DA.x1 - DA.x0, Y(GROUND - 1.2) - DA.y0 - 10, () => paint(s, k, pr, (f, dep) => f.tag !== 'roof' && f.tag !== 'site' && dep > cutDep + 0.005));
    // roof silhouette beyond (thin) and the cut roof surface (thick)
    const hf = faces.filter(f => f.tag !== 'site');
    const a0 = axis === 'x' ? Math.min(...hf.flatMap(f => f.pts.map(p => p[0]))) : Math.min(...hf.flatMap(f => f.pts.map(p => p[2])));
    const a1 = axis === 'x' ? Math.max(...hf.flatMap(f => f.pts.map(p => p[0]))) : Math.max(...hf.flatMap(f => f.pts.map(p => p[2])));
    const far = axis === 'x' ? RM.Z1 + 0.01 : RM.X1 + 0.01;
    const sil: Pt[][] = [], cut: Pt[][] = []; let cs: Pt[] = [], ss: Pt[] = [];
    for (let a = a0; a <= a1 + 1e-9; a += 0.02) {
      const h = axis === 'x' ? roofTop(a, at) : roofTop(at, a);
      if (h > -Infinity) cs.push([U(a), Y(h)]); else if (cs.length) { cut.push(cs); cs = []; }
      let m = -Infinity; for (let b = at; b <= far; b += 0.06) m = Math.max(m, axis === 'x' ? roofTop(a, b) : roofTop(b, a));
      if (m > -Infinity) ss.push([U(a), Y(m)]); else if (ss.length) { sil.push(ss); ss = []; }
    }
    if (cs.length) cut.push(cs); if (ss.length) sil.push(ss);
    for (const p of sil) s.poly(p, { w: 0.2, close: false });
    for (const p of cut) { s.poly(p, { w: 0.6, close: false }); s.poly(p.map(q => [q[0], q[1] + 0.06 * kk] as Pt), { w: 0.15, close: false }); }
    // ground + yard
    const gx0 = U(a0) - 6, gx1 = U(a1) + 6; s.line([Math.min(gx0, gx1), Y(GROUND)], [Math.max(gx0, gx1), Y(GROUND)], 0.5);
    // cut walls
    const line = (r: R4) => axis === 'x' ? (r[1] < at && r[3] > at) : (r[0] < at && r[2] > at);
    for (const w of WALLS) {
      const r = ER(w); if (!line(r)) continue;
      const along = axis === 'x' ? [r[0], r[2]] : [r[1], r[3]], top = wallTop(w);
      const o = doors.find(dd => ovl(doorRect(dd), w) && (axis === 'x' ? mx(dd.spec.axis === 'z' ? dd.spec.at : 0) : 0) >= 0 && (dd.spec.axis === 'x' ? (axis === 'z' && mx(dd.span[0]) < at && mx(dd.span[1]) > at) : (axis === 'x' && mz(dd.span[0]) < at && mz(dd.span[1]) > at)));
      const wo = wins.find(ww => ovl(ww.rect.slice(0, 4) as R4, w) && (ww.alongX ? (axis === 'z' && mx(ww.rect[0]) < at && mx(ww.rect[2]) > at) : (axis === 'x' && mz(ww.rect[1]) < at && mz(ww.rect[3]) > at)));
      const spineGap = isSpine(w) && axis === 'z' && at > mx(T.x0) && at < mx(T.x1);
      const parts: [number, number][] = o ? [[doorTop(o), top]] : wo ? [[0, wo.rect[4]], [wo.rect[5], top]] : spineGap ? [[T.top, top]] : [[0, top]];
      for (const [y0, y1] of parts) R(along[0], along[1], y0, y1, { w: 0.45, fill: 'url(#hw)' });
      if (top >= E1 - 1e-6) R(along[0], along[1], E1 - 0.3, E1, { w: 0.3, fill: 'url(#hc)' });
      R((along[0] + along[1]) / 2 - 0.11, (along[0] + along[1]) / 2 + 0.11, -0.7, -0.3, { w: 0.3, fill: 'url(#hc)' });
      R(along[0], along[1], -0.3, 0, { w: 0.3, fill: 'url(#hw)' });
      if (wo) { R(along[0] + (along[1] - along[0]) * 0.4, along[0] + (along[1] - along[0]) * 0.6, wo.rect[4], wo.rect[5], { w: 0.15, fill: '#fff' }); R(along[0], along[1], wo.rect[4] - 0.05, wo.rect[4], { w: 0.15, fill: '#fff' }); }
      if (spineGap) { const o0 = mx(T.open[0]), o1 = mx(T.open[1]); if (!(at > o0 && at < o1)) R(along[0], along[1], 0, T.top, { w: 0.2, fill: 'url(#hl)' }); else R(along[0], along[1], T.openH, T.top, { w: 0.2, fill: 'url(#hl)' }); }
    }
    // floor slab, ceilings, roof slabs
    const rooms = d.rooms.map(r => ({ r, rect: map.rect(r.base.rect) })).filter(o => line(o.rect));
    for (const { r, rect } of rooms) {
      const b0 = axis === 'x' ? rect[0] : rect[1], b1 = axis === 'x' ? rect[2] : rect[3];
      R(b0, b1, -0.12, 0, { w: 0.3, fill: 'url(#hc)' });
      if (r.room === 'WC1' || r.room === 'WC2') R(b0, b1, WC_CEIL, WC_CEIL + 0.1, { w: 0.3, fill: 'url(#hc)' });
      else if (r.room === 'Phòng khách') { R(b0, b0 + 0.55, CEIL, CEIL + 0.02, { w: 0.3, fill: '#000' }); R(b1 - 0.55, b1, CEIL, CEIL + 0.02, { w: 0.3, fill: '#000' }); R(b0 + 0.55, b1 - 0.55, CEIL + 0.15, CEIL + 0.17, { w: 0.3, fill: '#000' }); for (const a of [b0 + 0.55, b1 - 0.55]) s.line([U(a), Y(CEIL)], [U(a), Y(CEIL + 0.17)], 0.3); }
      else if (r.room !== 'Sảnh') R(b0, b1, CEIL, CEIL + 0.02, { w: 0.3, fill: '#000' });
      const c = (U(b0) + U(b1)) / 2; s.text([c, Y(1.1)], (r.room === 'Sảnh' ? 'SẢNH' : r.title.toUpperCase()), 2.2, { a: 'middle', b: true, bg: true });
    }
    for (const q of RF.slabs) { const r: R4 = [Math.min(q.x0, q.x1), Math.min(q.z0, q.z1), Math.max(q.x0, q.x1), Math.max(q.z0, q.z1)]; if (!line(r)) continue; R(axis === 'x' ? r[0] : r[1], axis === 'x' ? r[2] : r[3], q.y - 0.1, q.y, { w: 0.35, fill: 'url(#hc)' }); }
    if (axis === 'x' ? at > FZ && at < FZ1 : at > FX) { const b0 = axis === 'x' ? FX : FZ, b1 = axis === 'x' ? RM.X1 : FZ1; R(b0, b1, E1 - 0.12, E1, { w: 0.35, fill: 'url(#hc)' }); R(b1 - 0.1, b1, E1, E1 + 0.3, { w: 0.35, fill: 'url(#hw)' }); if (axis === 'z') R(b0, b0 + 0.1, E1, E1 + 0.3, { w: 0.35, fill: 'url(#hw)' }); }
    // porch: steps profile, porch slab, front beam cut
    if (axis === 'x' && at > mz(S0) && at < mz(S1)) {
      const st: Pt[] = [[U(mx(SX0)), Y(GROUND)]];
      for (let i = 0; i < RISERS; i++) { const x = mx(SX0 + i * 0.3); st.push([U(x), Y(GROUND + (i + 1) * RISE)], [U(mx(SX0 + (i + 1) * 0.3)), Y(GROUND + (i + 1) * RISE)]); }
      st.push([U(mx(1.0)), Y(0)], [U(mx(1.0)), Y(-0.12)], [U(mx(SE)), Y(-0.12)], [U(mx(SX0 + 0.3)), Y(GROUND - 0.1)], [U(mx(SX0)), Y(GROUND - 0.1)]);
      s.poly(st, { w: 0.45, fill: 'url(#hw)' });
      R(mx(PORCH_COL - 0.32), mx(PORCH_COL + 0.32), PC, E3 - 0.1, { w: 0.4, fill: 'url(#hc)' });
    }
    // levels + chains
    const xl = Math.min(U(a0), U(a1)) - 12, xr = Math.max(U(a0), U(a1)) + 6;
    const lv: [number, string][] = [[GROUND, 'Sân'], [0, 'Sàn'], [CEIL, 'Trần'], [E1 - 0.3, 'Đáy dầm'], [E1, 'Đỉnh tường'], [Math.round(ridgeY * 1000) / 1000, 'Đỉnh mái']];
    if (rooms.some(o => o.r.room.startsWith('WC'))) lv.splice(2, 0, [WC_CEIL, 'Trần WC']);
    if (axis === 'x') lv.splice(lv.length - 2, 0, [E3, 'Mái sảnh']);
    levelsSide(s, xl, Y, lv, -1);
    chain(s, lv.map(([y]) => [xr, Y(y)] as Pt), lv.map(([y]) => y), xr + 4, false);
    const along = axis === 'x' ? axX.map(a => ({ u: U(a.x), v: a.x, id: a.id })) : axZ.map(a => ({ u: U(a.z), v: a.z, id: a.id }));
    const yb = Y(GROUND) + 8;
    for (const a of along) { s.line([a.u, Y(-0.75)], [a.u, yb + 12], 0.1, '6 1 1 1'); bubble(s, [a.u, yb + 15], a.id); }
    chain(s, along.map(a => [a.u, yb] as Pt), along.map(a => a.v), yb + 3, true);
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], title);
    const nx = DA.x0 + 2, ny = DA.y0 + 20;
    s.text([nx, ny], 'CẤU TẠO:', 2.0, { b: true });
    ['- Mái ngói, khung thép (cầu phong, li tô), i = ' + Math.round(RM.t * 100) + '%.', '- Sàn mái BTCT 100, mái đua 540 + phào 60.', '- Dầm bo đỉnh tường 220×300.', '- Trần thạch cao khung chìm +' + CEIL.toFixed(3) + '.', '- Sàn: gạch lát, vữa lót, BT nền 120.', '- Giằng móng 220×400 (−0.700 ÷ −0.300).', '- Móng: xem hồ sơ kết cấu.'].forEach((t, i) => s.text([nx, ny + 3.6 + i * 3.2], t, 1.7));
  } });
  sectionSheet('KT-08', 'MẶT CẮT 1-1', 'x', mz(2.6), 75);
  sectionSheet('KT-09', 'MẶT CẮT 2-2', 'z', mx(4.3), 75);

  // ---- KT-10 floor tiles
  sheets.push({ code: 'KT-10', title: 'MẶT BẰNG LÁT SÀN', scale: '1:75', draw: s => {
    const P = P75;
    const wet = (r: string) => r === 'WC1' || r === 'WC2' || r === 'Lavabo';
    for (const r of ROOM_DIMS) {
      const [x0, z0, x1, z1] = map.rect(r.rect), ts = wet(r.room) ? 0.4 : 0.8;
      const a = P(x0, z0), b = P(x1, z1);
      clipped(s, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), () => {
        if (wet(r.room)) s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0, stroke: 'none', fill: 'url(#hd)' });
        for (let x = x0; x <= x1 + 1e-6; x += ts) s.line(P(x, z0), P(x, z1), 0.08);
        for (let z = z0; z <= z1 + 1e-6; z += ts) s.line(P(x0, z), P(x1, z), 0.08);
      });
      const c = P((x0 + x1) / 2, (z0 + z1) / 2);
      s.rect(c[0] - 8, c[1] - 3.2, 16, 6.4, { w: 0.15, fill: '#fff' });
      s.text([c[0], c[1] - 0.5], (r.room === 'Sảnh' ? 'SẢNH' : r.title.toUpperCase()), 1.7, { a: 'middle', b: true });
      s.text([c[0], c[1] + 2.2], wet(r.room) ? 'G2 400×400' : 'G1 800×800', 1.5, { a: 'middle' });
    }
    drawPlan(s, P, K75, { light: false, tags: false });
    axesPlan(s, P, 26, 34);
    outerChains(s, P, 2);
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'MẶT BẰNG LÁT SÀN');
    // legend / quantities
    const dry = ROOM_DIMS.filter(r => !wet(r.room)), wetR = ROOM_DIMS.filter(r => wet(r.room));
    const ar = (rs: typeof ROOM_DIMS) => rs.reduce((a, r) => { const [x0, z0, x1, z1] = map.rect(r.rect); return a + (x1 - x0) * (z1 - z0); }, 0);
    const A1 = ar(dry), A2 = ar(wetR);
    const tx = DA.x0 + 2, ty = DA.y1 - 34;
    table(s, tx, ty, [{ t: 'KÝ HIỆU', w: 16, a: 'middle' }, { t: 'VẬT LIỆU', w: 70 }, { t: 'DIỆN TÍCH', w: 20, a: 'end' }, { t: 'SỐ VIÊN (+3%)', w: 24, a: 'end' }], [
      ['G1', 'Gạch 800×800 vân đá trắng (các phòng khô, sảnh)', `${A1.toFixed(2)} m²`, String(Math.ceil(A1 / 0.64 * 1.03))],
      ['G2', 'Gạch 400×400 xám chống trơn (WC1, WC2, khu giặt)', `${A2.toFixed(2)} m²`, String(Math.ceil(A2 / 0.16 * 1.03))],
      ['', 'Bậc tam cấp: đá marble vàng nâu, 2 đầu đá đen 300', '', ''],
      ['', 'Ốp tường WC: gạch 800×400 xám đến +2.400', '', '']], 5, 1.7);
  } });

  // ---- KT-11 ceilings + lights
  sheets.push({ code: 'KT-11', title: 'MẶT BẰNG TRẦN - BỐ TRÍ ĐÈN', scale: '1:75', draw: s => {
    const P = P75, px = K75;
    drawPlan(s, P, K75, { light: true });
    for (const r of ROOM_DIMS) {
      if (r.room === 'Sảnh') continue;
      const [x0, z0, x1, z1] = map.rect(r.rect), c = P((x0 + x1) / 2, (z0 + z1) / 2), wc = r.room === 'WC1' || r.room === 'WC2';
      if (wc) { const a = P(x0, z0), b = P(x1, z1); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0, stroke: 'none', fill: 'url(#hl)' }); }
      if (r.room === 'Phòng khách') { const a = P(x0 + 0.55, z0 + 0.55), b = P(x1 - 0.55, z1 - 0.55); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.3 }); s.rect(Math.min(a[0], b[0]) + 0.6, Math.min(a[1], b[1]) + 0.6, Math.abs(b[0] - a[0]) - 1.2, Math.abs(b[1] - a[1]) - 1.2, { w: 0.12, dash: '1 0.6' });
        s.text([c[0], c[1] - 9], 'TRẦN GIẬT CẤP +3.350', 1.6, { a: 'middle', bg: true }); s.text([c[0], c[1] - 6.6], 'LED hắt khe trần', 1.4, { a: 'middle', bg: true }); }
      s.text([c[0], c[1] + 6], wc ? `SÀN BTCT +${WC_CEIL.toFixed(3)}` : `TRẦN TC +${CEIL.toFixed(3)}`, 1.5, { a: 'middle', bg: true });
    }
    const counts: Record<string, number> = {};
    for (const f of d.fixtures) {
      const c = P(f.x, f.z); counts[f.kind] = (counts[f.kind] ?? 0) + 1;
      if (f.kind === 'down' || f.kind === 'eave') { s.circle(c, 0.075 * px, { w: 0.15, fill: '#fff' }); s.line([c[0] - 0.6, c[1]], [c[0] + 0.6, c[1]], 0.08); s.line([c[0], c[1] - 0.6], [c[0], c[1] + 0.6], 0.08); }
      else if (f.kind === 'spot') s.circle(c, 0.06 * px, { w: 0.12, fill: '#000' });
      else if (f.kind === 'ceiling' || f.kind === 'porch') { s.circle(c, 0.25 * px, { w: 0.2, fill: '#fff' }); s.circle(c, 0.12 * px, { w: 0.12 }); }
      else if (f.kind === 'pendant') { s.circle(c, 0.15 * px, { w: 0.18, fill: '#fff' }); s.circle(c, 0.3, { w: 0, fill: '#000' }); }
      else if (f.kind === 'fan') { s.circle(c, 0.12 * px, { w: 0.2, fill: '#fff' }); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; s.line([c[0] + Math.cos(a) * 1.6, c[1] + Math.sin(a) * 1.6], [c[0] + Math.cos(a) * 0.6 * px, c[1] + Math.sin(a) * 0.6 * px], 0.3); } }
      else if (f.kind === 'sconce') { s.rect(c[0] - 0.8, c[1] - 0.8, 1.6, 1.6, { w: 0.15, fill: '#fff' }); s.line([c[0] - 0.8, c[1] - 0.8], [c[0] + 0.8, c[1] + 0.8], 0.08); }
    }
    axesPlan(s, P, 26, 34);
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'MẶT BẰNG TRẦN - BỐ TRÍ ĐÈN');
    const tx = DA.x0 + 2; let ty = DA.y1 - 40;
    const names: [string, string][] = [['down', 'Đèn âm trần Φ75 / Φ90 (khách, bếp, hành lang)'], ['spot', 'Đèn spotlight Φ90'], ['ceiling', 'Đèn ốp trần'], ['pendant', 'Đèn thả'], ['fan', 'Quạt trần'], ['porch', 'Đèn ốp trần sảnh Φ500'], ['sconce', 'Đèn tường (lồng đèn)'], ['eave', 'Đèn âm mái đua']];
    s.text([tx, ty], 'THỐNG KÊ ĐÈN, QUẠT:', 2.0, { b: true }); ty += 2;
    table(s, tx, ty, [{ t: 'LOẠI', w: 52 }, { t: 'SL', w: 12, a: 'end' }], names.filter(([k2]) => counts[k2]).map(([k2, n]) => [n, String(counts[k2])]), 4.2, 1.7);
  } });

  // ---- KT-12 ceiling details
  sheets.push({ code: 'KT-12', title: 'CHI TIẾT CẤU TẠO TRẦN', scale: '1:10', draw: s => {
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], 'CHI TIẾT CẤU TẠO TRẦN');
    const k = 1000 / 10;   // 1:10 → 100 mm on the sheet per metre
    const det = (ox: number, oy: number, tray: boolean, title: string) => {
      // a strip of wall at the left, the tie beam, the slab and the hangers; heights relative to ±0
      const X = (m: number) => ox + m * k, Y = (y: number) => oy - (y - 3.0) * k;
      s.rect(X(-0.2), Y(4.0), 0.2 * k, (4.0 - 3.0) * k, { w: 0.45, fill: 'url(#hw)' });
      s.rect(X(-0.2), Y(E1), 0.22 * k, 0.3 * k, { w: 0.35, fill: 'url(#hc)' });
      s.rect(X(0), Y(E1), 1.25 * k, 0.1 * k, { w: 0.35, fill: 'url(#hc)' });
      const yb = CEIL, yc = tray ? CEIL + 0.15 : CEIL;
      if (tray) { s.rect(X(0), Y(yb + 0.0125), 0.55 * k, 0.0125 * k, { w: 0.3, fill: '#000' }); s.rect(X(0.55), Y(yb + 0.15), 0.0125 * k, 0.15 * k, { w: 0.3, fill: '#000' }); s.rect(X(0.55), Y(yc + 0.0125), 0.7 * k, 0.0125 * k, { w: 0.3, fill: '#000' });
        s.rect(X(0.5), Y(yb + 0.13), 0.04 * k, 0.03 * k, { w: 0.15, fill: '#fff' }); s.text([X(0.38), Y(yb + 0.19)], 'LED hắt', 1.7, { a: 'middle' }); }
      else s.rect(X(0), Y(yb + 0.0125), 1.25 * k, 0.0125 * k, { w: 0.3, fill: '#000' });
      for (const m of [0.25, 0.85]) { const yy = tray && m < 0.55 ? yb : yc; s.line([X(m), Y(E1 - 0.1)], [X(m), Y(yy + 0.04)], 0.25); s.rect(X(m) - 1.2, Y(yy + 0.04), 2.4, 0.03 * k, { w: 0.15 }); }
      dim(s, [X(1.25), Y(E1 - 0.1)], [X(1.25), Y(yc)], X(1.25) + 5, mm(E1 - 0.1 - yc));
      if (tray) { dim(s, [X(0.6), Y(yb)], [X(0.6), Y(yc)], X(0.6) + 5, '150'); dim(s, [X(0), Y(yb)], [X(0.55), Y(yb)], Y(yb) + 7, '550'); }
      level(s, [X(1.4), Y(yb)], yb, 1); if (tray) level(s, [X(1.4), Y(yc)], yc, 1); level(s, [X(1.4), Y(E1)], E1, 1); level(s, [X(1.4), Y(E1 - 0.1)], E1 - 0.1, 1, 'Đáy sàn');
      s.text([X(0.6), Y(E1) - 3], 'Sàn mái BTCT 100', 1.8, { a: 'middle' });
      s.text([X(0.7), Y(yb) + 12], 'Tấm thạch cao 9 mm, khung xương chìm, ty treo Φ6 @ 800–1200', 1.7, { a: 'middle' });
      s.text([X(0.55), Y(yb) + 20], title, 2.6, { a: 'middle', b: true });
    };
    det(DA.x0 + 34, DA.y0 + 150, true, 'CẤU TẠO TRẦN GIẬT CẤP (P. KHÁCH)');
    det(DA.x0 + 192, DA.y0 + 150, false, 'CẤU TẠO TRẦN PHẲNG (CÁC PHÒNG)');
    s.text([DA.x0 + 34, DA.y0 + 215], 'Trần WC1, WC2: sàn BTCT 100 tại +2.400 (làm gác để đồ phía trên), ốp gạch tường WC đến đáy sàn.', 1.9);
  } });

  // ---- KT-13 door / window plan + schedule
  sheets.push({ code: 'KT-13', title: 'MẶT BẰNG CỬA - THỐNG KÊ CỬA', scale: '1:100', draw: s => {
    const k = 10, P = planFn(DA.x0 + 100, DA.y0 + 110, (PXmin + PXmax) / 2, (PZmin + PZmax) / 2, k);
    drawPlan(s, P, k, { tags: true, labels: true });
    heading(s, [DA.x0 + 100, DA.y0 + 6], 'MẶT BẰNG CỬA');
    const rows: string[][] = [
      ...doors.map(o => [o.code, o.spec.label.replace(/\s*\(.*\)$/, ''), o.spec.room, `${mm(o.spec.kind === 'main' ? o.span[1] - o.span[0] : o.w)}×${mm(doorTop(o))}`, '—', o.spec.kind === 'main' ? 'Gỗ, 2 cánh + ô kính' : o.spec.kind === 'wc' ? 'Nhôm/nhựa 1 cánh' : 'Gỗ 1 cánh']),
      ...wins.map(o => [o.code, o.spec.label.replace(/\s*\(.*\)$/, ''), o.spec.room, `${mm(o.w)}×${mm(o.h)}`, mm(o.sill), o.spec.style === 'awning' ? 'Nhôm kính, hất' : o.spec.style === 'quad' ? 'Nhôm kính, 4 cánh' : o.spec.style === 'triple' ? 'Nhôm kính, 3 cánh' : 'Nhôm kính, 2 cánh'])];
    table(s, DA.x0 + 200, DA.y0 + 20, [{ t: 'KH', w: 9, a: 'middle' }, { t: 'TÊN', w: 38 }, { t: 'PHÒNG', w: 22 }, { t: 'R×C (ô chờ)', w: 22, a: 'middle' }, { t: 'BẬU', w: 10, a: 'middle' }, { t: 'LOẠI', w: 28 }], rows, 5, 1.6);
    s.text([DA.x0 + 200, DA.y0 + 20 + (rows.length + 1) * 5 + 6], 'Ghi chú: kích thước là ô chờ thông thủy (khuôn cửa đặt trong ô chờ). D1 gồm 2 cánh + 2 ô kính bên + ô sáng.', 1.6);
  } });

  // ---- KT-14 door details, KT-15 window details
  type Typ<O> = { key: string; list: O[] };
  const group = <O,>(list: O[], key: (o: O) => string): Typ<O>[] => { const m = new Map<string, O[]>(); for (const o of list) { const k = key(o); m.set(k, [...(m.get(k) ?? []), o]); } return [...m].map(([k, l]) => ({ key: k, list: l })); };
  const doorTypes = group(doors, o => `${o.spec.kind}-${mm(o.w)}-${mm(o.h)}`), winTypes = group(wins, o => `${o.spec.style}-${mm(o.w)}-${mm(o.h)}-${mm(o.sill)}`);
  const detailCell = (s: Svg, x: number, y: number, w: number, h: number, title: string, info: string[][], draw: (ox: number, oy: number, k: number) => void) => {
    s.rect(x, y, w, h, { w: 0.2 }); s.text([x + w / 2, y + 5], title, 2.6, { a: 'middle', b: true }); s.line([x + w / 2 - title.length * 0.75, y + 6], [x + w / 2 + title.length * 0.75, y + 6], 0.25);
    draw(x, y, 1000 / 30);
    table(s, x + 2, y + h - 2 - info.length * 4 - 4, [{ t: 'THÔNG SỐ', w: 22 }, { t: '', w: w - 26 }], info, 4, 1.5);
  };
  sheets.push({ code: 'KT-14', title: 'CHI TIẾT CỬA ĐI', scale: '1:30', draw: s => {
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'CHI TIẾT CỬA ĐI');
    const wOf = (tp: Typ<DoorX>) => tp.list[0].spec.kind === 'main' ? 2.6 : 1, tot = doorTypes.reduce((a, tp) => a + wOf(tp), 0), unit = (DA.x1 - DA.x0) / tot;
    let cx0 = DA.x0;
    doorTypes.forEach(tp => {
      const o = tp.list[0], W = o.spec.kind === 'main' ? o.span[1] - o.span[0] : o.w, Hh = doorTop(o);
      const x = cx0, yTop = DA.y0 + 12, ch = DA.y1 - yTop;
      const big = o.spec.kind === 'main', cell = unit * wOf(tp); cx0 += cell;
      detailCell(s, x, yTop, cell, ch, `CỬA ${tp.list.map(t => t.code).join(', ')}`, [
        ['Số lượng', `${tp.list.length} bộ`], ['Ô chờ (R×C)', `${mm(W)} × ${mm(Hh)}`], ['Cánh', big ? `2 cánh ${mm(o.w / 2)} × ${mm(o.h)}` : `1 cánh ${mm(o.w)} × ${mm(o.h)}`],
        ['Vật liệu', big ? 'Gỗ óc chó, kính an toàn 8.38' : o.spec.kind === 'wc' ? 'Nhôm / nhựa' : 'Gỗ, khuôn 50'], ['Vị trí', [...new Set(tp.list.map(t => t.spec.room.replace('Phòng ngủ ', 'PN').replace('Bếp + ăn', 'Bếp')))].join(', ')]],
        (ox, oy, k0) => {
          const k = Math.min(k0, (cell - 24) / W), ex = ox + cell / 2 - W * k / 2, ey = oy + 30 + Hh * k;
          const V: VFn = (a, yy) => [ex + a * k, ey - yy * k];
          doorElev(s, V, 0, W, o, false, false);
          s.line([ex - 4, ey], [ex + W * k + 4, ey], 0.4);
          dim(s, V(0, Hh), V(W, Hh), ey - Hh * k - 4, mm(W));
          if (big) chain(s, [V(0, Hh), V(MAIN_SIDE, Hh), V(W - MAIN_SIDE, Hh), V(W, Hh)], [0, MAIN_SIDE, W - MAIN_SIDE, W], ey - Hh * k - 9, true);
          const vs = big ? [0, o.h, Hh] : [0, Hh]; chain(s, vs.map(y => V(W, y)), vs, ex + W * k + 5, false);
          // plan section 1-1 under the elevation
          const py = ey + 16, wt = 0.2 * k;
          s.rect(ex - 0.25 * k, py - wt / 2, 0.25 * k, wt, { w: 0.35, fill: 'url(#hw)' }); s.rect(ex + W * k, py - wt / 2, 0.25 * k, wt, { w: 0.35, fill: 'url(#hw)' });
          const lw = big ? (W - 2 * MAIN_SIDE) / 2 : o.w, hs = big ? [MAIN_SIDE, W - MAIN_SIDE] : [0];
          for (const [j, h0] of hs.entries()) { const dir = big ? (j === 0 ? 1 : -1) : 1, hx = ex + h0 * k, tx = hx + dir * 0; s.line([tx, py], [tx, py + lw * k], 0.3); const pts: Pt[] = []; for (let t = 0; t <= 16; t++) { const a = t / 16 * Math.PI / 2; pts.push([hx + dir * Math.sin(a) * lw * k, py + Math.cos(a) * lw * k]); } s.poly(pts, { w: 0.1, close: false }); }
          if (big) for (const a of [[0, MAIN_SIDE], [W - MAIN_SIDE, W]]) s.rect(ex + a[0] * k, py - 0.6, (a[1] - a[0]) * k, 1.2, { w: 0.15 });
          s.text([ex + W * k / 2, py + lw * k + 5], 'MẶT CẮT 1-1', 1.8, { a: 'middle', b: true });
          s.text([ex + W * k / 2, oy + 11], 'MẶT ĐỨNG', 1.8, { a: 'middle', b: true });
        });
    });
  } });
  sheets.push({ code: 'KT-15', title: 'CHI TIẾT CỬA SỔ', scale: '1:30', draw: s => {
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'CHI TIẾT CỬA SỔ');
    const cols = 3, rows = Math.ceil(winTypes.length / cols), cw = (DA.x1 - DA.x0) / cols, ch = (DA.y1 - DA.y0 - 12) / rows;
    winTypes.forEach((tp, i) => {
      const o = tp.list[0], x = DA.x0 + (i % cols) * cw, y = DA.y0 + 12 + Math.floor(i / cols) * ch;
      detailCell(s, x, y, cw, ch, `CỬA SỔ ${tp.list.map(t => t.code).join(', ')}`, [
        ['Số lượng', `${tp.list.length} bộ`], ['Ô chờ (R×C)', `${mm(o.w)} × ${mm(o.h)}, bậu +${mm(o.sill)}`], ['Kiểu', o.spec.style === 'awning' ? '1 cánh hất ra ngoài' : o.spec.style === 'quad' ? '4 cánh mở quay ra ngoài' : o.spec.style === 'triple' ? '2 cánh quay + giữa hất' : '2 cánh mở quay ra ngoài'], ['Vật liệu', 'Khung nhôm màu ghi đậm, kính xanh ghi'], ['Vị trí', tp.list.map(t => t.spec.room).join(', ').slice(0, 44)]],
        (ox, oy, k0) => {
          const k = Math.min(k0, (cw - 30) / o.w, (ch - 50) / (o.h + 0.3)), ex = ox + cw / 2 - o.w * k / 2 - 4, ey = oy + 14 + o.h * k;
          const V: VFn = (a, yy) => [ex + a * k, ey - (yy - o.sill) * k];
          winElev(s, V, 0, o.w, o.sill, o.sill + o.h, o.spec.style, false, false);
          dim(s, V(0, o.sill + o.h), V(o.w, o.sill + o.h), ey - o.h * k - 4, mm(o.w));
          const h = o.h, tH = h >= 1.6 ? 0.45 : h >= 1.1 ? 0.28 + 0.1 : 0, vs = tH ? [o.sill, o.sill + h - tH, o.sill + h] : [o.sill, o.sill + h];
          chain(s, vs.map(yy => V(o.w, yy)), vs, ex + o.w * k + 5, false);
          s.text([ex + o.w * k / 2, ey + 4], `Bậu cửa cách sàn ${mm(o.sill)}`, 1.6, { a: 'middle', i: true });
        });
    });
  } });

  // ---- KT-16 WC details
  sheets.push({ code: 'KT-16', title: 'CHI TIẾT WC1, WC2, KHU GIẶT', scale: '1:30', draw: s => {
    const k = 1000 / 30, x0 = mx(10.72), x1 = mx(14), z0 = mz(5.05), z1 = mz(9);
    const P = planFn(DA.x0 + 70, DA.y0 + 125, (x0 + x1) / 2, (z0 + z1) / 2, k);
    heading(s, [DA.x0 + 70, DA.y0 + 6], 'MẶT BẰNG WC1, WC2, KHU GIẶT');
    const a = P(x0 - 0.15, z0 - 0.35), b = P(x1 + 0.15, z1 + 0.15);
    clipped(s, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), () => {
      for (const r of ROOM_DIMS.filter(r => r.room === 'WC1' || r.room === 'WC2' || r.room === 'Lavabo')) { const [rx0, rz0, rx1, rz1] = map.rect(r.rect); for (let x = rx0; x <= rx1 + 1e-6; x += 0.4) s.line(P(x, rz0), P(x, rz1), 0.06); for (let z = rz0; z <= rz1 + 1e-6; z += 0.4) s.line(P(rx0, z), P(rx1, z), 0.06); }
      drawPlan(s, P, k, { furniture: true, tags: true });
    });
    for (const r of ROOM_DIMS.filter(r => r.room === 'WC1' || r.room === 'WC2' || r.room === 'Lavabo')) {
      const [rx0, rz0, rx1, rz1] = map.rect(r.rect), c = P((rx0 + rx1) / 2, (rz0 + rz1) / 2);
      s.text([c[0], c[1] + (r.room === 'Lavabo' ? 0 : 10)], r.title.toUpperCase(), 2.4, { a: 'middle', b: true, bg: true });
      if (r.room !== 'Lavabo') { dim(s, P(rx0, rz0 + 0.3), P(rx1, rz0 + 0.3), P(0, rz0 + 0.3)[1], mm(rx1 - rx0)); dim(s, P(rx1 - 0.25, rz0), P(rx1 - 0.25, rz1), P(rx1 - 0.25, 0)[0], mm(rz1 - rz0)); }
    }
    // outer chains
    const vx = [x0, mx(10.82), mx(10.84), mx(12.44), mx(12.58), mx(13.78), mx(13.8), x1], vz = [z0, mz(6.05), mz(6.17), mz(8.78), z1];
    chain(s, vx.map(x => P(x, z1)), vx, P(0, z1)[1] - 6, true);
    chain(s, vz.map(z => P(x1, z)), vz, P(x1, 0)[0] - 6, false);
    // section A-A: the back wall (z = 8.8) seen from inside, tiles 800×400 to +2.400, windows, WC slab
    const sx = DA.x0 + 165, sy = DA.y0 + 200, Y = (y: number) => sy - y * k;
    const Ux = (x: number) => sx + (x1 - x) * k;   // looking north from inside: west (x large) on the left? keep plan orientation (east on the right)
    heading(s, [sx + (x1 - x0) * k / 2, DA.y0 + 6], 'MẶT CẮT A-A (NHÌN VỀ TƯỜNG SAU)');
    for (const r of ROOM_DIMS.filter(r => r.room === 'WC1' || r.room === 'WC2')) {
      const [rx0, , rx1] = map.rect(r.rect);
      s.rect(Ux(rx1), Y(WC_CEIL), (rx1 - rx0) * k, WC_CEIL * k, { w: 0.25 });
      for (let y = 0.4; y < WC_CEIL - 1e-6; y += 0.4) s.line([Ux(rx1), Y(y)], [Ux(rx0), Y(y)], 0.07);
      for (let x = rx0 + 0.8; x < rx1 - 1e-6; x += 0.8) for (let y = 0; y < WC_CEIL - 1e-6; y += 0.4) s.line([Ux(x + ((Math.round(y / 0.4) % 2) ? 0.4 : 0) > rx1 ? x : x + ((Math.round(y / 0.4) % 2) ? 0.4 : 0)), Y(y)], [Ux(x + ((Math.round(y / 0.4) % 2) ? 0.4 : 0) > rx1 ? x : x + ((Math.round(y / 0.4) % 2) ? 0.4 : 0)), Y(Math.min(WC_CEIL, y + 0.4))], 0.07);
      const c = (Ux(rx0) + Ux(rx1)) / 2; s.text([c, Y(1.95)], r.title.toUpperCase(), 2.4, { a: 'middle', b: true, bg: true });
    }
    for (const o of wins.filter(w => w.spec.room === 'WC1' || w.spec.room === 'WC2')) { const r = ER(o.rect); winElev(s, (aa, yy) => [Ux(aa), Y(yy)], r[0], r[2], o.rect[4], o.rect[5], o.spec.style, false, true); }
    for (const ob of d.objects.filter(ob => ob.room === 'WC1' || ob.room === 'WC2')) { const Tf = objT(ob), p0 = Tf(ob.box[0], ob.box[1]), p1 = Tf(ob.box[2], ob.box[3]); s.rect(Math.min(Ux(p0[0]), Ux(p1[0])), Y(ob.size[2]), Math.abs(p1[0] - p0[0]) * k, ob.size[2] * k, { w: 0.18, dash: '1.2 0.6' }); const c = (Ux(p0[0]) + Ux(p1[0])) / 2; s.text([c, Y(Math.min(ob.size[2], 1.2) / 2) + 0.6], ob.label.replace(/\s*\(.*\)$/, '').split(' + ')[0], 1.5, { a: 'middle', bg: true }); }
    for (const [xa, xb, top] of [[mx(10.72), mx(10.84), E1], [mx(12.44), mx(12.58), 2.5], [mx(13.78), mx(14), E1]] as [number, number, number][]) s.rect(Ux(xb), Y(Math.min(top, 2.9)), (xb - xa) * k, Math.min(top, 2.9) * k + 0.12 * k, { w: 0.4, fill: 'url(#hw)' });
    s.rect(Ux(mx(13.78)), Y(WC_CEIL + 0.1), (mx(13.78) - mx(10.84)) * k, 0.1 * k, { w: 0.35, fill: 'url(#hc)' });
    s.rect(Ux(x1), Y(0), (x1 - x0) * k, 0.12 * k, { w: 0.35, fill: 'url(#hc)' });
    level(s, [Ux(x0) + 4, Y(0)], 0, 1); level(s, [Ux(x0) + 4, Y(WC_CEIL)], WC_CEIL, 1);
    chain(s, [0, 1.6, 2.2, WC_CEIL].map(y => [Ux(x1), Y(y)] as Pt), [0, 1.6, 2.2, WC_CEIL], Ux(x1) - 6, false);
    const nx = DA.x0 + 150, ny = DA.y1 - 34;
    s.text([nx, ny], 'GHI CHÚ:', 2.0, { b: true });
    ['- Lát sàn gạch 400×400 chống trơn, dốc 1–2% về phễu thu.', '- Ốp tường gạch 800×400 đến đáy sàn BTCT +2.400.', '- Chống thấm sàn và chân tường cao 300 (khu tắm 1800).', '- Gác để đồ trên sàn WC, cửa thăm phía khu giặt.', '- Thiết bị vệ sinh: xem bản vẽ cấp thoát nước.'].forEach((t, i) => s.text([nx, ny + 3.6 + i * 3.2], t, 1.7));
  } });

  // ---- KT-17 porch: plan, step section, column
  sheets.push({ code: 'KT-17', title: 'CHI TIẾT SẢNH, BẬC TAM CẤP, CỘT HIÊN', scale: '1:50 / 1:25', draw: s => {
    const k50 = 1000 / 50, Pp = planFn(DA.x0 + 60, DA.y0 + 110, mx(-0.6), mz(2.475), k50);
    heading(s, [DA.x0 + 60, DA.y0 + 6], 'MẶT BẰNG SẢNH (1:50)');
    clipped(s, DA.x0, DA.y0 + 12, 125, 200, () => drawPlan(s, Pp, k50, { tags: true }));
    const zs = [mz(PORCH_SZ - 0.4), mz(S0), mz(S1), mz(PORCH_NZ + 0.4)], xL = Pp(mx(CX0), 0)[0] + 6;
    chain(s, zs.map(z => Pp(mx(CX0), z)), zs, xL + 2, false);
    const zc = [mz(0), mz(PORCH_SZ), mz(PORCH_NZ), mz(4.95)]; chain(s, zc.map(z => Pp(mx(CX0), z)), zc, xL + 9, false);
    const xs = [mx(CX0), mx(SX0), ...Array.from({ length: RISERS }, (_, i) => mx(SX0 + (i + 1) * 0.3)), mx(1.0)];
    chain(s, xs.map(x => Pp(x, mz(PORCH_SZ - 0.4))), xs, Pp(0, mz(PORCH_SZ - 0.4))[1] + 6, true);
    const xc = [mx(PORCH_COL), mx(1.0)]; chain(s, xc.map(x => Pp(x, mz(PORCH_NZ + 0.4))), xc, Pp(0, mz(PORCH_NZ + 0.4))[1] - 6, true);
    // step section (1:25)
    // looking north like section 1-1: the house on the left, the steps going down to the right (east)
    const k25 = 1000 / 25, ox = DA.x0 + 160, oy = DA.y0 + 62, X = (x: number) => ox + (1.4 - x) * k25, Y = (y: number) => oy - y * k25;
    heading(s, [ox + 75, DA.y0 + 6], 'MẶT CẮT BẬC TAM CẤP (1:25)');
    const st: Pt[] = [[X(SX0), Y(GROUND)]];
    for (let i = 0; i < RISERS; i++) st.push([X(SX0 + i * 0.3), Y(GROUND + (i + 1) * RISE)], [X(SX0 + (i + 1) * 0.3), Y(GROUND + (i + 1) * RISE)]);
    st.push([X(1.0), Y(0)], [X(1.0), Y(-0.2)], [X(SE), Y(-0.2)], [X(SX0), Y(GROUND - 0.15)]);
    s.poly(st, { w: 0.45, fill: 'url(#hw)' });
    for (let i = 0; i < RISERS; i++) s.line([X(SX0 + i * 0.3) - 0.2, Y(GROUND + (i + 1) * RISE) - 0.5], [X(SX0 + (i + 1) * 0.3), Y(GROUND + (i + 1) * RISE) - 0.5], 0.12);
    s.rect(X(1.2), Y(0.9), 0.2 * k25, 1.1 * k25, { w: 0.45, fill: 'url(#hw)' });
    s.line([X(SX0) + 12, Y(GROUND)], [X(SX0) - 12, Y(GROUND)], 0.5);
    const ys = Array.from({ length: RISERS + 1 }, (_, i) => GROUND + i * RISE); chain(s, ys.map(y => [X(SX0), Y(y)] as Pt), ys, X(SX0) + 7, false);
    const tx = Array.from({ length: RISERS + 1 }, (_, i) => SX0 + i * 0.3).concat([1.0]); chain(s, tx.map(x => [X(x), Y(GROUND)] as Pt), tx, Y(GROUND) + 8, true);
    level(s, [X(SE) - 4, Y(0)], 0, -1, 'Sàn sảnh'); level(s, [X(SX0) + 16, Y(GROUND)], GROUND, 1, 'Sân');
    s.text([X(0.4), Y(-0.45)], `${RISERS} bậc × ${Math.round(RISE * 1000)} cao, mặt bậc 300`, 1.8, { a: 'middle' });
    s.text([X(0.4), Y(-0.45) + 3], 'Mặt bậc đá marble vàng nâu, 2 đầu đá đen 300', 1.7, { a: 'middle' });
    // column elevation (1:25)
    const cx = DA.x0 + 235, cy = DA.y1 - 14, Yc = (y: number) => cy - y * k25, Xc = (a: number) => cx + a * k25;
    heading(s, [cx, Yc(E3) - 6], 'CỘT HIÊN (1:25)');
    const R = (a0: number, a1: number, y0: number, y1: number, w = 0.25) => s.rect(Xc(a0), Yc(y1), (a1 - a0) * k25, (y1 - y0) * k25, { w, fill: '#fff' });
    R(-0.35, 0.35, 0, 0.62); R(-0.31, 0.31, 0.62, 0.8); s.rect(Xc(-0.16), Yc(0.5), 0.32 * k25, 0.36 * k25, { w: 0.12 });
    R(-0.24, 0.24, 0.8, PC - 0.3); for (const f of [-0.12, 0, 0.12]) for (const dd of [-0.025, 0.025]) s.line([Xc(f + dd), Yc(0.9)], [Xc(f + dd), Yc(PC - 0.38)], 0.1);
    R(-0.32, 0.32, PC - 0.3, PC); R(-0.32, 0.32, PC, E3 - 0.1, 0.3);
    s.line([Xc(-0.6), Yc(0)], [Xc(0.6), Yc(0)], 0.5);
    const hy = [0, 0.8, PC - 0.3, PC, E3 - 0.1]; chain(s, hy.map(y => [Xc(0.35), Yc(y)] as Pt), hy, Xc(0.35) + 8, false);
    dim(s, [Xc(-0.35), Yc(0)], [Xc(0.35), Yc(0)], Yc(0) + 5, '700'); dim(s, [Xc(-0.24), Yc(1.5)], [Xc(0.24), Yc(1.5)], Yc(1.5), '480'); dim(s, [Xc(-0.32), Yc(E3 - 0.1)], [Xc(0.32), Yc(E3 - 0.1)], Yc(E3 - 0.1) - 4, '640');
    level(s, [Xc(-0.5), Yc(0)], 0, -1); level(s, [Xc(-0.5), Yc(PC)], PC, -1, 'Đáy dầm'); level(s, [Xc(-0.5), Yc(E3)], E3, -1, 'Mép mái');
    s.text([Xc(0), Yc(0) + 9], 'Chân cột 700 cao 800, thân 480 soi 3 rãnh/mặt, đầu cột 640', 1.6, { a: 'middle' });
  } });

  // ---- KT-00 drawing list (first)
  const list = sheets.map(sh => [sh.code, sh.title, sh.scale]);
  const cover = { code: 'KT-00', title: 'DANH MỤC BẢN VẼ - GHI CHÚ CHUNG', scale: '—', draw: (s: Svg) => {
    heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 8], 'DANH MỤC BẢN VẼ PHẦN KIẾN TRÚC');
    table(s, DA.x0 + 10, DA.y0 + 22, [{ t: 'STT', w: 12, a: 'middle' }, { t: 'KÝ HIỆU', w: 20, a: 'middle' }, { t: 'TÊN BẢN VẼ', w: 105 }, { t: 'TỈ LỆ', w: 22, a: 'middle' }],
      [['1', 'KT-00', 'DANH MỤC BẢN VẼ - GHI CHÚ CHUNG', '—'], ...list.map((r, i) => [String(i + 2), ...r])], 6.2, 2.0);
    const x = DA.x0 + 178; let y = DA.y0 + 26;
    s.text([x, y], 'THÔNG SỐ CÔNG TRÌNH', 2.6, { b: true }); y += 3;
    const ar = d.rooms.reduce((a, r) => a + (parseFloat(String(r.area).replace(/[^\d.]/g, '')) || 0), 0);
    y = table(s, x, y, [{ t: 'HẠNG MỤC', w: 64 }, { t: 'GIÁ TRỊ', w: 82 }], [
      ['Kích thước nhà (dài × rộng)', `${mm(map.houseW)} × ${mm(map.houseD)}`], ['Diện tích xây dựng (tường bao)', `${(map.houseW * map.houseD).toFixed(2)} m²`], ['Diện tích sử dụng các phòng', `≈ ${ar.toFixed(2)} m²`],
      ['Số tầng', '1 tầng, mái ngói'], ['Cốt sân / sàn', `${GROUND.toFixed(3)} / ±0.000`], ['Đỉnh tường, mép mái chính', `+${E1.toFixed(3)}`], ['Mép mái sảnh', `+${E3.toFixed(3)}`], ['Đỉnh mái', `+${ridgeY.toFixed(3)}`],
      ['Trần thạch cao / trần WC', `+${CEIL.toFixed(3)} / +${WC_CEIL.toFixed(3)}`], ['Độ dốc mái', `i = ${Math.round(RM.t * 100)}%`], ['Hướng', 'Mặt tiền Nam, sảnh Đông']], 5.2, 1.8) + 8;
    s.text([x, y], 'GHI CHÚ CHUNG', 2.6, { b: true }); y += 4;
    ['1. Kích thước ghi trên bản vẽ tính bằng mm, cao độ tính bằng m.', '2. Cốt ±0.000 lấy tại mặt sàn hoàn thiện tầng 1.', '3. Kích thước lấy theo mô hình thiết kế; đối chiếu hiện trạng trước khi thi công.', '4. Tường bao xây gạch 200, tường ngăn 100–160; trát vữa XM mác 75.', '5. Cửa đi, cửa sổ: kích thước ô chờ thông thủy (xem KT-13 … KT-15).', '6. Phần kết cấu, điện, nước xem các hồ sơ riêng.'].forEach(t => { s.text([x, y], t, 1.8); y += 3.6; });
    y += 4; s.text([x, y], 'KÝ HIỆU', 2.6, { b: true }); y += 6;
    bubble(s, [x + 4, y], '1'); s.text([x + 10, y + 0.7], 'Trục định vị', 1.8);
    level(s, [x + 50, y + 1], 0, 1); s.text([x + 63, y + 0.7], 'Cao độ', 1.8); y += 9;
    s.rect(x + 1, y - 2, 6, 3.4, { w: 0.2 }); s.text([x + 4, y + 0.7], 'D1', 1.8, { a: 'middle', b: true }); s.text([x + 10, y + 0.7], 'Cửa đi', 1.8);
    s.ellipse([x + 52, y], 3.2, 1.8, { w: 0.2 }); s.text([x + 52, y + 0.7], 'S1', 1.8, { a: 'middle', b: true }); s.text([x + 58, y + 0.7], 'Cửa sổ', 1.8); y += 7;
    s.rect(x + 1, y - 2, 8, 3, { w: 0.3, fill: 'url(#hw)' }); s.text([x + 12, y + 0.7], 'Tường xây (cắt)', 1.8);
    s.rect(x + 50, y - 2, 8, 3, { w: 0.3, fill: 'url(#hc)' }); s.text([x + 61, y + 0.7], 'Bê tông cốt thép (cắt)', 1.8);
  } };
  const kc = structureSheets();
  const out: string[] = [];
  const emit = (list: typeof sheets, partName: string) => { const m2 = { ...meta, total: list.length, part: partName }; list.forEach((sh, i) => { const s = sheet(sh.code, sh.title, sh.scale, i + 1, m2); sh.draw(s); out.push(s.done()); }); };
  if (part === 'dn') { emit(mepSheets(), 'ĐIỆN NƯỚC'); return out; }
  if (part !== 'kc') emit([cover, ...sheets], 'KIẾN TRÚC');
  if (part !== 'kt') emit(kc, 'KẾT CẤU');
  return out;

  // ============================================================ PHẦN 3: ĐIỆN NƯỚC (after the owner's reference dien-nuoc/dien-nuoc.pdf)
  function mepSheets() {
    const out2: typeof sheets = [], list: Row2[] = [];
    type Row2 = string[];
    const add = (code: string, title: string, scale: string, draw: (s: Svg) => void) => { out2.push({ code, title, scale, draw }); list.push([code, title, scale]); };
    // MEP plans sit higher on the sheet (tables and legends below them)
    const P = planFn(planCX, DA.y0 + 105, (PXmin + PXmax) / 2, (PZmin + PZmax) / 2, K75), DIRV: Record<Dir, Pt> = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
    const kHead = (s: Svg, t: string) => heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], t);
    const notes = (s: Svg, x: number, y: number, lines: string[], title = 'GHI CHÚ:') => { s.text([x, y], title, 2.0, { b: true }); lines.forEach((t, i) => s.text([x, y + 3.8 + i * 3.3], t, 1.75)); return y + 3.8 + lines.length * 3.3; };
    /** a symbol drawn in local mm coords (local −y = into the room), rotated `ang` degrees about c */
    type SymK = ElecKind | 'down' | 'spot' | 'ceiling' | 'pendant' | 'fan' | 'porch' | 'sconce' | 'eave';
    const sym = (s: Svg, k: SymK, c: Pt, ang = 0, sc = 1) => {
      s.raw(`<g transform="translate(${nf(c[0])} ${nf(c[1])}) rotate(${nf(ang)}) scale(${sc})">`);
      const C = (x: number, y: number, r: number, fill = '#fff', w = 0.18) => s.circle([x, y], r, { w, fill });
      const L = (a: Pt, b: Pt, w = 0.18) => s.line(a, b, w);
      const T = (p: Pt, t: string, sz = 0.9) => s.text(p, t, sz, { a: 'middle', b: true });
      switch (k) {
        case 'down': C(0, 0, 0.9); L([-0.9, 0], [0.9, 0], 0.1); L([0, -0.9], [0, 0.9], 0.1); break;
        case 'eave': C(0, 0, 0.7); C(0, 0, 0.25, '#000', 0.05); break;
        case 'spot': C(0, 0, 1.0); C(0, 0, 0.45, '#000', 0.05); break;
        case 'porch': C(0, 0, 1.7); C(0, 0, 0.9); break;
        case 'sconce': C(0, 0, 0.9); L([-0.62, -0.62], [0.62, 0.62], 0.12); L([0.62, -0.62], [-0.62, 0.62], 0.12); break;
        case 'ceiling': C(0, 0, 1.5); L([-1.05, -1.05], [1.05, 1.05], 0.12); L([1.05, -1.05], [-1.05, 1.05], 0.12); break;
        case 'pendant': C(0, 0, 1.0); C(0, 0, 0.45, '#000', 0.05); L([0, -1], [0, -1.6]); break;
        case 'fan': C(0, 0, 0.6); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; s.ellipse([Math.cos(a) * 1.6, Math.sin(a) * 1.6], 0.9, 0.9, { w: 0.12 }); } break;
        case 'switch1': C(0, 0, 0.55, '#000', 0.05); L([0, 0], [1.1, -1.4], 0.2); L([1.1, -1.4], [1.6, -1.0], 0.2); break;
        case 'switch2': case 'heaterSw': C(0, 0, 0.55, '#000', 0.05); L([0, 0], [1.1, -1.4], 0.2); L([1.1, -1.4], [1.6, -1.0], 0.2); L([0, 0], [-1.1, -1.4], 0.2); L([-1.1, -1.4], [-1.6, -1.0], 0.2); if (k === 'heaterSw') T([0, 1.6], 'NL', 0.8); break;
        case 'breaker': s.rect(-0.8, -1.6, 1.6, 1.6, { w: 0.15, fill: '#fff' }); L([-0.5, -0.3], [0.5, -1.3], 0.15); break;
        case 'fanCtl': s.rect(-0.7, -1.4, 1.4, 1.4, { w: 0.1, fill: '#000' }); C(0, -0.7, 0.35); break;
        case 'socket': s.poly(Array.from({ length: 13 }, (_, i) => [Math.cos(Math.PI + i / 12 * Math.PI) * 0.9, Math.sin(Math.PI + i / 12 * Math.PI) * 0.9] as Pt), { w: 0.12, fill: '#000' }); L([-0.5, -0.9], [-0.5, -1.5]); L([0.5, -0.9], [0.5, -1.5]); break;
        case 'data': s.poly([[-0.9, 0], [0.9, 0], [0, -1.4]], { w: 0.1, fill: '#000' }); break;
        case 'tv': s.rect(-2.6, -0.7, 5.2, 0.7, { w: 0.15, fill: '#000' }); break;
        case 'ac': s.rect(-3.2, -1.4, 6.4, 1.4, { w: 0.2, fill: '#fff' }); T([0, -0.4], 'ĐH'); break;
        case 'acOut': s.rect(-2.2, -2.2, 4.4, 2.2, { w: 0.2, fill: '#fff' }); C(-0.6, -1.1, 0.8, '#fff', 0.12); T([1.3, -0.8], 'CN', 0.7); break;
        case 'heater': s.rect(-2.4, -1.6, 4.8, 1.6, { w: 0.2, fill: '#fff' }); T([0, -0.5], 'NL'); break;
        case 'wifi': C(0, -0.4, 0.3, '#000', 0.05); for (const r of [0.8, 1.4]) s.raw(`<path d="M${nf(-r * 0.81)} ${nf(-0.4 - r * 0.59)} A${r} ${r} 0 0 1 ${nf(r * 0.81)} ${nf(-0.4 - r * 0.59)}" fill="none" stroke="#000" stroke-width="0.15"/>`); break;
        case 'camera': s.rect(-1.0, -1.5, 2.0, 1.1, { w: 0.15, fill: '#000' }); s.poly([[1.0, -0.95], [1.8, -1.5], [1.8, -0.4]], { w: 0.1, fill: '#000' }); break;
        case 'panel': s.rect(-1.8, -1.2, 3.6, 1.2, { w: 0.15, fill: '#000' }); s.text([0, -0.3], 'TĐ', 0.8, { a: 'middle', b: true }); s.o[s.o.length - 1] = s.o[s.o.length - 1].replace('fill="#000"', 'fill="#fff"'); break;
      }
      s.raw('</g>');
    };
    const atE = (e: ElecItem, off = 0.16): Pt => { const v = DIRV[e.n]; return P(mx(e.x) + v[0] * off, mz(e.z) + v[1] * off); };
    const angE = (e: ElecItem) => { const a = P(mx(e.x), mz(e.z)), v = DIRV[e.n], b = P(mx(e.x) + v[0], mz(e.z) + v[1]); return Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI; };
    const lab = (s: Svg, e: ElecItem, t: string, off = 0.5) => { const c = atE(e, off); s.text([c[0], c[1] + 0.6], t, 1.35, { a: 'middle', bg: true }); };
    const curve = (s: Svg, a: Pt, b: Pt, bend = 0.25, dash = '', w = 0.15) => { const mxp = (a[0] + b[0]) / 2, myp = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1];
      s.raw(`<path d="M${nf(a[0])} ${nf(a[1])} Q${nf(mxp - dy * bend)} ${nf(myp + dx * bend)} ${nf(b[0])} ${nf(b[1])}" fill="none" stroke="#000" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`); };
    const planBase = (s: Svg, furn = false) => { drawPlan(s, P, K75, { furniture: furn, labels: true, light: false }); axesPlan(s, P, 14, 14); north(s, [DA.x1 - 10, DA.y0 + 14]); };
    // light groups (Đn), fans (Qn), switch codes (Kn / Kn.1 / Kn.2), as KT-08
    const grp = new Map<string, number>(), fanN = new Map<string, number>();
    for (const f of d.fixtures) { if (f.kind === 'fan') { if (!fanN.has(f.room)) fanN.set(f.room, fanN.size + 1); } else if (!grp.has(f.room)) grp.set(f.room, grp.size + 1); }
    const isSw = (e: ElecItem) => e.kind === 'switch2' || e.kind === 'switch1', lampOf = (e: ElecItem) => e.lamp ?? e.room;
    const swCode = (e: ElecItem) => { if (e.kind === 'fanCtl') return `HS${fanN.get(e.room) ?? ''}`; const pair = ELEC.filter(x => isSw(x) && lampOf(x) === lampOf(e)); return `K${grp.get(lampOf(e)) ?? '?'}${pair.length > 1 ? '.' + (pair.indexOf(e) + 1) : ''}`; };
    const panelE = ELEC.find(e => e.kind === 'panel')!;
    const FIXN: Record<string, string> = { down: 'Đèn downlight âm trần Φ75 / Φ90 (khách, bếp, hành lang)', spot: 'Đèn spotlight âm trần Φ90', ceiling: 'Đèn ốp trần', pendant: 'Đèn thả', fan: 'Quạt trần', porch: 'Đèn ốp trần hiên Φ500', sconce: 'Đèn tường (lồng đèn)', eave: 'Đèn downlight mái đua' };
    const legend = (s: Svg, x: number, y: number, rows: [SymK, string, number][]) => {
      s.text([x, y], 'KÝ HIỆU', 2.0, { b: true }); y += 2;
      s.rect(x, y, 98, rows.length * 5 + 1, { w: 0.25 });
      rows.forEach(([k, t, n], i) => { const yy = y + 3.4 + i * 5; sym(s, k, [x + 6, yy + (['socket', 'data', 'tv', 'ac', 'acOut', 'heater', 'camera', 'panel', 'fanCtl'].includes(k) ? 0.8 : 0)], 0, 0.9); s.text([x + 14, yy + 0.6], t, 1.6); s.text([x + 96, yy + 0.6], String(n), 1.6, { a: 'end', b: true }); });
      return y + rows.length * 5 + 3;
    };
    const cnt = (k: ElecKind) => ELEC.filter(e => e.kind === k).length, nfx = (k: string) => d.fixtures.filter(f => f.kind === k).length;

    // ---------- Đ-01 general notes + symbols
    add('Đ-01', 'GHI CHÚ CHUNG PHẦN ĐIỆN', '—', s => {
      kHead(s, 'GHI CHÚ CHUNG PHẦN ĐIỆN');
      let y = notes(s, DA.x0 + 6, DA.y0 + 20, ['1. Nguồn: lưới 1 pha 220 V, cáp vào Cu/PVC 2×16 mm² từ công tơ, điểm vào ở góc phòng thờ giáp hiên.', `2. Tủ điện tổng đặt cạnh cửa chính, cao ${mm(panelE.y)}; ${MAIN_BREAKER.breaker}, kèm cắt sét lan truyền (SPD).`, '3. Dây dẫn Cu/PVC đi trong ống luồn PVC: âm tường (Ø16–20), trên trần thạch cao (Ø20–25), cố định 600–800.', '4. Mỗi phòng một aptomat nhánh + một tuyến dây riêng từ tủ (C1–C7, xem Đ-06); trong phòng: đèn 2×1.5, ổ cắm 2×2.5 + PE; điều hoà qua aptomat 2P 16A cạnh tab đầu giường, bếp từ qua aptomat 2P 32A dưới bếp.', '5. Ổ cắm khu ướt, bếp, nóng lạnh qua RCBO 30 mA; ổ ngoài trời loại có nắp IP44 / IP65.', '6. Tiếp địa an toàn: cọc thép bọc đồng Ø16 L2.4 m, R ≤ 4 Ω, nối dây PE tới mọi ổ cắm và vỏ thiết bị.', '7. Độ cao lắp đặt tính từ mặt sàn hoàn thiện ±0.000 tới tâm thiết bị (H trên mặt bằng, mm).', '8. Thi công, nghiệm thu theo TCVN 9206:2012, TCVN 9207:2012; đo cách điện trước khi đóng điện.'], '1. CHỈ DẪN CHUNG') + 8;
      y = notes(s, DA.x0 + 6, y, ['- Công tắc: 1250 (tab đầu giường 600).', '- Ổ cắm thường: 400; mặt bếp 1100; tivi, bàn học 950; máy giặt 1250; hút mùi 2200.', '- Điều hoà cục lạnh: 2850; cục nóng trên giá đỡ: 2300.', '- Bình nóng lạnh: 2050; wifi hành lang: 2400; camera: 2900–2950; tủ điện: 1600.'], '2. ĐỘ CAO LẮP ĐẶT');
      void y;
      legend(s, DA.x0 + 200, DA.y0 + 20, ([
        ['spot', FIXN.spot, nfx('spot')], ['down', FIXN.down, nfx('down')], ['eave', FIXN.eave, nfx('eave')], ['porch', FIXN.porch, nfx('porch')], ['sconce', FIXN.sconce, nfx('sconce')], ['fan', FIXN.fan, nfx('fan')],
        ['switch1', ELEC_NAMES.switch1, cnt('switch1')], ['switch2', ELEC_NAMES.switch2, cnt('switch2')], ['fanCtl', ELEC_NAMES.fanCtl, cnt('fanCtl')], ['socket', ELEC_NAMES.socket, cnt('socket')], ['data', ELEC_NAMES.data, cnt('data')],
        ['tv', ELEC_NAMES.tv, cnt('tv')], ['ac', ELEC_NAMES.ac, cnt('ac')], ['acOut', ELEC_NAMES.acOut, cnt('acOut')], ['heater', ELEC_NAMES.heater, cnt('heater')], ['heaterSw', ELEC_NAMES.heaterSw, cnt('heaterSw')],
        ['wifi', ELEC_NAMES.wifi, cnt('wifi')], ['camera', ELEC_NAMES.camera, cnt('camera')], ['breaker', ELEC_NAMES.breaker, cnt('breaker')], ['panel', ELEC_NAMES.panel, cnt('panel')]] as [SymK, string, number][]).filter(r => r[2] > 0));
    });

    // ---------- Đ-02 lighting plan
    add('Đ-02', 'MẶT BẰNG ĐIỆN CHIẾU SÁNG', '1:75', s => {
      planBase(s);
      // wiring: fixture chains per group, switch → first light, travellers between 2-way pairs, fan controllers
      for (const room of new Set(d.fixtures.filter(f => f.kind !== 'fan').map(f => f.room))) {
        const fs = d.fixtures.filter(f => f.room === room && f.kind !== 'fan'); const start = fs.find(f => f.kind === 'ceiling') ?? fs[0]; const left = fs.filter(f => f !== start); let cur = start;
        while (left.length) { left.sort((a, b) => Math.hypot(a.x - cur.x, a.z - cur.z) - Math.hypot(b.x - cur.x, b.z - cur.z)); const nx2 = left.shift()!; curve(s, P(cur.x, cur.z), P(nx2.x, nx2.z), 0.18, '', 0.12); cur = nx2; }
        const sw = ELEC.filter(e => isSw(e) && lampOf(e) === room);
        if (sw[0]) { const near = [...fs].sort((a, b) => Math.hypot(a.x - mx(sw[0].x), a.z - mz(sw[0].z)) - Math.hypot(b.x - mx(sw[0].x), b.z - mz(sw[0].z)))[0]; curve(s, atE(sw[0]), P(near.x, near.z), 0.2, '1.2 0.6', 0.15); }
        if (sw.length === 2) curve(s, atE(sw[0]), atE(sw[1]), 0.35, '0.4 0.5', 0.15);
      }
      for (const fc of ELEC.filter(e => e.kind === 'fanCtl')) { const f = d.fixtures.find(x => x.kind === 'fan' && x.room === fc.room); if (f) curve(s, atE(fc), P(f.x, f.z), 0.2, '1.2 0.6', 0.15); }
      for (const f of d.fixtures) { const c = P(f.x, f.z); sym(s, f.kind, c); s.text([c[0] + 1.6, c[1] - 1.2], f.kind === 'fan' ? `Q${fanN.get(f.room)}` : `Đ${grp.get(f.room)}`, 1.3, { b: true, bg: true }); }
      for (const e of ELEC.filter(e => isSw(e) || e.kind === 'fanCtl')) { sym(s, e.kind, atE(e), angE(e), 0.9); lab(s, e, `${swCode(e)} H${mm(e.y)}`, 0.62); }
      kHead(s, 'MẶT BẰNG ĐIỆN CHIẾU SÁNG');
      const rows = [...grp.entries()].map(([room, n]) => { const fs = d.fixtures.filter(f => f.room === room), by = new Map<string, number>(); fs.forEach(f => by.set(f.kind, (by.get(f.kind) ?? 0) + 1)); const sw = ELEC.filter(e => isSw(e) && lampOf(e) === room);
        return [`Đ${n}`, room.replace(' (downlight)', ' – downlight').replace('Phòng ngủ', 'PN'), [...by].map(([k2, c]) => `${c} ${(FIXN[k2] ?? k2).replace('Đèn ', '').replace(' âm trần', '')}`).join(', '), sw.map(swCode).join(', ') || '—']; });
      table(s, DA.x0 + 2, DA.y1 - 6 - (rows.length + 1) * 3.6, [{ t: 'NHÓM', w: 10, a: 'middle' }, { t: 'KHU VỰC', w: 34 }, { t: 'ĐÈN', w: 52 }, { t: 'CÔNG TẮC', w: 24 }], rows, 3.6, 1.35);
      const lx = DA.x1 - 70; let ly = DA.y1 - 30;
      s.text([lx, ly], 'DÂY DẪN', 1.9, { b: true }); ly += 3;
      for (const [dash, t] of [['', 'Dây nối các đèn cùng nhóm 2×1.5'], ['1.2 0.6', 'Dây từ công tắc ra đèn'], ['0.4 0.5', 'Dây đảo cặp công tắc 2 chiều']] as [string, string][]) { s.line([lx, ly], [lx + 10, ly], 0.18, dash); s.text([lx + 12, ly + 0.6], t, 1.5); ly += 3.6; }
      s.text([lx, ly + 2], 'Mỗi phòng một mạch C1–C7 (đèn + ổ cắm); đèn mái đua 3 nhóm theo phía', 1.5);
    });

    // ---------- Đ-03 sockets
    const chainCircuit = (s: Svg, items: ElecItem[]) => { let cur: Pt = [mx(panelE.x), mz(panelE.z)]; const left = [...items]; const pts: Pt[] = [];
      while (left.length) { left.sort((a, b) => Math.abs(mx(a.x) - cur[0]) + Math.abs(mz(a.z) - cur[1]) - Math.abs(mx(b.x) - cur[0]) - Math.abs(mz(b.z) - cur[1])); const n = left.shift()!; pts.push([mx(n.x), mz(n.z)]); cur = [mx(n.x), mz(n.z)]; }
      let a = atE(panelE); for (const q of pts) { const b = P(q[0], q[1]); curve(s, a, b, 0.12, '1.2 0.6', 0.13); a = b; } };
    add('Đ-03', 'MẶT BẰNG Ổ CẮM', '1:75', s => {
      planBase(s, true);
      const socks = ELEC.filter(e => e.kind === 'socket');
      for (const c of new Set(socks.map(e => e.circuit))) chainCircuit(s, socks.filter(e => e.circuit === c));
      sym(s, 'panel', atE(panelE), angE(panelE)); lab(s, panelE, `TĐ H${mm(panelE.y)}`, 0.7);
      for (const e of socks) { sym(s, 'socket', atE(e), angE(e), 0.9); lab(s, e, `${e.circuit} H${mm(e.y)}`, 0.55); }
      kHead(s, 'MẶT BẰNG Ổ CẮM');
      const rows = [...new Set(socks.map(e => e.circuit))].map(c => { const cc = CIRCUITS.find(x => x.id === c)!; return [c, cc.name, cc.breaker, cc.cable + ' + PE', String(socks.filter(e => e.circuit === c).length)]; });
      table(s, DA.x0 + 2, DA.y1 - 6 - (rows.length + 1) * 3.8, [{ t: 'MẠCH', w: 10, a: 'middle' }, { t: 'PHỤ TẢI', w: 60 }, { t: 'BẢO VỆ', w: 30 }, { t: 'DÂY', w: 24 }, { t: 'SL Ổ', w: 10, a: 'end' }], rows, 3.8, 1.4);
      notes(s, DA.x1 - 70, DA.y1 - 22, ['Ổ cắm đôi 3 chấu 16 A, có màn che.', 'Nét đứt: tuyến dây mạch từ tủ điện.', 'Ổ ngoài trời IP44 / IP65 có nắp.']);
    });

    // ---------- Đ-04 AC + water heater
    add('Đ-04', 'MẶT BẰNG ĐIỀU HOÀ, BÌNH NÓNG LẠNH', '1:75', s => {
      planBase(s, true);
      for (const o of ELEC.filter(e => e.kind === 'acOut')) { const i = ELEC.find(e => e.kind === 'ac' && e.circuit === o.circuit); if (i) s.line(atE(i), atE(o), 0.35, '1 0.6'); }
      for (const e of ELEC.filter(e => ['ac', 'acOut', 'heater', 'heaterSw', 'breaker'].includes(e.kind))) { sym(s, e.kind, atE(e, e.kind === 'acOut' ? 0.25 : 0.16), angE(e), 0.9); lab(s, e, `${e.circuit} H${mm(e.y)}`, e.kind === 'acOut' ? 0.85 : 0.7); }
      for (const c of CIRCUITS) { const it = ELEC.filter(e => e.circuit === c.id && (e.kind === 'ac' || e.kind === 'heaterSw' || e.kind === 'breaker')); if (it.some(e => e.kind !== 'breaker' || it.length > 1)) chainCircuit(s, it); }
      sym(s, 'panel', atE(panelE), angE(panelE));
      kHead(s, 'MẶT BẰNG ĐIỀU HOÀ, BÌNH NÓNG LẠNH');
      table(s, DA.x0 + 2, DA.y1 - 26, [{ t: 'MẠCH', w: 10, a: 'middle' }, { t: 'THIẾT BỊ', w: 66 }, { t: 'BẢO VỆ', w: 34 }, { t: 'DÂY', w: 20 }, { t: 'kW', w: 10, a: 'end' }],
        CIRCUITS.filter(c => ELEC.some(e => e.circuit === c.id && (e.kind === 'ac' || e.kind === 'heater'))).map(c => [c.id, c.name, c.breaker, c.cable, c.kw.toFixed(1)]), 4, 1.45);
      notes(s, DA.x1 - 74, DA.y1 - 26, ['Nét đứt đậm: ống đồng gas + ống nước ngưng', '(nước ngưng Ø21 âm tường xuống hố thu).', 'Điều hoà đi trong aptomat của phòng, qua aptomat', 'MCB 2P 16A cạnh công tắc tab đầu giường.', 'Bình nóng lạnh 50 L ở WC2 (mạch C6), công tắc', '2 cực có đèn báo ngoài cửa WC2.']);
    });

    // ---------- Đ-05 low-voltage: data, wifi, camera, TV, service entry
    add('Đ-05', 'MẶT BẰNG ĐIỆN NHẸ', '1:75', s => {
      planBase(s, true);
      const modem = ELEC.find(e => e.kind === 'wifi' && e.onTop)!, IN = SERVICE_IN;
      const route = (a: Pt, b: Pt, w: number, dash: string, viaX?: number) => { const pts: Pt[] = viaX === undefined ? [a, [a[0], b[1]], b] : [a, [viaX, a[1]], [viaX, b[1]], b]; s.poly(pts.map(q => P(mx(q[0]), mz(q[1]))), { w, dash, close: false }); let L = 0; for (let i = 0; i + 1 < pts.length; i++) L += Math.abs(pts[i + 1][0] - pts[i][0]) + Math.abs(pts[i + 1][1] - pts[i][1]); return L; };
      route([IN.x, IN.z], [panelE.x, panelE.z], 0.5, ''); route([IN.x, IN.z - 0.08], [modem.x, modem.z], 0.35, '2 0.8', 1.45);
      const tg = ELEC.filter(e => (e.kind === 'data' && !/cáp quang/.test(e.note ?? '')) || (e.kind === 'wifi' && !e.onTop) || (e.kind === 'camera' && !e.wireless));
      let lan = 0; for (const e of tg) lan += route([modem.x, modem.z], [e.x, e.z], 0.2, '0.6 0.6');
      for (const e of ELEC.filter(e => ['data', 'wifi', 'camera', 'tv'].includes(e.kind))) { sym(s, e.kind, atE(e, e.onTop ? 0.3 : 0.16), angE(e), 0.9); lab(s, e, `${e.kind === 'tv' ? 'TV' : e.kind === 'camera' ? 'CAM' : e.kind === 'wifi' ? 'WIFI' : 'LAN'} H${mm(e.y)}`, 0.7); }
      sym(s, 'panel', atE(panelE), angE(panelE)); const ci = P(mx(IN.x), mz(IN.z)); s.circle(ci, 0.9, { w: 0.25, fill: '#000' }); s.text([ci[0] + 2, ci[1] - 1.5], 'ĐIỂM VÀO ĐIỆN + CÁP QUANG', 1.5, { b: true, bg: true });
      kHead(s, 'MẶT BẰNG ĐIỆN NHẸ');
      const lx = DA.x0 + 2; let ly = DA.y1 - 26;
      for (const [w, dash, t] of [[0.5, '', 'Cáp điện vào Cu/PVC 2×16 mm² → tủ điện'], [0.35, '2 0.8', 'Cáp quang → modem / wifi tổng (nóc tủ rượu)'], [0.2, '0.6 0.6', `Cáp mạng Cat6 hình sao từ modem (≈ ${Math.round(lan * 1.15 + tg.length * 3)} m)`]] as [number, string, string][]) { s.line([lx, ly], [lx + 12, ly], w, dash); s.text([lx + 14, ly + 0.6], t, 1.6); ly += 4; }
      s.text([lx, ly + 1], 'Camera ngoài trời dùng wifi: chỉ cấp nguồn ổ IP65, không kéo cáp mạng.', 1.6);
    });

    // ---------- Đ-06 single-line diagram
    add('Đ-06', 'SƠ ĐỒ NGUYÊN LÝ TỦ ĐIỆN', '—', s => {
      kHead(s, 'SƠ ĐỒ NGUYÊN LÝ CẤP ĐIỆN');
      const x0 = DA.x0 + 40, y0 = DA.y0 + 30, n = CIRCUITS.length, gap = 15.5, bus = x0 + 60;
      s.text([x0 - 10, y0 - 4], 'LƯỚI 1 PHA 220 V', 1.8, { b: true });
      s.line([x0, y0], [x0, y0 + 20], 0.5); s.rect(x0 - 4, y0 + 20, 8, 8, { w: 0.3 }); s.text([x0, y0 + 25], 'kWh', 1.6, { a: 'middle', b: true }); s.text([x0 + 6, y0 + 25], 'Công tơ điện lực', 1.6);
      s.line([x0, y0 + 28], [x0, y0 + 60], 0.5); s.text([x0 + 2, y0 + 44], MAIN_BREAKER.cable, 1.5, { rot: -90, a: 'middle' });
      const brk = (x: number, y: number, horiz: boolean) => { if (horiz) { s.line([x, y], [x + 2.5, y], 0.4); s.line([x + 2.5, y], [x + 6, y - 2], 0.4); s.circle([x + 6.6, y], 0.4, { w: 0.15 }); s.line([x + 7, y], [x + 9, y], 0.4); } else { s.line([x, y], [x, y + 2.5], 0.4); s.line([x, y + 2.5], [x + 2, y + 6], 0.4); s.circle([x, y + 6.6], 0.4, { w: 0.15 }); s.line([x, y + 7], [x, y + 9], 0.4); } };
      brk(x0, y0 + 60, false); s.text([x0 + 4, y0 + 65], `${MAIN_BREAKER.name}: ${MAIN_BREAKER.breaker}`, 1.7, { b: true }); s.text([x0 + 4, y0 + 68.5], MAIN_BREAKER.note, 1.5);
      s.line([x0, y0 + 69], [x0, y0 + 76], 0.5); s.line([x0, y0 + 76], [bus, y0 + 76], 0.5);
      s.rect(x0 - 12, y0 + 80, 8, 8, { w: 0.25 }); s.text([x0 - 8, y0 + 85], 'SPD', 1.3, { a: 'middle' }); s.line([x0 - 8, y0 + 80], [x0 - 8, y0 + 76], 0.25); s.line([x0 - 8, y0 + 88], [x0 - 8, y0 + 94], 0.25); for (let i = 0; i < 3; i++) s.line([x0 - 10 + i * 0.8, y0 + 94 + i], [x0 - 6 - i * 0.8, y0 + 94 + i], 0.25);
      const yb0 = y0 + 2, yb1 = y0 + 2 + (n - 1) * gap + 6; s.line([bus, yb0], [bus, yb1], 1.0); s.text([bus - 1, yb0 - 2], 'THANH CÁI', 1.5, { a: 'middle', b: true });
      CIRCUITS.forEach((c, i) => { const y = yb0 + 3 + i * gap; brk(bus, y, true); s.line([bus + 9, y], [bus + 70, y], 0.35); s.poly([[bus + 70, y - 1], [bus + 72, y], [bus + 70, y + 1]], { w: 0.1, fill: '#000' });
        s.text([bus + 11, y - 1.2], `${c.id}: ${c.breaker}`, 1.6, { b: true }); s.text([bus + 11, y + 2.6], `Cu/PVC ${c.cable}`, 1.5); s.text([bus + 75, y + 0.6], `${c.name} — ${c.kw.toFixed(1)} kW`, 1.6); });
      s.rect(bus - 8, yb0 - 6, 170, yb1 - yb0 + 10, { w: 0.2, dash: '2 1' }); s.text([bus - 6, yb1 + 7], 'TỦ ĐIỆN TỔNG TĐ (cạnh cửa chính, H1600)', 1.7, { b: true });
      const total = CIRCUITS.reduce((a, c) => a + c.kw, 0), dem = total * 0.5, amps = dem * 1000 / (220 * 0.9);
      table(s, DA.x0 + 2, DA.y1 - 24, [{ t: 'TỔNG HỢP PHỤ TẢI', w: 80 }, { t: 'GIÁ TRỊ', w: 30, a: 'end' }], [['Tổng công suất đặt', `${total.toFixed(1)} kW`], ['Công suất tính toán (hệ số đồng thời 0.5)', `${dem.toFixed(1)} kW`], ['Dòng tính toán (cos φ 0.9) — aptomat tổng 63 A', `${amps.toFixed(0)} A`]], 4.5, 1.6);
    });

    // ---------- Đ-07 installation details
    add('Đ-07', 'CHI TIẾT LẮP ĐẶT ĐIỆN', '1:25', s => {
      kHead(s, 'CHI TIẾT LẮP ĐẶT ĐIỆN');
      const k = 40, ox = DA.x0 + 20, oy = DA.y0 + 150, X = (a: number) => ox + a * k, Y = (y: number) => oy - y * k;
      s.line([X(-0.2), Y(0)], [X(5.0), Y(0)], 0.6); s.line([X(-0.2), Y(CEIL)], [X(5.0), Y(CEIL)], 0.35); s.text([X(5.05), Y(CEIL) + 0.6], `Trần +${CEIL.toFixed(3)}`, 1.5);
      const items: [number, number, SymK, string][] = [[0.3, 0.4, 'socket', 'Ổ cắm 400'], [0.9, 0.6, 'switch1', 'Tab đầu giường 600'], [1.5, 0.95, 'socket', 'Tivi, bàn học 950'], [2.1, 1.1, 'socket', 'Mặt bếp 1100'], [2.7, 1.25, 'switch2', 'Công tắc 1250'], [3.3, 1.6, 'panel', 'Tủ điện 1600'], [3.9, 2.05, 'heater', 'Nóng lạnh 2050'], [4.5, 2.85, 'ac', 'Điều hoà 2850']];
      for (const [a, h, k2, t] of items) { sym(s, k2, [X(a), Y(h)], 180, 0.9); s.line([X(a), Y(h) + 1.5], [X(a), Y(CEIL)], 0.12, '0.8 0.5'); dim(s, [X(a), Y(0)], [X(a), Y(h)], X(a) - 3, mm(h), { sz: 1.4 }); s.text([X(a), Y(0) + 4], t, 1.4, { a: 'middle' }); }
      s.text([X(2.4), Y(CEIL) - 4], 'MẶT ĐỨNG ĐIỂN HÌNH — ĐỘ CAO LẮP ĐẶT (ống luồn từ trần xuống thiết bị)', 2.0, { a: 'middle', b: true });
      // wall chase + box
      { const cx = DA.x0 + 245, cy = DA.y0 + 50, kk = 4; s.rect(cx - 20, cy - 25, 40, 50, { w: 0.4, fill: 'url(#hl)' }); s.rect(cx - 4.3, cy - 4.3, 8.6, 8.6, { w: 0.3, fill: '#fff' }); s.line([cx, cy - 25], [cx, cy - 4.3], 0.6); s.line([cx - 0.8, cy - 25], [cx - 0.8, cy - 4.3], 0.2);
        s.text([cx, cy + 10], 'Đế âm 86×86 (1:4)', 1.6, { a: 'middle' }); s.text([cx, cy - 28], 'ĐẾ ÂM + ỐNG LUỒN ÂM TƯỜNG', 2.0, { a: 'middle', b: true }); s.text([cx + 22, cy - 15], 'ống PVC Ø16–20, cắt rãnh', 1.5); s.text([cx + 22, cy - 12], 'tường sâu 25, trát vữa phủ', 1.5); void kk; }
      // ceiling conduit hanger
      { const cx = DA.x0 + 245, cy = DA.y0 + 110; s.rect(cx - 30, cy - 18, 60, 6, { w: 0.4, fill: 'url(#hc)' }); for (const xx of [-18, 0, 18]) { s.line([cx + xx, cy - 12], [cx + xx, cy - 2], 0.25); s.circle([cx + xx, cy], 1.6, { w: 0.25 }); }
        s.line([cx - 30, cy + 6], [cx + 30, cy + 6], 0.5); s.text([cx, cy - 21], 'ỐNG LUỒN TRÊN TRẦN', 2.0, { a: 'middle', b: true }); s.text([cx, cy + 10], 'kẹp treo / ty Φ6 @ 600–800 dưới sàn mái; trần thạch cao', 1.5, { a: 'middle' }); }
      // AC outdoor unit on bracket
      { const cx = DA.x0 + 245, cy = DA.y0 + 190, kk = 20; s.rect(cx - 0.2 * kk - 4, cy - 1.2 * kk, 4, 1.8 * kk, { w: 0.4, fill: 'url(#hw)' }); s.rect(cx - 0.2 * kk, cy - 0.6 * kk, 0.8 * kk, 0.55 * kk, { w: 0.3 }); s.poly([[cx - 0.2 * kk, cy - 0.05 * kk], [cx + 0.7 * kk, cy - 0.05 * kk], [cx - 0.2 * kk, cy + 0.5 * kk]], { w: 0.3 });
        s.text([cx, cy - 1.3 * kk], 'GIÁ ĐỠ CỤC NÓNG ĐIỀU HOÀ', 2.0, { a: 'middle', b: true }); s.text([cx + 0.75 * kk, cy - 0.3 * kk], 'thép V40×4 sơn tĩnh điện, nở M10', 1.5); s.text([cx + 0.75 * kk, cy], 'đáy cục nóng H2300, cách tường ≥ 100', 1.5); }
      notes(s, DA.x0 + 6, DA.y1 - 18, ['Đế âm, hộp nối bằng nhựa chống cháy; mỗi mạch một ống, không đi chung ống dây điện và dây tín hiệu.', 'Ống gas điều hoà bọc bảo ôn, ống nước ngưng dốc ≥ 1 % về hố thu.']);
    });

    // ---------- Đ-08 grounding
    add('Đ-08', 'CHI TIẾT TIẾP ĐỊA AN TOÀN', '1:40', s => {
      kHead(s, 'CHI TIẾT TIẾP ĐỊA AN TOÀN');
      const k = 25, ox = DA.x0 + 90, oy = DA.y0 + 60, Y = (y: number) => oy - (y - GROUND) * k;
      s.line([ox - 60, Y(GROUND)], [ox + 90, Y(GROUND)], 0.5); s.rect(ox - 60, Y(GROUND), 150, 3, { w: 0, stroke: 'none', fill: 'url(#hs)' });
      for (let i = 0; i < 3; i++) { const x = ox + i * 3 * k / 1.0 * 0.4 * 2.5; s.rect(x - 0.4, Y(GROUND - 0.8), 0.8, 2.4 * k, { w: 0.25, fill: '#000' }); s.text([x, Y(GROUND - 0.8 - 2.4) + 4], 'cọc Ø16 L2400', 1.5, { a: 'middle' }); }
      const xL = ox + 2 * 3 * 0.4 * 2.5 * k; s.line([ox, Y(GROUND - 0.8)], [xL, Y(GROUND - 0.8)], 0.5); s.text([(ox + xL) / 2, Y(GROUND - 0.8) - 1.5], 'dây đồng trần 25 mm² nối các cọc (hàn hoá nhiệt)', 1.6, { a: 'middle' });
      s.line([ox, Y(GROUND - 0.8)], [ox, Y(0.5)], 0.35); s.rect(ox - 3, Y(0.5) - 4, 6, 4, { w: 0.3 }); s.text([ox + 5, Y(0.5) - 1], 'hộp kiểm tra tiếp địa, dây Cu/PVC 1×16 mm² về thanh PE tủ điện', 1.6);
      dim(s, [ox - 8, Y(GROUND)], [ox - 8, Y(GROUND - 0.8)], ox - 10, '800'); dim(s, [ox, Y(GROUND - 3.6)], [ox + 3 * 0.4 * 2.5 * k, Y(GROUND - 3.6)], Y(GROUND - 3.6) + 4, '3000');
      level(s, [ox - 40, Y(GROUND)], GROUND, -1, 'Sân');
      notes(s, DA.x0 + 6, DA.y1 - 30, ['- 3 cọc thép bọc đồng Ø16 dài 2400, cách nhau 3000, đầu cọc sâu 800 dưới mặt sân.', '- Điện trở nối đất R ≤ 4 Ω; nếu chưa đạt, đóng thêm cọc.', '- Nối dây PE tới mọi ổ cắm 3 chấu, vỏ bình nóng lạnh, máy giặt, tủ lạnh, điều hoà.', '- Vị trí hệ tiếp địa: sân trước góc phòng thờ, cạnh điểm vào điện.']);
    });

    // ---------- Đ-09 electrical bill of materials
    add('Đ-09', 'THỐNG KÊ VẬT TƯ ĐIỆN', '—', s => {
      kHead(s, 'THỐNG KÊ VẬT TƯ ĐIỆN');
      const rows: Row2[] = []; let i = 1;
      for (const [k2, n] of Object.entries(FIXN)) { const c = nfx(k2); if (c) rows.push([String(i++), n, 'bộ', String(c)]); }
      for (const k2 of Object.keys(ELEC_NAMES) as ElecKind[]) { const c = cnt(k2); if (c) rows.push([String(i++), ELEC_NAMES[k2], k2 === 'panel' ? 'tủ' : 'cái', String(c)]); }
      table(s, DA.x0 + 2, DA.y0 + 16, [{ t: 'TT', w: 8, a: 'middle' }, { t: 'THIẾT BỊ', w: 70 }, { t: 'ĐV', w: 10, a: 'middle' }, { t: 'SL', w: 12, a: 'end' }], rows, 4.2, 1.6);
      // protection
      table(s, DA.x0 + 110, DA.y0 + 16, [{ t: 'TT', w: 8, a: 'middle' }, { t: 'THIẾT BỊ BẢO VỆ', w: 54 }, { t: 'SL', w: 10, a: 'end' }],
        (() => { const m = new Map<string, number>(); m.set(MAIN_BREAKER.breaker, 1); for (const c of CIRCUITS) m.set(c.breaker, (m.get(c.breaker) ?? 0) + 1); m.set('Cắt sét lan truyền SPD 1P+N', 1); for (const e of ELEC.filter(e => e.kind === 'breaker')) { const k3 = `${/bếp/.test(e.note ?? '') ? LOCAL_BREAKERS.hob : LOCAL_BREAKERS.ac} (tại chỗ)`; m.set(k3, (m.get(k3) ?? 0) + 1); } return [...m].map(([k2, n], j) => [String(j + 1), k2, String(n)]); })(), 4.2, 1.6);
      // cable estimate per circuit: nearest-neighbour route from the panel over the ceiling + drops
      const CY = CEIL + 0.2, est = CIRCUITS.map(c => { const it = ELEC.filter(e => e.circuit === c.id); let cur: Pt = [panelE.x, panelE.z], L = CY - panelE.y; const left = [...it];
        { const fx = d.fixtures.filter(f => ELEC.some(e => isSw(e) && e.circuit === c.id && lampOf(e) === f.room)); L += fx.length * 1.2; }
        while (left.length) { left.sort((a, b) => Math.abs(a.x - cur[0]) + Math.abs(a.z - cur[1]) - Math.abs(b.x - cur[0]) - Math.abs(b.z - cur[1])); const n = left.shift()!; L += Math.abs(n.x - cur[0]) + Math.abs(n.z - cur[1]) + (CY - n.y); cur = [n.x, n.z]; }
        return { c, L: Math.ceil(L * 1.15) }; });
      const ty = table(s, DA.x0 + 190, DA.y0 + 16, [{ t: 'MẠCH', w: 10, a: 'middle' }, { t: 'DÂY', w: 30 }, { t: 'ỐNG LUỒN', w: 22 }, { t: 'DÀI ≈ (m)', w: 16, a: 'end' }],
        [...est.map(o => [o.c.id, `Cu/PVC ${o.c.cable}${' + PE'}`, o.c.cable.includes('4.0') ? 'PVC Ø25' : 'PVC Ø20', String(o.L)]), ['', 'Cáp vào Cu/PVC 2×16 mm²', 'PVC Ø32', '≈ 10'], ['', 'Cáp mạng Cat6', 'PVC Ø20', 'xem Đ-05']], 4.2, 1.5);
      s.text([DA.x0 + 190, ty + 5], 'Chiều dài dây ước tính theo tuyến trên mặt bằng + 15 % dự phòng; đo thực tế trước khi mua.', 1.5);
    });

    // ================= WATER
    const PS: Record<PipeKind, { w: number; dash: string; name: string }> = {
      cold: { w: 0.35, dash: '', name: 'Cấp nước lạnh PPR PN10' }, hot: { w: 0.35, dash: '2 0.7', name: 'Cấp nước nóng PPR PN20 (bọc cách nhiệt)' },
      soil: { w: 0.7, dash: '', name: 'Thoát xí uPVC Ø90 → bể phốt' }, waste: { w: 0.45, dash: '3 0.8 0.8 0.8', name: 'Thoát sàn, lavabo, máy giặt, bếp uPVC' },
      vent: { w: 0.3, dash: '0.4 0.6', name: 'Thông hơi uPVC Ø60' }, rain: { w: 0.35, dash: '1.2 0.6', name: 'Thoát mưa, nước ngưng, tràn téc' } };
    const pipeLine = (s: Svg, pp: typeof PIPES[number], PF: PF) => { const pts = pp.pts.map(q => PF(mx(q[0]), mz(q[2]))); s.poly(pts, { w: PS[pp.kind].w, dash: PS[pp.kind].dash, close: false }); };
    const pipeTag = (s: Svg, pp: typeof PIPES[number], PF: PF, t?: string) => { let best = -1, bi = 0; for (let i = 0; i + 1 < pp.pts.length; i++) { const a = pp.pts[i], b = pp.pts[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]); if (L > best) { best = L; bi = i; } }
      if (best < 0.35) return; const a = PF(mx(pp.pts[bi][0]), mz(pp.pts[bi][2])), b = PF(mx(pp.pts[bi + 1][0]), mz(pp.pts[bi + 1][2])), vert = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]);
      s.text([(a[0] + b[0]) / 2 + (vert ? -0.8 : 0), (a[1] + b[1]) / 2 - (vert ? 0 : 0.8)], t ?? `Ø${pp.d}`, 1.3, { a: 'middle', bg: true, rot: vert ? -90 : 0 }); };
    const pipeLegend = (s: Svg, x: number, y: number, kinds: PipeKind[]) => { s.text([x, y], 'KÝ HIỆU', 1.9, { b: true }); y += 3; for (const k2 of kinds) { s.line([x, y], [x + 12, y], PS[k2].w, PS[k2].dash); s.text([x + 14, y + 0.6], PS[k2].name, 1.5); y += 3.8; } return y; };
    const wetObjs = (s: Svg, PF: PF) => { for (const ob of d.objects) if (['lavabo', 'lavaboWc1', 'sen1', 'sen2', 'bonCau1', 'bonCau2', 'mayGiat', 'ketBep'].includes(ob.id)) furniture(s, PF, ob); };
    const fixturesW = (s: Svg, PF: PF) => {
      for (const f of FLOOR_DRAINS) { const c = PF(mx(f.x), mz(f.z)); s.circle(c, 1.0, { w: 0.25, fill: '#fff' }); s.line([c[0] - 0.7, c[1]], [c[0] + 0.7, c[1]], 0.15); s.line([c[0], c[1] - 0.7], [c[0], c[1] + 0.7], 0.15); }
      for (const v of VALVES) { const c = PF(mx(v.x), mz(v.z)); s.poly([[c[0] - 1, c[1] - 0.7], [c[0] + 1, c[1] + 0.7], [c[0] + 1, c[1] - 0.7], [c[0] - 1, c[1] + 0.7]], { w: 0.2, fill: '#000' }); s.text([c[0], c[1] - 1.4], v.label.split(' ')[0], 1.3, { a: 'middle', b: true, bg: true }); }
      for (const t of TAPS) { const c = PF(mx(t.x), mz(t.z)); s.circle(c, 0.7, { w: 0.2, fill: '#000' }); }
      { const a = PF(mx(SHAFT.x0), mz(SHAFT.z0)), b = PF(mx(SHAFT.x1), mz(SHAFT.z1)); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.25 }); s.line(a, b, 0.1); }
    };
    // plan frame for drainage (septic tank behind, outlets to the ditch in front)
    const DZ0 = mz(-2.7), DZ1 = mz(11.4), PD = planFn((DA.x0 + DA.x1) / 2 + 4, (DA.y0 + DA.y1) / 2 + 6, (PXmin + PXmax) / 2, (DZ0 + DZ1) / 2, K75);

    add('N-01', 'GHI CHÚ CHUNG PHẦN CẤP THOÁT NƯỚC', '—', s => {
      kHead(s, 'GHI CHÚ CHUNG PHẦN CẤP THOÁT NƯỚC');
      let y = notes(s, DA.x0 + 6, DA.y0 + 20, ['1. Nguồn nước: nước máy / giếng bơm lên téc inox 1500 L đặt trên ô mái bằng giữa mái hồi Tây, trên cửa hành lang (chân cao 1.55 m), cấp tự chảy.', '2. Nước nóng: bình năng lượng mặt trời ~180 L trên mái bằng (quay hướng Tây) + bình điện 50 L ở WC2; mỗi nguồn có van khoá (V1, V2),', '   gặp nhau tại cụm chia sau cửa thăm gác (phía khu giặt), cấp cho 2 sen, 2 lavabo, chậu rửa bát.', '3. Ống cấp PPR: lạnh PN10, nóng PN20 bọc cách nhiệt; đi trên sàn gác WC (+2.620) và trong trần (+3.450), thả âm tường xuống thiết bị.', '4. Thoát xí uPVC Ø90 vào bể phốt 3 ngăn sau nhà, nước sau bể ra HG1; thoát sàn, lavabo, máy giặt Ø60–Ø90 gom dưới khu giặt', '   qua HG3 ra mương; chậu bếp qua HG2 ra mương. Ống thông hơi Ø60 trong hộp kỹ thuật WC2, cao hơn mái 600.', '5. Độ dốc ống thoát: Ø90 ≥ 2 %, Ø60 / Ø42 ≥ 1–2 %; phễu thu sàn inox có bẫy mùi; sàn WC dốc 1–2 % về phễu.', '6. Thử áp ống cấp 1.5 lần áp làm việc (≥ 6 bar) trong 30 phút; thử kín chống thấm sàn WC 24 h trước khi lát.'], '1. CHỈ DẪN CHUNG') + 8;
      y = pipeLegend(s, DA.x0 + 6, y, ['cold', 'hot', 'soil', 'waste', 'vent', 'rain']) + 4;
      s.text([DA.x0 + 6, y], 'Thiết bị:', 1.8, { b: true });
      const items: [string, (c: Pt) => void][] = [['Phễu thu sàn inox chống mùi', c => { s.circle(c, 1, { w: 0.25 }); s.line([c[0] - 0.7, c[1]], [c[0] + 0.7, c[1]], 0.15); s.line([c[0], c[1] - 0.7], [c[0], c[1] + 0.7], 0.15); }], ['Van khoá (V1, V2)', c => s.poly([[c[0] - 1, c[1] - 0.7], [c[0] + 1, c[1] + 0.7], [c[0] + 1, c[1] - 0.7], [c[0] - 1, c[1] + 0.7]], { w: 0.2, fill: '#000' })], ['Vòi nước (tưới cây, xả chậu)', c => s.circle(c, 0.7, { w: 0.2, fill: '#000' })], ['Hố ga / hố thu', c => s.rect(c[0] - 1.5, c[1] - 1.5, 3, 3, { w: 0.3 })]];
      items.forEach(([t, f], i) => { f([DA.x0 + 10, y + 5 + i * 5]); s.text([DA.x0 + 16, y + 5.6 + i * 5], t, 1.6); });
    });

    add('N-02', 'MẶT BẰNG CẤP NƯỚC', '1:75', s => {
      drawPlan(s, P, K75, { labels: true }); wetObjs(s, P); axesPlan(s, P, 14, 14); north(s, [DA.x1 - 10, DA.y0 + 14]);
      for (const pp of PIPES.filter(p => p.kind === 'cold' || p.kind === 'hot')) pipeLine(s, pp, P);
      for (const pp of PIPES.filter(p => p.kind === 'cold' || p.kind === 'hot')) pipeTag(s, pp, P);
      fixturesW(s, P);
      { const a = P(mx(TANK.x0), mz(TANK.z0)), b = P(mx(TANK.x1), mz(TANK.z1)); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.2, dash: '1.5 0.8' }); s.text([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.6], 'téc trên mái', 1.4, { a: 'middle', bg: true }); }
      kHead(s, 'MẶT BẰNG CẤP NƯỚC');
      pipeLegend(s, DA.x0 + 2, DA.y1 - 18, ['cold', 'hot']);
      notes(s, DA.x1 - 90, DA.y1 - 22, ['Ống đi trên sàn gác WC +2.620 và trong trần +3.450,', 'thả âm tường xuống: lavabo 600, bồn cầu 250, sen 1000,', 'chậu bếp 550, máy giặt 1100, vòi xả chậu 550, tưới cây 600.', 'Chi tiết khối WC: N-07; sơ đồ: N-05.']);
    });

    add('N-03', 'MẶT BẰNG MÁI - TÉC NƯỚC, NĂNG LƯỢNG MẶT TRỜI', '1:75', s => {
      const Pm = P; for (const r of wallPieces) { const a = Pm(r[0], r[1]), b = Pm(r[2], r[3]); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.1, dash: '0.8 0.5' }); }
      for (const pc of roofPieces) for (const [a, b] of pc.edges) s.line(Pm(...a), Pm(...b), 0.25);
      { const a = Pm(FX, FZ), b = Pm(RM.X1, FZ1); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.4, fill: '#fff' }); }
      { const a = Pm(mx(TANK.x0), mz(TANK.z0)), b = Pm(mx(TANK.x1), mz(TANK.z1)); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.35, fill: '#fff' }); s.text([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.6], 'TÉC INOX 1500 L', 1.5, { a: 'middle', b: true }); }
      { const a = Pm(mx(SOLAR.x0), mz(SOLAR.z0)), b = Pm(mx(SOLAR.x1), mz(SOLAR.z1)); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.35, fill: '#fff' }); for (let i = 1; i < 12; i++) { const z = SOLAR.z0 + (SOLAR.z1 - SOLAR.z0) * i / 12; s.line(Pm(mx(SOLAR.tankX + 0.25), mz(z)), Pm(mx(SOLAR.x1), mz(z)), 0.08); } s.text([(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 2.5], 'BÌNH NLMT ~180 L (HƯỚNG TÂY)', 1.5, { a: 'middle', b: true, bg: true }); }
      for (const pp of PIPES.filter(p => p.pts.some(q => q[1] > WALL_H - 0.1))) { pipeLine(s, pp, Pm); pipeTag(s, pp, Pm); }
      { const c = Pm(mx(ROOF_DRAIN.x), mz(ROOF_DRAIN.z)); s.circle(c, 1.1, { w: 0.3, fill: '#fff' }); s.text([c[0] - 2, c[1] + 3], ROOF_DRAIN.label, 1.4, { a: 'end', bg: true }); }
      for (const [x, z] of RF.downpipes) { const c = Pm(x, z); s.circle(c, 1.1, { w: 0.3, fill: '#fff' }); s.circle(c, 0.4, { w: 0.1, fill: '#000' }); }
      axesPlan(s, Pm, 14, 14); north(s, [DA.x1 - 10, DA.y0 + 14]);
      kHead(s, 'MẶT BẰNG MÁI - TÉC NƯỚC, NĂNG LƯỢNG MẶT TRỜI');
      notes(s, DA.x0 + 2, DA.y1 - 26, [`Téc inox nằm ngang 1500 L (Φ1140 × L1750) trên chân cao 1.55 m, đáy téc +${TANK.bottom.toFixed(3)}.`, `Bình NLMT ống chân không ~180 L, trục bình +${SOLAR.tankY.toFixed(3)}, quay hướng Tây.`, 'Mái bằng khoét giữa mái hồi Tây (trên cửa hành lang), dốc 1 % về phễu thu Ø90 góc tường chắn; ống tràn + xả cặn téc Ø34 về phễu.', '○ ống thoát nước mưa Ø90 đi trong cột, cuối máng xối.']);
      pipeLegend(s, DA.x1 - 70, DA.y1 - 22, ['cold', 'hot', 'rain']);
    });

    add('N-04', 'MẶT BẰNG THOÁT NƯỚC', '1:75', s => {
      drawPlan(s, PD, K75, { labels: true }); wetObjs(s, PD); north(s, [DA.x1 - 10, DA.y0 + 14]);
      // septic tank, manholes, pits, ditch
      { const a = PD(mx(SEPTIC.x0), mz(SEPTIC.z0)), b = PD(mx(SEPTIC.x1), mz(SEPTIC.z1)); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.45, fill: 'url(#hl)' }); s.text([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.6], 'BỂ PHỐT 3 NGĂN', 1.6, { a: 'middle', b: true, bg: true }); }
      for (const m of MANHOLES) { const c = PD(mx(m.x), mz(m.z)); s.rect(c[0] - 2, c[1] - 2, 4, 4, { w: 0.35, fill: '#fff' }); s.line([c[0] - 2, c[1] - 2], [c[0] + 2, c[1] + 2], 0.12); s.text([c[0] + 2.6, c[1] - 2.4], m.label, 1.6, { b: true, bg: true }); }
      for (const r of RAIN_PITS) { const c = PD(mx(r.x), mz(r.z)); s.rect(c[0] - 1.5, c[1] - 1.5, 3, 3, { w: 0.3, fill: '#fff' }); }
      { const y = PD(0, mz(-2.3))[1]; s.line([PD(PXmin, 0)[0], y], [PD(PXmax, 0)[0], y], 0.35, '4 1'); s.text([PD(mx(4), 0)[0], y + 3], 'MƯƠNG THOÁT NƯỚC', 1.7, { a: 'middle', b: true }); }
      for (const pp of PIPES.filter(p => ['soil', 'waste', 'vent', 'rain'].includes(p.kind) && !p.pts.every(q => q[1] > WALL_H - 0.2))) pipeLine(s, pp, PD);
      for (const pp of PIPES.filter(p => ['soil', 'waste'].includes(p.kind))) pipeTag(s, pp, PD, `Ø${pp.d} i=${pp.kind === 'soil' ? 2 : 1}%`);
      fixturesW(s, PD);
      for (const [x, z] of RF.downpipes) { const c = PD(x, z); s.circle(c, 1.0, { w: 0.3, fill: '#fff' }); s.circle(c, 0.35, { w: 0.1, fill: '#000' }); }
      kHead(s, 'MẶT BẰNG THOÁT NƯỚC');
      pipeLegend(s, DA.x0 + 2, DA.y1 - 20, ['soil', 'waste', 'vent', 'rain']);
      notes(s, DA.x1 - 82, DA.y1 - 24, ['Xí → bể phốt → HG1; sàn WC, lavabo, máy giặt →', 'ống gom dưới khu giặt → HG3 → mương; bếp → HG2 → mương.', 'Hố ga xây gạch 400×400 (lòng), nắp đan / song chắn rác.', 'Chi tiết bể phốt: N-09.']);
    });

    // axonometric diagrams (isometric, 1:100)
    const iso = (cx: number, cy: number, k: number, x0: number, z0: number) => (q: [number, number, number]): Pt => { const a = -(mx(q[0]) - x0), b = mz(q[2]) - z0; return [cx + (a - b) * Math.cos(Math.PI / 6) * k, cy - (a + b) * 0.5 * k - q[1] * k]; };
    const isoSheet = (code: string, title: string, kinds: PipeKind[], scale: number) => add(code, title, '1:' + scale, s => {
      kHead(s, title);
      const pp = PIPES.filter(p => kinds.includes(p.kind)), all = pp.flatMap(p => p.pts), k = 1000 / scale;
      const xc = (Math.min(...all.map(q => mx(q[0]))) + Math.max(...all.map(q => mx(q[0])))) / 2, zc = (Math.min(...all.map(q => mz(q[2]))) + Math.max(...all.map(q => mz(q[2])))) / 2;
      let pr = iso(0, 0, k, xc, zc); const ps = all.map(pr), mnx = Math.min(...ps.map(p => p[0])), mxx = Math.max(...ps.map(p => p[0])), mny = Math.min(...ps.map(p => p[1])), mxy = Math.max(...ps.map(p => p[1]));
      pr = iso((DA.x0 + DA.x1) / 2 - (mnx + mxx) / 2 - 8, (DA.y0 + DA.y1) / 2 + 2 - (mny + mxy) / 2, k, xc, zc);
      for (const p of pp) s.poly(p.pts.map(pr), { w: PS[p.kind].w + 0.05, dash: PS[p.kind].dash, close: false });
      for (const p of pp) { const e = p.pts[p.pts.length - 1], c = pr(e); s.circle(c, 0.35, { w: 0.1, fill: '#000' }); }
      // labels: pipe note at its end (fixture), Ø at the longest run
      const seen: Pt[] = [];
      for (const p of pp) { const e = pr(p.pts[p.pts.length - 1]); if (seen.some(q => Math.hypot(q[0] - e[0], q[1] - e[1]) < 3)) continue; seen.push(e);
        const t = (p.note ?? '').replace(/^(nóng|cấp lạnh|thoát)\s*→?\s*/i, '').slice(0, 34); s.line(e, [e[0] + 4, e[1] - 4], 0.1); s.text([e[0] + 4.5, e[1] - 4.2], `${t} Ø${p.d}`, 1.3, { bg: true }); }
      if (kinds.includes('cold')) { const t0 = pr([TANK.x, TANK.bottom, TANK.z0]), t1 = pr([TANK.x, TANK.bottom, TANK.z1]), t2 = pr([TANK.x, TANK.bottom + 1.14, TANK.z1]), t3 = pr([TANK.x, TANK.bottom + 1.14, TANK.z0]); s.poly([t0, t1, t2, t3], { w: 0.4, fill: '#fff' }); s.text([(t0[0] + t2[0]) / 2, (t0[1] + t2[1]) / 2 + 0.6], 'TÉC 1500 L', 1.5, { a: 'middle', b: true });
        for (const v of VALVES) { const c = pr([v.x, v.y, v.z]); s.poly([[c[0] - 1, c[1] - 0.7], [c[0] + 1, c[1] + 0.7], [c[0] + 1, c[1] - 0.7], [c[0] - 1, c[1] + 0.7]], { w: 0.2, fill: '#000' }); s.text([c[0], c[1] - 1.5], v.label.split(' ')[0], 1.4, { a: 'middle', b: true, bg: true }); } }
      if (kinds.includes('soil')) { const a = pr([SEPTIC.x0, -0.76 - 1.3, SEPTIC.z0]), b = pr([SEPTIC.x1, -0.76 - 1.3, SEPTIC.z0]), c = pr([SEPTIC.x1, -0.76 - 1.3, SEPTIC.z1]), dd = pr([SEPTIC.x0, -0.76 - 1.3, SEPTIC.z1]); s.poly([a, b, c, dd], { w: 0.35, dash: '1 0.6' }); s.text([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], 'BỂ PHỐT', 1.5, { a: 'middle', b: true, bg: true }); }
      // level reference
      const g0 = pr([7, 0, 4.5]); level(s, [DA.x0 + 12, g0[1]], 0, 1, 'cốt sàn (tại tâm nhà)');
      pipeLegend(s, DA.x0 + 2, DA.y1 - 4 - kinds.length * 3.8, kinds);
    });
    isoSheet('N-05', 'SƠ ĐỒ NGUYÊN LÝ CẤP NƯỚC', ['cold', 'hot'], 60);
    isoSheet('N-06', 'SƠ ĐỒ NGUYÊN LÝ THOÁT NƯỚC', ['soil', 'waste', 'vent'], 75);

    // N-07 WC block enlarged (supply + drainage)
    add('N-07', 'CHI TIẾT CẤP THOÁT NƯỚC KHỐI WC', '1:30', s => {
      const k = 1000 / 30, x0 = mx(10.6), x1 = mx(14.4), z0 = mz(4.9), z1 = mz(9.1);
      const half = (DA.x1 - DA.x0) / 2;
      for (const [i, kinds, t] of [[0, ['cold', 'hot'], 'CẤP NƯỚC'], [1, ['soil', 'waste', 'vent', 'rain'], 'THOÁT NƯỚC']] as [number, PipeKind[], string][]) {
        const PF = planFn(DA.x0 + half * i + half / 2, DA.y0 + 118, (x0 + x1) / 2, (z0 + z1) / 2, k);
        const a = PF(x0, z0), b = PF(x1, z1);
        clipped(s, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), () => {
          drawPlan(s, PF, k, {}); wetObjs(s, PF);
          for (const pp of PIPES.filter(p => kinds.includes(p.kind))) pipeLine(s, pp, PF);
          for (const pp of PIPES.filter(p => kinds.includes(p.kind))) pipeTag(s, pp, PF);
          fixturesW(s, PF);
          if (i === 1) for (const m of MANHOLES) { const c = PF(mx(m.x), mz(m.z)); s.rect(c[0] - 6.7, c[1] - 6.7, 13.4, 13.4, { w: 0.35, fill: '#fff' }); s.text([c[0], c[1] + 0.6], m.label, 2, { a: 'middle', b: true }); }
        });
        s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.2 });
        s.text([DA.x0 + half * i + half / 2, DA.y0 + 8], `MẶT BẰNG ${t} KHỐI WC (1:30)`, 2.6, { a: 'middle', b: true });
        pipeLegend(s, DA.x0 + half * i + 6, DA.y1 - 22, kinds);
      }
      for (const f of FLOOR_DRAINS) void f;
    });

    // N-08 fixture installation details (heights from the model's pipe ends)
    add('N-08', 'CHI TIẾT LẮP ĐẶT THIẾT BỊ VỆ SINH', '1:20', s => {
      kHead(s, 'CHI TIẾT LẮP ĐẶT THIẾT BỊ VỆ SINH');
      const endY = (re: RegExp, kind: PipeKind = 'cold') => { const p = PIPES.find(q => q.kind === kind && re.test(q.note ?? '')); return p ? p.pts[p.pts.length - 1][1] : NaN; };
      const k = 30, cell = (DA.x1 - DA.x0) / 4;
      const det = (i: number, title: string, draw: (X: (a: number) => number, Y: (y: number) => number) => void, hs: [number, string][]) => {
        const ox = DA.x0 + (i % 4) * cell + 22, oy = DA.y0 + (i < 4 ? 120 : 245), X = (a: number) => ox + a * k, Y = (y: number) => oy - y * k;
        s.rect(X(-0.6), Y(2.4), 0.12 * k, 2.4 * k, { w: 0.35, fill: 'url(#hw)' }); s.line([X(-0.6), Y(0)], [X(1.5), Y(0)], 0.5); s.rect(X(-0.6), Y(0), 2.1 * k, 0.12 * k, { w: 0.2, fill: 'url(#hc)' });
        draw(X, Y);
        for (const [h, t] of hs) { if (!isFinite(h)) continue; s.line([X(-0.48), Y(h)], [X(1.45), Y(h)], 0.08, '0.8 0.5'); s.text([X(1.5), Y(h) + 0.6], `${t} ${mm(h)}`, 1.4); }
        s.text([X(0.45), Y(2.4) - 3], title, 2.0, { a: 'middle', b: true });
      };
      det(0, 'LAVABO', (X, Y) => { s.rect(X(-0.48), Y(0.86), 0.5 * k, 0.06 * k, { w: 0.3 }); s.raw(`<path d="M${nf(X(-0.4))} ${nf(Y(0.8))} Q${nf(X(-0.2))} ${nf(Y(0.6))} ${nf(X(0))} ${nf(Y(0.8))}" fill="none" stroke="#000" stroke-width="0.3"/>`); s.line([X(-0.25), Y(0.62)], [X(-0.25), Y(0.4)], 0.35); s.line([X(-0.25), Y(0.4)], [X(-0.48), Y(0.4)], 0.35); }, [[endY(/^lavabo$/), 'cấp lạnh / nóng'], [0.86, 'mặt chậu'], [0.4, 'xi phông thoát']]);
      det(1, 'BỒN CẦU', (X, Y) => { s.rect(X(-0.48), Y(0.75), 0.18 * k, 0.4 * k, { w: 0.3 }); s.poly([[X(-0.3), Y(0.4)], [X(0.25), Y(0.4)], [X(0.15), Y(0.0)], [X(-0.2), Y(0.0)]], { w: 0.3 }); s.line([X(-0.05), Y(0)], [X(-0.05), Y(-0.3)], 0.6); }, [[endY(/bồn cầu WC1/), 'van cấp bồn cầu'], [0.4, 'mặt bệ']]);
      det(2, 'SEN TẮM', (X, Y) => { s.line([X(-0.45), Y(1.0)], [X(-0.3), Y(1.0)], 0.4); s.line([X(-0.45), Y(1.0)], [X(-0.45), Y(2.05)], 0.25); s.line([X(-0.45), Y(2.05)], [X(-0.25), Y(2.05)], 0.25); s.circle([X(-0.2), Y(2.05)], 0.1 * k, { w: 0.25 }); }, [[endY(/^sen WC1/), 'củ sen nóng lạnh'], [endY(/xả chậu WC1/), 'vòi đồng xả chậu'], [2.05, 'bát sen']]);
      det(3, 'BÌNH NÓNG LẠNH', (X, Y) => { s.rect(X(-0.47), Y(2.3), 0.45 * k, 0.6 * k, { w: 0.35 }); s.line([X(-0.35), Y(1.7)], [X(-0.35), Y(1.65)], 0.3); s.line([X(-0.15), Y(1.7)], [X(-0.15), Y(1.65)], 0.3); }, [[endY(/bình nóng lạnh WC2/), 'đầu chờ lạnh / nóng'], [2.05, 'tâm bình']]);
      det(4, 'CHẬU RỬA BẾP', (X, Y) => { s.rect(X(-0.48), Y(0.88), 0.6 * k, 0.04 * k, { w: 0.3 }); s.rect(X(-0.4), Y(0.86), 0.4 * k, 0.2 * k, { w: 0.25 }); s.line([X(-0.2), Y(0.66)], [X(-0.2), Y(0.35)], 0.35); s.line([X(-0.2), Y(0.35)], [X(-0.48), Y(0.35)], 0.35); }, [[endY(/trục đi trần ra bếp/), 'cấp lạnh / nóng'], [0.88, 'mặt bếp']]);
      det(5, 'MÁY GIẶT', (X, Y) => { s.rect(X(-0.45), Y(0.85), 0.6 * k, 0.85 * k, { w: 0.3 }); s.circle([X(-0.15), Y(0.45)], 0.18 * k, { w: 0.25 }); }, [[endY(/^máy giặt$/), 'van cấp'], [0.6, 'ống xả']]);
      det(6, 'PHỄU THU SÀN', (X, Y) => { s.rect(X(0.1), Y(0.0), 0.2 * k, 0.04 * k, { w: 0.3, fill: '#000' }); s.raw(`<path d="M${nf(X(0.2))} ${nf(Y(-0.04))} L${nf(X(0.2))} ${nf(Y(-0.18))} Q${nf(X(0.2))} ${nf(Y(-0.28))} ${nf(X(0.32))} ${nf(Y(-0.28))} L${nf(X(0.5))} ${nf(Y(-0.28))}" fill="none" stroke="#000" stroke-width="0.4"/>`); s.text([X(0.6), Y(-0.28) + 0.6], 'bẫy mùi, ống Ø60', 1.4); }, [[0, 'mặt sàn WC, dốc 1–2 % về phễu']]);
      det(7, 'VÒI TƯỚI CÂY', (X, Y) => { s.line([X(-0.48), Y(0.6)], [X(-0.3), Y(0.6)], 0.4); s.circle([X(-0.28), Y(0.6)], 0.05 * k, { w: 0.2, fill: '#000' }); }, [[TAPS[0].y, 'vòi tường hồi Tây']]);
    });

    // N-09 septic tank
    add('N-09', 'CHI TIẾT BỂ PHỐT 3 NGĂN', '1:25', s => {
      kHead(s, 'CHI TIẾT BỂ PHỐT 3 NGĂN');
      const k = 40, W = SEPTIC.x1 - SEPTIC.x0, Dd = SEPTIC.z1 - SEPTIC.z0, t = 0.22, ti = 0.11;
      // plan (x along the page, west on the right like the plans: ngăn chứa on the WC side = west)
      const ox = DA.x0 + 50, oy = DA.y0 + 40, X = (a: number) => ox + (W - a) * k, Z = (b: number) => oy + b * k;
      s.rect(X(W), Z(0), W * k, Dd * k, { w: 0.5, fill: 'url(#hw)' });
      const cin = (x0: number, z0: number, x1: number, z1: number, lab2: string) => { s.rect(X(x1), Z(z0), (x1 - x0) * k, (z1 - z0) * k, { w: 0.3, fill: '#fff' }); s.text([(X(x0) + X(x1)) / 2, (Z(z0) + Z(z1)) / 2 + 0.6], lab2, 1.7, { a: 'middle', b: true }); };
      const xs = t + 0.76;   // east chambers 760 long, then 110 wall, then ngăn chứa 1090 (WC side)
      cin(W - t - 1.09, t, W - t, Dd - t, 'NGĂN CHỨA'); cin(t, t, xs, t + 0.525, 'NGĂN LẮNG'); cin(t, Dd - t - 0.525, xs, Dd - t, 'NGĂN LỌC');
      chain(s, [0, t, xs, xs + ti, W - t, W].map(a => [X(a), Z(Dd)] as Pt), [0, t, xs, xs + ti, W - t, W], Z(Dd) + 6, true);
      chain(s, [0, t, t + 0.525, t + 0.525 + ti, Dd - t, Dd].map(b => [X(0), Z(b)] as Pt), [0, t, t + 0.525, t + 0.525 + ti, Dd - t, Dd], X(0) + 6, false);
      s.text([X(W / 2), Z(0) - 4], 'MẶT BẰNG BỂ PHỐT', 2.2, { a: 'middle', b: true });
      // section along x
      const sy = DA.y0 + 190, Y = (y: number) => sy - y * k, H = 1.3;
      s.rect(X(W) - 0.1 * k, Y(0), (W + 0.2) * k, 0.1 * k, { w: 0.25, fill: 'url(#hd)' }); s.rect(X(W), Y(0.12), W * k, 0.12 * k, { w: 0.35, fill: 'url(#hc)' });
      for (const [a0, a1] of [[0, t], [xs, xs + ti], [W - t, W]]) s.rect(X(a1), Y(H - 0.1), (a1 - a0) * k, (H - 0.22) * k, { w: 0.35, fill: 'url(#hw)' });
      s.rect(X(W), Y(H), W * k, 0.1 * k, { w: 0.35, fill: 'url(#hc)' });
      s.line([X(W - t - 0.05), Y(H - 0.35)], [X(W + 0.6), Y(H - 0.35)], 0.6); s.text([X(W + 0.6), Y(H - 0.35) - 1.2], 'ống xí Ø90 vào', 1.5, { a: 'end' });
      s.line([X(t), Y(H - 0.45)], [X(-0.6), Y(H - 0.45)], 0.6); s.text([X(-0.6), Y(H - 0.45) - 1.2], 'ra HG1 Ø90', 1.5);
      s.line([X(xs + ti + 0.15), Y(H - 0.4)], [X(xs + ti + 0.15), Y(0.5)], 0.45); s.line([X(xs - 0.15), Y(H - 0.4)], [X(xs - 0.15), Y(0.5)], 0.45); s.line([X(xs + ti + 0.15), Y(H - 0.4)], [X(xs - 0.15), Y(H - 0.4)], 0.45);
      s.line([X(0), Y(H + 0.1)], [X(W), Y(H + 0.1)], 0.15, '1 0.6');
      chain(s, [0, 0.1, 0.22, H - 0.1, H].map(y => [X(0), Y(y)] as Pt), [0, 0.1, 0.22, H - 0.1, H], X(0) + 6, false);
      s.text([X(W / 2), Y(H) - 5], 'MẶT CẮT DỌC BỂ PHỐT', 2.2, { a: 'middle', b: true });
      notes(s, DA.x0 + 190, DA.y0 + 40, [`- Kích thước ngoài ${mm(W)} × ${mm(Dd)} × ${mm(H)}; thành gạch đặc 220, vách ngăn 110.`, '- Lót BT gạch vỡ M50 dày 100; đáy BTCT B20 dày 120 Ø10a150 hai lớp.', '- Nắp đan BTCT 100 (TĐ1 có cửa hút cặn 200×200), đỉnh nắp dưới sân 100.', '- Ống chữ T Ø110 nối các ngăn, miệng dưới mặt nước 300.', '- Trát trong vữa XM 75# dày 15, chống thấm 3 lớp, đánh màu.', '- Ống thông hơi Ø60 nối lên ống đứng trong hộp kỹ thuật WC2.', '- Vị trí: sau khối WC (xem N-04).']);
    });

    // N-10 water bill of materials (lengths from the model's pipe runs)
    add('N-10', 'THỐNG KÊ VẬT TƯ CẤP THOÁT NƯỚC', '—', s => {
      kHead(s, 'THỐNG KÊ VẬT TƯ CẤP THOÁT NƯỚC');
      const len = new Map<string, number>(), elbows = new Map<string, number>();
      for (const p of PIPES) { const key = `${p.kind}|${p.d}`; let L = 0; for (let i = 0; i + 1 < p.pts.length; i++) L += Math.hypot(p.pts[i + 1][0] - p.pts[i][0], p.pts[i + 1][1] - p.pts[i][1], p.pts[i + 1][2] - p.pts[i][2]); len.set(key, (len.get(key) ?? 0) + L); elbows.set(key, (elbows.get(key) ?? 0) + Math.max(0, p.pts.length - 2)); }
      const mat: Record<PipeKind, string> = { cold: 'Ống PPR PN10', hot: 'Ống PPR PN20 + bảo ôn', soil: 'Ống uPVC (thoát xí)', waste: 'Ống uPVC (thoát)', vent: 'Ống uPVC (thông hơi)', rain: 'Ống uPVC (mưa, ngưng)' };
      const rows = [...len].sort((a, b) => a[0].localeCompare(b[0])).map(([key, L], i) => { const [k2, dd] = key.split('|'); return [String(i + 1), `${mat[k2 as PipeKind]} Ø${dd}`, 'm', (L * 1.1).toFixed(1), String(elbows.get(key))]; });
      const y1 = table(s, DA.x0 + 2, DA.y0 + 16, [{ t: 'TT', w: 8, a: 'middle' }, { t: 'VẬT TƯ', w: 64 }, { t: 'ĐV', w: 9, a: 'middle' }, { t: 'SL (+10 %)', w: 18, a: 'end' }, { t: 'CO / CÚT', w: 16, a: 'end' }], rows, 4.2, 1.6);
      s.text([DA.x0 + 2, y1 + 5], 'Chiều dài tính theo tuyến ống trong mô hình + 10 % hao hụt; tê, măng sông tính thêm khi thi công.', 1.5);
      const eq: Row2[] = [['Téc inox nằm ngang 1500 L + chân 1.55 m', 'bộ', '1'], ['Bình năng lượng mặt trời ~180 L', 'bộ', '1'], ['Bình nóng lạnh 50 L', 'bộ', '1'], ['Bồn cầu', 'bộ', String(d.objects.filter(o => o.id.startsWith('bonCau')).length)], ['Lavabo + vòi nóng lạnh', 'bộ', String(d.objects.filter(o => o.id.startsWith('lavabo')).length)],
        ['Sen tắm nóng lạnh', 'bộ', String(d.objects.filter(o => o.id.startsWith('sen')).length)], ['Chậu rửa bát + vòi nóng lạnh', 'bộ', '1'], ['Van cấp máy giặt', 'cái', '1'], ['Phễu thu sàn inox chống mùi', 'cái', String(FLOOR_DRAINS.length)], ['Van khoá nóng V1, V2', 'cái', String(VALVES.length)],
        ['Vòi nước (tưới cây, xả chậu)', 'cái', String(TAPS.length)], ['Phễu thu mái bằng Ø90', 'cái', '1'], ['Hố ga xây 400×400', 'hố', String(MANHOLES.length)], ['Hố thu nước điều hoà / mái', 'hố', String(RAIN_PITS.length)], ['Bể phốt 3 ngăn xây gạch', 'bể', '1']];
      table(s, DA.x0 + 130, DA.y0 + 16, [{ t: 'TT', w: 8, a: 'middle' }, { t: 'THIẾT BỊ', w: 70 }, { t: 'ĐV', w: 10, a: 'middle' }, { t: 'SL', w: 10, a: 'end' }], eq.map((r, i) => [String(i + 1), ...r]), 4.2, 1.6);
    });

    // cover + list
    out2.unshift({ code: 'ĐN-00', title: 'DANH MỤC BẢN VẼ ĐIỆN NƯỚC', scale: '—', draw: s => {
      s.text([(DA.x0 + DA.x1) / 2, DA.y0 + 30], 'HỒ SƠ THIẾT KẾ THI CÔNG', 6, { a: 'middle', b: true });
      s.text([(DA.x0 + DA.x1) / 2, DA.y0 + 40], 'PHẦN 3: ĐIỆN NƯỚC', 5, { a: 'middle', b: true });
      s.text([(DA.x0 + DA.x1) / 2, DA.y0 + 48], `${meta.project} · ${meta.size}`, 3, { a: 'middle' });
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 64], 'DANH MỤC BẢN VẼ');
      table(s, DA.x0 + 60, DA.y0 + 72, [{ t: 'STT', w: 14, a: 'middle' }, { t: 'KÝ HIỆU', w: 22, a: 'middle' }, { t: 'TÊN BẢN VẼ', w: 130 }, { t: 'TỈ LỆ', w: 30, a: 'middle' }],
        [['1', 'ĐN-00', 'DANH MỤC BẢN VẼ ĐIỆN NƯỚC', '—'], ...list.map((r, i) => [String(i + 2), ...r])], 9, 2.0);
    } });
    return out2;
  }

  // ============================================================ PHẦN 2: KẾT CẤU (after the owner's reference set kien-truc/KC.pdf)
  function structureSheets() {
    const kcs: typeof sheets = [];
    const S2 = d.structure, P = P75;
    const kgm = (dia: number) => 0.00617 * dia * dia;
    const near = (a: number, b: number, t = 0.16) => Math.abs(a - b) <= t;
    // beams (tim dầm) with their supports and the preliminary depth h = span / 12 ≥ 300, as KT-05B
    const beams = S2.beams.filter(b => Math.hypot(b.x1 - b.x0, b.z1 - b.z0) > 0.5).map((b, i) => {
      const alongX = Math.abs(b.x1 - b.x0) >= Math.abs(b.z1 - b.z0), a0 = alongX ? Math.min(b.x0, b.x1) : Math.min(b.z0, b.z1), a1 = alongX ? Math.max(b.x0, b.x1) : Math.max(b.z0, b.z1), at = alongX ? b.z0 : b.x0;
      const sup = S2.cols.filter(c => near(alongX ? c.z : c.x, at) && (alongX ? c.x : c.z) >= a0 - 0.2 && (alongX ? c.x : c.z) <= a1 + 0.2).map(c => alongX ? c.x : c.z);
      const stops = [a0, ...sup, a1].sort((p, q) => p - q); let span = 0; for (let k = 0; k + 1 < stops.length; k++) span = Math.max(span, stops[k + 1] - stops[k]);
      const h = b.porch ? 0.3 : Math.max(0.3, Math.ceil(span * 1000 / 12 / 50) * 50 / 1000);
      return { ...b, id: `D${i + 1}`, alongX, a0, a1, at, len: a1 - a0, span, h, nsup: sup.length };
    });
    const roofBeams = beams.filter(b => b.tie);
    const bar = (h: number, porch: boolean) => porch ? { d: 16, top: 2, bot: 2, st: 8, a: 150 } : h > 0.3 ? { d: 16, top: 2, bot: 3, st: 8, a: 150 } : { d: 14, top: 2, bot: 2, st: 6, a: 200 };
    const colsT = (t: string) => S2.cols.filter(c => c.ct === t);
    const colSpec: Record<string, { d: number; n: number; note: string }> = { C1: { d: 16, n: 4, note: '220×220 · 4Ø16' }, C2: { d: 18, n: 4, note: '220×220 · 4Ø18' }, C3: { d: 16, n: 4, note: '220×220 · 4Ø16 (lõi cột hiên)' } };
    const RB = RAFT_CFG, raft = raftLayout(S2.cols, S2.beams);
    const box = (s: Svg, r: R4, st: St) => { const a = P(r[0], r[1]), b = P(r[2], r[3]); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), st); };
    /** faint architectural base for the structural plans */
    const base = (s: Svg) => { for (const r of wallPieces) box(s, r, { w: 0.1, dash: '0.8 0.5' }); box(s, ER([SE, 0, 1.0, 4.95]), { w: 0.08, dash: '0.8 0.5' }); };
    const colMarks = (s: Svg, label: boolean) => { for (const c of S2.cols) { box(s, [c.x - 0.11, c.z - 0.11, c.x + 0.11, c.z + 0.11], { w: 0.25, fill: '#000' }); if (label) { const q = P(c.x, c.z); s.text([q[0] + 2, q[1] - 2], `${c.ct}`, 1.7, { b: true, bg: true }); } } };
    const beamBand = (s: Svg, b: typeof beams[number], w: number, lab: string) => {
      const r: R4 = b.alongX ? [b.a0, b.at - w / 2, b.a1, b.at + w / 2] : [b.at - w / 2, b.a0, b.at + w / 2, b.a1];
      box(s, r, { w: 0.3, fill: '#fff' }); s.line(P(b.x0, b.z0), P(b.x1, b.z1), 0.1, '3 0.8 0.6 0.8');
      const tt = [0.5, 0.35, 0.65, 0.25, 0.75].find(f => !S2.cols.some(c => Math.hypot(c.x - (b.x0 + (b.x1 - b.x0) * f), c.z - (b.z0 + (b.z1 - b.z0) * f)) < 0.9)) ?? 0.5;
      const m = P(b.x0 + (b.x1 - b.x0) * tt, b.z0 + (b.z1 - b.z0) * tt);
      if (b.alongX) s.text([m[0], m[1] - w * K75 / 2 - 0.8], lab, 1.55, { a: 'middle', b: true, bg: true }); else s.text([m[0] - w * K75 / 2 - 0.8, m[1]], lab, 1.55, { a: 'middle', b: true, bg: true, rot: -90 });
    };
    const notesBox = (s: Svg, x: number, y: number, lines: string[], title = 'GHI CHÚ:') => { s.text([x, y], title, 2.0, { b: true }); lines.forEach((t, i) => s.text([x, y + 3.8 + i * 3.3], t, 1.75)); return y + 3.8 + lines.length * 3.3; };
    /** reinforced-concrete section (b × h in m) at scale k mm/m: stirrup, bars, dimensions, labels */
    const rcSec = (s: Svg, cx: number, cy: number, b: number, h: number, k: number, top: [number, number], bot: [number, number], st: string, title: string, mid = 0, cover = 0.025) => {
      const x0 = cx - b * k / 2, y0 = cy - h * k / 2;
      s.rect(x0, y0, b * k, h * k, { w: 0.4 }); s.rect(x0 + cover * k, y0 + cover * k, (b - 2 * cover) * k, (h - 2 * cover) * k, { w: 0.25 });
      const row = (n: number, d: number, y: number) => { for (let i = 0; i < n; i++) { const x = x0 + (cover + 0.012 + i * (b - 2 * cover - 0.024) / Math.max(1, n - 1)) * k; s.circle([x, y], Math.max(0.45, d / 2000 * k), { w: 0.1, fill: '#000' }); } };
      row(top[0], top[1], y0 + (cover + 0.012) * k); row(bot[0], bot[1], y0 + (h - cover - 0.012) * k); if (mid) row(2, 12, cy);
      dim(s, [x0, y0 + h * k], [x0 + b * k, y0 + h * k], y0 + h * k + 4, mm(b)); dim(s, [x0 + b * k, y0], [x0 + b * k, y0 + h * k], x0 + b * k + 4, mm(h));
      s.text([x0 - 1.5, y0 + 2], `${top[0]}Ø${top[1]}`, 1.7, { a: 'end' }); s.text([x0 - 1.5, y0 + h * k - 0.5], `${bot[0]}Ø${bot[1]}`, 1.7, { a: 'end' }); s.text([x0 - 1.5, cy + 0.6], st, 1.6, { a: 'end' });
      s.text([cx, y0 - 3], title, 2.0, { a: 'middle', b: true });
    };
    type Row = string[];
    const sched = (s: Svg, x: number, y: number, groups: { name: string; bars: { no: string; shape: string; d: number; L: number; n1: number; n: number }[] }[], rh = 4.2, W = 199) => {
      const f = W / 199;
      let totA = 0, totB = 0; const rows: Row[] = [];
      for (const g of groups) { g.bars.forEach((b, j) => { const tl = b.L / 1000 * b.n, kg = tl * kgm(b.d); if (b.d <= 10) totA += kg; else totB += kg; rows.push([j === 0 ? g.name : '', b.no, b.shape, String(b.d), String(b.L), String(b.n1), String(b.n), tl.toFixed(1), kg.toFixed(1)]); }); }
      rows.push(['TỔNG', '', `Ø≤10: ${totA.toFixed(1)} kg · Ø>10: ${totB.toFixed(1)} kg`, '', '', '', '', '', (totA + totB).toFixed(1)]);
      const yy = table(s, x, y, ([{ t: 'CẤU KIỆN', w: 40 }, { t: 'SH', w: 9, a: 'middle' }, { t: 'HÌNH DẠNG - KÍCH THƯỚC', w: 62 }, { t: 'Ø', w: 9, a: 'middle' }, { t: 'DÀI (mm)', w: 17, a: 'end' }, { t: 'SL 1CK', w: 13, a: 'end' }, { t: 'SL TB', w: 13, a: 'end' }, { t: 'T.DÀI (m)', w: 18, a: 'end' }, { t: 'KL (kg)', w: 18, a: 'end' }] as { t: string; w: number; a?: 'start' | 'middle' | 'end' }[]).map(c => ({ ...c, w: c.w * f })), rows, rh, f < 1 ? 1.4 : 1.55);
      return { y: yy, kg: totA + totB };
    };
    const MAT: Row[] = [
      ['Móng bè, dầm sườn DS', 'B22.5 (M300)', 'CB300-V (Ø≥10), CB240-T (Ø≤8)', '50 (đáy), 30 (mặt)'],
      ['Cột C1, C2, C3', 'B22.5 (M300)', 'CB300-V / đai CB240-T', '25'],
      ['Dầm móng DM, dầm giằng D, dầm hiên DH', 'B22.5 (M300)', 'CB300-V / đai CB240-T', '25'],
      ['Sàn mái, mái đua, sàn WC', 'B22.5 (M300)', 'CB240-T (Ø8), CB300-V (Ø10)', '15'],
      ['Lanh tô LT', 'B22.5 (M300)', 'CB300-V / đai CB240-T', '20'],
      ['Bê tông lót', 'B7.5 (M100), dày 100', '—', '—']];

    // ---- KC-00 cover + list
    const list: Row[] = [];
    const add = (code: string, title: string, scale: string, draw: (s: Svg) => void) => { kcs.push({ code, title, scale, draw }); list.push([code, title, scale]); };

    // ---- KC-01 general rules
    add('KC-01', 'QUY ĐỊNH CHUNG', '—', s => {
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], 'QUY ĐỊNH CHUNG');
      let y = DA.y0 + 20; const x = DA.x0 + 6, x2 = DA.x0 + 172;
      y = notesBox(s, x, y, ['1.1. Các kích thước trên bản vẽ tính bằng mm, cao độ tính bằng m; ±0.000 = mặt sàn hoàn thiện tầng 1.', '1.2. Bản vẽ kết cấu đọc cùng hồ sơ kiến trúc; khi có sai khác phải báo thiết kế xử lý trước khi thi công.', '1.3. Kích thước cấu kiện, thép lấy theo mô hình thiết kế (sơ bộ); kỹ sư kết cấu kiểm tra lại theo', '      địa chất thực tế trước khi thi công.', '1.4. Thi công, nghiệm thu theo TCVN 4453:1995 (kết cấu BT và BTCT toàn khối).'], '1. CHỈ DẪN CHUNG') + 6;
      y = notesBox(s, x, y, ['- TCVN 2737:2023  Tải trọng và tác động.', '- TCVN 5574:2018  Thiết kế kết cấu bê tông và bê tông cốt thép.', '- TCVN 9362:2012  Thiết kế nền nhà và công trình.', '- TCVN 10304:2014  Móng cọc – tiêu chuẩn thiết kế (cọc tre tham khảo).', '- TCVN 1651-1,2:2018  Thép cốt bê tông.', '- TCVN 4453:1995  Kết cấu BT và BTCT toàn khối – thi công và nghiệm thu.'], '2. CƠ SỞ THIẾT KẾ') + 6;
      y = notesBox(s, x, y, ['- Neo thép chịu lực vào gối ≥ 30d; thép chờ cột neo vào dầm sườn móng ≥ 40d, chân bẻ 300.', '- Nối buộc ≥ 30d, không nối quá 50 % số thanh tại một mặt cắt (vị trí nối: KC-02).', '- Đai cột, dầm: móc 135°, dài móc ≥ 6d (≥ 80); đai dày a100 ở hai đầu cấu kiện.', '- Đổ bê tông liền khối dầm – sàn; bảo dưỡng ẩm ≥ 7 ngày; tháo cốp pha đáy sàn, dầm', '  khi bê tông đạt ≥ 70 % cường độ (tối thiểu 14 ngày).', '- Đặt sẵn ống chờ, lỗ kỹ thuật trước khi đổ bê tông (ống thoát mưa Ø90 đi trong cột).'], '4. THI CÔNG') + 4;
      s.text([x2, DA.y0 + 20], '3. VẬT LIỆU', 2.0, { b: true });
      let ty = table(s, x2, DA.y0 + 24, [{ t: 'CẤU KIỆN', w: 52 }, { t: 'BÊ TÔNG', w: 26 }, { t: 'CỐT THÉP', w: 56 }, { t: 'LỚP BV (mm)', w: 24, a: 'middle' }], MAT, 5, 1.65) + 8;
      s.text([x2, ty], 'CƯỜNG ĐỘ TÍNH TOÁN', 2.0, { b: true });
      ty = table(s, x2, ty + 3, [{ t: 'VẬT LIỆU', w: 70 }, { t: 'GIÁ TRỊ', w: 88 }], [['Bê tông B22.5', 'Rb = 13.0 MPa, Rbt = 0.975 MPa'], ['Thép CB240-T', 'Rs = Rsc = 210 MPa'], ['Thép CB300-V', 'Rs = Rsc = 260 MPa']], 5, 1.65) + 8;
      s.text([x2, ty], 'MÓNG', 2.0, { b: true });
      table(s, x2, ty + 3, [{ t: 'HẠNG MỤC', w: 70 }, { t: 'THÔNG SỐ', w: 88 }], [['Phương án', 'Móng bè BTCT trên cọc tre'], ['Bản móng', `dày ${mm(RB.slab)}, mặt ${RB.top.toFixed(3)}`], ['Dầm sườn DS', `${mm(RB.ribW)} × ${mm(RB.rib)}, đáy ${(RB.top - RB.rib).toFixed(3)}`], ['Cọc tre', `${RB.total} cọc Ø60–80, dài ${mm(RB.pileL)}, đầu cọc ${RB.pileTop.toFixed(3)}`], ['Lót', 'BT B7.5 dày 100 + cát đen đầm chặt K95 dày 100']], 5, 1.65);
      void y;
    });

    // ---- KC-02 typical details
    add('KC-02', 'CHI TIẾT ĐIỂN HÌNH', '1:20', s => {
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], 'CHI TIẾT ĐIỂN HÌNH');
      const k = 50;   // 1:20
      // 01 column – beam joint
      { const ox = DA.x0 + 52, oy = DA.y0 + 125, X = (a: number) => ox + a * k, Y = (y: number) => oy - y * k;
        s.rect(X(-0.11), Y(1.6), 0.22 * k, 1.6 * k + 0.4 * k, { w: 0.4 });
        s.rect(X(-0.9), Y(0.3), 0.79 * k, 0.3 * k, { w: 0.4 }); s.rect(X(0.11), Y(0.3), 0.79 * k, 0.3 * k, { w: 0.4 });
        for (const a of [-0.075, 0.075]) s.line([X(a), Y(1.6)], [X(a), Y(-0.4)], 0.35);
        for (const yy of [0.27, 0.03]) { s.line([X(-0.9), Y(yy)], [X(0.9), Y(yy)], 0.35); }
        s.line([X(-0.075), Y(0.27)], [X(-0.075), Y(0.27 - 0.3)], 0.35);
        for (let y = -0.35; y < 1.6; y += (y > -0.05 && y < 0.3) ? 0.1 : (y < 0.95 && y > 0.3 ? 0.15 : 0.1)) s.line([X(-0.09), Y(y)], [X(0.09), Y(y)], 0.15);
        for (const side of [-1, 1]) for (let a = 0.16; a < 0.9; a += a < 0.11 + 0.6 ? 0.1 : 0.15) s.line([X(side * a), Y(0.28)], [X(side * a), Y(0.02)], 0.12);
        dim(s, [X(0.11), Y(0.3)], [X(0.11), Y(0.9)], X(0.11) + 6, '600'); s.text([X(0.4), Y(0.75)], 'đai cột a100', 1.7);
        dim(s, [X(0.11), Y(0)], [X(0.71), Y(0)], Y(0) + 6, '600'); s.text([X(0.41), Y(-0.25)], 'đai dầm a100', 1.7, { a: 'middle' });
        s.text([X(-0.5), Y(0.5)], 'neo ≥ 30d', 1.7, { a: 'middle' });
        s.text([X(0), Y(1.6) - 4], '01 · NÚT CỘT - DẦM', 2.2, { a: 'middle', b: true }); }
      // 02 lap positions in a beam
      { const ox = DA.x0 + 110, oy = DA.y0 + 60, L = 3.6, kk = 22, X = (a: number) => ox + a * kk, Y = (y: number) => oy - y * kk;
        s.rect(X(0), Y(0.3), L * kk, 0.3 * kk, { w: 0.4 }); for (const a of [0, L]) s.rect(X(a) - 0.11 * kk, Y(0.9), 0.22 * kk, 1.5 * kk, { w: 0.3 });
        s.line([X(0), Y(0.27)], [X(L), Y(0.27)], 0.3); s.line([X(0), Y(0.03)], [X(L), Y(0.03)], 0.3);
        s.rect(X(L / 3), Y(0.3) - 2, L / 3 * kk, 1.4, { w: 0.15 }); s.text([X(L / 2), Y(0.3) - 3], 'vùng nối thép trên (L/3 giữa nhịp)', 1.6, { a: 'middle' });
        for (const a of [0, L - L / 4]) s.rect(X(a + (a ? 0 : 0)), Y(0) + 0.6, L / 4 * kk, 1.4, { w: 0.15 }); s.text([X(L / 2), Y(0) + 6], 'vùng nối thép dưới (L/4 gần gối)', 1.6, { a: 'middle' });
        dim(s, [X(0), Y(0)], [X(L), Y(0)], Y(0) + 11, 'L'); s.text([X(L / 2), Y(0.9) - 4], '02 · VỊ TRÍ NỐI THÉP DẦM', 2.2, { a: 'middle', b: true }); }
      // 03 secondary beam on main beam: extra stirrups
      { const ox = DA.x0 + 132, oy = DA.y0 + 125, X = (a: number) => ox + a * k, Y = (y: number) => oy - y * k;
        s.rect(X(-0.6), Y(0.3), 1.2 * k, 0.3 * k, { w: 0.4 }); s.rect(X(-0.11), Y(0.3), 0.22 * k, 0.3 * k, { w: 0.3, dash: '1 0.6' });
        for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) { const a = sd * (0.16 + i * 0.05); s.line([X(a), Y(0.28)], [X(a), Y(0.02)], 0.3); }
        s.text([X(0), Y(0.3) - 3], 'dầm phụ', 1.7, { a: 'middle' }); s.text([X(0), Y(0) + 5], '3 đai gia cường mỗi bên @50 (cùng loại đai dầm chính)', 1.7, { a: 'middle' });
        s.text([X(0), Y(0.3) - 9], '03 · DẦM PHỤ GÁC LÊN DẦM CHÍNH', 2.2, { a: 'middle', b: true }); }
      // 04 wall ties to columns
      { const ox = DA.x0 + 200, oy = DA.y0 + 125, X = (a: number) => ox + a * k, Y = (y: number) => oy - y * k;
        s.rect(X(-0.11), Y(1.4), 0.22 * k, 1.4 * k, { w: 0.4, fill: 'url(#hc)' }); s.rect(X(0.11), Y(1.4), 0.9 * k, 1.4 * k, { w: 0.3, fill: 'url(#hl)' });
        for (let y = 0.25; y < 1.4; y += 0.5) { s.line([X(-0.05), Y(y)], [X(0.61), Y(y)], 0.4); }
        dim(s, [X(0.11), Y(0.25)], [X(0.61), Y(0.25)], Y(0.25) + 5, '500'); dim(s, [X(1.01), Y(0.25)], [X(1.01), Y(0.75)], X(1.01) + 5, '500');
        s.text([X(0.5), Y(1.4) - 3], 'râu thép Ø6 a500, chôn vào cột 150, vào tường 500', 1.6, { a: 'middle' });
        s.text([X(0.4), Y(1.4) - 9], '04 · LIÊN KẾT TƯỜNG - CỘT', 2.2, { a: 'middle', b: true }); }
      // 05 column starter bars in the raft rib
      { const ox = DA.x0 + 280, oy = DA.y0 + 125, X = (a: number) => ox + a * k, Y = (y: number) => oy - (y - RB.top) * k;
        s.rect(X(-0.5), Y(RB.top), 1.0 * k, RB.rib * k, { w: 0.4 }); s.rect(X(-0.11), Y(RB.top + 0.9), 0.22 * k, 0.9 * k, { w: 0.4 });
        s.rect(X(-0.6), Y(RB.top - RB.rib), 1.2 * k, 0.1 * k, { w: 0.25, fill: 'url(#hd)' });
        for (const a of [-0.075, 0.075]) { s.line([X(a), Y(RB.top + 0.9)], [X(a), Y(RB.top - RB.rib + 0.06)], 0.35); s.line([X(a), Y(RB.top - RB.rib + 0.06)], [X(a + Math.sign(a) * 0.3), Y(RB.top - RB.rib + 0.06)], 0.35); }
        dim(s, [X(0.5), Y(RB.top)], [X(0.5), Y(RB.top - RB.rib)], X(0.5) + 5, mm(RB.rib)); dim(s, [X(0.075), Y(RB.top - RB.rib + 0.06)], [X(0.375), Y(RB.top - RB.rib + 0.06)], Y(RB.top - RB.rib) + 7, '300');
        level(s, [X(-0.7), Y(RB.top)], RB.top, -1); s.text([X(0), Y(RB.top + 0.9) - 3], 'thép chờ cột neo ≥ 40d, chân bẻ 300', 1.6, { a: 'middle' });
        s.text([X(0), Y(RB.top + 0.9) - 9], '05 · THÉP CHỜ CỘT TRONG DẦM SƯỜN', 2.2, { a: 'middle', b: true }); }
      table(s, DA.x0 + 6, DA.y1 - 40, [{ t: 'Ø (mm)', w: 18, a: 'middle' }, { t: '6', w: 14, a: 'middle' }, { t: '8', w: 14, a: 'middle' }, { t: '10', w: 14, a: 'middle' }, { t: '12', w: 14, a: 'middle' }, { t: '14', w: 14, a: 'middle' }, { t: '16', w: 14, a: 'middle' }, { t: '18', w: 14, a: 'middle' }],
        [['Neo 30d', '180', '240', '300', '360', '420', '480', '540'], ['Nối 30d', '180', '240', '300', '360', '420', '480', '540'], ['Neo 40d', '240', '320', '400', '480', '560', '640', '720'], ['kg/m', ...[6, 8, 10, 12, 14, 16, 18].map(x => kgm(x).toFixed(3))]], 5, 1.6);
      s.text([DA.x0 + 6, DA.y1 - 43], 'CHIỀU DÀI NEO, NỐI THÉP (mm)', 2.0, { b: true });
    });

    // ---- KC-03 column setting-out plan
    add('KC-03', 'MẶT BẰNG ĐỊNH VỊ CỘT', '1:75', s => {
      base(s); axesPlan(s, P, 26, 26);
      for (const c of S2.cols) {
        box(s, [c.x - 0.11, c.z - 0.11, c.x + 0.11, c.z + 0.11], { w: 0.3, fill: '#000' });
        const q = P(c.x, c.z); s.text([q[0] + 2.2, q[1] - 2.2], `${c.ct}(220×220)`, 1.6, { b: true, bg: true });
        const ax = axX.reduce((a, b) => Math.abs(b.x - c.x) < Math.abs(a.x - c.x) ? b : a), az = axZ.reduce((a, b) => Math.abs(b.z - c.z) < Math.abs(a.z - c.z) ? b : a);
        const dx = c.x - ax.x, dz = c.z - az.z;
        const hx = [c.x - 0.11, c.x + 0.11, ax.x].sort((a, b) => a - b), hz = [c.z - 0.11, c.z + 0.11, az.z].sort((a, b) => a - b);
        chain(s, hx.map(x => P(x, c.z)), hx, q[1] + 3.2, true, 1.4); chain(s, hz.map(z => P(c.x, z)), hz, q[0] - 3.2, false, 1.4);
        void dx; void dz;
      }
      outerChains(s, P, 2);
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'MẶT BẰNG ĐỊNH VỊ CỘT');
      const t = table(s, DA.x0 + 2, DA.y1 - 30, [{ t: 'LOẠI CỘT', w: 22, a: 'middle' }, { t: 'TIẾT DIỆN - THÉP', w: 48 }, { t: 'SỐ LƯỢNG', w: 18, a: 'middle' }],
        ['C1', 'C2', 'C3'].map(t => [t, colSpec[t].note, String(colsT(t).length)]), 4.5, 1.6);
      void t; north(s, [DA.x1 - 10, DA.y0 + 14]);
    });

    // ---- KC-03B / KC-03C (owner's request): how the walls are built round each column so no column shows in a room.
    // Every column is checked against the walls that touch it: a face that sticks out past the wall face is listed with
    // the room it shows in, the amount, and how to hide it (plaster up to 30, otherwise a brick build-out / pilaster).
    const wallRects = WALLS.map(ER).map(r => [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])] as R4);
    const roomRects = d.rooms.map(r => ({ name: r.title, rect: map.rect(r.base.rect) as R4 }));
    const roomAtP = (x: number, z: number) => roomRects.find(o => x >= Math.min(o.rect[0], o.rect[2]) && x <= Math.max(o.rect[0], o.rect[2]) && z >= Math.min(o.rect[1], o.rect[3]) && z <= Math.max(o.rect[1], o.rect[3]))?.name ?? 'ngoài nhà';
    type Face = { dir: '+x' | '-x' | '+z' | '-z'; out: number; wide: number; room: string };
    /** Exposed parts of a column's four faces: sample points just outside each face; a sample not inside any wall is
     *  exposed, its depth = distance from the column face back to the wall face behind it (or the whole column). */
    const colFaces = (c: { x: number; z: number }): Face[] => {
      const h = 0.11, n = 11, inside = (x: number, z: number) => wallRects.some(r => x > r[0] - 1e-4 && x < r[2] + 1e-4 && z > r[1] - 1e-4 && z < r[3] + 1e-4);
      if (!wallRects.some(r => r[0] < c.x + h + 0.02 && r[2] > c.x - h - 0.02 && r[1] < c.z + h + 0.02 && r[3] > c.z - h - 0.02)) return [];
      const faces: Face[] = [];
      for (const dir of ['+x', '-x', '+z', '-z'] as const) {
        const alongX = dir[1] === 'z', sg = dir[0] === '+' ? 1 : -1, f = (alongX ? c.z : c.x) + sg * h, c0 = f - sg * 2 * h;   // c0: the opposite face
        const exp: { a: number; depth: number }[] = [];
        for (let k2 = 0; k2 < n; k2++) { const a = (alongX ? c.x : c.z) - h + 0.012 + (2 * h - 0.024) * k2 / (n - 1), out = f + sg * 0.006;
          const [px, pz] = alongX ? [a, out] : [out, a]; if (inside(px, pz)) continue;
          // wall faces behind this point, within the column (between its opposite face and this face)
          const backs = wallRects.filter(r => alongX ? (a > r[0] && a < r[2] && r[1] < Math.max(c0, f) && r[3] > Math.min(c0, f)) : (a > r[1] && a < r[3] && r[0] < Math.max(c0, f) && r[2] > Math.min(c0, f)))
            .map(r => sg > 0 ? (alongX ? r[3] : r[2]) : (alongX ? r[1] : r[0]));
          const wf = backs.length ? (sg > 0 ? Math.max(...backs) : Math.min(...backs)) : f - sg * 2 * h;
          const depth = sg > 0 ? f - wf : wf - f; if (depth > 0.004) exp.push({ a, depth }); }
        if (!exp.length) continue;
        const am = exp[Math.floor(exp.length / 2)].a, [rx, rz] = alongX ? [am, f + sg * 0.05] : [f + sg * 0.05, am];
        faces.push({ dir, out: Math.max(...exp.map(e => e.depth)), wide: Math.min(2 * h, exp.length / n * 2 * h + 0.012), room: roomAtP(rx, rz) }); }
      return faces; };
    const howTo = (f: Face) => f.out <= 0.03 ? `trát bù dày thêm ${mm(f.out)}–${mm(f.out + 0.01)}` : f.out <= 0.07 ? `xây ốp gạch thẻ / tăng lớp trát ${mm(f.out)} cả mặt tường` : `xây dày tường lên bằng mặt cột (thêm ${mm(f.out)}) hoặc trụ áp tường`;
    const axName = (c: { x: number; z: number }) => { const ax = axX.reduce((a, b) => Math.abs(b.x - c.x) < Math.abs(a.x - c.x) ? b : a), az = axZ.reduce((a, b) => Math.abs(b.z - c.z) < Math.abs(a.z - c.z) ? b : a); return `${ax.id}-${az.id}`; };
    const houseCols = S2.cols.filter(c => !c.porch);
    add('KC-03B', 'CHI TIẾT XÂY TƯỜNG BAO CỘT (TỪNG CỘT)', '1:25', s => {
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 5], 'MẶT BẰNG CHI TIẾT TỪNG CỘT — CÁCH XÂY TƯỜNG ĐỂ KHÔNG LỘ CỘT');
      const k = 40, Wd = 1.3, cols = 6, cw = (DA.x1 - DA.x0 - 4) / cols, ch = 62, gx = DA.x0 + 2, gy = DA.y0 + 12;
      const rows: string[][] = [];
      houseCols.forEach((c, i) => {
        const px = gx + (i % cols) * cw, py = gy + Math.floor(i / cols) * ch, cx = px + cw / 2, cy = py + 30;
        const L = (x: number, z: number): Pt => [cx - (x - c.x) * k, cy - (z - c.z) * k];   // same orientation as the plans
        s.rect(px + 1, py, cw - 2, ch - 3, { w: 0.15 });
        for (const r of wallRects) { const x0 = Math.max(r[0], c.x - Wd / 2), x1 = Math.min(r[2], c.x + Wd / 2), z0 = Math.max(r[1], c.z - Wd / 2), z1 = Math.min(r[3], c.z + Wd / 2); if (x1 <= x0 || z1 <= z0) continue;
          const a = L(x0, z0), b = L(x1, z1); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.3, fill: 'url(#hw)' }); }
        const faces = colFaces(c);
        // build-out (dashed) on every exposed face, so the room face is flush with the column
        for (const f of faces) { const h = 0.11, e = f.out; const [x0, z0, x1, z1] = f.dir === '+x' ? [c.x + h - e, c.z - Wd / 2, c.x + h, c.z + Wd / 2] : f.dir === '-x' ? [c.x - h, c.z - Wd / 2, c.x - h + e, c.z + Wd / 2] : f.dir === '+z' ? [c.x - Wd / 2, c.z + h - e, c.x + Wd / 2, c.z + h] : [c.x - Wd / 2, c.z - h, c.x + Wd / 2, c.z - h + e];
          const a = L(x0, z0), b = L(x1, z1); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.2, dash: '0.8 0.5' }); }
        const a = L(c.x - 0.11, c.z - 0.11), b = L(c.x + 0.11, c.z + 0.11); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.4, fill: 'url(#hc)' });
        for (const f of faces) { const h = 0.11; if (f.dir === '+x' || f.dir === '-x') { const xf = f.dir === '+x' ? c.x + h : c.x - h, xw = f.dir === '+x' ? xf - f.out : xf + f.out; dim(s, L(xw, c.z + h), L(xf, c.z + h), L(c.x, c.z + h + 0.18)[1], mm(f.out), { sz: 1.3 }); }
          else { const zf = f.dir === '+z' ? c.z + h : c.z - h, zw = f.dir === '+z' ? zf - f.out : zf + f.out; dim(s, L(c.x + h, zw), L(c.x + h, zf), L(c.x + h + 0.18, c.z)[0], mm(f.out), { sz: 1.3 }); } }
        dim(s, L(c.x - 0.11, c.z - 0.11), L(c.x + 0.11, c.z - 0.11), L(c.x, c.z - 0.11 - 0.2)[1], '220', { sz: 1.2 });
        s.text([px + 2.5, py + 4], `Cột ${axName(c)} (${c.ct})`, 1.7, { b: true });
        s.text([px + 2.5, py + ch - 9], faces.length ? faces.map(f => `lồi ${mm(f.out)}${f.wide < 0.2 ? ` (rộng ${mm(f.wide)})` : ''} vào ${f.room}`).join('; ').slice(0, 70) : 'gọn trong tường, không lộ', 1.3);
        s.text([px + 2.5, py + ch - 5.5], faces.length ? howTo(faces.reduce((p2, q2) => q2.out > p2.out ? q2 : p2)).slice(0, 62) : '—', 1.25, { i: true });
        rows.push([`${axName(c)}`, c.ct, faces.length ? faces.map(f => `${f.room}: lồi ${mm(f.out)}${f.wide < 0.2 ? `, rộng ${mm(f.wide)}` : ''}`).join(' · ') : 'không lộ', faces.length ? howTo(faces.reduce((p2, q2) => q2.out > p2.out ? q2 : p2)) : '—']);
      });
      const ty = gy + Math.ceil(houseCols.length / cols) * ch + 2;
      table(s, DA.x0 + 2, ty, [{ t: 'CỘT', w: 14, a: 'middle' }, { t: 'LOẠI', w: 12, a: 'middle' }, { t: 'MẶT LỘ (PHÒNG: MM)', w: 80 }, { t: 'CÁCH XỬ LÝ', w: 110 }], rows, 3.6, 1.35);
      notesBox(s, DA.x0 + 225, ty, ['- Nét gạch chéo: tường xây; ô bê tông: cột 220×220.', '- Nét đứt: phần xây ốp / trát thêm để mặt tường bằng mặt cột.', '- Mặt lộ tính theo tường hiện tại; ≤ 30 trát bù, > 30 xây ốp gạch.', '- Liên kết tường – cột, mặt cắt: xem KC-03C.']);
    });
    add('KC-03C', 'CHI TIẾT LIÊN KẾT TƯỜNG - CỘT, MẶT CẮT', '1:10 / 1:20', s => {
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 5], 'CHI TIẾT XÂY TƯỜNG BAO CỘT KHÔNG LỘ CỘT');
      const k = 100;   // 1:10
      const plan = (ox: number, oy: number, wallT: number, flush: boolean, title: string, lines: string[]) => {
        const C = 0.22, cx = ox, cy = oy, X = (x: number) => cx + x * k, Y = (z: number) => cy + z * k;
        const wz0 = flush ? -C / 2 : -wallT / 2, wz1 = flush ? -C / 2 + wallT : wallT / 2;
        s.rect(X(-0.6), Y(wz0), (0.6 - C / 2) * k, (wz1 - wz0) * k, { w: 0.35, fill: 'url(#hw)' }); s.rect(X(C / 2), Y(wz0), (0.6 - C / 2) * k, (wz1 - wz0) * k, { w: 0.35, fill: 'url(#hw)' });
        s.rect(X(-C / 2), Y(-C / 2), C * k, C * k, { w: 0.5, fill: 'url(#hc)' });
        for (const [x, z] of [[-0.075, -0.075], [0.075, -0.075], [-0.075, 0.075], [0.075, 0.075]]) s.circle([X(x), Y(z)], 0.8, { w: 0.1, fill: '#000' });
        const pl = 0.015, top = Math.min(-C / 2, wz0) - pl, bot = Math.max(C / 2, wz1) + pl;
        // plaster: on the wall faces, carried over the column; the build-out on the side the column stands proud
        s.line([X(-0.6), Y(top)], [X(0.6), Y(top)], 0.3); s.line([X(-0.6), Y(bot)], [X(0.6), Y(bot)], 0.3);
        if (bot - pl > wz1 + 0.001) { s.rect(X(-0.6), Y(wz1), 1.2 * k, (bot - pl - wz1) * k, { w: 0.2, dash: '1 0.5' }); s.text([X(0.36), Y((wz1 + bot) / 2) + 0.6], 'xây ốp', 1.4, { a: 'middle', bg: true }); }
        if (top + pl < wz0 - 0.001) { s.rect(X(-0.6), Y(top + pl), 1.2 * k, (wz0 - top - pl) * k, { w: 0.2, dash: '1 0.5' }); }
        for (const sx of [-1, 1]) s.line([X(sx * 0.11), Y((wz0 + wz1) / 2)], [X(sx * 0.6), Y((wz0 + wz1) / 2)], 0.25, '2 0.6');   // Ø6 ties into the wall
        s.line([X(-0.25), Y(top - 0.006)], [X(0.25), Y(top - 0.006)], 0.2, '0.4 0.4'); s.line([X(-0.25), Y(bot + 0.006)], [X(0.25), Y(bot + 0.006)], 0.2, '0.4 0.4');
        dim(s, [X(-C / 2), Y(top)], [X(C / 2), Y(top)], Y(top) - 6, '220', { sz: 1.5 }); dim(s, [X(0.6), Y(wz0)], [X(0.6), Y(wz1)], X(0.6) + 6, mm(wallT), { sz: 1.5 });
        dim(s, [X(-0.6), Y(top)], [X(-0.6), Y(bot)], X(-0.6) - 6, mm(bot - top), { sz: 1.5 });
        s.text([X(0), Y(top) - 13], title, 2.0, { a: 'middle', b: true });
        lines.forEach((t, i) => s.text([X(-0.6), Y(bot) + 7 + i * 3.2], t, 1.5));
      };
      plan(DA.x0 + 70, DA.y0 + 55, 0.2, false, 'A. TƯỜNG BAO 200 + CỘT 220 (TL 1:10)', ['- Cột lồi 10 mỗi bên: trát 15 qua cả cột, mặt phẳng.', '- Râu thép Ø6 L600 chờ trong cột, a500 theo chiều cao (4 hàng gạch).', '- Lưới thép mạ kẽm rộng 200 tại mạch cột – tường trước khi trát.']);
      plan(DA.x0 + 70, DA.y0 + 155, 0.1, true, 'B. TƯỜNG NGĂN 100, MỘT MẶT BẰNG CỘT (TL 1:10)', ['- Tường 100 xây bằng mặt cột phía hành lang / phòng khách.', '- Phía phòng ngủ cột lồi 120: xây ốp gạch thẻ 110 suốt mặt tường', '  (tường thành 220, mặt phẳng) hoặc làm trụ áp tường, sơn cùng màu.', '- Râu thép Ø6 a500, lưới thép chống nứt tại mạch.']);
      // C. vertical section through a column and its wall (1:20)
      const k2 = 50, ox = DA.x0 + 215, base = DA.y0 + 235, Yv = (y: number) => base - (y + 0.7) * k2 * 0.45, Xh = (x: number) => ox + x * k2;
      s.text([Xh(0.5), DA.y0 + 22], 'C. MẶT CẮT ĐỨNG QUA CỘT VÀ TƯỜNG (TL 1:20, CHIỀU CAO RÚT GỌN)', 2.0, { a: 'middle', b: true });
      s.rect(Xh(-0.2), Yv(-0.3), 1.4 * k2, (0.4) * k2 * 0.45, { w: 0.4, fill: 'url(#hc)' }); s.text([Xh(0.5), Yv(-0.5)], 'dầm móng 220×400', 1.5, { a: 'middle', bg: true });
      s.rect(Xh(0), Yv(E1), 0.22 * k2, (E1 + 0.3) * k2 * 0.45, { w: 0.45, fill: 'url(#hc)' });
      s.rect(Xh(0.22), Yv(E1 - 0.3), 0.98 * k2, (E1 - 0.3 + 0.3) * k2 * 0.45, { w: 0.35, fill: 'url(#hw)' });
      s.rect(Xh(-0.2), Yv(E1), 1.4 * k2, 0.3 * k2 * 0.45, { w: 0.4, fill: 'url(#hc)' }); s.text([Xh(0.7), Yv(E1 - 0.15) + 0.6], 'dầm giằng mái', 1.5, { a: 'middle', bg: true });
      for (let y = 0.5; y < E1 - 0.3; y += 0.5) s.line([Xh(0.11), Yv(y)], [Xh(0.82), Yv(y)], 0.3, '2 0.6');
      s.text([Xh(0.85), Yv(2.0)], 'râu thép Ø6 L600 a500', 1.5);
      s.line([Xh(-0.02), Yv(-0.3)], [Xh(-0.02), Yv(E1 - 0.3)], 0.2); s.text([Xh(-0.05), Yv(1.4)], 'trát 15 + lưới', 1.4, { a: 'end' });
      for (const v of [-0.3, 0, E1 - 0.3, E1]) level(s, [Xh(1.25), Yv(v)], v, 1);
      notesBox(s, DA.x0 + 175, DA.y1 - 40, ['- Xây tường sau khi đổ cột, chờ râu thép Ø6 L600 a500 trong cột (hoặc khoan cấy keo).', '- Mạch tiếp giáp cột – tường: lưới thép mạ kẽm rộng 200, trát 2 lớp, không để nứt dọc.', '- Mọi mặt cột lồi khỏi tường được xây ốp / trát bù để mặt tường phẳng: xem bảng KC-03B.', '- Tường dưới dầm giằng: xây chèn chặt mạch trên cùng (gạch nghiêng) sau 3 ngày.']);
    });

    // ---- KC-04 column details + KC-05 column steel schedule
    const colTop = E1, colBot = RB.top - RB.rib + 0.06, porTop = PC;
    add('KC-04', 'CHI TIẾT CỘT C1, C2, C3', '1:50 / 1:10', s => {
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], 'CHI TIẾT CỘT');
      const k = 20, base0 = DA.y1 - 30;
      ['C1', 'C2', 'C3'].forEach((t, i) => {
        const cs = colSpec[t], top = t === 'C3' ? porTop : colTop, ox = DA.x0 + 40 + i * 105, Y = (y: number) => base0 - (y - colBot + 0.1) * k, X = (a: number) => ox + a * k;
        s.rect(X(-0.6), Y(RB.top), 1.2 * k, RB.rib * k, { w: 0.35, fill: 'url(#hl)' }); s.rect(X(-0.6), Y(RB.top), 1.2 * k, RB.slab * k, { w: 0.2 });
        s.rect(X(-0.11), Y(top), 0.22 * k, (top - RB.top) * k, { w: 0.4 });
        if (t !== 'C3') { s.rect(X(-0.6), Y(-0.3), 1.2 * k, 0.4 * k, { w: 0.25, dash: '1 0.6' }); s.rect(X(-0.6), Y(E1), 1.2 * k, 0.3 * k, { w: 0.25, dash: '1 0.6' }); }
        else s.rect(X(-0.6), Y(PC + 0.3), 1.2 * k, 0.3 * k, { w: 0.25, dash: '1 0.6' });
        for (const a of [-0.075, 0.075]) { s.line([X(a), Y(top - 0.03)], [X(a), Y(colBot)], 0.35); s.line([X(a), Y(colBot)], [X(a + Math.sign(a) * 0.3), Y(colBot)], 0.35); }
        const dense = 0.6; let y = RB.top + 0.05; while (y < top - 0.03) { s.line([X(-0.1), Y(y)], [X(0.1), Y(y)], 0.12); y += (y < RB.top + dense || y > top - dense || (t !== 'C3' && Math.abs(y + 0.5) < 0.3)) ? 0.1 : 0.15; }
        const lv = t === 'C3' ? [RB.top, 0, porTop] : [RB.top, -0.3, 0, E1 - 0.3, E1];
        for (const v of lv) level(s, [X(-0.75), Y(v)], v, -1);
        chain(s, [RB.top, RB.top + dense, top - dense, top].map(v => [X(0.6), Y(v)] as Pt), [RB.top, RB.top + dense, top - dense, top], X(0.6) + 4, false, 1.5);
        s.text([X(0.75), Y((RB.top + top) / 2)], 'Ø8a150', 1.6); s.text([X(0.75), Y(top - 0.3)], 'Ø8a100', 1.6); s.text([X(0.75), Y(RB.top + 0.3)], 'Ø8a100', 1.6);
        // section 1:10
        const sk = 100; rcSec(s, X(0), DA.y0 + 40, 0.22, 0.22, sk, [2, cs.d], [2, cs.d], 'Ø8a150', `MẶT CẮT ${t}`);
        s.text([X(0), DA.y0 + 62], `${cs.note} · SL ${colsT(t).length}`, 1.7, { a: 'middle' });
        s.text([X(0), Y(top) - 4], `CỘT ${t}`, 2.4, { a: 'middle', b: true });
      });
      notesBox(s, DA.x1 - 70, DA.y0 + 80, ['- Cột bắt đầu từ dầm sườn móng bè,', '  thép chờ neo ≥ 40d, chân bẻ 300.', '- Đai dày a100 trong 600 hai đầu', '  cột và trong vùng dầm móng.', '- Ống thoát mưa Ø90 đi trong cột', '  tại các vị trí ống đứng (KT-03).', '- Cột hiên C3 bọc phào kiến trúc', '  (xem KT-17).']);
    });
    const colGroups = ['C1', 'C2', 'C3'].filter(t => colsT(t).length).map(t => { const n = colsT(t).length, cs = colSpec[t], top = t === 'C3' ? porTop : colTop, H = top - 0.03 - colBot, L = Math.round((H + 0.3) * 1000), ns = Math.ceil(1.2 / 0.1) + Math.ceil((top - RB.top - 1.2) / 0.15) + 1;
      return { name: `${t} (SL ${n})`, bars: [{ no: '1', shape: `└300 ${Math.round(H * 1000)}`, d: cs.d, L, n1: 4, n: 4 * n }, { no: '2', shape: '□ 170×170 + móc 2×80', d: 8, L: 840, n1: ns, n: ns * n }] }; });
    add('KC-05', 'THỐNG KÊ CỐT THÉP CỘT', '—', s => {
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], 'BẢNG THỐNG KÊ CỐT THÉP CỘT');
      const r = sched(s, DA.x0 + 20, DA.y0 + 20, colGroups, 5.5);
      const vol = S2.cols.reduce((a, c) => a + 0.0484 * ((c.porch ? porTop : colTop) - RB.top), 0);
      table(s, DA.x0 + 20, r.y + 10, [{ t: 'TỔNG HỢP', w: 80 }, { t: 'GIÁ TRỊ', w: 60, a: 'end' }], [['Thép cột (chưa kể hao hụt)', `${r.kg.toFixed(1)} kg`], ['Thép cột + 2 % hao hụt', `${(r.kg * 1.02).toFixed(1)} kg`], ['Bê tông cột B22.5', `${vol.toFixed(2)} m³`]], 5, 1.7);
    });

    // ---- KC-06 raft plan, KC-07 raft details
    add('KC-06', 'MẶT BẰNG MÓNG BÈ CỌC TRE', '1:75', s => {
      for (const r of RAFT_RECTS) box(s, ER(r), { w: 0.5, fill: 'url(#hl)' });
      for (const b of raft.ribs) { const al = Math.abs(b.x1 - b.x0) >= Math.abs(b.z1 - b.z0), w = RB.ribW, r: R4 = al ? [Math.min(b.x0, b.x1), b.z0 - w / 2, Math.max(b.x0, b.x1), b.z0 + w / 2] : [b.x0 - w / 2, Math.min(b.z0, b.z1), b.x0 + w / 2, Math.max(b.z0, b.z1)]; box(s, r, { w: 0.25, fill: '#fff' }); }
      for (const p of [...raft.colPiles, ...raft.ribPiles.map(q => q.p)]) s.circle(P(p[0], p[1]), 0.28, { w: 0.06, fill: '#000' });
      for (const b of raft.ribs) { const m = P((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2), al = Math.abs(b.x1 - b.x0) >= Math.abs(b.z1 - b.z0); s.text(al ? [m[0], m[1] - 3] : [m[0] - 3, m[1]], b.id, 1.5, { a: 'middle', b: true, bg: true, rot: al ? 0 : -90 }); }
      colMarks(s, false); axesPlan(s, P, 26, 26);
      const rr = RAFT_RECTS.map(ER), xs = [...new Set(rr.flatMap(r => [r[0], r[2]]))].sort((a, b) => a - b), zs = [...new Set(rr.flatMap(r => [r[1], r[3]]))].sort((a, b) => a - b);
      const yS = P(0, PZmin)[1] + 6; chain(s, xs.map(x => P(x, 0)), xs, yS, true); chain(s, [xs[0], xs[xs.length - 1]].map(x => P(x, 0)), [xs[0], xs[xs.length - 1]], yS + 6, true);
      const xW = P(PXmax, 0)[0] - 6; chain(s, zs.map(z => P(0, z)), zs, xW, false);
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'MẶT BẰNG MÓNG BÈ CỌC TRE');
      notesBox(s, DA.x0 + 2, DA.y1 - 34, [`- Bản móng BTCT dày ${mm(RB.slab)}, mặt ${RB.top.toFixed(3)}, vươn ${mm(RB.edge)} ngoài mép tường bao.`, `- Dầm sườn DS ${mm(RB.ribW)}×${mm(RB.rib)} dưới mọi trục tường (mặt cắt KC-07).`, `- ${RB.total} cọc tre Ø60–80 dài ${mm(RB.pileL)}: cụm 25 cọc @200 dưới chân cột (${raft.colPiles.length}),`, `  3 hàng dưới dầm sườn bước ≈ ${mm(raft.pitch)} (${raft.ribPiles.length}).`, '- Đầu cọc luôn nằm dưới mực nước ngầm thấp nhất.']);
      north(s, [DA.x1 - 10, DA.y0 + 14]);
    });
    add('KC-07', 'CHI TIẾT MÓNG BÈ, DẦM SƯỜN', '1:20 / 1:10', s => {
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], 'CHI TIẾT MÓNG BÈ, DẦM SƯỜN');
      const k = 50, ox = DA.x0 + 30, oy = DA.y0 + 60, X = (a: number) => ox + a * k, Y = (y: number) => oy - (y - RB.top) * k;
      // section through the slab, a rib and a column
      s.rect(X(0), Y(RB.top), 3.0 * k, RB.slab * k, { w: 0.4, fill: 'url(#hc)' }); s.rect(X(1.35), Y(RB.top), RB.ribW * k, RB.rib * k, { w: 0.4, fill: 'url(#hc)' });
      s.rect(X(1.39), Y(RB.top + 0.8), 0.22 * k, 0.8 * k, { w: 0.4 });
      s.rect(X(-0.1), Y(RB.top - RB.slab), 3.2 * k, 0.1 * k, { w: 0.2, fill: 'url(#hd)' }); s.rect(X(1.25), Y(RB.top - RB.rib), 0.5 * k, 0.2 * k, { w: 0.2, fill: 'url(#hd)' });
      for (let i = 0; i < 5; i++) { const x = 1.1 + i * 0.2; s.rect(X(x) - 0.8, Y(RB.pileTop), 1.6, 1.2 * k, { w: 0.15 }); }
      s.text([X(1.5), Y(RB.pileTop) + 1.2 * k + 3], `cọc tre Ø60–80 L=${mm(RB.pileL)} (vẽ cắt ngắn)`, 1.6, { a: 'middle' });
      for (const v of [RB.top, RB.top - RB.slab, RB.top - RB.rib, RB.pileTop]) level(s, [X(3.25), Y(v)], v, 1);
      chain(s, [RB.top, RB.top - RB.slab, RB.top - RB.rib].map(v => [X(-0.2), Y(v)] as Pt), [RB.top, RB.top - RB.slab, RB.top - RB.rib], X(-0.2) - 4, false);
      dim(s, [X(1.35), Y(RB.top - RB.rib)], [X(1.35 + RB.ribW), Y(RB.top - RB.rib)], Y(RB.top - RB.rib) + 14, mm(RB.ribW));
      s.text([X(0.6), Y(RB.top) - 2], 'thép trên Ø10a200 2 phương', 1.6, { a: 'middle' }); s.text([X(0.6), Y(RB.top - RB.slab) + 7], 'thép dưới Ø12a200 2 phương', 1.6, { a: 'middle' });
      s.text([X(2.4), Y(RB.top - RB.slab) + 4], 'BT lót B7.5 dày 100 + cát đen K95', 1.6, { a: 'middle' });
      s.text([X(1.5), Y(RB.top + 0.8) - 4], 'MẶT CẮT 1-1 (QUA CHÂN CỘT)', 2.2, { a: 'middle', b: true });
      // rib sections 1:10
      rcSec(s, DA.x0 + 245, DA.y0 + 70, RB.ribW, RB.rib, 50, [3, 18], [3, 18], 'Ø8a150', 'DS BIÊN', 1, 0.03);
      rcSec(s, DA.x0 + 300, DA.y0 + 70, RB.ribW, RB.rib, 50, [3, 18], [4, 18], 'Ø8a150', 'DS GIỮA', 1, 0.03);
      s.text([DA.x0 + 272, DA.y0 + 100], 'thép giá 2Ø12 · đai dày a100 trong 600 hai đầu', 1.6, { a: 'middle' });
      // pile cluster under a column (1:20)
      { const cx = DA.x0 + 55, cy = DA.y0 + 225; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) s.circle([cx + i * 0.2 * k, cy + j * 0.2 * k], 0.035 * k, { w: 0.2 }); s.rect(cx - 0.11 * k, cy - 0.11 * k, 0.22 * k, 0.22 * k, { w: 0.3, fill: '#000' });
        chain(s, [-0.4, -0.2, 0, 0.2, 0.4].map(a => [cx + a * k, cy + 0.4 * k] as Pt), [-0.4, -0.2, 0, 0.2, 0.4], cy + 0.4 * k + 6, true); s.text([cx, cy - 0.4 * k - 6], 'CỤM 25 CỌC CHÂN CỘT', 2.2, { a: 'middle', b: true }); }
      { const cx = DA.x0 + 150, cy = DA.y0 + 225, L = 2.4; s.rect(cx - L / 2 * k * 0.5, cy - RB.ribW / 2 * k, L * k * 0.5, RB.ribW * k, { w: 0.3 });
        for (let a = -L / 2 + 0.1; a < L / 2; a += raft.pitch) for (const o of [-0.2, 0, 0.2]) s.circle([cx + a * k * 0.5, cy + o * k * 0.5 * 1.0], 0.035 * k * 0.5, { w: 0.15 });
        s.text([cx, cy - 12], `3 HÀNG CỌC DƯỚI DẦM SƯỜN, BƯỚC ≈ ${mm(raft.pitch)}`, 2.0, { a: 'middle', b: true }); }
      // steel summary
      let barB = 0; for (const r of RAFT_RECTS) { const [x0, z0, x1, z1] = ER(r), wx = x1 - x0, wz = z1 - z0; barB += (Math.floor(wz / 0.2) + 1) * (wx - 0.08) + (Math.floor(wx / 0.2) + 1) * (wz - 0.08); }
      const kgB = barB * 1.05 * kgm(12), kgT = barB * 1.05 * kgm(10), kgC = S2.cols.length * 4 * 1.5 * kgm(14);
      const kgRL = raft.ribs.reduce((a, b) => a + b.L * 1.05 * ((b.edge ? 6 : 7) * kgm(18) + 2 * kgm(12)), 0), kgRS = raft.ribs.reduce((a, b) => a + (b.L / 0.15 + 1) * 1.9 * kgm(8), 0);
      const raftA = RAFT_RECTS.map(ER).reduce((a, r) => a + (r[2] - r[0]) * (r[3] - r[1]), 0);
      s.text([DA.x0 + 222, DA.y0 + 180], 'THỐNG KÊ MÓNG BÈ', 2.0, { b: true });
      table(s, DA.x0 + 222, DA.y0 + 183, [{ t: 'HẠNG MỤC', w: 46 }, { t: 'THÉP / QUY CÁCH', w: 32 }, { t: 'KHỐI LƯỢNG', w: 26, a: 'end' }], [
        ['Bản móng lớp dưới', 'Ø12a200 2 phương', `${kgB.toFixed(0)} kg`], ['Bản móng lớp trên', 'Ø10a200 2 phương', `${kgT.toFixed(0)} kg`], ['Gia cường chân cột', '4Ø14 L1500 / cột', `${kgC.toFixed(0)} kg`],
        ['Dầm sườn thép dọc', 'Ø18 + 2Ø12 giá', `${kgRL.toFixed(0)} kg`], ['Dầm sườn thép đai', 'Ø8a150', `${kgRS.toFixed(0)} kg`],
        ['Bê tông bản + sườn B22.5', '', `${(raftA * RB.slab + raft.ribLen * RB.ribW * (RB.rib - RB.slab)).toFixed(1)} m³`], ['Cọc tre', 'Ø60–80, L2.5', `${RB.total} cọc`]], 4.5, 1.55);
    });

    // ---- KC-08 ground beams, KC-09 roof beams, KC-10 beam details, KC-11 beam schedule
    add('KC-08', 'MẶT BẰNG KẾT CẤU DẦM MÓNG (−0.300)', '1:75', s => {
      base(s);
      beams.forEach((b, i) => beamBand(s, b, 0.22, `DM${i + 1} (220×400)`));
      colMarks(s, false); axesPlan(s, P, 26, 26); outerChains(s, P, 2);
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'MẶT BẰNG KẾT CẤU DẦM MÓNG');
      notesBox(s, DA.x0 + 2, DA.y1 - 26, ['- Dầm móng DM 220×400, mặt dầm −0.300, đáy −0.700; thép 2Ø16 trên + 2Ø16 dưới, đai Ø8a150 (a100 hai đầu).', '- Tường xây trực tiếp trên dầm móng; dầm hiên console đỡ cột hiên C3.', `- Tổng chiều dài dầm móng ≈ ${S2.groundBeam.toFixed(1)} m.`]);
      north(s, [DA.x1 - 10, DA.y0 + 14]);
    });
    add('KC-09', `MẶT BẰNG KẾT CẤU DẦM MÁI (+${E1.toFixed(3)})`, '1:75', s => {
      base(s);
      // only the lines that carry a roof tie beam: the corridor / PN3 wall (z 4), the Lavabo / WC wall (z 6.1) and the
      // WC1 / WC2 partition (x 12.51) have a ground beam only (owner's choice), shown dashed for reference
      for (const b of beams.filter(b => !b.tie)) { s.line(P(b.x0, b.z0), P(b.x1, b.z1), 0.18, '1.2 1'); const m = P((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); s.text([m[0] + 1, m[1] - 1], 'không giằng mái', 1.3, { bg: true, rot: b.alongX ? 0 : -90 }); }
      for (const b of roofBeams) beamBand(s, b, 0.22, `${b.porch ? b.id.replace('D', 'DH') : b.id} (220×${mm(b.h)})`);
      // span dimensions along every tie beam, between its supports (columns) and ends
      for (const b of roofBeams) { const sup = S2.cols.filter(c => near(b.alongX ? c.z : c.x, b.at) && (b.alongX ? c.x : c.z) >= b.a0 - 0.2 && (b.alongX ? c.x : c.z) <= b.a1 + 0.2).map(c => b.alongX ? c.x : c.z);
        const stops = [b.a0, ...sup, b.a1].sort((p, q) => p - q).filter((v, k, arr) => k === 0 || v - arr[k - 1] > 0.06), off = 0.42;   // merge a beam end with the column right at it
        if (b.alongX) chain(s, stops.map(v => P(v, b.at)), stops, P(b.a0, b.at + off)[1], true, 1.45); else chain(s, stops.map(v => P(b.at, v)), stops, P(b.at + off, b.a0)[0], false, 1.45); }
      colMarks(s, true); axesPlan(s, P, 26, 26); outerChains(s, P, 2); tankDims(s, P);
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'MẶT BẰNG KẾT CẤU DẦM MÁI');
      notesBox(s, DA.x0 + 2, DA.y1 - 30, [`- Mặt dầm giằng = mặt sàn mái +${E1.toFixed(3)}; dầm hiên DH mặt +${E3.toFixed(3)}, đáy +${PC.toFixed(3)}.`, '- Chiều cao dầm sơ bộ h = nhịp lớn nhất / 12 (≥ 300), bề rộng 220 bằng tường.', '- Nét đứt mảnh: tuyến chỉ có dầm móng, không có giằng mái (tường PN3 / hành lang, tường Lavabo / WC, vách WC1 / WC2).', '- Ô mái bằng đặt téc 1500 L (giữa mái hồi Tây, trên hành lang): kỹ sư kết cấu kiểm tra sàn + dầm đỡ.', '- Kích thước nhịp ghi dọc từng dầm, từ tim cột / đầu dầm (mm).', '- Chi tiết tiết diện KC-10, thống kê thép KC-11.']);
      north(s, [DA.x1 - 10, DA.y0 + 14]);
    });
    // ---- KC-09B: the flat-roof notch for the tank at 1:30 (owner's request: its dimensions), plan + section A-A
    add('KC-09B', 'CHI TIẾT Ô MÁI BẰNG ĐẶT TÉC NƯỚC', '1:40', s => {
      const k = 1000 / 40, RA = ROOF_ACCESS, X1 = RM.X1, ox = DA.x0 + 28, oy = DA.y0 + 34;
      const PX = (x: number) => ox + (X1 + 0.9 - x) * k, PY = (z: number) => oy + (FZ1 + 0.2 - z) * k, Q = (x: number, z: number): Pt => [PX(x), PY(z)];
      const R = (x0: number, z0: number, x1: number, z1: number, st: St) => { const a = Q(x0, z0), b = Q(x1, z1); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), st); };
      const tx = mx(TANK.x), tz0 = mz(TANK.z0), tz1 = mz(TANK.z1), tzc = (tz0 + tz1) / 2, sx0 = mx(SOLAR.x0), sx1 = mx(SOLAR.x1), sz0 = mz(SOLAR.z0), sz1 = mz(SOLAR.z1), stx = mx(SOLAR.tankX);
      const lz0 = mz(RA.LADDER[0]), lz1 = mz(RA.LADDER[1]), wz1 = mz(RA.WALK_Z1), hx0 = mx(RA.HATCH[0]), hx1b = mx(RA.HATCH[1]);
      // ---- plan
      s.text([ox, DA.y0 + 8], 'MẶT BẰNG Ô MÁI BẰNG (TL 1:40)', 2.4, { b: true });
      R(FX, FZ, X1, FZ1, { w: 0.45, fill: '#fff' });
      R(X1 - 0.1, FZ, X1, lz0 - 0.03, { w: 0.3, fill: 'url(#hw)' }); R(X1 - 0.1, lz1 + 0.03, X1, FZ1, { w: 0.3, fill: 'url(#hw)' });
      R(FX, FZ, X1 - 0.1, FZ + 0.1, { w: 0.3, fill: 'url(#hw)' }); R(FX, FZ1 - 0.1, X1 - 0.1, FZ1, { w: 0.3, fill: 'url(#hw)' });
      s.line(Q(FX, FZ), Q(FX, FZ1), 0.8);                                                                     // gable wall (cut face of the roof)
      s.line(Q(hx1, FZ - 0.3), Q(hx1, FZ1 + 0.3), 0.2, '2 1'); s.text([PX(hx1) + 0.8, PY(FZ1 + 0.25)], 'mặt tường hồi Tây', 1.4);
      R(FX + 0.02, FZ + 0.1, X1 - 0.1, wz1, { w: 0.2, dash: '1 0.6' }); s.text([PX((FX + X1) / 2), PY((FZ + 0.1 + wz1) / 2) + 0.6], 'LỐI ĐI LƯỚI THÉP', 1.5, { a: 'middle', bg: true });
      R(mx(TANK.x0), tz0, mx(TANK.x1), tz1, { w: 0.4 }); s.line(Q(tx, tz0), Q(tx, tz1), 0.12, '3 1 0.6 1');
      for (const dx of [-0.55, 0.55]) for (const dz of [-0.8, 0.8]) R(tx + dx - 0.03, tzc + dz - 0.03, tx + dx + 0.03, tzc + dz + 0.03, { w: 0.2, fill: '#000' });
      s.text([PX(tx), PY(tzc) - 1], 'TÉC INOX 1500 L', 1.6, { a: 'middle', b: true, bg: true }); s.text([PX(tx), PY(tzc) + 2], 'Φ1140 × L1750', 1.4, { a: 'middle', bg: true });
      R(sx0, sz0, sx1, sz1, { w: 0.3, dash: '1.5 0.6' }); s.line(Q(stx, sz0), Q(stx, sz1), 0.4);
      for (let i = 1; i < 10; i++) { const z = sz0 + (sz1 - sz0) * i / 10; s.line(Q(stx + 0.15, z), Q(sx1, z), 0.1); }
      s.text([PX((stx + sx1) / 2), PY((sz0 + sz1) / 2)], 'BÌNH NLMT', 1.5, { a: 'middle', b: true, bg: true });
      s.circle(Q(mx(ROOF_DRAIN.x), mz(ROOF_DRAIN.z)), 0.08 * k, { w: 0.3, fill: '#fff' }); s.text([PX(mx(ROOF_DRAIN.x)) - 2.5, PY(mz(ROOF_DRAIN.z)) - 2.5], 'phễu thu Ø90', 1.3, { bg: true });
      s.line(Q(hx0, FZ), Q(hx1b, FZ), 1.0); s.text([PX((hx0 + hx1b) / 2), PY(FZ) + 4], `cửa thăm mái ${mm(hx1b - hx0)}×${mm(RA.HATCH_TOP)}`, 1.4, { a: 'middle', bg: true });
      R(mx(14) + 0.75, lz0, mx(14) + 0.81, lz1, { w: 0.3, fill: '#000' }); s.text([PX(mx(14) + 0.85) - 1, PY((lz0 + lz1) / 2) + 0.5], 'thang', 1.4, { a: 'end' });
      // chains: along x above (equipment) and below (hatch), along z on the east side (walkway, tank, solar) and west (ladder)
      const xa = [FX, mx(TANK.x0), mx(TANK.x1), sx0, stx, sx1, hx1, X1];
      chain(s, xa.map(x => Q(x, FZ1)), xa, PY(FZ1) - 7, true, 1.6);
      dim(s, Q(FX, FZ1), Q(X1, FZ1), PY(FZ1) - 13, `${mm(X1 - FX)}`, { sz: 1.7 });
      const xb = [FX, hx0, hx1b, hx1, X1]; chain(s, xb.map(x => Q(x, FZ)), xb, PY(FZ) + 9, true, 1.6);
      const za = [FZ, FZ + 0.1, wz1, sz0, tz0, tz1, sz1, FZ1 - 0.1, FZ1]; chain(s, za.map(z => Q(FX, z)), za, PX(FX) + 8, false, 1.5);
      dim(s, Q(FX, FZ), Q(FX, FZ1), PX(FX) + 15, `${mm(FZ1 - FZ)}`, { sz: 1.7 });
      const zb = [FZ, lz0, lz1, FZ1]; chain(s, zb.map(z => Q(X1, z)), zb, PX(X1) - 9, false, 1.6);
      // setting-out from the house: facade (z 0) and the gable wall face (x 14)
      // ---- section A-A along x through the tank centre
      const ox2 = DA.x0 + 205, SXc = (x: number) => ox2 + (X1 + 0.9 - x) * k, sy0 = DA.y0 + 34 + 2.95 * k, SY = (y: number) => sy0 - (y - E1) * k, H = (x: number) => E1 + Math.max(0, Math.min(RM.X1 - x, (RM.Z1 - RM.Z0) / 2)) * RM.t;
      s.text([ox2, DA.y0 + 8], 'MẶT CẮT A-A (DỌC NHÀ, QUA TÂM TÉC) (TL 1:40)', 2.4, { b: true });
      s.rect(SXc(X1), SY(E1), (X1 - FX + 0.6) * k, 0.12 * k, { w: 0.4, fill: 'url(#hc)' });
      s.rect(SXc(X1), SY(E1 + 0.3), 0.1 * k, 0.3 * k, { w: 0.4, fill: 'url(#hw)' });
      s.rect(SXc(FX), SY(H(FX)), 0.1 * k, (H(FX) - E1) * k, { w: 0.4, fill: 'url(#hw)' });
      s.line([SXc(FX), SY(H(FX))], [SXc(FX - 0.6), SY(H(FX - 0.6))], 0.5); s.text([SXc(FX - 0.3) - 1, SY(H(FX - 0.3)) - 2], 'mái ngói', 1.4, { a: 'end' });
      s.line([SXc(hx1), SY(E1 - 0.12)], [SXc(hx1), SY(E1 - 0.5)], 0.4); s.line([SXc(hx1 - 0.2), SY(E1 - 0.12)], [SXc(hx1 - 0.2), SY(E1 - 0.5)], 0.4); s.text([SXc(hx1 - 0.1), SY(E1 - 0.5) + 3], 'tường hồi', 1.3, { a: 'middle' });
      const TB = TANK.bottom, r = 0.57;
      for (const dx of [-0.55, 0.55]) s.line([SXc(tx + dx), SY(E1)], [SXc(tx + dx), SY(TB)], 0.5);
      s.line([SXc(tx - 0.58), SY(TB)], [SXc(tx + 0.58), SY(TB)], 0.6); s.line([SXc(tx - 0.55), SY(E1 + 0.52)], [SXc(tx + 0.55), SY(E1 + 0.52)], 0.3);
      s.circle([SXc(tx), SY(TB + r)], r * k, { w: 0.45, fill: '#fff' }); s.text([SXc(tx), SY(TB + r) + 0.6], 'TÉC Φ1140', 1.5, { a: 'middle', b: true });
      const sy = SOLAR.tankY, fy = E1 + 0.35;
      s.circle([SXc(stx), SY(sy)], 0.235 * k, { w: 0.4, fill: '#fff' }); s.line([SXc(stx + 0.12), SY(sy - 0.12)], [SXc(mx(SOLAR.footX)), SY(fy)], 0.8);
      s.line([SXc(stx), SY(E1)], [SXc(stx), SY(sy - 0.2)], 0.3); s.line([SXc(mx(SOLAR.footX)), SY(E1)], [SXc(mx(SOLAR.footX)), SY(fy)], 0.3); s.text([SXc((stx + mx(SOLAR.footX)) / 2), SY((sy + fy) / 2) - 2], 'ống chân không', 1.3, { a: 'middle' });
      for (const [v, note] of [[E1, 'mặt sàn mái bằng'], [E1 + 0.3, 'đỉnh tường chắn'], [TB, 'đáy téc'], [TB + 2 * r, 'đỉnh téc'], [sy, 'trục bình NLMT'], [H(FX), 'tường hồi chỗ cắt mái']] as [number, string][])
        level(s, [SXc(X1) - 4, SY(v)], v, -1, note);
      chain(s, [E1, E1 + 0.3, TB, TB + 2 * r].map(v => [SXc(X1) - 5, SY(v)] as Pt), [E1, E1 + 0.3, TB, TB + 2 * r], SXc(X1) - 42, false, 1.5);
      chain(s, [X1, tx + 0.55, tx - 0.55, FX].map(x => [SXc(x), SY(E1 - 0.12)] as Pt), [X1, tx + 0.55, tx - 0.55, FX], SY(E1 - 0.12) + 8, true, 1.5);
      notesBox(s, DA.x0 + 2, DA.y0 + 178, [
        `- Ô mái bằng khoét giữa mái hồi Tây, trên cửa hành lang; mép Nam cách mặt tiền ${mm(FZ - mz(0))}.`, `- Kích thước ${mm(X1 - FX)} × ${mm(FZ1 - FZ)} (tới mép ngói); sàn BTCT dày 120,`, `  mặt +${E1.toFixed(3)}, đánh dốc 1 % về phễu thu Ø90.`,
        '- Tường chắn mái 100 cao 300 ba phía, để trống chỗ thang lên;', '  tường hồi bịt mặt cắt của mái ngói.',
        '- Téc inox 1500 L nằm ngang Φ1140 × L1750 trên chân thép', `  1100 × 1600; đáy téc +${TB.toFixed(3)} (cao ${mm(TB - E1)} trên mặt sàn).`,
        `- Bình NLMT ~180 L quay hướng Tây: bình chứa Φ470 dài ${mm(sz1 - sz0)},`, `  trục +${sy.toFixed(3)}; ống chân không vươn ${mm(mx(SOLAR.footX) - stx)} về phía Tây.`,
        `- Lối đi lưới thép rộng ${mm(wz1 - FZ - 0.1)} dọc phía Nam; cửa thăm mái`, `  ${mm(hx1b - hx0)} × ${mm(RA.HATCH_TOP)} trên tường hồi; thang thép ngoài mép mái.`,
        '- Téc đầy ≈ 1.7 tấn trên sàn phía trên hành lang: kỹ sư kết cấu', '  kiểm tra sàn và dầm đỡ chân téc.'], 'GHI CHÚ:');
      north(s, [DA.x1 - 10, DA.y0 + 14]);
    });
    add('KC-10', 'CHI TIẾT DẦM', '1:10 / 1:30', s => {
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], 'CHI TIẾT DẦM');
      const types = [{ t: 'DM', b: 0.22, h: 0.4, ...{ d: 16, top: 2, bot: 2, st: 8, a: 150 }, note: 'dầm móng, mặt −0.300' }, { t: 'D (h300)', b: 0.22, h: 0.3, ...bar(0.3, false), note: 'dầm giằng mái' }, { t: 'D (h>300)', b: 0.22, h: 0.4, ...bar(0.4, false), note: 'dầm nhịp lớn (h theo KC-09)' }, { t: 'DH', b: 0.22, h: 0.3, ...bar(0.3, true), note: 'dầm hiên (lõi), bọc phào' }];
      types.forEach((ty, i) => { const cx = DA.x0 + 40 + i * 78; rcSec(s, cx, DA.y0 + 50, ty.b, ty.h, 100, [ty.top, ty.d], [ty.bot, ty.d], `Ø${ty.st}a${ty.a}`, `DẦM ${ty.t}`); s.text([cx, DA.y0 + 50 + ty.h * 50 + 12], ty.note, 1.6, { a: 'middle' });
        s.text([cx, DA.y0 + 50 + ty.h * 50 + 15.5], `${ty.top}Ø${ty.d} trên · ${ty.bot}Ø${ty.d} dưới · đai Ø${ty.st}a${ty.a}`, 1.6, { a: 'middle' }); });
      // typical span elevation (1:30)
      const k = 1000 / 30, L = 4.0, ox = DA.x0 + 60, oy = DA.y0 + 150, X = (a: number) => ox + a * k, Y = (y: number) => oy - y * k;
      s.rect(X(0), Y(0.3), L * k, 0.3 * k, { w: 0.4 }); for (const a of [0, L]) s.rect(X(a) - 0.11 * k, Y(0.9), 0.22 * k, 1.5 * k, { w: 0.3 });
      s.line([X(-0.08), Y(0.27)], [X(L + 0.08), Y(0.27)], 0.35); s.line([X(-0.08), Y(0.03)], [X(L + 0.08), Y(0.03)], 0.35);
      for (const [a0] of [[-0.08], [L + 0.08]]) { s.line([X(a0), Y(0.27)], [X(a0), Y(0.0)], 0.35); }
      let a = 0.05; while (a < L - 0.04) { s.line([X(a), Y(0.28)], [X(a), Y(0.02)], 0.12); a += (a < L / 4 || a > L * 3 / 4) ? 0.1 : 0.2; }
      chain(s, [0, L / 4, L * 3 / 4, L].map(v => [X(v), Y(0)] as Pt), [0, L / 4, L * 3 / 4, L], Y(0) + 8, true);
      s.text([X(L / 8), Y(0) + 13], 'đai a100', 1.6, { a: 'middle' }); s.text([X(L / 2), Y(0) + 13], 'đai a150 / a200', 1.6, { a: 'middle' }); s.text([X(L * 7 / 8), Y(0) + 13], 'đai a100', 1.6, { a: 'middle' });
      s.text([X(L / 2), Y(0.9) - 4], 'BỐ TRÍ ĐAI DẦM ĐIỂN HÌNH (L/4 - L/2 - L/4), THÉP NEO VÀO CỘT ≥ 30d', 2.2, { a: 'middle', b: true });
      s.text([X(L) + 14, Y(0.15)], 'nhịp dầm L (ghi theo từng dầm KC-11)', 1.7);
    });
    const beamGroups = (ground: boolean) => (ground ? beams : roofBeams).map((b, i) => { const sp = ground ? { d: 16, top: 2, bot: 2, st: 8, a: 150 } : bar(b.h, b.porch), h = ground ? 0.4 : b.h, Lb = Math.round((b.len + 0.6) * 1000), ns = Math.ceil(b.len / 2 / 0.1) + Math.ceil(b.len / 2 / (sp.a / 1000)) + 1, Ls = Math.round((2 * (0.17 + h - 0.05) + 0.16) * 1000);
      return { name: `${ground ? 'DM' + (i + 1) : (b.porch ? b.id.replace('D', 'DH') : b.id)} L=${b.len.toFixed(2)}`, bars: [{ no: '1', shape: `thẳng, neo 2×300`, d: sp.d, L: Lb, n1: sp.top, n: sp.top }, { no: '2', shape: `thẳng, neo 2×300`, d: sp.d, L: Lb, n1: sp.bot, n: sp.bot }, { no: '3', shape: `□ 170×${mm(h - 0.05)} + móc`, d: sp.st, L: Ls, n1: ns, n: ns }] }; });
    add('KC-11', 'THỐNG KÊ CỐT THÉP DẦM', '—', s => {
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], 'BẢNG THỐNG KÊ CỐT THÉP DẦM MÁI, DẦM HIÊN');
      const gr = beamGroups(false), half = Math.ceil(gr.length / 2);
      const r1 = sched(s, DA.x0 + 2, DA.y0 + 14, gr.slice(0, half), 3.4, 161), r2 = sched(s, DA.x0 + 166, DA.y0 + 14, gr.slice(half), 3.4, 161);
      void r1; void r2;
      const tot = gr.reduce((a, g) => a + g.bars.reduce((b, x) => b + x.L / 1000 * x.n * kgm(x.d), 0), 0), totG = beamGroups(true).reduce((a, g) => a + g.bars.reduce((b, x) => b + x.L / 1000 * x.n * kgm(x.d), 0), 0);
      const vol = roofBeams.reduce((a, b) => a + b.len * 0.22 * (b.h - 0.1), 0), volG = beams.reduce((a, b) => a + b.len * 0.22 * 0.4, 0);
      table(s, DA.x0 + 2, DA.y1 - 28, [{ t: 'TỔNG HỢP', w: 90 }, { t: 'THÉP (kg)', w: 30, a: 'end' }, { t: 'BÊ TÔNG (m³)', w: 30, a: 'end' }], [['Dầm mái + dầm hiên (bê tông trừ phần sàn 100)', tot.toFixed(1), vol.toFixed(2)], ['Dầm móng DM 220×400 (cùng tuyến)', totG.toFixed(1), volG.toFixed(2)], ['Cộng (+2 % hao hụt thép)', ((tot + totG) * 1.02).toFixed(1), (vol + volG).toFixed(2)]], 4.5, 1.6);
    });

    // ---- KC-12 roof slab steel, KC-13 slab schedule
    const slabs = [...RF.slabs.map(q => ({ r: [Math.min(q.x0, q.x1), Math.min(q.z0, q.z1), Math.max(q.x0, q.x1), Math.max(q.z0, q.z1)] as R4, y: q.y, t: 0.1 })),
      { r: [FX, FZ, RM.X1 - 0.08, FZ1] as R4, y: E1, t: 0.12 }, { r: [mx(10.84), mz(6.15), mx(13.78), mz(8.8)] as R4, y: WC_CEIL + 0.1, t: 0.1 }].map((q, i) => {
      const w = q.r[2] - q.r[0], dd = q.r[3] - q.r[1], eave = Math.min(w, dd) < 0.75;
      return { ...q, id: `S${i + 1}`, w, dd, eave, name: eave ? 'mái đua' : q.t > 0.1 ? 'mái bằng (đặt téc)' : q.y < 3 ? 'sàn WC (gác)' : Math.abs(q.y - E3) < 0.01 ? 'sàn mái sảnh' : 'sàn mái' };
    });
    add('KC-12', 'MẶT BẰNG KẾT CẤU SÀN MÁI, SÀN WC', '1:75', s => {
      base(s);
      for (const q of slabs) {
        const fill = q.eave ? 'url(#hl)' : q.y < 3 ? 'url(#hd)' : q.t > 0.1 ? 'url(#hc)' : '#fff';
        box(s, q.r, { w: 0.3, fill: fill === '#fff' ? '#fff' : fill });
        const c = P((q.r[0] + q.r[2]) / 2, (q.r[1] + q.r[3]) / 2);
        if (!q.eave) { s.rect(c[0] - 9, c[1] - 3.4, 18, 6.8, { w: 0.15, fill: '#fff' }); s.text([c[0], c[1] - 0.6], `${q.id} · ${q.name}`, 1.6, { a: 'middle', b: true }); s.text([c[0], c[1] + 2.3], `dày ${mm(q.t)}, mặt +${q.y.toFixed(3)}`, 1.4, { a: 'middle' }); }
        else { s.text(q.w < q.dd ? [c[0], c[1]] : [c[0], c[1] + 0.6], q.id, 1.4, { a: 'middle', b: true, bg: true, rot: q.w < q.dd ? -90 : 0 }); }
        if (!q.eave && q.w > 1.2 && q.dd > 1.2) {   // representative bars: one bottom bar each way + a top cap bar over the edge beam
          const xm = (q.r[0] + q.r[2]) / 2, zm = (q.r[1] + q.r[3]) / 2;
          s.line(P(q.r[0] + 0.1, zm - 0.6), P(q.r[2] - 0.1, zm - 0.6), 0.35); s.line(P(xm + 0.6, q.r[1] + 0.1), P(xm + 0.6, q.r[3] - 0.1), 0.35);
          const t1 = P(q.r[2] - 0.6, zm - 0.6), t2 = P(xm + 0.6, q.r[3] - 0.6); s.text([t1[0], t1[1] - 0.8], 'Ø8a150', 1.4, { bg: true }); s.text([t2[0] + 0.8, t2[1]], 'Ø8a150', 1.4, { rot: -90, bg: true });
        }
      }
      colMarks(s, false); axesPlan(s, P, 26, 26); outerChains(s, P, 2); tankDims(s, P);
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 4], 'MẶT BẰNG KẾT CẤU SÀN MÁI, SÀN WC');
      notesBox(s, DA.x0 + 2, DA.y1 - 32, ['- Sàn mái BTCT dày 100, thép 2 lớp Ø8a150 hai phương; thép mũ Ø10a150 dài 1200 qua các dầm.', '- Mái đua (gạch chéo thưa): BTCT 100 vươn 540 + phào 60, thép trên Ø10a150 neo vào sàn ≥ 600, thép phân bố Ø8a200.', `- Mái bằng góc WC dày 120 (đặt téc), sàn WC +${WC_CEIL.toFixed(3)} dày 100 (gác để đồ).`, '- Đổ liền khối với dầm giằng; chừa ô thoát nước mưa tại đầu ống Ø90.']);
      north(s, [DA.x1 - 10, DA.y0 + 14]);
    });
    add('KC-13', 'THỐNG KÊ CỐT THÉP SÀN', '—', s => {
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 6], 'BẢNG THỐNG KÊ CỐT THÉP SÀN');
      const groups = slabs.map(q => {
        if (q.eave) { const long = Math.max(q.w, q.dd), short = Math.min(q.w, q.dd), n1 = Math.floor(long / 0.15) + 1, n2 = Math.floor(short / 0.2) + 1;
          return { name: `${q.id} ${q.name}`, bars: [{ no: '1', shape: `trên, ${mm(short)} + neo 600`, d: 10, L: Math.round((short + 0.6) * 1000), n1, n: n1 }, { no: '2', shape: `phân bố ${mm(long)}`, d: 8, L: Math.round(long * 1000), n1: n2, n: n2 }] }; }
        const nx = Math.floor(q.dd / 0.15) + 1, nz = Math.floor(q.w / 0.15) + 1;
        return { name: `${q.id} ${q.name}`, bars: [{ no: '1', shape: `phương x ${mm(q.w - 0.03)}`, d: 8, L: Math.round((q.w - 0.03) * 1000), n1: nx, n: 2 * nx }, { no: '2', shape: `phương z ${mm(q.dd - 0.03)}`, d: 8, L: Math.round((q.dd - 0.03) * 1000), n1: nz, n: 2 * nz }] };
      });
      const capL = beams.filter(b => !b.porch).reduce((a, b) => a + b.len, 0), ncap = Math.ceil(capL / 0.15);
      groups.push({ name: 'Thép mũ qua dầm', bars: [{ no: '3', shape: 'mũ 1200, móc 2×80', d: 10, L: 1360, n1: ncap, n: ncap }] });
      const half = Math.ceil(groups.length / 2);
      sched(s, DA.x0 + 2, DA.y0 + 16, groups.slice(0, half), 4, 161); sched(s, DA.x0 + 166, DA.y0 + 16, groups.slice(half), 4, 161);
      const vol = slabs.reduce((a, q) => a + q.w * q.dd * q.t, 0);
      s.text([DA.x0 + 2, DA.y1 - 8], `Bê tông sàn B22.5 ≈ ${vol.toFixed(2)} m³ (gồm mái đua, mái bằng, sàn WC). Thép chưa kể hao hụt 2 %.`, 1.9, { b: true });
    });

    // ---- KC-14 lintels: plan + details + schedule
    const wallT = (o: { rect: R4 }) => { const w = WALLS.find(w2 => ovl(w2, o.rect)); return w ? Math.min(w[2] - w[0], w[3] - w[1]) : 0.2; };
    const lints = [...doors.map(o => ({ code: o.code, w: o.span[1] - o.span[0], otop: doorTop(o), rect: doorRect(o), axis: o.spec.axis, mid: (o.span[0] + o.span[1]) / 2, at: o.spec.at })),
      ...wins.map(o => ({ code: o.code, w: o.w, otop: o.rect[5], rect: o.rect.slice(0, 4) as R4, axis: (o.alongX ? 'x' : 'z') as 'x' | 'z', mid: o.alongX ? (o.rect[0] + o.rect[2]) / 2 : (o.rect[1] + o.rect[3]) / 2, at: o.alongX ? (o.rect[1] + o.rect[3]) / 2 : (o.rect[0] + o.rect[2]) / 2 }))]
      .map(l => { const t = Math.round(wallT(l) * 100) / 100, L = l.w + 0.4, big = l.w > 1.5; const typ = t < 0.15 ? 'LT3' : big ? 'LT2' : 'LT1';
        const sp = typ === 'LT1' ? { h: 0.15, top: [2, 10], bot: [2, 12], st: 'Ø6a150' } : typ === 'LT2' ? { h: 0.2, top: [2, 12], bot: [2, 14], st: 'Ø6a150' } : { h: 0.15, top: [0, 10], bot: [2, 10], st: 'Ø6a200' };
        return { ...l, t, L, typ, ...sp }; });
    add('KC-14', 'MẶT BẰNG, CHI TIẾT VÀ THỐNG KÊ LANH TÔ', '1:100 / 1:10', s => {
      const k = 10, Pl = planFn(DA.x0 + 92, DA.y0 + 80, (PXmin + PXmax) / 2, (PZmin + PZmax) / 2, k);
      heading(s, [DA.x0 + 92, DA.y0 + 6], 'MẶT BẰNG LANH TÔ');
      for (const r of wallPieces) { const a = Pl(r[0], r[1]), b = Pl(r[2], r[3]); s.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), { w: 0.25 }); }
      for (const l of lints) { const a0 = l.mid - l.L / 2, a1 = l.mid + l.L / 2, t = l.t / 2 + 0.03;
        const [p, q] = l.axis === 'x' ? [Pl(mx(a0), mz(l.at - t)), Pl(mx(a1), mz(l.at + t))] : [Pl(mx(l.at - t), mz(a0)), Pl(mx(l.at + t), mz(a1))];
        s.rect(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]), { w: 0.3, fill: 'url(#hc)' });
        const c = l.axis === 'x' ? Pl(mx(l.mid), mz(l.at) + (l.at < 4.5 ? -0.55 : 0.55)) : Pl(mx(l.at) + (l.at < 7 ? -0.6 : 0.6), mz(l.mid));
        s.text([c[0], c[1] + 0.6], `${l.typ}-${l.code}`, 1.5, { a: 'middle', b: true, bg: true }); }
      // typical sections
      const spec = [{ t: 'LT1', b: 0.2, h: 0.15, top: [2, 10] as [number, number], bot: [2, 12] as [number, number], st: 'Ø6a150', note: 'tường 200, nhịp ≤ 1500' }, { t: 'LT2', b: 0.2, h: 0.2, top: [2, 12] as [number, number], bot: [2, 14] as [number, number], st: 'Ø6a150', note: 'tường 200, nhịp > 1500' }, { t: 'LT3', b: 0.1, h: 0.15, top: [1, 10] as [number, number], bot: [2, 10] as [number, number], st: 'Ø6a200', note: 'tường 100' }];
      spec.forEach((sp, i) => { const cx = DA.x0 + 215 + i * 45; rcSec(s, cx, DA.y0 + 35, sp.b, sp.h, 100, sp.top, sp.bot, sp.st, sp.t, 0, 0.02); s.text([cx, DA.y0 + 35 + sp.h * 50 + 11], sp.note, 1.5, { a: 'middle' }); });
      // schedule
      const rows = lints.map(l => { const nst = Math.ceil(l.L / (l.typ === 'LT3' ? 0.2 : 0.15)) + 1, kg = (l.top[0] * kgm(l.top[1]) + l.bot[0] * kgm(l.bot[1])) * (l.L - 0.04) + nst * (2 * (l.t - 0.04 + l.h - 0.04) + 0.1) * kgm(6);
        return { l, kg, row: [`${l.typ}-${l.code}`, `${mm(l.t)}×${mm(l.h)}`, mm(l.L), `+${l.otop.toFixed(3)}`, `${l.bot[0]}Ø${l.bot[1]}${l.top[0] ? ` + ${l.top[0]}Ø${l.top[1]}` : ''}`, l.st, kg.toFixed(1)] }; });
      const ty = table(s, DA.x0 + 192, DA.y0 + 70, [{ t: 'KÝ HIỆU', w: 20 }, { t: 'b×h', w: 16, a: 'middle' }, { t: 'DÀI L', w: 14, a: 'end' }, { t: 'ĐÁY LT', w: 16, a: 'middle' }, { t: 'THÉP DỌC', w: 30 }, { t: 'ĐAI', w: 16 }, { t: 'kg', w: 14, a: 'end' }], [...rows.map(r => r.row), ['TỔNG', '', '', '', '', '', rows.reduce((a, r) => a + r.kg, 0).toFixed(1)]], 4.2, 1.5);
      s.text([DA.x0 + 192, ty + 6], `L = ô cửa + 2×200 gác lên tường; bê tông lanh tô ≈ ${lints.reduce((a, l) => a + l.L * l.t * l.h, 0).toFixed(2)} m³.`, 1.6);
      s.text([DA.x0 + 192, ty + 9.5], 'Lanh tô đổ tại chỗ hoặc đúc sẵn; đáy lanh tô = đỉnh ô cửa.', 1.6);
    });

    // ---- KC-00 cover + drawing list (first)
    kcs.unshift({ code: 'KC-00', title: 'DANH MỤC BẢN VẼ KẾT CẤU', scale: '—', draw: s => {
      s.text([(DA.x0 + DA.x1) / 2, DA.y0 + 40], 'HỒ SƠ THIẾT KẾ THI CÔNG', 6, { a: 'middle', b: true });
      s.text([(DA.x0 + DA.x1) / 2, DA.y0 + 50], 'PHẦN 2: KẾT CẤU', 5, { a: 'middle', b: true });
      s.text([(DA.x0 + DA.x1) / 2, DA.y0 + 58], `${meta.project} · ${meta.size}`, 3, { a: 'middle' });
      heading(s, [(DA.x0 + DA.x1) / 2, DA.y0 + 80], 'DANH MỤC BẢN VẼ');
      table(s, DA.x0 + 60, DA.y0 + 90, [{ t: 'STT', w: 14, a: 'middle' }, { t: 'KÝ HIỆU', w: 22, a: 'middle' }, { t: 'TÊN BẢN VẼ', w: 130 }, { t: 'TỈ LỆ', w: 30, a: 'middle' }],
        [['1', 'KC-00', 'DANH MỤC BẢN VẼ KẾT CẤU', '—'], ...list.map((r, i) => [String(i + 2), ...r])], 6.2, 2.0);
      s.text([DA.x0 + 60, DA.y1 - 10], 'Kết cấu sơ bộ dựng từ mô hình (cột, dầm, sàn, móng bè theo mặt bằng hiện tại) — kỹ sư kết cấu kiểm tra trước khi thi công.', 1.9, { i: true });
    } });
    return kcs;
  }
}

/** App entry: rasterise the SVG sheets at 300 dpi and download them as one PDF. */
export async function exportCadPdf(game: Game, onProgress: (s: string) => void, part: 'all' | 'dn' = 'all') {
  onProgress('Đang dựng bản vẽ kỹ thuật…');
  const svgs = buildCadSheets(game, part);
  const { pdfFromCanvases } = await import('./exportPdf');
  const canvases: HTMLCanvasElement[] = [];
  for (let i = 0; i < svgs.length; i++) {
    onProgress(`Đang dàn trang ${i + 1}/${svgs.length}…`);
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgs[i]); await img.decode();
    const c = document.createElement('canvas'); c.width = 4961; c.height = 3508; const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); canvases.push(c);
  }
  const blob = await pdfFromCanvases(canvases);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${part === 'dn' ? 'ban-ve-dien-nuoc' : 'ho-so-kien-truc-ket-cau'}-${new Date().toISOString().slice(0, 10)}.pdf`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
