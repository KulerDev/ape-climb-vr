// Cozy warm low-poly cave hub: a small, slightly elongated hollow with soft
// hand-painted canvas textures. Walls, floor and ceiling share one painterly
// family; that painted texture is this world's "wood", so the organic ledge,
// desk, chair, crates, board panel/frame and computer all reuse floor/wall
// paint instead of a separate plank texture. An uneven ~0.5 m high ledge
// (floor-paint top, wall-paint rise) fills the asymmetric back bay and holds a
// big CHANGE LOG board (flip pages by touching it in VR, clicking it, or with
// ←/→) and A4 flyers (Beta 0.0.1). Two irregular arches touching the floor
// open through short dark tunnels into black fog (no exterior world). A proper
// floor-standing desk holds the classic beige computer (bigger, plain white
// screen for now) with a wooden chair tucked in front; a floor lamp, bigger
// framed crates with a candle, bunting under the low ceiling, a sky hole and
// drifting warm dust complete the room. Soft warm lights (sky hole, bay,
// floor lamp, candle, teal PC light + magenta wash) are hand-tuned.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry,
  DirectionalLight, DoubleSide, FogExp2, Group, HemisphereLight, Line, LineBasicMaterial, LinearFilter,
  LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, NearestFilter, PlaneGeometry, PointLight,
  Points, PointsMaterial, Quaternion, Raycaster, RepeatWrapping, SRGBColorSpace, TubeGeometry, Vector2, Vector3,
} from 'three';
import { Box as CollisionBox, World } from './physics.js';

export const HUB_SPAWN = new Vector3(0, 0, 0.12);
export const HUB_SPAWN_YAW = 0; // look across the small hollow toward the front opening
export const HUB_KILL_Y = -4;

const N = 34, M = 8, TAU = Math.PI * 2, DA = TAU / N;
const EXIT_COLS = [0, 11]; // arch centres: face 0 (front) and face 11 (+X)
// collision ring skips these five faces per opening (the whole arch patch)
const EXIT_FACES = new Set(EXIT_COLS.flatMap((ce) => [-2, -1, 0, 1, 2].map((k) => (((ce + k) % N) + N) % N)));
// the visual wall patch replaces the same five faces per opening (arch + flanks)
const VISUAL_SKIP = new Set(EXIT_COLS.flatMap((ce) => [-2, -1, 0, 1, 2].map((k) => (((ce + k) % N) + N) % N)));
const R0 = 2.12, RTOP = 1.96, EX_Z = 0.34; // stretched front-to-back for extra space
const WALL_H = 2.06;        // low, uneven ceiling
const PLAT_Y = 0.5;         // raised ledge in the bay (~two palms+ / an arm's length)
// openings: irregular floor-touching arches, not perfect circles. `OPEN_HW` is
// the half-width at the feet, `OPEN_H` the nominal apex height, tunnel depth
// recedes outward from the wall. `ARCH_CY` is the polar centre used to sweep
// the wall patch around the arch.
const OPEN_HW = 0.66, OPEN_H = 1.5, OPEN_DEPTH = 0.27, ARCH_CY = 0.64;
// imperfect arch outline in local (lateral u, height v), theta 0 = left foot,
// theta PI = right foot. Half-rounded with uneven shoulders and a leaning top.
function archLocal(th) {
  const s = Math.max(0, Math.sin(th)), c = Math.cos(th);
  const lean = 0.08 * Math.pow(s, 1.6);
  const wid = OPEN_HW + (0.06 * Math.sin(th * 2 + 0.4) + 0.035 * Math.sin(th * 3 + 1.9)) * s;
  const wob = 0.08 * Math.sin(th * 2 + 1.05) + 0.045 * Math.sin(th * 3 + 0.2) + 0.02 * Math.sin(th * 5 + 1.7);
  return [-c * wid + lean, Math.pow(s, 0.84) * OPEN_H * (1 + wob)];
}
let ARCH_TOP = 0;
for (let k = 0; k <= 80; k++) ARCH_TOP = Math.max(ARCH_TOP, archLocal((k / 80) * Math.PI)[1]);
// irregular recess pushed out of the back wall (7 uneven columns 15..21);
// deliberately asymmetric and roomy around the board, z varies so it is not a box
const BAY = {
  15: [1.52, 2.06], 16: [1.4, 3.02], 17: [0.84, 3.32], 18: [0.12, 3.2],
  19: [-0.66, 3.42], 20: [-1.34, 3.12], 21: [-1.52, 2.15],
};
const BAY_I0 = 15, BAY_I1 = 21;
const inBay = (i) => i >= BAY_I0 && i <= BAY_I1;
// organic ledge footprint covering the whole bay floor (room XZ; winding handled)
const PLAT_PTS = [
  [-1.44, 2.6], [-1.26, 2.04], [-0.62, 1.86], [0.06, 1.93], [0.76, 1.84], [1.26, 2.06], [1.44, 2.56],
  [1.3, 3.02], [0.86, 3.24], [0.1, 3.13], [-0.64, 3.34], [-1.28, 3.06],
];
// many z-slices whose x-intervals are measured from the visual ledge
// polygon (even-odd pairing, so the wavy front dent stays open air), so the
// collider follows the painted top and its rise to within ~2 cm
const PLAT_BOXES = (() => {
  const zs = PLAT_PTS.map((p) => p[1]);
  const zMin = Math.min(...zs), zMax = Math.max(...zs);
  // adaptive z-slices: denser where the footprint edge runs steeply in x, so
  // each step's straight x-extent stays within ~1 cm of the painted ledge
  const zCuts = [Math.min(...zs), Math.max(...zs)];
  for (const v of [...zs].sort((a, b) => a - b)) {
    for (let k = 0; k + 1 < zCuts.length; k++) {
      if (v > zCuts[k] + 1e-6 && v < zCuts[k + 1] - 1e-6) { zCuts.splice(k + 1, 0, v); break; }
    }
  }
  const boxes = [], TOL = 0.01;
  for (let q = 0; q + 1 < PLAT_PTS.length; q++) {
    const [x0, z0] = PLAT_PTS[q], [x1, z1] = PLAT_PTS[(q + 1) % PLAT_PTS.length];
    if (Math.abs(z1 - z0) < 1e-9) continue;
    const za = Math.min(z0, z1), zb = Math.max(z0, z1);
    // make sure both edge ends are cut points, then emit sub-slices per slope
    for (const v of [za, zb]) {
      let found = false;
      for (const c of zCuts) if (Math.abs(c - v) < 1e-6) { found = true; break; }
      if (!found) zCuts.push(v);
    }
  }
  zCuts.sort((a, b) => a - b);
  const cuts = [zCuts[0]];
  for (const v of zCuts) if (v - cuts[cuts.length - 1] > 1e-6) cuts.push(v);
  // for every elementary z-interval find the steepest polygon edge crossing it
  const slices = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const a0 = cuts[k], a1 = cuts[k + 1], am = (a0 + a1) / 2;
    let slope = 0;
    for (let q = 0; q < PLAT_PTS.length; q++) {
      const [x0, z0] = PLAT_PTS[q], [x1, z1] = PLAT_PTS[(q + 1) % PLAT_PTS.length];
      if (Math.abs(z1 - z0) < 1e-9) continue;
      if (am > Math.min(z0, z1) && am < Math.max(z0, z1)) slope = Math.max(slope, Math.abs((x1 - x0) / (z1 - z0)));
    }
    const n = Math.max(1, Math.ceil((slope * (a1 - a0)) / (2 * TOL)));
    for (let t = 0; t < n; t++) slices.push([a0 + (a1 - a0) * (t / n), a0 + (a1 - a0) * ((t + 1) / n)]);
  }
  for (const [za, zb] of slices) {
    const zm = (za + zb) / 2, xs = [];
    for (let i = 0; i < PLAT_PTS.length; i++) {
      const [x0, z0] = PLAT_PTS[i], [x1, z1] = PLAT_PTS[(i + 1) % PLAT_PTS.length];
      if ((z0 <= zm && zm < z1) || (z1 <= zm && zm < z0)) {
        xs.push(x0 + (x1 - x0) * (zm - z0) / (z1 - z0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const xMin = xs[q], xMax = xs[q + 1];
      if (xMax - xMin < 1e-4) continue;
      boxes.push({ x: (xMin + xMax) / 2, z: zm, w: xMax - xMin, d: zb - za + 0.004 });
    }
  }
  return boxes;
})();
const HOLE = { x: 0.2, z: -0.45, r: 0.29, y: 2.3 };
// big board on a wooden backing panel hung on the bay wall
const BOARD = { y: 1.62, z: 3.12, w: 1.4, h: 0.7, canvasW: 200, canvasH: 100 };
const BACKING = { w: 2.08, h: 0.98 };
// proper floor-standing desk against the flat +X wall; the computer is much
// bigger and now shows a plain white screen, with a chair tucked in front
const COMPUTER_COL = 9;
const COMPUTER_ANGLE = COMPUTER_COL * DA;
const DESK = {
  x: 1.58, z: -0.55, yaw: -Math.PI / 2,
  w: 1.35, d: 0.68, top: 0.76, thick: 0.09, leg: 0.09, legInset: 0.10,
};
const PC = {
  caseW: 0.92, caseH: 0.14, caseD: 0.44, caseZ: -0.08,
  monW: 0.86, monH: 0.62, monD: 0.50, monZ: -0.06,
  screenW: 0.70, screenH: 0.44,
  keyW: 0.62, keyH: 0.04, keyD: 0.18, keyZ: 0.25,
  mouseX: 0.50, mouseZ: 0.26,
};
const CHAIR = {
  x: 0.96, z: -0.55, yaw: Math.PI / 2,
  seatW: 0.52, seatD: 0.48, seatT: 0.07, seatY: 0.46,
  backW: 0.52, backT: 0.07, backH: 0.56, leg: 0.06, legInset: 0.06,
};
// floor lamp and crate corner on the other side
const LAMP_ANGLE = 23.2 * DA, LAMP_OFF = 0.56;
const STACK = { angle: 26.6 * DA, off: 0.72, rot: 0.16, x: 0.03, z: 0.02, m: [0.07, 0.62, -0.04], small: [-0.52, 0.16] };

const dir = (a, out = new Vector3()) => out.set(Math.sin(a), 0, -Math.cos(a));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const rotXZ = (lx, lz, th) => [lx * Math.cos(th) + lz * Math.sin(th), -lx * Math.sin(th) + lz * Math.cos(th)];
// local (x, y, z) of a yaw-rotated prop -> room world position
const localWorld = (bx, bz, yaw, lx, ly, lz, out = new Vector3()) => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return out.set(bx + lx * c + lz * s, ly, bz - lx * s + lz * c);
};

// ---------- room shape ----------
function wallTop(i) {
  const a = i * DA;
  return WALL_H + 0.1 * Math.sin(a + 1.1) + 0.06 * Math.sin(a * 2 + 0.4) + 0.045 * Math.sin(a * 3 + 2.3)
    + (inBay(i) ? PLAT_Y : 0);
}
function roundR(a, y) {
  const stretch = EX_Z * Math.cos(a) * Math.cos(a); // oval: longer toward front and bay
  const base = R0 + (RTOP - R0) * clamp(y / 2.4, 0, 1) + stretch;
  const lumps = 0.16 * Math.sin(a * 1 + 0.7) + 0.12 * Math.sin(a * 2 + 2.1)
    + 0.075 * Math.sin(a * 3 + 0.3) + 0.05 * Math.sin(a * 5 + y * 1.7 + 1.0);
  return base + lumps + 0.09 * Math.exp(-y * 1.8);
}
// vertex i of the wall polygon (columns at angle i*DA, bay columns overridden)
function wallPoint(i, y, jitter = 0, out = new Vector3()) {
  const a = i * DA;
  let x, z;
  if (inBay(i)) {
    // bay walls: straight-ish columns with a faint organic wobble, no boxiness
    const wob = 1 + 0.012 * Math.sin(y * 2.1 + i * 1.7);
    x = BAY[i][0] * wob; z = BAY[i][1] * wob;
  } else {
    const r = roundR(a, y) + jitter * 0.09;
    x = Math.sin(a) * r; z = -Math.cos(a) * r;
  }
  return out.set(x, y, z);
}
// ---------- collision world ----------
export function buildHubWorld() {
  const world = new World();
  // floor: one flat sector per wall column, following the visible painted
  // floor edge. The short tunnel sleeves get their own tight floor boxes
  // below, so there is no invisible apron beyond them: stepping out into the
  // fog drops you.
  const up = new Vector3(0, 1, 0), q = new Quaternion();
  for (let i = 0; i < N; i++) {
    const a = i * DA;
    // bay columns reach out to the recessed bay wall like the visible floor
    const reach = (inBay(i) ? Math.hypot(BAY[i][0], BAY[i][1]) : roundR(a, 0)) + 0.16;
    const w = 2 * reach * Math.sin(Math.PI / N) * 1.04;
    q.setFromAxisAngle(up, Math.PI - a);
    world.add(new CollisionBox(dir(a).multiplyScalar(reach / 2).setY(-0.5), new Vector3(w, 1, reach), q, { name: 'floor' }));
  }
  // raised cave ledge (climb it with your hands: top at 0.5 m); narrow
  // z-slices measured from the organic footprint
  for (const p of PLAT_BOXES) {
    world.add(new CollisionBox(new Vector3(p.x, PLAT_Y / 2, p.z), new Vector3(p.w, PLAT_Y, p.d), new Quaternion(), { name: 'platform' }));
  }
  // exact lat vertices of every wall column/row, shared by the wall and arch
  // colliders below (same curved bulge, lean and jitter as the painted mesh)
  const rowCache = new Map();
  const columnRows = (i) => {
    let rows = rowCache.get(i);
    if (!rows) {
      const H = wallTop(i);
      rows = [];
      for (let j = 0; j <= M; j++) {
        const t = j / M;
        const y = H * t + (j > 0 && j < M ? (hash(i * 13 + j * 7) - 0.5) * 0.06 : 0);
        const jitter = j > 0 && j < M ? hash(i * 17 + j * 31) - 0.5 : 0;
        rows.push({ y, p: wallPoint(i, y, jitter) });
      }
      rowCache.set(i, rows);
    }
    return rows;
  };
  // thin backing thicknesses: deep boxes at concave corners (bay mouth, arch
  // flanks) would poke through the adjacent visible surface into air
  const ARCH_TH = 0.10;
  // wall ring: sloped boxes built from the exact lat vertices of each visible
  // painted wall quad (column face × row). Twisted or wide quads are split
  // bilinearly so every box stays flush with the curved, leaning, jittered
  // wall (a few mm recessed, never poking into cave air). Arch patches are
  // covered by the slabs below.
  for (let i = 0; i < N; i++) {
    if (EXIT_FACES.has(i)) continue;
    const i1 = (i + 1) % N;
    const rowsA = columnRows(i), rowsB = columnRows(i1);
    // the two short shoulder faces beside the bay recess keep a thin backing
    // so even their rear corners cannot poke into the open bay air
    const TH = (i === 14 || i === 21) ? 0.022 : 0.12;
    for (let j = 0; j < M; j++) {
      const A = rowsA[j].p, B = rowsB[j].p, C = rowsB[j + 1].p, D = rowsA[j + 1].p;
      const cornerAt = (u, v, out = new Vector3()) => {
        // bilinear over the visual quad A(col i,row j) B(col i+1,row j)
        // D(col i,row j+1) C(col i+1,row j+1)
        out.set(0, 0, 0)
          .addScaledVector(A, (1 - u) * (1 - v)).addScaledVector(B, u * (1 - v))
          .addScaledVector(D, (1 - u) * v).addScaledVector(C, u * v);
        return out;
      };
      const emit = (u0, u1, v0, v1, depth) => {
        const LA = cornerAt(u0, v0), RA = cornerAt(u1, v0), LB = cornerAt(u0, v1), RB = cornerAt(u1, v1);
        const O = LA.clone().add(RA).add(RB).add(LB).multiplyScalar(0.25);
        const mA = LA.clone().lerp(RA, 0.5), mB = LB.clone().lerp(RB, 0.5);
        // wall column edges run CCW around the cave (interior on their left,
        // including the bay shoulders), so the reversed edge crossed with up
        // gives the outward normal: thickness always sits behind the paint
        const Y = mB.sub(mA), H = Y.length();
        if (H < 1e-5) return;
        Y.divideScalar(H);
        const X = LA.clone().sub(RA);
        X.addScaledVector(Y, -X.dot(Y));
        if (X.lengthSq() < 1e-8) return;
        X.normalize();
        const Z = new Vector3().crossVectors(X, Y);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, zMin = Infinity, zMax = -Infinity;
        for (const p of [LA, RA, LB, RB]) {
          const dx = p.x - O.x, dy = p.y - O.y, dz = p.z - O.z;
          const px = dx * X.x + dy * X.y + dz * X.z, py = dx * Y.x + dy * Y.y + dz * Y.z;
          const pz = dx * Z.x + dy * Z.y + dz * Z.z;
          if (px < x0) x0 = px; if (px > x1) x1 = px;
          if (py < y0) y0 = py; if (py > y1) y1 = py;
          if (pz < zMin) zMin = pz; if (pz > zMax) zMax = pz;
        }
        const twist = zMax - zMin;
        const width = Math.max(LA.distanceTo(RA), LB.distanceTo(RB));
        const height = Math.max(LA.distanceTo(LB), RA.distanceTo(RB));
        if (depth < 3 && (twist > 0.018 || width > 1.5 || height > 1.2)) {
          const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
          const su = twist > 0.018 || width > 1.5, sv = twist > 0.018 || height > 1.2;
          if (su && sv) {
            emit(u0, um, v0, vm, depth + 1); emit(um, u1, v0, vm, depth + 1);
            emit(u0, um, vm, v1, depth + 1); emit(um, u1, vm, v1, depth + 1);
          } else if (su) {
            emit(u0, um, v0, v1, depth + 1); emit(um, u1, v0, v1, depth + 1);
          } else {
            emit(u0, u1, v0, vm, depth + 1); emit(u0, u1, vm, v1, depth + 1);
          }
          return;
        }
        // front face behind the whole visual patch, thickness outward into rock
        const front = zMax + 0.004;
        const center = O.clone().addScaledVector(X, (x0 + x1) / 2).addScaledVector(Y, (y0 + y1) / 2)
          .addScaledVector(Z, front + TH / 2);
        const qw = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, Y, Z));
        world.add(new CollisionBox(center, new Vector3(x1 - x0 + 0.004, y1 - y0 + 0.004, TH), qw, { name: 'trunk', face: i, row: j }));
      };
      emit(0, 1, 0, 1, 0);
    }
  }
  // arched mouths: the visible opening geometry is a fan swept between the
  // uneven arch rim (archLocal) and the neighbouring wall columns. Collision
  // mirrors that fan: slabs whose bottom edge runs along a rim segment (so
  // nothing pokes into the walk-through), stacked up the wall to the rim, plus
  // vertical flank stacks beside the feet out to the patch edge columns.
  const addWallSlab = (q0, q1, q2, q3, exitId) => {
    // q0 -> q1 is the lower edge; it lies exactly on the slab's bottom face,
    // so an arch-rim slab never dips below the visible rim curve
    const O = q0.clone().add(q1).add(q2).add(q3).multiplyScalar(0.25);
    const X = q1.clone().sub(q0);
    const W = q3.clone().sub(q0).add(q2.clone().sub(q1));
    if (X.lengthSq() < 1e-8 || W.lengthSq() < 1e-8) return;
    X.normalize(); W.normalize();
    const Zr = new Vector3().crossVectors(X, W);
    if (Zr.lengthSq() < 0.08) return;
    const Z = Zr.normalize();
    if (Z.x * O.x + Z.z * O.z < 0) Z.negate(); // thickness goes away from the room
    const Y = new Vector3().crossVectors(Z, X).normalize();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, yA = 0, zMax = -Infinity;
    for (let k = 0; k < 4; k++) {
      const p = k === 0 ? q0 : k === 1 ? q1 : k === 2 ? q2 : q3;
      const dx = p.x - O.x, dy = p.y - O.y, dz = p.z - O.z;
      const px = dx * X.x + dy * X.y + dz * X.z, py = dx * Y.x + dy * Y.y + dz * Y.z;
      const pz = dx * Z.x + dy * Z.y + dz * Z.z;
      if (px < x0) x0 = px; if (px > x1) x1 = px;
      if (py < y0) y0 = py; if (py > y1) y1 = py;
      if (pz > zMax) zMax = pz;
      if (k === 0) yA = py;
    }
    // grow only away from the lower edge q0->q1, never below it
    const grow = y1 - yA > yA - y0 ? 0.006 : -0.006;
    // front face sits a few mm behind every corner of the visual quad
    const front = zMax + 0.004;
    const ctr = O.clone().addScaledVector(X, (x0 + x1) / 2).addScaledVector(Y, (y0 + y1) / 2 + grow)
      .addScaledVector(Z, front + ARCH_TH / 2);
    const qs = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, Y, Z));
    world.add(new CollisionBox(ctr, new Vector3(x1 - x0 + 0.006, y1 - y0 + 0.006, ARCH_TH), qs, { name: 'arch', exit: exitId }));
  };
  // generic thin slab on a visual quad: Zdir points into the solid, so the
  // front face sits just behind the visible surface and the thickness hides
  // inside rock/ground instead of poking into walkable air
  const addDirectedSlab = (q0, q1, q2, q3, Zdir, TH, name, recess = 0.003) => {
    const O = q0.clone().add(q1).add(q2).add(q3).multiplyScalar(0.25);
    const X = q1.clone().sub(q0);
    if (X.lengthSq() < 1e-10) return;
    X.normalize();
    const Z = Zdir.clone();
    Z.addScaledVector(X, -Z.dot(X));
    if (Z.lengthSq() < 1e-8) return;
    Z.normalize();
    const Y = new Vector3().crossVectors(Z, X).normalize();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, zMax = -Infinity;
    for (const p of [q0, q1, q2, q3]) {
      const dx = p.x - O.x, dy = p.y - O.y, dz = p.z - O.z;
      const px = dx * X.x + dy * X.y + dz * X.z, py = dx * Y.x + dy * Y.y + dz * Y.z;
      const pz = dx * Z.x + dy * Z.y + dz * Z.z;
      if (px < x0) x0 = px; if (px > x1) x1 = px;
      if (py < y0) y0 = py; if (py > y1) y1 = py;
      if (pz > zMax) zMax = pz;
    }
    const ctr = O.clone().addScaledVector(X, (x0 + x1) / 2).addScaledVector(Y, (y0 + y1) / 2)
      .addScaledVector(Z, zMax + recess + TH / 2);
    const qs = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, Y, Z));
    world.add(new CollisionBox(ctr, new Vector3(x1 - x0 + 0.006, y1 - y0 + 0.006, TH), qs, { name }));
  };
  // arched mouths: collision mirrors the visible opening patch exactly. The
  // mesh (makeOpeningGeometry) is a polar fan around (0, ARCH_CY) in wall
  // coordinates (u along the tangent, v = height) between the irregular arch
  // rim and the real outer rim polygon of the neighbouring wall columns. The
  // same angle samples and ray hits build thin slabs between matching inner
  // and outer points, so colliders hug the painted arch patch, follow its
  // uneven feet/top, and never cross into the walk-through opening.
  for (const ce of EXIT_COLS) {
    const info = exitFrame(ce), t = info.t;
    const cols = Array.from({ length: 6 }, (_, k) => (((ce - 2 + k) % N) + N) % N);
    const outer = [];
    const addOuter = (p) => outer.push({ u: p.x * t.x + p.z * t.z, v: p.y, p: p.clone() });
    for (let j = 0; j <= M; j++) addOuter(columnRows(cols[0])[j].p);
    for (let k = 1; k <= 5; k++) addOuter(columnRows(cols[k])[M].p);
    for (let j = M - 1; j >= 0; j--) addOuter(columnRows(cols[5])[j].p);
    for (let k = 4; k >= 1; k--) addOuter(columnRows(cols[k])[0].p);
    let area = 0;
    for (let i = 0; i < outer.length; i++) {
      const A = outer[i], B = outer[(i + 1) % outer.length];
      area += A.u * B.v - B.u * A.v;
    }
    if (area < 0) outer.reverse();
    const SEG = 34;
    const inner = archLoop(SEG).map(([u, v]) => ({ u, v }));
    const angOf = (p) => { const a = Math.atan2(p.v - ARCH_CY, p.u); return a < 0 ? a + TAU : a; };
    for (const p of outer) p.a = angOf(p);
    for (const p of inner) p.a = angOf(p);
    const samples = [];
    const addSample = (a, kind, obj) => {
      let s = samples.find((e) => Math.abs(e.a - a) < 1e-6);
      if (!s) { s = { a }; samples.push(s); }
      s[kind] = obj;
    };
    for (const p of outer) addSample(p.a, 'o', p);
    for (const p of inner) addSample(p.a, 'i', p);
    samples.sort((x, y) => x.a - y.a);
    const hit = (poly, a) => {
      const dx = Math.cos(a), dy = Math.sin(a);
      let best = null, bt = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const A = poly[i], B = poly[(i + 1) % poly.length];
        const ex = B.u - A.u, ey = B.v - A.v, fx = -A.u, fy = ARCH_CY - A.v;
        const den = ex * dy - ey * dx;
        if (Math.abs(den) < 1e-12) continue;
        const s = (fx * dy - fy * dx) / den;
        if (s < -1e-7 || s > 1 + 1e-7) continue;
        const tt = (fx * ey - fy * ex) / den;
        if (tt > 1e-7 && tt < bt) {
          bt = tt;
          const p = A.p && B.p ? A.p.clone().lerp(B.p, clamp(s, 0, 1)) : null;
          best = { u: dx * tt, v: ARCH_CY + dy * tt, p };
        }
      }
      return best;
    };
    for (let k = 0; k < samples.length; k++) {
      const A = samples[k], B = samples[(k + 1) % samples.length];
      const oA = A.o || hit(outer, A.a), oB = B.o || hit(outer, B.a);
      const iA = A.i || hit(inner, A.a), iB = B.i || hit(inner, B.a);
      if (!oA || !oB || !iA || !iB) continue;
      const ia = iA.p3 || (iA.p3 = openingPoint(ce, iA.u, iA.v, 0));
      const ib = iB.p3 || (iB.p3 = openingPoint(ce, iB.u, iB.v, 0));
      const oa = oA.p || openingPoint(ce, oA.u, oA.v, 0);
      const ob = oB.p || openingPoint(ce, oB.u, oB.v, 0);
      // horizontal fan strips along the wall base are covered by the floor
      if (ia.y < 0.02 && ib.y < 0.02 && oa.y < 0.02 && ob.y < 0.02) continue;
      if (ia.distanceToSquared(ib) < 1e-8) continue;
      // subdivide long radial runs so each slab hugs the curved wall
      const rlen = Math.max(ia.distanceTo(oa), ib.distanceTo(ob));
      const parts = Math.max(1, Math.ceil(rlen / 0.2));
      let pa = ia, pb = ib;
      for (let s = 1; s <= parts; s++) {
        const tt = s / parts;
        const qa = ia.clone().lerp(oa, tt), qb = ib.clone().lerp(ob, tt);
        addWallSlab(pa, pb, qb, qa, ce);
        pa = qa; pb = qb;
      }
    }
    // receding tunnel sleeve (same loop as the visible makeTunnelGeometry):
    // its floor and short collar walls are thin slabs following each sleeve
    // quad, with thickness tucked into the ground/rock so the dark passage
    // keeps its exact visible outline and nothing invisible blocks it
    const sleeve = archLoop(SEG, 8);
    for (let k = 0; k < sleeve.length; k++) {
      const a2 = sleeve[k], b2 = sleeve[(k + 1) % sleeve.length];
      const a0 = openingPoint(ce, a2[0], a2[1], 0), b0 = openingPoint(ce, b2[0], b2[1], 0);
      const a1 = openingPoint(ce, a2[0], a2[1], OPEN_DEPTH), b1 = openingPoint(ce, b2[0], b2[1], OPEN_DEPTH);
      if (a2[1] === 0 && b2[1] === 0) {
        // floor strip: visible top at y=0, thickness below
        addDirectedSlab(a0, b0, b1, a1, new Vector3(0, -1, 0), 0.10, 'tunnel-floor', 0.002);
      } else {
        // visual sleeve normal (b0-a0)×(b1-a0) faces the tunnel air; solid is opposite
        const nVis = new Vector3().crossVectors(b0.clone().sub(a0), b1.clone().sub(a0));
        if (nVis.lengthSq() < 1e-8) continue;
        addDirectedSlab(a0, b0, b1, a1, nVis.negate(), 0.14, 'tunnel-wall');
      }
    }
  }
  // floor-standing desk, its computer, and the chair tucked in front. Each
  // collider uses the exact same local dimensions as the visible meshes.
  const qDesk = new Quaternion().setFromAxisAngle(up, DESK.yaw);
  const qChair = new Quaternion().setFromAxisAngle(up, CHAIR.yaw);
  const addDeskBox = (lx, ly, lz, w, h, d, name) => world.add(new CollisionBox(
    localWorld(DESK.x, DESK.z, DESK.yaw, lx, ly, lz), new Vector3(w, h, d), qDesk, { name }));
  const addChairBox = (lx, ly, lz, w, h, d, name) => world.add(new CollisionBox(
    localWorld(CHAIR.x, CHAIR.z, CHAIR.yaw, lx, ly, lz), new Vector3(w, h, d), qChair, { name }));
  {
    const legH = DESK.top - DESK.thick;
    addDeskBox(0, DESK.top - DESK.thick / 2, 0, DESK.w, DESK.thick, DESK.d, 'desk');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      addDeskBox(sx * (DESK.w / 2 - DESK.legInset), legH / 2, sz * (DESK.d / 2 - DESK.legInset),
        DESK.leg, legH, DESK.leg, 'desk-leg');
    }
    addDeskBox(0, DESK.top + PC.caseH / 2, PC.caseZ, PC.caseW, PC.caseH, PC.caseD, 'computer');
    addDeskBox(0, DESK.top + PC.caseH + PC.monH / 2, PC.monZ, PC.monW, PC.monH, PC.monD, 'monitor');
    addDeskBox(0, DESK.top + PC.keyH / 2, PC.keyZ, PC.keyW, PC.keyH, PC.keyD, 'keyboard');
    addDeskBox(PC.mouseX, DESK.top + 0.015, PC.mouseZ, 0.07, 0.03, 0.11, 'mouse');
    const cLegH = CHAIR.seatY - CHAIR.seatT / 2;
    addChairBox(0, CHAIR.seatY, 0, CHAIR.seatW, CHAIR.seatT, CHAIR.seatD, 'chair');
    addChairBox(0, CHAIR.seatY + CHAIR.seatT / 2 + 0.02, 0, CHAIR.seatW - 0.06, 0.04, CHAIR.seatD - 0.06, 'chair-cushion');
    const backZ = -CHAIR.seatD / 2 + CHAIR.backT / 2;
    addChairBox(0, CHAIR.seatY + CHAIR.backH / 2, backZ, CHAIR.backW, CHAIR.backH, CHAIR.backT, 'chair-back');
    addChairBox(0, CHAIR.seatY + CHAIR.backH + 0.02, backZ, CHAIR.backW + 0.04, 0.05, CHAIR.backT + 0.04, 'chair-back-cap');
    addChairBox(0, 0.17, CHAIR.seatD / 2 - CHAIR.legInset, CHAIR.seatW - 0.16, 0.05, 0.04, 'chair-stretcher');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      addChairBox(sx * (CHAIR.seatW / 2 - CHAIR.legInset), cLegH / 2, sz * (CHAIR.seatD / 2 - CHAIR.legInset),
        CHAIR.leg, cLegH, CHAIR.leg, 'chair-leg');
    }
  }
  // crate stack with the candle: one tight box per visible crate, each
  // matching the crate's own size (including its corner trim) and rotation
  const aS = STACK.angle, th = -aS + STACK.rot;
  const pS = dir(aS).multiplyScalar(roundR(aS, 0) - STACK.off);
  {
    const yawQ = (y) => new Quaternion().setFromAxisAngle(up, y);
    const [bx, bz] = rotXZ(STACK.x, STACK.z, th);
    world.add(new CollisionBox(new Vector3(pS.x + bx, 0.32, pS.z + bz), new Vector3(0.81, 0.67, 0.69), yawQ(th), { name: 'crate-big' }));
    const [mx, mz] = rotXZ(STACK.x + STACK.m[0], STACK.z + STACK.m[2], th);
    world.add(new CollisionBox(new Vector3(pS.x + mx, 0.87, pS.z + mz), new Vector3(0.57, 0.49, 0.51), yawQ(th + 0.32), { name: 'crate-mid' }));
    const [sx, sz] = rotXZ(STACK.small[0], STACK.small[1], th);
    world.add(new CollisionBox(new Vector3(pS.x + sx, 0.17, pS.z + sz), new Vector3(0.39, 0.37, 0.37), yawQ(th + 0.35), { name: 'crate-small' }));
  }
  // floor lamp beside the crates: base disc, thin pole and cream shade as
  // three separate tight boxes following the visible parts (no full-height
  // block around the skinny pole)
  const pL = dir(LAMP_ANGLE).multiplyScalar(roundR(LAMP_ANGLE, 0) - 0.46);
  q.setFromAxisAngle(up, -LAMP_ANGLE);
  world.add(new CollisionBox(new Vector3(pL.x, 0.03, pL.z), new Vector3(0.30, 0.06, 0.30), q, { name: 'lamp-base' }));
  world.add(new CollisionBox(new Vector3(pL.x, 0.70, pL.z), new Vector3(0.05, 1.34, 0.05), q, { name: 'lamp-pole' }));
  world.add(new CollisionBox(new Vector3(pL.x, 1.44, pL.z), new Vector3(0.40, 0.24, 0.40), q, { name: 'lamp-shade' }));
  return world;
}

function exitFrame(ce) {
  const aC = (ce + 0.5) * DA;
  const n = dir(aC);
  const t = new Vector3(Math.cos(aC), 0, Math.sin(aC));
  const rW = roundR(aC, ARCH_CY);
  return { aC, n, t, rW };
}

// ---------- textures ----------
// crisp nearest-neighbour pixel-art canvas (screens, board, flyers, notes)
function pixelTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = NearestFilter;
  t.minFilter = NearestFilter;
  t.generateMipmaps = false;
  if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
// soft painted canvas (bilinear + mipmaps) so surfaces read as warm low-res
// brushwork like the reference cave, not as pixel blocks
function softCanvasTex(c, wrap = true) {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  if (wrap) t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  return t;
}

// seamless painted rock / earth tiles: warm brushy blotches, quantised to a
// retro palette with ordered dithering (softened by bilinear filtering)
function paintTex(size, palette, seed, cx, cy) {
  const cols = palette.split(' ');
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const tn = (x, y, s, per) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const m = (n) => ((n % per) + per) % per;
    const h = (a, b) => hash(m(a) * 127.1 + m(b) * 311.7 + s * 74.7);
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
  };
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x / size) * cx, v = (y / size) * cy;
    let n = 0.5 * tn(u, v * 0.6, seed, cx) + 0.3 * tn(u * 2, v * 1.2, seed + 3, cx * 2) + 0.2 * tn(u * 4, v * 1.8, seed + 7, cx * 4);
    n += (bayer[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.1;
    const cr = Math.abs(tn(u * 2 + 3.1, v * 1.2 + 1.7, seed + 11, cx * 2) - 0.5);
    if (cr < 0.016) n -= 0.2; // thin dark crevices
    g.fillStyle = cols[clamp(Math.floor(n * cols.length * 1.08 - 0.04), 0, cols.length - 1)];
    g.fillRect(x, y, 1, 1);
  }
  return softCanvasTex(c);
}
const rockWallTex = () => paintTex(64, '#755740 #87664b #977456 #a98563 #b8926d #c69e77', 1.3, 5, 4);
const rockFloorTex = () => paintTex(64, '#5c4231 #6a4a36 #78543d #866048 #946b50 #a17659', 4.7, 4, 4);
const rockRoofTex = () => paintTex(64, '#4c3829 #584232 #644a37 #6f533e #7b5c45 #88664e', 8.9, 4, 4);

// The soft painted cave-wall / cave-floor textures ARE this world's wood: the
// ledge, desk, chair, crates, board frame and computer all reuse them
// instead of a separate plank texture.
function boxUV(w, h, d, s = 1) {
  const geo = new BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * s * (w + d) * 0.5, uv.getY(i) * s * (h + d) * 0.6);
  return geo;
}

function beigeTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#b3aa8d'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = i % 3 ? 'rgba(90,82,64,0.18)' : 'rgba(226,218,190,0.2)';
    g.fillRect((i * 29) % 64, (i * 47) % 64, 2 + (i % 3), 1 + (i % 2));
  }
  const gr = g.createLinearGradient(0, 0, 64, 64);
  gr.addColorStop(0, 'rgba(255,244,210,0.16)'); gr.addColorStop(1, 'rgba(60,50,34,0.22)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return softCanvasTex(c);
}
function keysTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 24;
  const g = c.getContext('2d');
  g.fillStyle = '#8b846e'; g.fillRect(0, 0, 64, 24);
  g.fillStyle = '#6c6756'; g.fillRect(0, 0, 64, 2);
  g.fillStyle = '#423e32';
  for (let row = 0; row < 4; row++) {
    g.fillRect(2, 3 + row * 5, 60, 1);
    for (let x = 2; x < 62; x += 8) g.fillRect(x + 6, 4 + row * 5, 1, 4);
  }
  g.fillStyle = '#a29b84'; g.fillRect(22, 14, 20, 4);
  return softCanvasTex(c);
}
function noteTex() {
  return pixelTex(24, 32, (g) => {
    g.fillStyle = '#d3cab0'; g.fillRect(0, 0, 24, 32);
    g.fillStyle = '#b3aa90'; g.fillRect(0, 29, 24, 3); g.fillRect(21, 0, 3, 32);
    g.fillStyle = '#7a725d';
    g.fillRect(3, 4, 12, 2); g.fillRect(3, 8, 15, 1); g.fillRect(3, 11, 11, 1);
    g.fillRect(3, 15, 14, 1); g.fillRect(3, 18, 9, 1); g.fillRect(3, 22, 12, 1); g.fillRect(3, 25, 6, 1);
    g.fillStyle = '#b64c3c'; g.fillRect(10, 0, 4, 3);
  });
}
function skyTex() {
  return pixelTex(48, 48, (g) => {
    const cols = ['#fff0c4', '#ffe2a0', '#f4c579', '#d79c5b', '#a87048', '#73503c', '#4a3832', '#2f2a2c'];
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
      const d = Math.hypot(x - 23.5, y - 26.5) / 29;
      const v = d * (cols.length - 1) + (bayer[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.8;
      g.fillStyle = cols[clamp(Math.floor(v), 0, cols.length - 1)];
      g.fillRect(x, y, 1, 1);
    }
    g.fillStyle = '#fff8e2';
    for (const [x, y] of [[9, 9], [31, 7], [39, 17], [6, 22], [21, 13], [33, 25], [16, 6]]) g.fillRect(x, y, 1, 1);
    g.fillStyle = '#2a2226';
    for (const [x, y, w] of [[36, 34, 5], [41, 36, 4], [7, 37, 6], [3, 34, 3], [30, 41, 6]]) g.fillRect(x, y, w, 1);
  });
}

// ---------- tiny 5x7 pixel font (for the board, flyers, signs) ----------
const GLYPHS = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  '-': ['.....', '.....', '.....', '.###.', '.....', '.....', '.....'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '<': ['...#.', '..#..', '.#...', '#....', '.#...', '..#..', '...#.'],
  '>': ['.#...', '..#..', '...#.', '....#', '...#.', '..#..', '.#...'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  a: ['.....', '.....', '.###.', '....#', '.####', '#...#', '.####'],
  b: ['#....', '#....', '####.', '#...#', '#...#', '#...#', '####.'],
  c: ['.....', '.....', '.###.', '#....', '#....', '#...#', '.###.'],
  d: ['....#', '....#', '.####', '#...#', '#...#', '#...#', '.####'],
  e: ['.....', '.....', '.###.', '#...#', '#####', '#....', '.###.'],
  h: ['#....', '#....', '####.', '#...#', '#...#', '#...#', '#...#'],
  i: ['..#..', '.....', '.##..', '..#..', '..#..', '..#..', '.###.'],
  l: ['.##..', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  n: ['.....', '.....', '####.', '#...#', '#...#', '#...#', '#...#'],
  o: ['.....', '.....', '.###.', '#...#', '#...#', '#...#', '.###.'],
  p: ['.....', '.....', '####.', '#...#', '####.', '#....', '#....'],
  r: ['.....', '.....', '#.##.', '##..#', '#....', '#....', '#....'],
  s: ['.....', '.....', '.####', '#....', '.###.', '....#', '####.'],
  t: ['.#...', '.#...', '###..', '.#...', '.#...', '.#..#', '..##.'],
  u: ['.....', '.....', '#...#', '#...#', '#...#', '#...#', '.####'],
  w: ['.....', '.....', '#...#', '#...#', '#.#.#', '##.##', '#...#'],
};
function drawText(g, text, x, y, color, scale = 1) {
  g.fillStyle = color;
  for (let ci = 0; ci < text.length; ci++) {
    const gl = GLYPHS[text[ci]] || GLYPHS[text[ci].toUpperCase()] || GLYPHS[' '];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) {
      if (gl[r][c] === '#') g.fillRect(x + (ci * 6 + c) * scale, y + r * scale, scale, scale);
    }
  }
}
const textW = (s, scale = 1) => s.length * 6 * scale - scale;

// ---------- CHANGE LOG data (newest first; put every new version on top) ----------
const CHANGELOG = [
  {
    title: 'BETA 0.0.1 - NOW',
    lines: [
      'NEW HUB TUNE: DAWN, REARRANGED',
      'HUB MUSIC SMOOTHER, LIGHTER',
      'DESK + CHAIR + BIGGER WHITE PC',
      'ALL COLLIDERS MATCH THE MESHES',
      'CRATES + LAMP TIGHTENED',
      'IRREGULAR ARCH EXITS',
      'WOOD FLOOR/WALL, ENDS AT ARCH',
      'NEW HANDS FROM REFERENCE MODEL',
    ],
  },
  {
    title: '0.5.0 RETRO HOLLOW',
    lines: [
      '- TINY HOLLOW, LOW ROOF',
      '- CLASSIC GLOWING PC',
      '- SWING ELEVATOR JAZZ',
      '- 24 BARS, 138 BPM',
      '- WALK BASS, RIDE, LEAD',
      '- DING-DONG BELL',
    ],
  },
  {
    title: '0.4.0 REAL GEOMETRY',
    lines: [
      '- SCULPTED BARK WALL',
      '- CARVED ARCH EXITS',
      '- ROOT RIMS, MOSS FLOOR',
      '- LEAF CANOPY + HOLE',
      '- 16-BAR LOUNGE BOSSA',
      '0.3.0 COZY TREE HOLLOW',
      '- REPLACED DARK HALL',
    ],
  },
  {
    title: '0.2.0 DARK HALL',
    lines: [
      '- MONOLITH + COLUMNS',
      '- RING OF LIGHT',
      '0.1.0 FIRST ARMS',
      '- TWO TUBE ARMS, ELBOW',
      '- INWARD FIST TURN',
      '0.0.1 BASE IMPORT',
      '- WEBXR + PHYSICS PORT',
    ],
  },
];

// ---------- faceted geometry builders ----------
function pushTri(pos, col, uv, a, b, c, color, ua, ub, uc) {
  pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  for (let i = 0; i < 3; i++) col.push(color.r, color.g, color.b);
}
function finishGeo(pos, col, idx, uv) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  if (col) geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  if (uv) geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  if (idx) geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
const planarUV = (p, s) => [p.x * s + 0.37, p.z * s + 0.11];

function buildLat() {
  const lat = [];
  for (let i = 0; i < N; i++) {
    const H = wallTop(i), col = [];
    for (let j = 0; j <= M; j++) {
      const t = j / M;
      const y = H * t + (j > 0 && j < M ? (hash(i * 13 + j * 7) - 0.5) * 0.06 : 0);
      const jitter = j > 0 && j < M ? hash(i * 17 + j * 31) - 0.5 : 0;
      col.push(wallPoint(i, y, jitter));
    }
    lat.push(col);
  }
  return lat;
}

function makeWallGeometry(lat) {
  // painted rock tints: close warm hues with gentle facet variation, the rock
  // canvas carries the pattern (so no blocky colour mosaic, no symmetry)
  const palette = [0xf0c492, 0xe6b886, 0xf4ca9c, 0xdfb07e, 0xeabf8e, 0xe2b482].map((h) => new Color(h));
  const pos = [], col = [], uv = [];
  for (let i = 0; i < N; i++) {
    if (VISUAL_SKIP.has(i)) continue;
    const i1 = (i + 1) % N;
    const u0 = (i / N) * 11 + 0.13, u1 = ((i + 1) / N) * 11 + 0.13;
    for (let j = 0; j < M; j++) {
      const p00 = lat[i][j], p10 = lat[i1][j], p11 = lat[i1][j + 1], p01 = lat[i][j + 1];
      const v0 = (p00.y / 1.42) + 0.21, v1 = (p01.y / 1.42) + 0.21;
      const u00 = [u0, v0], u10 = [u1, v0], u11 = [u1, v1], u01 = [u0, v1];
      const c = palette[Math.floor(hash(i * 7 + j * 13 + 2) * palette.length)].clone()
        .multiplyScalar(0.84 + 0.22 * (j / M));
      pushTri(pos, col, uv, p00, p10, p11, c, u00, u10, u11);
      pushTri(pos, col, uv, p00, p11, p01, c.clone().multiplyScalar(0.95), u00, u11, u01);
    }
  }
  return finishGeo(pos, col, undefined, uv);
}

function makeFloorGeometry() {
  const NC = N;
  const levels = [0.24, 0.46, 0.68, 0.87, 1.0];
  const rings = [], uvRings = [];
  for (let k = 0; k < levels.length; k++) {
    const ring = [], uvr = [];
    for (let i = 0; i < NC; i++) {
      const a = i * DA + (k > 0 ? (hash(k * 41 + i * 13 + 3) - 0.5) * 0.09 : 0);
      const reach = inBay(i) ? Math.hypot(BAY[i][0], BAY[i][1]) + 0.16 : roundR(a, 0) + 0.16;
      const r = levels[k] * reach + (k > 0 && k < levels.length - 1 ? (hash(k * 19 + i * 7) - 0.5) * 0.2 : 0);
      const p = dir(a).multiplyScalar(r);
      const bump = k === 0 ? 0 : k === levels.length - 1 ? 0.02 : (hash(k * 11 + i * 23) - 0.5) * 0.07;
      p.y = clamp(bump, -0.02, 0.06);
      ring.push(p); uvr.push(planarUV(p, 0.8));
    }
    rings.push(ring); uvRings.push(uvr);
  }
  const center = new Vector3(0.12, 0.01, 0.2), centerUV = planarUV(center, 0.8);
  const palette = [0xd9b28c, 0xd2aa84, 0xdfb892, 0xcfa680].map((h) => new Color(h));
  const pos = [], col = [], uv = [];
  const faceColor = (seed) => palette[Math.floor(hash(seed) * palette.length)].clone().multiplyScalar(0.9 + hash(seed * 3.1) * 0.14);
  for (let i = 0; i < NC; i++) {
    const i1 = (i + 1) % NC;
    pushTri(pos, col, uv, center, rings[0][i], rings[0][i1], faceColor(i * 5 + 1), centerUV, uvRings[0][i], uvRings[0][i1]);
    for (let k = 0; k < rings.length - 1; k++) {
      const c = faceColor(i * 17 + k * 29 + 3);
      const a0 = rings[k][i], a1 = rings[k][i1], b0 = rings[k + 1][i], b1 = rings[k + 1][i1];
      pushTri(pos, col, uv, a0, b0, b1, c, uvRings[k][i], uvRings[k + 1][i], uvRings[k + 1][i1]);
      pushTri(pos, col, uv, a0, b1, a1, c.clone().multiplyScalar(0.96), uvRings[k][i], uvRings[k + 1][i1], uvRings[k][i1]);
    }
  }
  return finishGeo(pos, col, undefined, uv);
}

function makeCeilingGeometry() {
  const K = 5, NS = N;
  const rings = [], uvRings = [];
  for (let k = 0; k <= K; k++) {
    const s = k / K;
    const ring = [], uvr = [];
    for (let i = 0; i < NS; i++) {
      const a = i * DA + 0.05;
      const rh = HOLE.r * (0.8 + 0.36 * hash(i * 13 + 5));
      const inner = new Vector3(HOLE.x + Math.sin(a) * rh, HOLE.y + (hash(i * 7 + 2) - 0.5) * 0.08, HOLE.z - Math.cos(a) * rh);
      const rim = wallPoint(i, wallTop(i));
      const p = inner.lerp(rim, s);
      const mid = s > 0 && s < 1 ? Math.sin(Math.PI * s) : 0;
      p.y += mid * (0.08 * Math.sin(a * 4 + s * 4 + 1.2) + (hash(k * 23 + i * 11 + 4) - 0.5) * 0.11);
      ring.push(p); uvr.push(planarUV(p, 0.7));
    }
    rings.push(ring); uvRings.push(uvr);
  }
  const palette = [0xb08a66, 0xa6805c, 0xb99270, 0x9e7856].map((h) => new Color(h));
  const pos = [], col = [], uv = [];
  for (let k = 0; k < K; k++) for (let i = 0; i < NS; i++) {
    const i1 = (i + 1) % NS;
    const c = palette[Math.floor(hash(i * 9 + k * 17 + 7) * palette.length)].clone().multiplyScalar(0.88 + hash(i * 5 + k) * 0.16);
    const a0 = rings[k][i], a1 = rings[k][i1], b0 = rings[k + 1][i], b1 = rings[k + 1][i1];
    pushTri(pos, col, uv, a0, b0, b1, c, uvRings[k][i], uvRings[k + 1][i], uvRings[k + 1][i1]);
    pushTri(pos, col, uv, a0, b1, a1, c, uvRings[k][i], uvRings[k + 1][i1], uvRings[k][i1]);
  }
  return finishGeo(pos, col, undefined, uv);
}

// point on the cave wall around an opening: lateral u (metres along the
// tangent), height v, pushed dr outward into the wall / tunnel
function openingPoint(ce, u, v, dr = 0) {
  const { aC } = exitFrame(ce);
  let a = aC + u / roundR(aC, ARCH_CY);
  for (let k = 0; k < 3; k++) {
    const R = roundR(a, v) + dr;
    a = aC + Math.asin(clamp(u / R, -0.92, 0.92));
  }
  const R = roundR(a, v) + dr;
  return new Vector3(Math.sin(a) * R, v, -Math.cos(a) * R);
}
// closed 2D loop around an arch: right foot -> up/over the arch -> left foot,
// then back across the floor (optionally subdivided) to the right foot. CCW.
function archLoop(seg, floorDiv = 0) {
  const loop = [];
  for (let k = 0; k <= seg; k++) loop.push(archLocal(Math.PI - (k / seg) * Math.PI));
  for (let k = 1; k <= floorDiv; k++) loop.push([-OPEN_HW + (2 * OPEN_HW * k) / (floorDiv + 1), 0]);
  return loop;
}

// Floor-touching irregular arch mouth: a wall patch replacing the 5 skipped
// faces, whose outer rim is exactly the neighbouring wall columns/rows and
// whose inner rim is the uneven arch. The patch is swept by polar angle
// around a point inside the arch, so both rims are matched segment by segment.
function makeOpeningGeometry(ce, lat) {
  const { t } = exitFrame(ce);
  const cols = Array.from({ length: 6 }, (_, k) => (((ce - 2 + k) % N) + N) % N);
  const outer = [];
  const addOuter = (p) => outer.push({ u: p.x * t.x + p.z * t.z, v: p.y, p });
  for (let j = 0; j <= M; j++) addOuter(lat[cols[0]][j]);
  for (let k = 1; k <= 5; k++) addOuter(lat[cols[k]][M]);
  for (let j = M - 1; j >= 0; j--) addOuter(lat[cols[5]][j]);
  for (let k = 4; k >= 1; k--) addOuter(lat[cols[k]][0]);
  let area = 0;
  for (let i = 0; i < outer.length; i++) {
    const A = outer[i], B = outer[(i + 1) % outer.length];
    area += A.u * B.v - B.u * A.v;
  }
  if (area < 0) outer.reverse();
  const SEG = 34;
  const inner = archLoop(SEG).map(([u, v]) => ({ u, v }));
  const cx = 0, cy = ARCH_CY;
  const angOf = (p) => { const a = Math.atan2(p.v - cy, p.u - cx); return a < 0 ? a + TAU : a; };
  outer.forEach((p) => { p.a = angOf(p); });
  inner.forEach((p) => { p.a = angOf(p); });
  const samples = [];
  const addSample = (a, kind, obj) => {
    let s = samples.find((e) => Math.abs(e.a - a) < 1e-6);
    if (!s) { s = { a }; samples.push(s); }
    s[kind] = obj;
  };
  outer.forEach((p) => addSample(p.a, 'o', p));
  inner.forEach((p) => addSample(p.a, 'i', p));
  samples.sort((x, y) => x.a - y.a);
  // ray hit on a 2D loop; outer hits interpolate the exact wall-rim points
  const hit = (poly, a) => {
    const dx = Math.cos(a), dy = Math.sin(a);
    let best = null, bt = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const A = poly[i], B = poly[(i + 1) % poly.length];
      const ex = B.u - A.u, ey = B.v - A.v, fx = cx - A.u, fy = cy - A.v;
      const den = ex * dy - ey * dx;
      if (Math.abs(den) < 1e-12) continue;
      const s = (fx * dy - fy * dx) / den;
      if (s < -1e-7 || s > 1 + 1e-7) continue;
      const tt = (fx * ey - fy * ex) / den;
      if (tt > 1e-7 && tt < bt) {
        bt = tt;
        const p = A.p && B.p ? A.p.clone().lerp(B.p, clamp(s, 0, 1)) : null;
        best = { u: cx + dx * tt, v: cy + dy * tt, p };
      }
    }
    return best;
  };
  const palette = [0xecbd8c, 0xe2b381, 0xf0c698, 0xd9aa78, 0xe6b786].map((h) => new Color(h));
  const pos = [], col = [], uv = [];
  const uvOf = (p) => [p.u * 0.82 + 0.27, p.v * 0.82 + 0.13];
  const addTri = (p1, m1, p2, m2, p3, m3, cc) => {
    const ux = p2.x - p1.x, uy = p2.y - p1.y, uz = p2.z - p1.z;
    const vx = p3.x - p1.x, vy = p3.y - p1.y, vz = p3.z - p1.z;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-10) return;
    pushTri(pos, col, uv, p1, p2, p3, cc, uvOf(m1), uvOf(m2), uvOf(m3));
  };
  for (let k = 0; k < samples.length; k++) {
    const A = samples[k], B = samples[(k + 1) % samples.length];
    const oA = A.o || hit(outer, A.a), oB = B.o || hit(outer, B.a);
    const iA = A.i || hit(inner, A.a), iB = B.i || hit(inner, B.a);
    if (!oA || !oB || !iA || !iB) continue;
    const oa = oA.p || openingPoint(ce, oA.u, oA.v, 0);
    const ob = oB.p || openingPoint(ce, oB.u, oB.v, 0);
    const ia = iA.p3 || (iA.p3 = openingPoint(ce, iA.u, iA.v, 0));
    const ib = iB.p3 || (iB.p3 = openingPoint(ce, iB.u, iB.v, 0));
    const c = palette[Math.floor(hash(ce * 31 + k * 7 + 3) * palette.length)].clone()
      .multiplyScalar(0.86 + 0.16 * hash(k * 3.3 + ce));
    addTri(ia, iA, oa, oA, ob, oB, c);
    addTri(ia, iA, ob, oB, ib, iB, c.clone().multiplyScalar(0.95));
  }
  return finishGeo(pos, col, undefined, uv);
}

// short receding tunnel sleeve around the arch: wall pattern fading to black
function makeTunnelGeometry(ce, seg = 34) {
  const loop = archLoop(seg, 8);
  const levels = [0, 0.25, 0.5, 0.75, 1], shades = [0.88, 0.62, 0.38, 0.19, 0.06];
  const palette = [0xcf9f70, 0xc49466, 0xd6a678, 0xbf8f62, 0xcc9a6e].map((h) => new Color(h));
  const pos = [], col = [], uv = [];
  const uvOf = (p) => [p[0] * 0.82 + 0.27, p[1] * 0.82 + 0.13];
  for (let i = 0; i < loop.length; i++) {
    const a2 = loop[i], b2 = loop[(i + 1) % loop.length];
    for (let j = 0; j < levels.length - 1; j++) {
      const dr0 = levels[j] * OPEN_DEPTH, dr1 = levels[j + 1] * OPEN_DEPTH;
      const a0 = openingPoint(ce, a2[0], a2[1], dr0), b0 = openingPoint(ce, b2[0], b2[1], dr0);
      const a1 = openingPoint(ce, a2[0], a2[1], dr1), b1 = openingPoint(ce, b2[0], b2[1], dr1);
      const c = palette[Math.floor(hash(ce * 17 + i * 5 + j * 3 + 1) * palette.length)].clone()
        .multiplyScalar((shades[j] + shades[j + 1]) * 0.5);
      pushTri(pos, col, uv, a0, b0, b1, c, uvOf(a2), uvOf(b2), uvOf(b2));
      pushTri(pos, col, uv, a0, b1, a1, c, uvOf(a2), uvOf(b2), uvOf(a2));
    }
  }
  return finishGeo(pos, col, undefined, uv);
}

// organic slab: irregular polygon extruded from y=0 to y=thick. Group 0 is the
// top cap (floor texture), group 1 the vertical rise/sides (wall texture), so
// the ledge is literally made of the cave floor and walls.
function makeSlabGeometry(pts, thick, uvScale = 1.1) {
  const n = pts.length;
  let area = 0, cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % n];
    area += x0 * z1 - x1 * z0; cx += x0; cz += z0;
  }
  const order = area < 0 ? pts.slice().reverse() : pts;
  cx /= n; cz /= n;
  const pos = [cx, thick, cz], uv = [cx * uvScale + 0.2, cz * uvScale + 0.4], idx = [];
  for (const [x, z] of order) { pos.push(x, thick, z); uv.push(x * uvScale + 0.2, z * uvScale + 0.4); }
  for (let i = 0; i < n; i++) idx.push(0, 1 + ((i + 1) % n), 1 + i); // fan faces +Y (up)
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const [x0, z0] = order[i], [x1, z1] = order[(i + 1) % n];
    const len = Math.hypot(x1 - x0, z1 - z0), base = pos.length / 3;
    pos.push(x0, thick, z0, x1, thick, z1, x1, 0, z1, x0, 0, z0);
    uv.push(acc * uvScale, thick * uvScale + 0.2, (acc + len) * uvScale, thick * uvScale + 0.2, (acc + len) * uvScale, 0.2, acc * uvScale, 0.2);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    acc += len;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setIndex(idx);
  geo.addGroup(0, n * 3, 0);
  geo.addGroup(n * 3, n * 6, 1);
  geo.computeVertexNormals();
  return geo;
}

// sagging string of little triangular flags (pure decoration, hangs high)
function bunting(p0, p1, sag, count, colors) {
  const grp = new Group();
  const pt = (t) => new Vector3(
    p0.x + (p1.x - p0.x) * t, p0.y + (p1.y - p0.y) * t - sag * 4 * t * (1 - t), p0.z + (p1.z - p0.z) * t);
  const pts = [];
  for (let i = 0; i <= 20; i++) pts.push(pt(i / 20));
  grp.add(new Line(new BufferGeometry().setFromPoints(pts), new LineBasicMaterial({ color: 0x241810 })));
  const pos = [], col = [], c = new Color();
  for (let i = 0; i < count; i++) {
    const t0 = (i + 0.1) / count, t1 = (i + 0.9) / count;
    const a = pt(t0), b = pt(t1), tip = pt((t0 + t1) / 2);
    tip.y -= 0.125;
    c.set(colors[i % colors.length]);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, tip.x, tip.y, tip.z);
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.computeVertexNormals();
  grp.add(new Mesh(geo, new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })));
  return grp;
}

// A4 flyer (aspect 210:297) drawn with the pixel font and faux lines
function flyerTex(kind) {
  return pixelTex(64, 90, (g) => {
    const paper = kind === 'beta' ? '#e2d9bd' : kind === 'soon' ? '#d7cfb8' : '#cfd2bd';
    g.fillStyle = paper; g.fillRect(0, 0, 64, 90);
    g.fillStyle = 'rgba(80,60,30,0.16)'; g.fillRect(0, 86, 64, 4); g.fillRect(60, 0, 4, 90);
    g.fillStyle = '#3a3a30';
    if (kind === 'beta') {
      drawText(g, 'Beta', 9, 7, '#8f2f22', 2);
      drawText(g, '0.0.1', 3, 24, '#26261f', 2);
      g.fillStyle = '#8f2f22'; g.fillRect(6, 39, 52, 1);
      g.fillStyle = '#5a5a4c';
      for (let y = 44; y < 82; y += 5) g.fillRect(6, y, 34 + ((y * 7) % 17), 2);
      g.fillStyle = '#9a3527'; g.fillRect(6, 83, 14, 3);
    } else if (kind === 'soon') {
      drawText(g, 'SOON', 14, 9, '#2c3a56', 2);
      g.fillStyle = '#2c3a56'; g.fillRect(6, 25, 52, 1);
      g.fillStyle = '#5a5a4c';
      for (let y = 31; y < 84; y += 6) g.fillRect(6, y, 28 + ((y * 11) % 22), 2);
    } else {
      drawText(g, 'NEWS', 14, 9, '#3c4a2a', 2);
      g.fillStyle = '#3c4a2a'; g.fillRect(6, 25, 52, 1);
      g.fillStyle = '#5a5a4c';
      for (let y = 31; y < 84; y += 6) g.fillRect(6, y, 30 + ((y * 13) % 20), 2);
      g.fillStyle = '#6b6a56'; g.fillRect(38, 68, 18, 12);
    }
    g.fillStyle = '#c9c0a4'; g.fillRect(29, 0, 6, 4);           // pixel tape
    g.fillStyle = '#8d876f'; g.fillRect(0, 0, 64, 1); g.fillRect(0, 0, 1, 90);
  });
}

// ---------- proper floor-standing wooden desk with the bigger computer ----------
function buildDesk(woodTopMat, woodSideMat, woodMidMat, screenMat, ledMat) {
  const g = new Group();
  g.position.set(DESK.x, 0, DESK.z);
  g.rotation.y = DESK.yaw;
  const topY = DESK.top, legH = DESK.top - DESK.thick;

  // tabletop: cave-floor paint on top, cave-wall paint on the edges
  const topMats = [woodSideMat, woodSideMat, woodTopMat, woodMidMat, woodSideMat, woodSideMat];
  const top = new Mesh(boxUV(DESK.w, DESK.thick, DESK.d, 1.0), topMats);
  top.position.y = topY - DESK.thick / 2;
  g.add(top);
  const legGeo = boxUV(DESK.leg, legH, DESK.leg, 1.1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new Mesh(legGeo, woodSideMat);
    leg.position.set(sx * (DESK.w / 2 - DESK.legInset), legH / 2, sz * (DESK.d / 2 - DESK.legInset));
    g.add(leg);
  }
  const rail = new Mesh(boxUV(DESK.w - 0.28, 0.10, 0.06, 1.0), woodSideMat);
  rail.position.set(0, topY - DESK.thick - 0.05, -DESK.d / 2 + 0.10);
  g.add(rail);

  const beige = new MeshLambertMaterial({ map: beigeTex() });
  const dark = new MeshLambertMaterial({ color: 0x2a221c });
  const keys = new MeshLambertMaterial({ map: keysTex() });

  // chunky horizontal case sitting on the tabletop, CRT monitor on top of it
  const caseMesh = new Mesh(boxUV(PC.caseW, PC.caseH, PC.caseD, 0.85), beige);
  caseMesh.position.set(0, topY + PC.caseH / 2, PC.caseZ);
  g.add(caseMesh);
  const faceZ = PC.caseZ + PC.caseD / 2 + 0.001;
  const slot = new Mesh(new PlaneGeometry(0.24, 0.022), dark);
  slot.position.set(-0.25, topY + PC.caseH * 0.55, faceZ);
  g.add(slot);
  const floppy = new Mesh(new BoxGeometry(0.028, 0.085, 0.012), new MeshLambertMaterial({ color: 0x35598a }));
  floppy.position.set(0.26, topY + PC.caseH * 0.52, faceZ + 0.004);
  g.add(floppy);

  const monY = topY + PC.caseH + PC.monH / 2;
  const monitor = new Mesh(boxUV(PC.monW, PC.monH, PC.monD, 0.75), beige);
  monitor.position.set(0, monY, PC.monZ);
  g.add(monitor);
  const bezel = new Mesh(new PlaneGeometry(PC.screenW + 0.07, PC.screenH + 0.07), dark);
  bezel.position.set(0, monY, PC.monZ + PC.monD / 2 + 0.001);
  g.add(bezel);
  const screen = new Mesh(new PlaneGeometry(PC.screenW, PC.screenH), screenMat);
  screen.position.set(0, monY, PC.monZ + PC.monD / 2 + 0.002);
  g.add(screen);

  const keyboard = new Mesh(boxUV(PC.keyW, PC.keyH, PC.keyD, 0.9), keys);
  keyboard.position.set(0, topY + PC.keyH / 2, PC.keyZ);
  g.add(keyboard);
  const mouse = new Mesh(boxUV(0.07, 0.03, 0.11, 1.0), beige);
  mouse.position.set(PC.mouseX, topY + 0.015, PC.mouseZ);
  g.add(mouse);
  const led = new Mesh(new BoxGeometry(0.022, 0.012, 0.012), ledMat);
  led.position.set(0.37, topY + PC.caseH * 0.52, faceZ + 0.002);
  g.add(led);

  const cablePts = [
    new Vector3(0.18, monY - 0.12, PC.monZ - PC.monD / 2),
    new Vector3(0.26, 1.0, -0.4), new Vector3(0.36, 0.4, -0.42), new Vector3(0.48, 0.02, -0.5),
  ];
  g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(cablePts), 10, 0.018, 4, false), dark));

  const light = new PointLight(0x63e6d2, 4.4, 5.2, 1.8);
  light.position.set(0, monY + 0.15, PC.monZ + 0.62);
  g.add(light);
  return { group: g, light, led };
}

// ---------- warm wooden chair tucked in front of the desk ----------
function buildChair(woodMat, cushionMat) {
  const g = new Group();
  g.position.set(CHAIR.x, 0, CHAIR.z);
  g.rotation.y = CHAIR.yaw;
  const legH = CHAIR.seatY - CHAIR.seatT / 2;

  const seat = new Mesh(boxUV(CHAIR.seatW, CHAIR.seatT, CHAIR.seatD, 1.0), woodMat);
  seat.position.y = CHAIR.seatY;
  g.add(seat);
  const cushion = new Mesh(boxUV(CHAIR.seatW - 0.06, 0.04, CHAIR.seatD - 0.06, 1.0), cushionMat);
  cushion.position.y = CHAIR.seatY + CHAIR.seatT / 2 + 0.02;
  g.add(cushion);
  const backZ = -CHAIR.seatD / 2 + CHAIR.backT / 2;
  const back = new Mesh(boxUV(CHAIR.backW, CHAIR.backH, CHAIR.backT, 1.0), woodMat);
  back.position.set(0, CHAIR.seatY + CHAIR.backH / 2, backZ);
  g.add(back);
  const backCap = new Mesh(boxUV(CHAIR.backW + 0.04, 0.05, CHAIR.backT + 0.04, 1.0), woodMat);
  backCap.position.set(0, CHAIR.seatY + CHAIR.backH + 0.02, backZ);
  g.add(backCap);
  const legGeo = boxUV(CHAIR.leg, legH, CHAIR.leg, 1.1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new Mesh(legGeo, woodMat);
    leg.position.set(sx * (CHAIR.seatW / 2 - CHAIR.legInset), legH / 2, sz * (CHAIR.seatD / 2 - CHAIR.legInset));
    g.add(leg);
  }
  const stretcher = new Mesh(boxUV(CHAIR.seatW - 0.16, 0.05, 0.04, 1.0), woodMat);
  stretcher.position.set(0, 0.17, CHAIR.seatD / 2 - CHAIR.legInset);
  g.add(stretcher);
  return g;
}

// chunky real-looking wooden crate built from the shared painted "wood":
// box body with corner posts and thicker lid/bottom boards
function makeCrate(w, h, d, map) {
  const g = new Group();
  const body = new Mesh(boxUV(w, h, d, 1.05), new MeshLambertMaterial({ map, color: 0xf2e2c8 }));
  g.add(body);
  const trim = new MeshLambertMaterial({ map, color: 0xc9aa86 });
  const t = Math.max(0.04, Math.min(w, d) * 0.09);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = new Mesh(new BoxGeometry(t, h + 0.014, t), trim);
    post.position.set(sx * (w / 2 - t / 2 + 0.014), 0, sz * (d / 2 - t / 2 + 0.014));
    g.add(post);
  }
  for (const sy of [-1, 1]) {
    const edge = new Mesh(boxUV(w + 0.03, t + 0.012, d + 0.03, 0.9), trim);
    edge.position.y = sy * (h / 2 - t / 2 + 0.008);
    g.add(edge);
  }
  return g;
}

// ---------- hub visuals, board and lights ----------
export function setupHub(scene) {
  scene.background = new Color(0x020202);
  scene.fog = new FogExp2(0x0d0805, 0.03);

  // soft, warm ambient so the hollow reads golden and cozy instead of muddy
  scene.add(new HemisphereLight(0xffe6c8, 0x6a4634, 0.82));
  const fill = new DirectionalLight(0xffd8b0, 0.32);
  fill.position.set(0.8, 4, 0.6);
  scene.add(fill);

  const room = new Group();
  scene.add(room);
  const lat = buildLat();
  const wallPaint = rockWallTex(), floorPaint = rockFloorTex(), roofPaint = rockRoofTex();
  // the painted cave textures double as this world's wood for built-in bits
  const woodTopMat = new MeshLambertMaterial({ map: floorPaint, color: 0xe8c096, side: DoubleSide });
  const woodSideMat = new MeshLambertMaterial({ map: wallPaint, color: 0xe6ba88, side: DoubleSide });
  const woodMidMat = new MeshLambertMaterial({ map: floorPaint, color: 0xd8b48c });

  // soft painted rock-wood walls / earth floor / earthy ceiling, arched mouths cut in
  const rockMat = (map) => new MeshLambertMaterial({ vertexColors: true, map, side: DoubleSide });
  const wallMat = rockMat(wallPaint);
  room.add(new Mesh(makeWallGeometry(lat), wallMat));
  for (const ce of EXIT_COLS) {
    room.add(new Mesh(makeOpeningGeometry(ce, lat), wallMat));
    room.add(new Mesh(makeTunnelGeometry(ce), wallMat));
  }
  room.add(new Mesh(makeFloorGeometry(), rockMat(floorPaint)));
  room.add(new Mesh(makeCeilingGeometry(), rockMat(roofPaint)));

  // warm blocky sky seen through the irregular hole in the low ceiling
  const sky = new Mesh(new PlaneGeometry(2.4, 2.4), new MeshBasicMaterial({ map: skyTex(), fog: false }));
  sky.rotation.x = Math.PI / 2;
  sky.position.set(HOLE.x, HOLE.y + 0.1, HOLE.z);
  room.add(sky);
  const holeLight = new PointLight(0xffc27a, 8.2, 7.5, 1.8);
  holeLight.position.set(HOLE.x, HOLE.y - 0.18, HOLE.z);
  scene.add(holeLight);

  // uneven ledge growing out of the bay (~0.5 m high, one organic slab): its
  // top is the cave floor texture and its rise/sides are the cave wall texture
  const platform = new Mesh(makeSlabGeometry(PLAT_PTS, PLAT_Y, 1.05), [woodTopMat, woodSideMat]);
  room.add(platform);

  // warm golden light over the bay, its board and the flyers
  const nookLight = new PointLight(0xffb870, 2.9, 4.8, 1.8);
  nookLight.position.set(0, 2.05, 2.1);
  scene.add(nookLight);

  // BIG change log board (1.4 x 0.7 m, 200x100 pixel screen) on a wooden
  // backing panel hung on the uneven bay wall
  const boardGroup = new Group();
  boardGroup.position.set(0, BOARD.y, BOARD.z);
  boardGroup.rotation.y = -Math.PI; // faces into the room (viewer's right = local +X)
  room.add(boardGroup);
  const panel = new Mesh(boxUV(BACKING.w, BACKING.h, 0.055, 1.0), woodMidMat);
  panel.position.z = -0.09;
  boardGroup.add(panel);
  const frame = new Mesh(boxUV(BOARD.w + 0.12, BOARD.h + 0.12, 0.08, 1.0), new MeshLambertMaterial({ map: wallPaint, color: 0xb6987a }));
  frame.position.z = -0.04;
  boardGroup.add(frame);
  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = BOARD.canvasW; boardCanvas.height = BOARD.canvasH;
  const bg = boardCanvas.getContext('2d');
  const boardTex = new CanvasTexture(boardCanvas);
  boardTex.colorSpace = SRGBColorSpace;
  boardTex.magFilter = NearestFilter; boardTex.minFilter = NearestFilter; boardTex.generateMipmaps = false;
  const boardMat = new MeshBasicMaterial({ map: boardTex, fog: false });
  const boardScreen = new Mesh(new PlaneGeometry(BOARD.w, BOARD.h), boardMat);
  boardScreen.position.z = 0.005;
  boardGroup.add(boardScreen);
  let boardPage = 0;
  const BW = BOARD.canvasW, BH = BOARD.canvasH;
  function drawBoard(page) {
    boardPage = ((page % CHANGELOG.length) + CHANGELOG.length) % CHANGELOG.length;
    const data = CHANGELOG[boardPage];
    bg.fillStyle = '#0b1816'; bg.fillRect(0, 0, BW, BH);
    bg.fillStyle = '#24443c'; bg.fillRect(1, 1, BW - 2, BH - 2);
    bg.fillStyle = '#0d1d1a'; bg.fillRect(2, 2, BW - 4, BH - 4);
    bg.fillStyle = '#f0c078'; bg.fillRect(3, 3, BW - 6, 13);
    drawText(bg, 'CHANGE LOG', 7, 6, '#2a1a08', 1);
    const counter = `${String(boardPage + 1).padStart(2, '0')}/${String(CHANGELOG.length).padStart(2, '0')}`;
    drawText(bg, counter, BW - 6 - textW(counter), 6, '#2a1a08', 1);
    const step = data.lines.length > 7 ? 8 : 10;
    data.lines.forEach((line, n) => drawText(bg, line.slice(0, 31), 7, 21 + n * step, n === 0 ? '#c8ffe9' : '#93e6cf', 1));
    drawText(bg, '< TAP: FLIP >', 7, 91, '#5fae9c', 1);
    const ver = 'BETA 0.0.1';
    drawText(bg, ver, BW - 7 - textW(ver), 91, '#f0c078', 1);
    boardTex.needsUpdate = true;
  }
  drawBoard(0);

  // A4 flyers (0.21 m x 0.297 m) pinned on the backing panel; one reads Beta 0.0.1
  const flyerMats = {
    beta: new MeshBasicMaterial({ map: flyerTex('beta'), fog: false }),
    soon: new MeshBasicMaterial({ map: flyerTex('soon'), fog: false }),
    news: new MeshBasicMaterial({ map: flyerTex('news'), fog: false }),
  };
  const flyerGeom = new PlaneGeometry(0.21, 0.297);
  for (const [kind, x, y, z, rot] of [
    ['news', -0.875, 0.13, -0.058, 0.04],
    ['soon', -0.875, -0.2, -0.06, -0.055],
    ['beta', 0.875, -0.07, -0.058, 0.03],
  ]) {
    const f = new Mesh(flyerGeom, flyerMats[kind]);
    f.position.set(x, y, z);
    f.rotation.z = rot;
    boardGroup.add(f);
  }

  // proper floor-standing desk against the +X cave wall (legs reach the
  // floor), the bigger computer with a plain white screen on it, and a chair
  // tucked in front. Same local numbers drive both visuals and collisions.
  const screenMat = new MeshBasicMaterial({ color: 0xffffff, fog: false });
  const ledMat = new MeshBasicMaterial({ color: 0x7dff8a, fog: false });
  const pc = buildDesk(woodTopMat, woodSideMat, woodMidMat, screenMat, ledMat);
  room.add(pc.group);
  const chairWood = new MeshLambertMaterial({ map: floorPaint, color: 0xd8ae82 });
  const chairCushion = new MeshLambertMaterial({ color: 0x9c5a44 });
  room.add(buildChair(chairWood, chairCushion));
  const aPC = COMPUTER_ANGLE;

  // magenta wash around the computer, like a neon lamp tucked in the corner
  const pinkPos = dir(aPC - 0.42).multiplyScalar(roundR(aPC, 0) - 0.95);
  const pinkLight = new PointLight(0xff5fc8, 2.0, 3.6, 1.8);
  pinkLight.position.set(pinkPos.x, 1.15, pinkPos.z);
  scene.add(pinkLight);

  // pixel notes stuck on the wall near the computer
  const noteMat = new MeshLambertMaterial({ map: noteTex() });
  for (const [da, y, s] of [[-0.26, 1.52, 0.17], [-0.02, 1.74, 0.15], [0.22, 1.6, 0.16]]) {
    const a = aPC + da;
    const p = dir(a).multiplyScalar(roundR(a, y) - 0.045);
    const note = new Mesh(new PlaneGeometry(s, s * 1.33), noteMat);
    note.position.set(p.x, y, p.z);
    note.rotation.y = -a;
    note.rotateZ((hash(da * 17 + y) - 0.5) * 0.35);
    room.add(note);
  }

  // bigger, framed wooden crates with a candle burning on the corner
  const aS = STACK.angle;
  const pS = dir(aS).multiplyScalar(roundR(aS, 0) - STACK.off);
  const stack = new Group();
  stack.position.set(pS.x, 0, pS.z);
  stack.rotation.y = -aS + STACK.rot;
  const crateBig = makeCrate(0.78, 0.64, 0.66, floorPaint);
  crateBig.position.set(STACK.x, 0.32, STACK.z);
  stack.add(crateBig);
  const crateMid = makeCrate(0.54, 0.46, 0.48, floorPaint);
  crateMid.position.set(STACK.x + STACK.m[0], 0.64 + 0.23, STACK.z + STACK.m[2]);
  crateMid.rotation.y = 0.32;
  stack.add(crateMid);
  const crateSmall = makeCrate(0.36, 0.34, 0.34, floorPaint);
  crateSmall.position.set(STACK.small[0], 0.17, STACK.small[1]);
  crateSmall.rotation.y = 0.35;
  stack.add(crateSmall);
  const iron = new MeshLambertMaterial({ color: 0x2f2620 });
  const dish = new Mesh(new CylinderGeometry(0.065, 0.074, 0.018, 9), iron);
  dish.position.set(-0.2, 0.649, 0.16); stack.add(dish);
  const wax = new Mesh(new CylinderGeometry(0.036, 0.042, 0.17, 8), new MeshLambertMaterial({ color: 0xf2e4c2 }));
  wax.position.set(-0.2, 0.743, 0.16); stack.add(wax);
  const flameMat = new MeshBasicMaterial({ color: 0xffd36a, fog: false });
  const flame = new Mesh(new BoxGeometry(0.032, 0.06, 0.032), flameMat);
  flame.position.set(-0.2, 0.86, 0.16); stack.add(flame);
  const candleLight = new PointLight(0xffa94d, 1.5, 2.8, 1.8);
  candleLight.position.set(-0.2, 0.93, 0.16); stack.add(candleLight);
  room.add(stack);

  // floor lamp with a cream shade beside the crates
  const pL = dir(LAMP_ANGLE).multiplyScalar(roundR(LAMP_ANGLE, 0) - 0.46);
  const lamp = new Group();
  lamp.position.set(pL.x, 0, pL.z);
  const lampBase = new Mesh(new CylinderGeometry(0.12, 0.15, 0.05, 9), iron);
  lampBase.position.y = 0.026; lamp.add(lampBase);
  const pole = new Mesh(new CylinderGeometry(0.016, 0.02, 1.36, 6), iron);
  pole.position.y = 0.72; lamp.add(pole);
  const shade = new Mesh(
    new CylinderGeometry(0.085, 0.2, 0.23, 10, 1, true),
    new MeshLambertMaterial({ color: 0xffe9bd, emissive: 0x8a5c26, side: DoubleSide }));
  shade.position.y = 1.44; lamp.add(shade);
  const bulb = new Mesh(new BoxGeometry(0.07, 0.07, 0.07), flameMat);
  bulb.position.y = 1.4; lamp.add(bulb);
  const lampLight = new PointLight(0xffc070, 2.5, 4.4, 1.8);
  lampLight.position.y = 1.36; lamp.add(lampLight);
  room.add(lamp);

  // warm bunting strung under the low ceiling (high decoration, no collision)
  const flagCols = ['#ff9a3c', '#ffd166', '#ff5d5d', '#b06bff', '#4fd6c8', '#ff7ad9'];
  const wallSpot = (i, y) => {
    const a = i * DA, r = roundR(a, y) - 0.05;
    return new Vector3(Math.sin(a) * r, y, -Math.cos(a) * r);
  };
  room.add(bunting(new Vector3(-1.16, 2.36, 1.99), new Vector3(1.08, 2.36, 1.99), 0.13, 11, flagCols));
  room.add(bunting(wallSpot(2.4, 1.98), wallSpot(8.7, 2.02), 0.22, 13, flagCols));
  room.add(bunting(wallSpot(22.4, 2.02), wallSpot(31.0, 1.98), 0.22, 16, flagCols));

  // fine drifting pixel dust, mostly warm with a teal tint near the computer
  const COUNT = 46;
  const base = new Float32Array(COUNT * 3), phase = new Float32Array(COUNT);
  const pPos = new Float32Array(COUNT * 3), pCol = new Float32Array(COUNT * 3);
  const warm = new Color(0xffd8a6), teal = new Color(0x9ff2e6), c = new Color();
  for (let i = 0; i < COUNT; i++) {
    const a = hash(i * 3.7 + 1) * TAU, r = 0.3 + hash(i * 5.1 + 2) * 1.7;
    const x = Math.sin(a) * r, y = 0.3 + hash(i * 7.3 + 3) * 1.6, z = -Math.cos(a) * r + 0.25;
    base[i * 3] = x; base[i * 3 + 1] = y; base[i * 3 + 2] = z;
    pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
    phase[i] = hash(i * 11.3 + 4) * TAU;
    const nearPc = Math.exp(-Math.hypot(x - DESK.x, z - DESK.z) * 1.2);
    c.copy(warm).lerp(teal, nearPc * 0.8);
    pCol[i * 3] = c.r; pCol[i * 3 + 1] = c.g; pCol[i * 3 + 2] = c.b;
  }
  const dustGeo = new BufferGeometry();
  dustGeo.setAttribute('position', new BufferAttribute(pPos, 3));
  dustGeo.setAttribute('color', new BufferAttribute(pCol, 3));
  const dustTex = pixelTex(4, 4, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 4, 4); });
  const dust = new Points(dustGeo, new PointsMaterial({
    size: 0.012, map: dustTex, vertexColors: true, transparent: true, opacity: 0.6,
    depthWrite: false, sizeAttenuation: true, fog: false, alphaTest: 0.3,
  }));
  room.add(dust);

  // ---------- board flipping: hands in VR, click / arrow keys on desktop ----------
  let touchLatch = false, lastFlip = -1e9;
  const hLocal = new Vector3(), raycaster = new Raycaster(), ndc = new Vector2();
  window.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') drawBoard(boardPage + 1);
    else if (e.key === 'ArrowLeft') drawBoard(boardPage - 1);
  });
  function pointer(cx, cy, camera) {
    ndc.set((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(boardScreen, false)[0];
    if (!hit) return false;
    const lp = boardGroup.worldToLocal(hit.point.clone());
    // the board faces the room (rotation -PI): local +X is the viewer's left
    drawBoard(boardPage + (lp.x > 0.16 ? -1 : 1));
    return true;
  }

  return {
    pointer,
    flip: (dir) => drawBoard(boardPage + dir),
    update(time, player) {
      const t = time * 0.001;
      holeLight.intensity = 8.2 + 0.4 * Math.sin(t * 0.5);
      nookLight.intensity = 2.9 + 0.15 * Math.sin(t * 0.6 + 1.3);
      lampLight.intensity = 2.5 + 0.12 * Math.sin(t * 1.7) + 0.06 * Math.sin(t * 5.3);
      candleLight.intensity = 1.45 + 0.25 * Math.sin(t * 6.1 + 0.7) + 0.15 * Math.sin(t * 11.3);
      flame.scale.y = 0.85 + 0.2 * Math.sin(t * 9.3) + 0.1 * Math.sin(t * 15.7);
      pinkLight.intensity = 2.0 + 0.12 * Math.sin(t * 0.9 + 2.1);
      pc.light.intensity = 4.4 + 0.45 * Math.sin(t * 2.3) + 0.2 * Math.sin(t * 7.1);
      pc.led.visible = Math.sin(t * 3.1) > -0.6;
      const arr = dustGeo.attributes.position.array;
      for (let i = 0; i < COUNT; i++) {
        const ph = phase[i];
        arr[i * 3] = base[i * 3] + Math.sin(t * 0.21 + ph) * 0.11;
        arr[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * 0.33 + ph * 1.7) * 0.09;
        arr[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * 0.17 + ph) * 0.09;
      }
      dustGeo.attributes.position.needsUpdate = true;

      if (!player) return;
      boardGroup.updateMatrixWorld();
      let touching = false;
      for (const h of [player.lastLeftHandPosition, player.lastRightHandPosition]) {
        if (!h || !Number.isFinite(h.x)) continue;
        hLocal.copy(h);
        boardGroup.worldToLocal(hLocal);
        if (Math.abs(hLocal.x) < 0.82 && Math.abs(hLocal.y) < 0.43 && hLocal.z > -0.3 && hLocal.z < 0.5) touching = true;
      }
      if (touching && !touchLatch && time - lastFlip > 550) {
        drawBoard(boardPage + 1);
        lastFlip = time;
      }
      touchLatch = touching;
    },
  };
}