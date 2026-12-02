// Front gate, driveway and carport (owner's request): a 3.6 m car gate with a small tiled roof on the ancestor-room side
// of the plot (north, right-hand side seen from the road) on the lưu không line, a paved driveway from the road along the
// north boundary wall (on the red line, layout.ts NORTH_LINE), and a carport (mái che ô tô) beside the porch / ancestor
// room with a car under it.
// Built in WORLD coords from default plan coords mapped with mx / mz; part of the site, so it is never mirrored.
import * as THREE from 'three';
import type { Rect } from './house';

export interface GateOpts { mx: (x: number) => number; mz: (z: number) => number; ground: number;
  /** x of the plot's front line (lưu không limit) and the road edge */ front: number; roadEdge: number;
  colors: { roof: number; column: number; wall: number } }

/** Clear opening of the gate = the driveway (default plan z): z1 is the north boundary wall's inner face. */
export const GATE = { z0: 6.2, z1: 9.8, PILLAR: 0.4 };
/** Carport beside the porch / ancestor room (default plan coords): zW the wall side (low), zG the yard side (high). */
export const CARPORT = { x0: -7.4, x1: -1.0, zW: 9.8, zG: 6.0, hLow: 2.65, hHigh: 2.95 };

export function buildGateCarport(o: GateOpts): { group: THREE.Group; solids: Rect[] } {
  const G = new THREE.Group(), solids: Rect[] = [], Y = o.ground;
  const std = (c: number | string, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal });
  const edge = new THREE.LineBasicMaterial({ color: 0x444444, transparent: true, opacity: 0.35 });
  /** Axis-aligned box from plan extents (mapped) and heights; solid: record a collision box. */
  const box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, m: THREE.Material, solid = false, edges = true) => {
    const a = o.mx(x0) - 7, b = o.mx(x1) - 7, c = o.mz(z0) - 4.5, d = o.mz(z1) - 4.5;
    const g = new THREE.BoxGeometry(Math.abs(b - a), y1 - y0, Math.abs(d - c)), me = new THREE.Mesh(g, m); me.position.set((a + b) / 2, (y0 + y1) / 2, (c + d) / 2); G.add(me);
    if (edges) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), edge); e.position.copy(me.position); G.add(e); }
    if (solid) solids.push({ x0: Math.min(a, b), x1: Math.max(a, b), z0: Math.min(c, d), z1: Math.max(c, d), y0, y1 });
    return me; };
  const W = (x: number, z: number) => [o.mx(x) - 7, o.mz(z) - 4.5] as const;

  // ---- driveway: concrete pavers from the road edge across the verge and the yard to the carport
  { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
    g.fillStyle = '#bdb8ae'; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(80,76,70,0.45)'; g.lineWidth = 2;
    for (let i = 0; i <= 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke(); }
    for (let j = 0; j <= 128; j += 64) { g.beginPath(); g.moveTo(0, j); g.lineTo(128, j); g.stroke(); }
    const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
    const pave = (x0: number, x1: number, z0: number, z1: number) => { const [a, cz0] = W(x0, z0), [b, cz1] = W(x1, z1), w = Math.abs(b - a), h = Math.abs(cz1 - cz0);
      const t = tex.clone(); t.needsUpdate = true; t.repeat.set(w / 0.8, h / 0.4);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 })); m.rotation.x = -Math.PI / 2; m.position.set((a + b) / 2, Y + 0.02, (cz0 + cz1) / 2); G.add(m); };
    pave(o.roadEdge + 0.15, o.front, GATE.z0, GATE.z1);
    pave(o.front, CARPORT.x1, GATE.z0, GATE.z1);
    box(o.front, GATE.z0 - 0.1, CARPORT.x1, GATE.z0, Y, Y + 0.06, std(0x9d988f), false, false);   // kerb on the yard side
  }

  // ---- gate: two pillars with caps, a small gable roof over the opening, two swing leaves standing open inwards
  { const P = GATE.PILLAR, xf = o.front, pillarM = std(o.colors.wall), capM = std(o.colors.column), H = 2.5;
    for (const [z0, z1] of [[GATE.z0 - P, GATE.z0], [GATE.z1, GATE.z1 + P]]) {
      box(xf - P / 2, z0, xf + P / 2, z1, Y, Y + H, pillarM, true);
      box(xf - P / 2 - 0.04, z0 - 0.04, xf + P / 2 + 0.04, z1 + 0.04, Y + H, Y + H + 0.08, capM);
      box(xf - P / 2 - 0.02, z0 - 0.02, xf + P / 2 + 0.02, z1 + 0.02, Y, Y + 0.35, capM); }
    // beam across the opening and the roof (ridge along z, slopes facing the road and the house)
    box(xf - 0.15, GATE.z0 - P, xf + 0.15, GATE.z1 + P, Y + H + 0.08, Y + H + 0.3, capM);
    const roofM = std(o.colors.roof, 0.6), half = 0.75, rise = 0.42, zA = GATE.z0 - P - 0.45, zB = GATE.z1 + P + 0.45, L = Math.abs(o.mz(zB) - o.mz(zA));
    const [cx] = W(xf, 0), cz = (o.mz(zA) + o.mz(zB)) / 2 - 4.5, yE = Y + H + 0.3, ang = Math.atan2(rise, half), sl = Math.hypot(half, rise);
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(sl + 0.04, 0.06, L), roofM); m.rotation.z = -s * ang; m.position.set(cx + s * half / 2, yE + rise / 2, cz); G.add(m);
      const fas = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, L), capM); fas.position.set(cx + s * (half + 0.02), yE - 0.02, cz); G.add(fas); }
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, L, 10), std(0x1d2230, 0.6)); ridge.rotation.x = Math.PI / 2; ridge.position.set(cx, yE + rise + 0.02, cz); G.add(ridge);
    for (const z of [zA, zB]) { const [, wz] = W(xf, z); const tri = new THREE.Shape(); tri.moveTo(-half, 0); tri.lineTo(half, 0); tri.lineTo(0, rise); tri.lineTo(-half, 0);
      const gm = new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshStandardMaterial({ color: o.colors.column, side: THREE.DoubleSide })); gm.position.set(cx, yE, wz); G.add(gm); }
    // leaves: dark metal frame with vertical bars, each half the opening, opened 90° inwards along the driveway edges
    const metal = std(0x2a2c30, 0.45, 0.6), LW = (GATE.z1 - GATE.z0) / 2, LH = 1.9;
    for (const [hz, dir] of [[GATE.z0 + 0.05, 1], [GATE.z1 - 0.05, -1]] as const) {
      const x0 = xf + P / 2 + 0.02, x1 = x0 + LW, zz = hz + dir * 0.02;
      box(x0, zz - 0.02, x1, zz + 0.02, Y + 0.08, Y + 0.14, metal, false, false); box(x0, zz - 0.02, x1, zz + 0.02, Y + LH - 0.06, Y + LH, metal, false, false);
      box(x0, zz - 0.02, x1, zz + 0.02, Y + LH * 0.55, Y + LH * 0.55 + 0.05, metal, false, false);
      for (let x = x0; x <= x1 + 1e-6; x += LW / 12) box(x - 0.012, zz - 0.012, x + 0.012, zz + 0.012, Y + 0.08, Y + LH, metal, false, false); }
  }

  // ---- front fence on the lưu không line (owner's reference photo): a low white wall with a coping, topped by black
  // iron railings (vertical bars, a band of diamonds under the top rail, spear tips), black posts; a white masonry pillar
  // at the south corner, running on to the car gate's pillar
  { const xf = o.front, wallM = std(o.colors.wall), capM = std(o.colors.column), iron = std(0x1f2124, 0.45, 0.55);
    const WALL = 0.6, TOP = 1.8, z1 = GATE.z0 - GATE.PILLAR;
    const pillar = (za: number, zb: number) => { box(xf - 0.2, za, xf + 0.2, zb, Y, Y + 2.2, wallM, true); box(xf - 0.24, za - 0.04, xf + 0.24, zb + 0.04, Y + 2.2, Y + 2.28, capM);
      box(xf - 0.22, za - 0.02, xf + 0.22, zb + 0.02, Y, Y + 0.35, capM); const [wx, wz] = W(xf, (za + zb) / 2);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), capM); ball.position.set(wx, Y + 2.39, wz); G.add(ball); };
    pillar(-1.7, -1.3);
    const railing = (za: number, zb: number) => {
      box(xf - 0.1, za, xf + 0.1, zb, Y, Y + WALL, wallM, true); box(xf - 0.14, za, xf + 0.14, zb, Y + WALL, Y + WALL + 0.06, capM);
      const yb = Y + WALL + 0.06;
      for (const y of [yb + 0.08, Y + TOP - 0.3, Y + TOP - 0.05]) box(xf - 0.02, za, xf + 0.02, zb, y, y + 0.035, iron, false, false);
      const n = Math.max(1, Math.round((zb - za) / 1.9));
      for (let k = 0; k <= n; k++) { const z = za + (zb - za) * k / n; box(xf - 0.035, z - 0.035, xf + 0.035, z + 0.035, yb, Y + TOP + 0.08, iron, false, false); }
      for (let z = za + 0.06; z < zb - 0.03; z += 0.12) { box(xf - 0.009, z - 0.009, xf + 0.009, z + 0.009, yb, Y + TOP - 0.3, iron, false, false);
        const [wx, wz] = W(xf, z), tip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.07, 6), iron); tip.position.set(wx, Y + TOP - 0.015 + 0.04, wz); G.add(tip);
        box(xf - 0.009, z - 0.009, xf + 0.009, z + 0.009, Y + TOP - 0.05, Y + TOP, iron, false, false); }
      // diamonds between the two upper rails
      const dy = 0.25, mid = Y + TOP - 0.3 + 0.035 + (dy - 0.035) / 2, L = Math.hypot(0.125, dy - 0.04);
      for (let z = za + 0.125; z < zb - 0.1; z += 0.25) for (const sgn of [-1, 1]) for (const off of [-0.0625, 0.0625]) {
        const [wx, wz] = W(xf, z + off), m = new THREE.Mesh(new THREE.BoxGeometry(0.012, L, 0.012), iron);
        m.rotation.x = sgn * off > 0 ? Math.atan2(0.125, dy) : -Math.atan2(0.125, dy); m.position.set(wx, mid, wz); G.add(m); }
      const [a1, c1] = W(xf - 0.12, za), [b1, d1] = W(xf + 0.12, zb); solids.push({ x0: Math.min(a1, b1), x1: Math.max(a1, b1), z0: Math.min(c1, d1), z1: Math.max(c1, d1), y0: Y, y1: Y + TOP }); };
    railing(-1.3, z1);   // continuous: no pedestrian gate, people come in by the driveway (owner's choice)
  }

  // ---- carport: steel posts on both sides, edge beams, purlins, a metal-sheet roof falling towards the boundary wall
  { const C = CARPORT, postM = std(0x3a3d42, 0.5, 0.5), roofM = std(o.colors.roof, 0.55, 0.2), trimM = std(o.colors.column);
    const xs = [C.x0 + 0.15, (C.x0 + C.x1) / 2, C.x1 - 0.15];
    const sg = Math.sign(C.zG - C.zW);   // from the wall towards the yard
    for (const x of xs) { box(x - 0.06, C.zG - sg * 0.18, x + 0.06, C.zG - sg * 0.06, Y, Y + C.hHigh, postM, true); box(x - 0.06, C.zW, x + 0.06, C.zW + sg * 0.12, Y, Y + C.hLow, postM, true); }
    const [a] = W(C.x0, 0), [b] = W(C.x1, 0), Lx = Math.abs(b - a) + 0.3, cx = (a + b) / 2;
    const [, z0w] = W(0, C.zW), [, z1w] = W(0, C.zG), span = Math.abs(z1w - z0w), drop = C.hHigh - C.hLow, ang = Math.atan2(drop, span), sl = Math.hypot(span, drop) + 0.3;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(Lx, 0.04, sl), roofM); roof.rotation.x = -Math.sign(z1w - z0w) * ang; /* high on the yard side, falling to the wall */ roof.position.set(cx, Y + (C.hLow + C.hHigh) / 2 + 0.12, (z0w + z1w) / 2); G.add(roof);
    for (let i = 0; i < 18; i++) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.03, sl), std(0x1f2533, 0.5)); r.rotation.copy(roof.rotation); r.position.set(a + (b - a) * (i + 0.5) / 18, roof.position.y + 0.03, roof.position.z); G.add(r); }
    for (const [z, h] of [[C.zG - sg * 0.12, C.hHigh], [C.zW + sg * 0.06, C.hLow]] as const) box(C.x0 - 0.05, z - 0.08, C.x1 + 0.05, z + 0.08, Y + h - 0.02, Y + h + 0.14, trimM);
    for (let k = 0; k <= 4; k++) { const x = C.x0 + (C.x1 - C.x0) * k / 4; const [wx] = W(x, 0), p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, span), postM); p.rotation.x = roof.rotation.x; p.position.set(wx, roof.position.y - 0.07, roof.position.z); G.add(p); }
    // gutter along the boundary wall
    const [gx0] = W(C.x0, 0), gutter = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, Lx, 12, 1, true, 0, Math.PI), std(0xd9d9d6, 0.4, 0.3));
    gutter.rotation.set(0, 0, Math.PI / 2); gutter.position.set(cx, Y + C.hLow - 0.02, z0w + Math.sign(z0w - z1w) * 0.08); G.add(gutter); void gx0;
  }

  // ---- a car under the carport (SUV, ~4.7 × 1.85 × 1.7)
  { const cx = -4.4, cz = 8.0, L = 4.7, Wd = 1.85, [wx, wz] = W(cx, cz), body = std(0xe9ebee, 0.25, 0.4), glass = std(0x22303d, 0.1, 0.3), dark = std(0x18191b, 0.8);
    const part = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.position.set(wx + x, Y + y, wz + z); G.add(me); return me; };
    part(L, 0.75, Wd, 0, 0.62, 0, body);
    part(L * 0.62, 0.55, Wd * 0.88, -0.2, 1.27, 0, glass);
    part(L * 0.6, 0.06, Wd * 0.86, -0.2, 1.57, 0, body);
    part(0.05, 0.1, Wd * 0.8, -L / 2 - 0.01, 0.7, 0, dark); part(0.05, 0.1, Wd * 0.8, L / 2 + 0.01, 0.7, 0, dark);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 20), dark); w.rotation.x = Math.PI / 2; w.position.set(wx + sx * L * 0.33, Y + 0.36, wz + sz * (Wd / 2 - 0.08)); G.add(w);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.27, 16), std(0xb8bcc2, 0.3, 0.8)); hub.rotation.x = Math.PI / 2; hub.position.copy(w.position); G.add(hub); }
    for (const sz of [-1, 1]) { part(0.04, 0.1, 0.32, -L / 2 - 0.01, 0.85, sz * 0.62, std(0xfff4d6, 0.2)); part(0.04, 0.1, 0.32, L / 2 + 0.01, 0.85, sz * 0.62, std(0xb3261e, 0.3)); }
    const [a, c] = W(cx - L / 2, cz - Wd / 2), [b, d] = W(cx + L / 2, cz + Wd / 2);
    solids.push({ x0: Math.min(a, b), x1: Math.max(a, b), z0: Math.min(c, d), z1: Math.max(c, d), y0: Y, y1: Y + 1.6 }); }

  return { group: G, solids };
}
