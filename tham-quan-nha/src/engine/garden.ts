// Japanese-style front garden (vườn kiểu Nhật, owner's request) in the front yard between the lưu không line and the
// porch steps, south of the outbuilding's footprint (the driveway runs along the north wall, gate.ts): stepping stones (đá bước) from the plot front to the steps, raked white gravel with a black-gravel
// border, a small pond with a rock rim and koi, stone lanterns (đèn đá, lit with the outdoor wall-light group), cloud-
// pruned podocarpus / bonsai-style trees (tùng la hán), rock groupings and clipped shrubs. Kept south of the
// outbuilding's footprint (layout.ts ANNEX) so it fits whether that is shown or not.
// Built in WORLD coords from default plan coords mapped with mx / mz; part of the site, so it is never mirrored.
import * as THREE from 'three';
import type { Rect } from './house';

export interface GardenOpts {
  mx: (x: number) => number; mz: (z: number) => number; ground: number;
  /** the outdoor wall-light group: its bulb material lights the lantern fire boxes, its point lights list gets theirs */
  lamp: { bulb: THREE.MeshBasicMaterial; points: { light: THREE.PointLight; on: number }[] };
}

/** Deterministic pseudo-random numbers so the garden looks the same on every rebuild. */
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/** Raked gravel: fine noise with parallel furrows (the lines run along the texture's u axis). */
function gravelTexture(base: string, dark: string, light: string, raked: boolean) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, 256, 256); const r = rng(raked ? 7 : 11);
  for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? dark : light; const s = 1 + r() * 2.2; g.fillRect(r() * 256, r() * 256, s, s); }
  if (raked) for (let y = 0; y < 256; y += 16) { g.fillStyle = 'rgba(0,0,0,0.13)'; g.fillRect(0, y + 10, 256, 3); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, y + 6, 256, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildGarden(o: GardenOpts): { group: THREE.Group; solids: Rect[]; floors: Rect[] } {
  const G = new THREE.Group(), solids: Rect[] = [], floors: Rect[] = [], Y = o.ground, R = rng(42);
  const W = (x: number, z: number) => [o.mx(x) - 7, o.mz(z) - 4.5] as const;   // plan → world
  const std = (c: number, rough = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: rough });
  const add = <T extends THREE.Object3D>(m: T) => { G.add(m); return m; };
  const solid = (x0: number, z0: number, x1: number, z1: number, h: number) => { const [a, b] = W(x0, z0), [c, d] = W(x1, z1);
    solids.push({ x0: Math.min(a, c), x1: Math.max(a, c), z0: Math.min(b, d), z1: Math.max(b, d), y0: Y, y1: Y + h }); };

  // ---- layout (default plan coords): the garden band in front of the porch, south of the outbuilding
  const X0 = -11.6, X1 = -2.35, Z0 = -1.25, Z1 = 4.85;

  // ---- lawn (owner's choice: grass instead of the raked gravel), a dense low turf like mondo grass
  { const [a, b] = W(X0, Z0), [c, d] = W(X1, Z1), w = Math.abs(c - a), h = Math.abs(d - b);
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d')!, r = rng(5);
    g.fillStyle = '#4f8a2e'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) { const t = r(); g.fillStyle = t < 0.4 ? '#3f7524' : t < 0.75 ? '#61a039' : '#76b448'; g.fillRect(r() * 256, r() * 256, 1.5 + r() * 2, 1.5 + r() * 2); }
    const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.repeat.set(w / 1.2, h / 1.2);
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    lawn.rotation.x = -Math.PI / 2; lawn.position.set((a + c) / 2, Y + 0.012, (b + d) / 2); add(lawn); }

  // ---- koi pond (owner's choice: wider, edged with natural rocks, no concrete), between the path and the pavilion; an
  // arched stone bridge crosses it along its length to the pavilion
  const pond = { x: -6.95, z: 0.15, rx: 2.1, rz: 1.4 }, BR = { x0: -9.05, x1: -4.85, z: 0.35, w: 1.0, rise: 0.42 };
  { const [px, pz] = W(pond.x, pond.z), shape = (k: number) => { const sh = new THREE.Shape(), n = 56;
      for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2, wob = 1 + 0.07 * Math.sin(3 * t) + 0.04 * Math.cos(5 * t);
        const x = Math.cos(t) * pond.rx * wob * k, y = Math.sin(t) * pond.rz * wob * k; if (i) sh.lineTo(x, y); else sh.moveTo(x, y); } return sh; };
    const flat = (k: number, y: number, m: THREE.Material) => { const me = new THREE.Mesh(new THREE.ShapeGeometry(shape(k), 56), m); me.rotation.x = -Math.PI / 2; me.position.set(px, y, pz); return add(me); };
    flat(1.0, Y + 0.02, std(0x1b2826));
    const koi = [0xe86a2a, 0xf2f0ea, 0xd94b2b, 0xf0a43a, 0xffffff];
    for (let i = 0; i < 7; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), std(koi[i % koi.length], 0.5)); f.scale.set(1.9, 0.45, 0.7);
      const t = R() * Math.PI * 2, rr = 0.2 + R() * 0.55; f.position.set(px + Math.cos(t) * pond.rx * rr, Y + 0.035, pz + Math.sin(t) * pond.rz * rr); f.rotation.y = R() * Math.PI * 2; add(f); }
    flat(1.0, Y + 0.06, new THREE.MeshStandardMaterial({ color: 0x3d6f73, roughness: 0.06, metalness: 0.25, transparent: true, opacity: 0.6 }));
    // rim of natural rocks, larger and flatter ones mixed, left open where the bridge lands at each end
    const rimC = [0x8b8a84, 0x6f6e68, 0x9c9a92, 0x5f5e59, 0xa7a49b];
    for (let i = 0; i < 46; i++) { const t = i / 46 * Math.PI * 2 + R() * 0.05; const a = Math.atan2(Math.sin(t), Math.cos(t));
      if (Math.abs(a - Math.atan2((BR.z - pond.z) / pond.rz, 1)) < 0.42 || Math.abs(Math.abs(a) - Math.PI) < 0.42) continue;
      const wob = 1 + 0.07 * Math.sin(3 * t) + 0.04 * Math.cos(5 * t), s = 0.11 + R() * 0.1, big = i % 6 === 0;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(big ? s * 1.5 : s, 1), std(rimC[i % rimC.length], 0.95)); st.scale.set(1.3, big ? 0.75 : 0.55, 1.05);
      st.position.set(px + Math.cos(t) * (pond.rx * wob + s * 0.6), Y + s * 0.25, pz + Math.sin(t) * (pond.rz * wob + s * 0.6)); st.rotation.set(R() * 0.3, R() * 6, R() * 0.3); add(st); }
    // collision: the pond either side of the bridge
    solid(pond.x - pond.rx, pond.z - pond.rz, pond.x + pond.rx, BR.z - BR.w / 2 - 0.05, 0.5); solid(pond.x - pond.rx, BR.z + BR.w / 2 + 0.05, pond.x + pond.rx, pond.z + pond.rz, 0.5); }

  // ---- arched stone bridge (cầu đá vòm) over the pond to the pavilion: a curved deck in segments, low kerbs, abutments
  { const n = 18, deck = std(0xc4c0b6, 0.9), kerb = std(0xb2aea4, 0.9), L = BR.x1 - BR.x0, yAt = (t: number) => 4 * BR.rise * t * (1 - t);
    for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, xa = BR.x0 + L * t0, xb = BR.x0 + L * t1, ya = yAt(t0), yb = yAt(t1);
      const [wa, wz] = W(xa, BR.z), [wb] = W(xb, BR.z), len = Math.hypot(wb - wa, yb - ya), ang = Math.atan2(yb - ya, wb - wa);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(len + 0.01, 0.12, BR.w), deck); slab.position.set((wa + wb) / 2, Y + 0.08 + (ya + yb) / 2, wz); slab.rotation.z = ang; add(slab);
      for (const sz of [-1, 1]) { const k = new THREE.Mesh(new THREE.BoxGeometry(len + 0.01, 0.12, 0.1), kerb); k.position.set((wa + wb) / 2, Y + 0.2 + (ya + yb) / 2, wz + sz * (BR.w / 2 - 0.05)); k.rotation.z = ang; add(k); }
      const [fa, fb] = [W(xa, BR.z - BR.w / 2), W(xb, BR.z + BR.w / 2)];
      floors.push({ x0: Math.min(fa[0], fb[0]), x1: Math.max(fa[0], fb[0]), z0: Math.min(fa[1], fb[1]), z1: Math.max(fa[1], fb[1]), y0: Y, y1: Y + 0.14 + (ya + yb) / 2 }); }
    for (const x of [BR.x0, BR.x1]) { const [wx, wz] = W(x, BR.z), ab = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.2, BR.w + 0.2), kerb); ab.position.set(wx, Y + 0.1, wz); add(ab); } }

  // ---- Japanese pavilion (chòi mái Nhật) in the garden's front-left corner (front fence × south wall) to sit in:
  // stone plinth, raised timber deck, four dark-timber posts, an L-shaped bench, a low table, a two-tier hipped roof with
  // a flared lower skirt and a finial; open on the east, where the bridge over the koi pond lands
  { const P = { x0: -11.45, x1: -9.05, z0: -1.2, z1: 1.2 }, wood = std(0x8a6a4a, 0.8), dark = std(0x3f2e22, 0.85), stone = std(0xa29e95, 0.95), roofM = std(0x2c3447, 0.6);
    const B = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, m: THREE.Material) => { const [a, b] = W(x0, z0), [c, d] = W(x1, z1);
      const me = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(c - a), y1 - y0, Math.abs(d - b)), m); me.position.set((a + c) / 2, Y + (y0 + y1) / 2, (b + d) / 2); return add(me); };
    B(P.x0, P.z0, P.x1, P.z1, 0, 0.15, stone); B(P.x0 + 0.05, P.z0 + 0.05, P.x1 - 0.05, P.z1 - 0.05, 0.15, 0.3, wood);
    for (let k = 0; k < 8; k++) { const x = P.x0 + 0.05 + (P.x1 - P.x0 - 0.1) * (k + 0.5) / 8; B(x - 0.004, P.z0 + 0.05, x + 0.004, P.z1 - 0.05, 0.3, 0.302, dark); }
    B(P.x1, BR.z - BR.w / 2, P.x1 + 0.05, BR.z + BR.w / 2, 0, 0.15, stone);                                  // landing for the bridge (east side)
    const pz = [P.z0 + 0.12, P.z1 - 0.12], px = [P.x0 + 0.12, P.x1 - 0.12];
    for (const x of px) for (const z of pz) { B(x - 0.07, z - 0.07, x + 0.07, z + 0.07, 0.3, 2.6, dark); solid(x - 0.07, z - 0.07, x + 0.07, z + 0.07, 2.6); }
    for (const z of pz) B(P.x0 + 0.05, z - 0.06, P.x1 - 0.05, z + 0.06, 2.45, 2.62, dark);
    for (const x of px) B(x - 0.06, P.z0 + 0.05, x + 0.06, P.z1 - 0.05, 2.45, 2.62, dark);
    // L-shaped bench along the south (wall) and west (fence) sides, with backs; a low table
    B(P.x0 + 0.2, P.z0 + 0.2, P.x1 - 0.2, P.z0 + 0.62, 0.72, 0.78, wood); B(P.x0 + 0.2, P.z0 + 0.62, P.x0 + 0.62, P.z1 - 0.3, 0.72, 0.78, wood);
    for (const [x, z] of [[P.x0 + 0.3, P.z0 + 0.3], [P.x1 - 0.3, P.z0 + 0.3], [P.x0 + 0.3, P.z1 - 0.4]] as const) B(x - 0.04, z - 0.04, x + 0.04, z + 0.04, 0.3, 0.72, dark);
    B(P.x0 + 0.2, P.z0 + 0.14, P.x1 - 0.2, P.z0 + 0.2, 0.78, 1.15, wood); B(P.x0 + 0.14, P.z0 + 0.2, P.x0 + 0.2, P.z1 - 0.3, 0.78, 1.15, wood);
    B(-10.55, -0.35, -9.75, 0.45, 0.62, 0.68, wood); B(-10.2, 0.0, -10.1, 0.1, 0.3, 0.62, dark);
    // roof: a wide shallow skirt and a steeper upper pyramid, both square (4-sided cones turned 45°), a ridge finial
    const [cx, cz] = W((P.x0 + P.x1) / 2, (P.z0 + P.z1) / 2), half = (P.x1 - P.x0) / 2 + 0.6;
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(half * 0.62 * Math.SQRT2, half * Math.SQRT2, 0.42, 4, 1), roofM); skirt.rotation.y = Math.PI / 4; skirt.position.set(cx, Y + 2.62 + 0.21, cz); add(skirt);
    const top = new THREE.Mesh(new THREE.ConeGeometry(half * 0.66 * Math.SQRT2, 0.95, 4), roofM); top.rotation.y = Math.PI / 4; top.position.set(cx, Y + 2.62 + 0.42 + 0.47, cz); add(top);
    const fasc = new THREE.Mesh(new THREE.CylinderGeometry(half * Math.SQRT2 + 0.02, half * Math.SQRT2 + 0.02, 0.06, 4, 1, true), dark); fasc.rotation.y = Math.PI / 4; fasc.position.set(cx, Y + 2.62, cz); add(fasc);
    const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.3, 8), dark); fin.position.set(cx, Y + 2.62 + 0.42 + 0.95 + 0.1, cz); add(fin);
    floors.push((() => { const [a, b] = W(P.x0 + 0.05, P.z0 + 0.05), [c, d] = W(P.x1 - 0.05, P.z1 - 0.05); return { x0: Math.min(a, c), x1: Math.max(a, c), z0: Math.min(b, d), z1: Math.max(b, d), y0: Y, y1: Y + 0.3 }; })());
  }

  // ---- path (owner's choice, after the reference photo): large square grey stone slabs set in the lawn with grass
  // joints, from the driveway by the car, past the foot of the steps, to the bridge
  { const slabM = [std(0xc9c7c2, 0.92), std(0xc2c0ba, 0.92), std(0xcfcdc8, 0.92)];
    const curve = new THREE.CatmullRomCurve3([[-3.4, 5.95], [-3.3, 4.7], [-2.6, 3.4], [-3.35, 2.1], [-4.1, 1.0], [-4.6, 0.45]].map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const n = Math.round(curve.getLength() / 0.8);
    for (let i = 0; i <= n; i++) { const t = i / n, p = curve.getPoint(t), tg = curve.getTangent(t), [wx, wz] = W(p.x, p.z);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.95), slabM[i % 3]); m.position.set(wx, Y + 0.02, wz); m.rotation.y = -Math.atan2(tg.z, tg.x); add(m);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0x8a8780 })); e.position.copy(m.position); e.rotation.copy(m.rotation); add(e); } }

  // ---- grey pebble bed (sỏi xám, after the reference photo) under the lantern beside the path from the car, and
  // clumps of lavender (oải hương) on the pond's north bank
  { const [a, b] = W(-5.0, 3.7), [c, d] = W(-3.9, 4.85), w = Math.abs(c - a), h = Math.abs(d - b), t = gravelTexture('#9aa0a6', '#787e84', '#c6cbcf', false); t.repeat.set(w / 0.7, h / 0.7);
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 1 })); bed.rotation.x = -Math.PI / 2; bed.position.set((a + c) / 2, Y + 0.02, (b + d) / 2); add(bed);
    const lav = std(0x7a62b8, 0.8), stem = std(0x5f7d45, 0.9);
    for (const [x, z] of [[-6.3, 1.9], [-5.6, 1.75], [-7.7, 1.75]] as const) for (let k = 0; k < 14; k++) { const [wx, wz] = W(x + (R() - 0.5) * 0.45, z + (R() - 0.5) * 0.35), hh = 0.35 + R() * 0.2;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, hh, 4), stem); st.position.set(wx, Y + hh / 2, wz); add(st);
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.12, 6), lav); fl.position.set(wx, Y + hh + 0.04, wz); add(fl); } }

  // ---- stone lanterns (tōrō): base, post, platform, fire box with lit windows, curved roof, finial
  const lantern = (x: number, z: number, H: number) => {
    const [wx, wz] = W(x, z), s = H / 1.8, stone = std(0x9b978e, 0.95), dark = std(0x6f6b64, 0.95);
    const part = (geo: THREE.BufferGeometry, y: number, m: THREE.Material = stone) => { const me = new THREE.Mesh(geo, m); me.position.set(wx, Y + y * s, wz); return add(me); };
    part(new THREE.CylinderGeometry(0.3 * s, 0.34 * s, 0.14 * s, 6), 0.07);
    part(new THREE.CylinderGeometry(0.2 * s, 0.24 * s, 0.1 * s, 6), 0.19);
    part(new THREE.CylinderGeometry(0.09 * s, 0.11 * s, 0.62 * s, 12), 0.55);
    part(new THREE.CylinderGeometry(0.27 * s, 0.2 * s, 0.12 * s, 6), 0.92);
    part(new THREE.BoxGeometry(0.34 * s, 0.3 * s, 0.34 * s), 1.13, dark);
    for (const [dx, dz, ry] of [[0, 0.172, 0], [0, -0.172, 0], [0.172, 0, Math.PI / 2], [-0.172, 0, Math.PI / 2]] as const) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.16 * s, 0.17 * s), o.lamp.bulb); w.position.set(wx + dx * s, Y + 1.13 * s, wz + dz * s); w.rotation.y = ry; (w.material as THREE.Material).side = THREE.DoubleSide; add(w); }
    const roof = part(new THREE.ConeGeometry(0.46 * s, 0.26 * s, 6), 1.42); roof.scale.y = 1; roof.rotation.y = Math.PI / 6;
    part(new THREE.CylinderGeometry(0.46 * s, 0.44 * s, 0.05 * s, 6), 1.3).rotation.y = Math.PI / 6;
    part(new THREE.SphereGeometry(0.07 * s, 12, 8), 1.6); part(new THREE.ConeGeometry(0.05 * s, 0.1 * s, 8), 1.68);
    const l = new THREE.PointLight(0xffc77a, 0, 4, 1.6); l.position.set(wx, Y + 1.13 * s, wz); add(l); o.lamp.points.push({ light: l, on: 0.8 * Math.PI });
    solid(x - 0.3 * s, z - 0.3 * s, x + 0.3 * s, z + 0.3 * s, H);
  };
  lantern(-8.5, 1.75, 1.6);           // kasuga-style on the pond's north bank by the pavilion
  lantern(-11.05, 3.9, 1.25);         // smaller one in the north-east corner
  lantern(-4.4, 4.3, 1.05);           // low one by the path from the car

  // ---- rocks (đá cảnh): grouped in odd numbers, half buried
  const rock = (x: number, z: number, r: number, sy = 0.62, c = 0x7e7b74) => { const [wx, wz] = W(x, z);
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), std(c, 0.95)); m.scale.set(1.3, sy, 1); m.rotation.set(R() * 0.4, R() * 6, R() * 0.4); m.position.set(wx, Y + r * sy * 0.45, wz); add(m);
    solid(x - r, z - r, x + r, z + r, r * sy); };
  rock(-4.55, -1.1, 0.34, 0.7, 0x86827a); rock(-3.5, -1.05, 0.24); rock(-4.75, -0.55, 0.2, 0.8, 0x6f6e68); rock(-9.6, 3.6, 0.28, 0.7, 0x8c8880); rock(-9.25, 3.85, 0.16);

  // ---- cloud-pruned trees (tùng la hán / bonsai style): a leaning trunk, branches ending in flat foliage pads
  const barkM = std(0x5b4636, 0.95), padM = [std(0x2f5a2c, 0.85), std(0x3a6a33, 0.85), std(0x29502a, 0.85)];
  const tree = (x: number, z: number, H: number, lean: number) => {
    const [wx, wz] = W(x, z), r2 = rng(Math.round((x * 31 + z * 17) * 100));
    const pts: THREE.Vector3[] = []; for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector3(wx + Math.sin(t * 2.2) * lean, Y + t * H * 0.82, wz + Math.sin(t * 3.1) * lean * 0.5)); }
    const curve = new THREE.CatmullRomCurve3(pts);
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, H * 0.045, 8), barkM); add(trunk);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(H * 0.05, H * 0.08, 0.12, 8), barkM); base.position.set(wx, Y + 0.06, wz); add(base);
    const pad = (p: THREE.Vector3, r: number) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), padM[Math.floor(r2() * 3)]); m.scale.set(1.25, 0.42, 1.05); m.position.copy(p); m.rotation.y = r2() * 6; add(m);
      for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(r * 0.55, 10, 8), padM[k % 3]); b.scale.set(1, 0.5, 1); b.position.set(p.x + (r2() - 0.5) * r * 1.2, p.y + r * 0.12, p.z + (r2() - 0.5) * r); add(b); } };
    const top = curve.getPoint(1); pad(top.clone().add(new THREE.Vector3(0, H * 0.06, 0)), H * 0.2);
    for (let i = 0; i < 5; i++) { const t = 0.38 + i * 0.12, p = curve.getPoint(t), a = r2() * Math.PI * 2 + i * 2.1, L = H * (0.34 - i * 0.04);
      const end = p.clone().add(new THREE.Vector3(Math.cos(a) * L, H * 0.05, Math.sin(a) * L));
      const br = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p, p.clone().lerp(end, 0.5).add(new THREE.Vector3(0, H * 0.04, 0)), end]), 8, H * 0.018, 6), barkM); add(br);
      pad(end, H * (0.17 - i * 0.015)); }
    solid(x - 0.25, z - 0.25, x + 0.25, z + 0.25, H);
  };
  tree(-4.05, -0.8, 3.0, 0.35);       // the main podocarpus among the rocks on the pond's east bank
  tree(-10.7, 3.2, 2.2, -0.25);       // north-east corner
  tree(-2.95, 0.3, 1.8, 0.2);        // near the side-path ramp

  // ---- clipped shrubs (azalea balls) and moss mounds
  const shrubM = [std(0x2f6b34, 0.85), std(0x3d7d3a, 0.85), std(0x4a8a3f, 0.85)], mossM = std(0x5f8a3a, 1);
  const shrub = (x: number, z: number, r: number) => { const [wx, wz] = W(x, z), m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), shrubM[Math.floor(R() * 3)]); m.scale.set(1.2, 0.75, 1.1); m.position.set(wx, Y + r * 0.6, wz); add(m); solid(x - r, z - r, x + r, z + r, r * 1.2); };
  for (const [x, z, r] of [[-3.95, 4.45, 0.22], [-6.2, 4.5, 0.3], [-6.75, 4.55, 0.22], [-8.6, 4.5, 0.28], [-7.1, 2.05, 0.22], [-5.0, 1.65, 0.2]] as const) shrub(x, z, r);
  for (const [x, z, r] of [] as [number, number, number][]) { const [wx, wz] = W(x, z), m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), mossM); m.scale.set(1.4, 0.18, 1.0); m.position.set(wx, Y + 0.02, wz); add(m); }

  return { group: G, solids, floors };
}
