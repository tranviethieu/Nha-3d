// Dimension overlay: room names + real sizes/areas (from the client's floor plan), interior
// dimension lines per room, overall 14 x 9 m and window widths. Drawn flat on the floor, on top of
// everything (depthTest off) so it reads like an annotated plan.
import * as THREE from 'three';
import { ANNEX, NORTH_LINE, FLAT_ROOF, SITE, ROAD_C, PORCH_FLOOR, RISERS, ROOM_DIMS, PlanMap, THO_X, GROUND, WALL_H, PORCH_DROP, PORCH_COL, PORCH_NZ, PORCH_SZ, fmtM } from './layout';

export { ROOM_DIMS, type RoomDim } from './layout';

const INK = '#1f3f66', ACCENT = 0x2f6fb3, Y_IN = 0.06, Y_OUT = -0.27;

const flatMat = (map?: THREE.Texture, color = 0xffffff) => new THREE.MeshBasicMaterial({
  map, color, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
});

/** Orient a plane flat on the floor: text reads along `right`, its top points to `up` (both horizontal). */
function layFlat(m: THREE.Object3D, right: THREE.Vector3, up: THREE.Vector3) {
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, new THREE.Vector3(0, 1, 0)));
}
// Reading directions chosen to be upright from the overview cameras (which look from the facade side)
const ALONG_X = { right: new THREE.Vector3(-1, 0, 0), up: new THREE.Vector3(0, 0, 1) };
const ALONG_Z = { right: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(1, 0, 0) };

/** Text cards, re-oriented every frame so they read upright from the camera. */
type Axis = 'x' | 'z' | 'any';
const cards: { mesh: THREE.Mesh; axis: Axis }[] = [];
const Y = new THREE.Vector3(0, 1, 0);

interface Line { text: string; px: number; weight?: number }
/** Text on a rounded white card, as a flat mesh `widthM` meters wide. */
function textCard(lines: Line[], widthM: number) {
  const pad = 18, gap = 6, font = (l: Line) => `${l.weight ?? 500} ${l.px}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`;
  const meas = document.createElement('canvas').getContext('2d')!;
  let w = 0, h = pad * 2 - gap;
  for (const l of lines) { meas.font = font(l); w = Math.max(w, meas.measureText(l.text).width); h += l.px * 1.15 + gap; }
  const c = document.createElement('canvas'); c.width = Math.ceil(w + pad * 2); c.height = Math.ceil(h);
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.strokeStyle = 'rgba(31,63,102,0.35)'; g.lineWidth = 3;
  g.beginPath(); if (g.roundRect) g.roundRect(1.5, 1.5, c.width - 3, c.height - 3, 16); else g.rect(1.5, 1.5, c.width - 3, c.height - 3);
  g.fill(); g.stroke();
  g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'top';
  let y = pad;
  for (const l of lines) { g.font = font(l); g.fillText(l.text, c.width / 2, y); y += l.px * 1.15 + gap; }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(widthM, widthM * c.height / c.width), flatMat(tex));
  m.renderOrder = 22;
  return m;
}

/** Vertical dimension (owner's request: heights with the ruler): a post with end ticks from y0 to y1 at plan (x, z) and
 *  the measurement on a card that always faces the camera (a sprite). */
function vDimension(x: number, z: number, y0: number, y1: number, lines: Line[], cardW = 0.75) {
  const g = new THREE.Group(), X = x - 7, Z = z - 4.5;
  const bar = (w: number, h: number, d: number, px: number, py: number, pz: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flatMat(undefined, ACCENT)); m.position.set(px, py, pz); m.renderOrder = 21; g.add(m); };
  bar(0.03, y1 - y0, 0.03, X, (y0 + y1) / 2, Z);
  for (const y of [y0, y1]) { bar(0.22, 0.025, 0.025, X, y, Z); bar(0.025, 0.025, 0.22, X, y, Z); }
  const card = textCard(lines, cardW), mat = card.material as THREE.MeshBasicMaterial, geo = card.geometry as THREE.PlaneGeometry;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: mat.map, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
  sp.scale.set(geo.parameters.width, geo.parameters.height, 1); sp.position.set(X + 0.05, (y0 + y1) / 2, Z); sp.center.set(-0.05, 0.5); sp.renderOrder = 23; g.add(sp);
  return g;
}

/** Flat strip between two plan points (a thick line). */
function strip(ax: number, az: number, bx: number, bz: number, y: number, width = 0.03) {
  const len = Math.hypot(bx - ax, bz - az);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, width), flatMat(undefined, ACCENT));
  const dir = new THREE.Vector3(bx - ax, 0, bz - az).normalize();
  layFlat(m, dir, new THREE.Vector3(0, 1, 0).cross(dir)); // right x up must be +y
  m.position.set((ax + bx) / 2 - 7, y, (az + bz) / 2 - 4.5);
  m.renderOrder = 21;
  return m;
}

/** Architectural dimension: line with end ticks and the measurement on a card at its middle. */
function dimension(ax: number, az: number, bx: number, bz: number, text: string, y: number, cardW = 0.55) {
  const g = new THREE.Group();
  const alongX = Math.abs(bx - ax) > Math.abs(bz - az), t = 0.09;
  g.add(strip(ax, az, bx, bz, y));
  for (const [x, z] of [[ax, az], [bx, bz]]) g.add(alongX ? strip(x, z - t, x, z + t, y) : strip(x - t, z, x + t, z, y));
  const card = textCard([{ text, px: 44, weight: 600 }], cardW);
  layFlat(card, ...(alongX ? [ALONG_X.right, ALONG_X.up] : [ALONG_Z.right, ALONG_Z.up]) as [THREE.Vector3, THREE.Vector3]);
  card.position.set((ax + bx) / 2 - 7, y + 0.002, (az + bz) / 2 - 4.5);
  cards.push({ mesh: card, axis: alongX ? 'z' : 'x' }); // text stays along its line
  g.add(card);
  return g;
}

export interface Dimensions {
  group: THREE.Group;
  /** heights of the poured BTCT roof, shown with the tiles hidden */
  slab: THREE.Group;
  /** dimensions of the flat-roofed outbuilding (hidden with it) */
  annex: THREE.Group;
  /** One group per room, keyed by the rooms.ts name. */
  rooms: Map<string, THREE.Group>;
  exterior: THREE.Group;
}

export function buildDimensions(scene: THREE.Scene, map: PlanMap = new PlanMap(), mirrorZ: number | null = null): Dimensions {
  const group = new THREE.Group(), rooms = new Map<string, THREE.Group>(), exterior = new THREE.Group();
  cards.length = 0; // one overlay per scene (React StrictMode mounts the game twice in dev)
  group.visible = false;

  for (const r of ROOM_DIMS) {
    const [x0, z0, x1, z1] = map.rect(r.rect), w = x1 - x0, d = z1 - z0, rg = new THREE.Group();
    const sz = map.roomSize(r), W = sz.changed ? fmtM(sz.w) : r.w, D = sz.changed ? fmtM(sz.d) : r.d;
    const small = Math.min(w, d) < 1.6, off = small ? 0.2 : 0.35;
    // width along the facade-side wall, depth along the left wall
    rg.add(dimension(x0, z0 + off, x1, z0 + off, `${W} m`, Y_IN, small ? 0.42 : 0.55));
    rg.add(dimension(x0 + off, z0, x0 + off, z1, `${D} m`, Y_IN, small ? 0.42 : 0.55));
    // room card: name, size, area — turned to read along the long side of narrow rooms
    const vertical = w < 1.3 && d > w;
    const long = vertical ? d : w;
    const card = textCard([
      { text: r.title, px: 52, weight: 700 },
      { text: `${W} × ${D} m`, px: 38 },
      { text: `${sz.area} m²`, px: 44, weight: 700 },
    ], Math.min(1.7, long * 0.62, (vertical ? w : d) * 1.2));
    layFlat(card, ...(vertical ? [ALONG_Z.right, ALONG_Z.up] : [ALONG_X.right, ALONG_X.up]) as [THREE.Vector3, THREE.Vector3]);
    card.position.set((x0 + x1) / 2 - 7 + (vertical ? 0.06 : 0), Y_IN + 0.004, (z0 + z1) / 2 - 4.5 + (vertical ? 0 : 0.08));
    cards.push({ mesh: card, axis: vertical ? 'x' : 'any' });
    rg.add(card);
    // ceiling height in the room's far corner (WC: concrete slab +2.4; living room: band +3.2, raised centre +3.35)
    if (r.room !== 'Sảnh') { const wc = r.room === 'WC1' || r.room === 'WC2', h = wc ? 2.4 : 3.2;
      rg.add(vDimension(x1 - 0.22, z1 - 0.22, 0, h, [{ text: `Cao trần ${fmtM(h)} m`, px: 40, weight: 700 }, ...(r.room === 'Phòng khách' ? [{ text: 'ô giữa 3.35 m', px: 32 }] : wc ? [{ text: 'trần bê tông', px: 32 }] : [{ text: 'trần thạch cao', px: 32 }])], 1.05)); }
    rooms.set(r.room, rg);
    group.add(rg);
  }

  // overall size (outside the facade and the right side) and window widths, on the ground
  const HW = map.mx(14), HD = map.mz(9);
  exterior.add(dimension(map.mx(THO_X), -1.0, HW, -1.0, `${fmtM(map.houseW)} m`, Y_OUT, 0.7));
  const pathDim = dimension(-0.9, 0, -0.9, -1.5, '1.5 m', Y_OUT, 0.5); // side path width (site: never mirrored)
  exterior.add(pathDim);
  // the plot (owner's choice): road 5 m, road centre line → rear boundary 35 m, back of the house → rear boundary 1.5 m
  const siteDims = new THREE.Group(), RE = ROAD_C + SITE.ROAD_W / 2, RW = ROAD_C - SITE.ROAD_W / 2, ZS = 13.2;
  siteDims.add(dimension(map.mx(RW), ZS - 1.4, map.mx(RE), ZS - 1.4, `Đường ${fmtM(SITE.ROAD_W)} m`, Y_OUT, 1.6));
  siteDims.add(dimension(map.mx(ROAD_C), ZS, map.mx(SITE.REAR), ZS, `${fmtM(map.mx(SITE.REAR) - map.mx(ROAD_C))} m tới ranh sau`, Y_OUT, 2.4));
  siteDims.add(dimension(map.mx(14), ZS - 1.4, map.mx(SITE.REAR), ZS - 1.4, '1.5 m', Y_OUT, 0.5));
  // in front of the porch (owner's request): road centre → lưu không line → foot of the steps → porch edge, and the
  // total from the line to the porch edge
  { const LK = ROAD_C + SITE.SETBACK, SE = 1.0 - PORCH_FLOOR, SX0 = SE - RISERS * 0.3, zc = (PORCH_SZ + PORCH_NZ) / 2, zt = PORCH_SZ - 0.9;
    siteDims.add(dimension(map.mx(ROAD_C), zc, map.mx(LK), zc, `${fmtM(map.mx(LK) - map.mx(ROAD_C))} m`, Y_OUT, 1.3));
    siteDims.add(dimension(map.mx(LK), zc, map.mx(SX0), zc, `${fmtM(map.mx(SX0) - map.mx(LK))} m tới bậc`, Y_OUT, 2.0));
    siteDims.add(dimension(map.mx(SX0), zc, map.mx(SE), zc, `${fmtM(map.mx(SE) - map.mx(SX0))} m bậc`, Y_OUT, 0.9));
    siteDims.add(dimension(map.mx(LK), zt, map.mx(SE), zt, `${fmtM(map.mx(SE) - map.mx(LK))} m tới hiên`, Y_OUT, 2.0)); }
  siteDims.add(dimension(map.mx(ROAD_C - SITE.SETBACK), ZS + 1.4, map.mx(ROAD_C), ZS + 1.4, `Lưu không ${fmtM(SITE.SETBACK)} m`, Y_OUT, 2.0));
  // ancestor-room front wall (outer face THO_X) → the outbuilding's back wall
  const annexDims = new THREE.Group(); exterior.add(annexDims);
  annexDims.add(dimension(map.mx(ANNEX.x1), 7.3, map.mx(THO_X), 7.3, `${fmtM(map.mx(THO_X) - map.mx(ANNEX.x1))} m`, Y_OUT, 0.9));
  // red line 0.8 m off the house's north wall
  exterior.add(dimension(map.mx(12), map.mz(9), map.mx(12), map.mz(9) + (NORTH_LINE - 9), `${fmtM(NORTH_LINE - 9)} m`, Y_OUT, 0.7));
  // the flat-roofed outbuilding: length, width, height (with the house, so they follow the mirror)
  { const A = ANNEX, x0 = map.mx(A.x1 - A.L), x1 = map.mx(A.x1);
    annexDims.add(dimension(x0, A.z1 + 0.8, x1, A.z1 + 0.8, `Nhà mái bằng ${fmtM(A.L)} m`, Y_OUT, 1.8));
    annexDims.add(dimension(x0 - 0.8, A.z0, x0 - 0.8, A.z1, `${fmtM(A.z1 - A.z0)} m`, Y_OUT, 0.9));
    annexDims.add(vDimension(x0 - 0.8, A.z1, GROUND, GROUND + A.H, [{ text: `Cao ${fmtM(A.H)} m`, px: 40, weight: 800 }], 1.2)); }
  exterior.add(siteDims);
  exterior.add(dimension(HW + 1, 0, HW + 1, HD, `${fmtM(map.houseD)} m`, Y_OUT, 0.6));
  // window widths, on a line 0.45 m outside the wall each window is in
  for (const { rect: r, w } of map.windows.filter(w => !w.hidden)) {
    const t = `${fmtM(w)} m`;
    if (r[2] - r[0] > r[3] - r[1]) { const z = r[1] < 4.5 ? -0.45 : HD + 0.45; exterior.add(dimension(map.mx(r[0]), z, map.mx(r[2]), z, t, Y_OUT, 0.45)); }
    else { const x = r[0] < 7 ? -0.45 : HW + 0.45; exterior.add(dimension(x, map.mz(r[1]), x, map.mz(r[3]), t, Y_OUT, 0.45)); }
  }
  // heights (owner's request): yard → floor → top of the walls → ridge at the front-west corner, the total beside it,
  // and the porch eave at the porch
  { const rise = map.roofs.main.rise, xc = HW + 1.7, zc = -0.9;
    exterior.add(vDimension(xc, zc, GROUND, 0, [{ text: `Nền cao ${fmtM(-GROUND)} m`, px: 38, weight: 700 }, { text: 'so với sân', px: 30 }], 1.2));
    exterior.add(vDimension(xc, zc, 0, WALL_H, [{ text: `Tường cao ${fmtM(WALL_H)} m`, px: 40, weight: 700 }, { text: `±0.000 → +${WALL_H.toFixed(3)}`, px: 30 }], 1.45));
    exterior.add(vDimension(xc, zc, WALL_H, WALL_H + rise, [{ text: `Mái cao ${fmtM(rise)} m`, px: 40, weight: 700 }, { text: `đỉnh mái +${(WALL_H + rise).toFixed(3)}`, px: 30 }], 1.45));
    exterior.add(vDimension(xc + 1.1, zc, 0, WALL_H + rise, [{ text: `Tổng cao ${fmtM(WALL_H + rise)} m`, px: 42, weight: 800 }, { text: `từ nền (từ sân ${fmtM(WALL_H + rise - GROUND)} m)`, px: 30 }], 1.8));
    exterior.add(vDimension(map.mx(PORCH_COL) - 0.9, (PORCH_SZ + PORCH_NZ) / 2, 0, WALL_H - PORCH_DROP, [{ text: `Mép mái sảnh ${fmtM(WALL_H - PORCH_DROP)} m`, px: 38, weight: 700 }, { text: `thấp hơn mái chính ${Math.round(PORCH_DROP * 1000)}`, px: 30 }], 1.6)); }
  const note = textCard([{ text: `${fmtM(map.houseW)} m × ${fmtM(map.houseD)} m phủ bì · lối đi 1.5 m · tường rào cao 1.8 m`, px: 40, weight: 600 }], 4.6);
  layFlat(note, ALONG_X.right, ALONG_X.up);
  cards.push({ mesh: note, axis: 'z' });
  note.position.set(HW / 2 - 7, Y_OUT, -1.33 - 4.5);
  exterior.add(note);
  group.add(exterior);

  if (mirrorZ !== null) {
    const site = new Set<THREE.Object3D>(); pathDim.traverse(o => site.add(o)); siteDims.traverse(o => site.add(o));
    group.traverse(o => { if (((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) && !site.has(o)) o.position.z = mirrorZ - o.position.z; });
  }
  // the poured roof (owner: "ẩn mái ngói" shows the BTCT slabs with their levels): slab tops, the porch step-down,
  // the flat-roof slab, and the eave overhang (concrete 540 + 60 cornice)
  const slab = new THREE.Group(); slab.visible = false;
  { const PE = WALL_H - PORCH_DROP;
    slab.add(vDimension(HW + 0.9, -0.9, 0, WALL_H - 0.1, [{ text: `Đáy sàn mái +${(WALL_H - 0.1).toFixed(3)}`, px: 40, weight: 700 }, { text: 'tường + dầm giằng 220×300', px: 30 }], 1.3));
    slab.add(vDimension(HW + 0.9, -0.9, WALL_H - 0.1, WALL_H, [{ text: `Sàn mái BTCT dày 100 · mặt +${WALL_H.toFixed(3)}`, px: 40, weight: 800 }], 1.6));
    slab.add(vDimension(HW + 0.6, map.mz((FLAT_ROOF.z0 + FLAT_ROOF.z1) / 2), WALL_H - 0.12, WALL_H, [{ text: `Mái bằng (téc) dày 120 · +${WALL_H.toFixed(3)}`, px: 40, weight: 800 }], 1.6));
    slab.add(vDimension(map.mx(PORCH_COL) - 1.0, (PORCH_SZ + PORCH_NZ) / 2, 0, PE, [{ text: `Sàn sảnh BTCT 100 · mặt +${PE.toFixed(3)}`, px: 40, weight: 800 }, { text: `thụt ${Math.round(PORCH_DROP * 1000)} so với sàn mái chính`, px: 30 }], 1.6));
    slab.add(vDimension(map.mx(1.0) - 0.15, -0.75, PE, WALL_H, [{ text: `Bậc sàn ${Math.round(PORCH_DROP * 1000)}`, px: 40, weight: 700 }], 0.9));
    const yS = WALL_H + 0.03, xm = map.mx(6.0);
    slab.add(dimension(xm, 0, xm, -0.54, '540 BT', yS, 0.42)); slab.add(dimension(xm + 0.6, -0.54, xm + 0.6, -0.6, '60 phào', yS, 0.42)); }
  if (mirrorZ !== null) slab.traverse(o => { if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite) o.position.z = mirrorZ - o.position.z; });
  scene.add(slab);
  scene.add(group);
  return { group, rooms, exterior, slab, annex: annexDims };
}

/** Turn every card (in 90° steps) so its text is upright for a camera looking along `fwd`. */
export function faceCamera(fwd: THREE.Vector3) {
  const fx = fwd.x, fz = fwd.z;
  for (const { mesh, axis } of cards) {
    const useZ = axis === 'z' || (axis === 'any' && Math.abs(fz) >= Math.abs(fx));
    const up = useZ ? new THREE.Vector3(0, 0, fz >= 0 ? 1 : -1) : new THREE.Vector3(fx >= 0 ? 1 : -1, 0, 0);
    layFlat(mesh, up.clone().cross(Y), up); // right = up × Y keeps right × up = +Y
  }
}
