// First-person gorilla model: long furry arms that grow out of the shoulders
// at headset height and stretch to the hands.
//
// Each arm is one continuous limb: shoulder cap -> upper arm -> rounded elbow
// -> forearm -> a rigid fur wrist bridge -> sculpted palm. The tube is swept
// along shoulder -> elbow -> wrist with no ball joints or seams, the elbow
// bends toward a pole at the side of the body, and the forearm is a smooth
// Bezier (with finer rings toward the wrist) that bends toward the hand's
// wrist axis. The radius follows a smooth spline from shoulder to wrist.
//
// The hands are drawn exactly where the locomotion code keeps the physical
// hands (player.lastLeft/RightHandPosition), so what you see is what you push
// off with. Each hand is a compact, sculpted fur hand (generated in
// handData.js) with a rounded palm, two chunky tapered fingers and one thick
// thumb, built in the anatomical hand frame (+x across the knuckles toward
// the thumb, +y out of the back of the hand, +z toward the wrist with the
// fingers pointing -z). Both the arm and the hand share one fur material and
// one fur texture; hand UVs are generated in the same physical scale and
// strand direction as the forearm, so there is no colour or pattern break at
// the wrist.
//
// The wrist is part of the hand: a fixed fur bridge (5 spans) turns the round
// forearm end at WRIST_ANAT into the palm's superellipse wrist cut and moves
// rigidly with the hand, so it can never fold, tear or pinch when the palm
// rotates. The forearm's last ring is locked to the bridge ring in the hand
// frame and shares its normals, while the forearm twists smoothly to follow
// palm roll (parallel transport from the wrist).
import {
  BufferAttribute, BufferGeometry, CanvasTexture, DynamicDrawUsage, DoubleSide, Euler,
  Group, Matrix4, Mesh, MeshLambertMaterial, Quaternion, RepeatWrapping, SRGBColorSpace,
  Vector3,
} from 'three';
import { HAND_PIECES, HAND_WRIST, superellipsePoint } from './handData.js';

const Y_AXIS = new Vector3(0, 1, 0);
export const SIDES = Object.freeze(['left', 'right']);

// Shoulder position relative to the head centre (metres; x right, y up, z back,
// so -z is where the player looks). The shoulders only follow the head's yaw,
// so pitching or rolling the headset never rolls the arms.
export const SHOULDERS = Object.freeze({
  left: Object.freeze(new Vector3(-0.205, -0.075, 0.040)),
  right: Object.freeze(new Vector3(0.205, -0.075, 0.040)),
});

// The hand is modelled in a shared anatomical frame (metres):
//   +x across the palm (the thumb sits on the medial side: +x for the left
//      hand, -x for the right),
//   +y out of the back of the hand (so the palm faces -y),
//   +z toward the wrist (the fingers point -z).
// `HAND_TURN` turns the whole hand in grip space about the grip X axis
// (the back-of-hand axis for the right hand, the palm axis for the left),
// which moves the fingers toward the thumb side (-Z_grip) of each grip.
// When the palm is held flat facing the floor this is a 30 degree inward yaw:
// the left hand swings to the right and the right hand swings to the left, so
// the fingers point toward the centre instead of splaying outwards.
export const HAND_TURN = 0.52; // ~30 degrees toward the thumb side

// How the anatomical hand frame maps into WebXR grip space
// (grip +X = out of the back of the right hand / palm of the left hand,
// +Y toward the wrist, -Z along the handle toward the thumb):
//   right: grip (x, y, z) = (y_anat, z_anat, x_anat)
//   left:  grip (x, y, z) = (-y_anat, z_anat, -x_anat)
// so the backs of the hands face outwards and the thumbs sit on -Z_grip.
function baseRigQuaternion(side) {
  const m = new Matrix4();
  if (side === 'right') {
    m.makeBasis(new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  } else {
    m.makeBasis(new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 1, 0));
  }
  return new Quaternion().setFromRotationMatrix(m);
}
const TURN_QUAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), HAND_TURN);

// Rotation of the hand rig (anatomical frame -> grip space), including the
// inward turn. `rig.quaternion` is set to this in `_makeArm`.
function handRigQuaternion(side) {
  return TURN_QUAT.clone().multiply(baseRigQuaternion(side));
}
const HAND_RIG_QUAT = Object.freeze({
  left: handRigQuaternion('left'),
  right: handRigQuaternion('right'),
});

// Wrist joint / tube end in the anatomical hand frame: the forearm tube ends
// this far behind the palm opening, where the fixed wrist bridge turns its
// circular ring into the palm's wrist cut. It is mapped through the rig into
// grip space to get `WRIST_LOCAL`.
export const WRIST_ANAT = Object.freeze(new Vector3(0, HAND_WRIST.centerY, 0.100));
export const WRIST_LOCAL = Object.freeze({
  left: WRIST_ANAT.clone().applyQuaternion(HAND_RIG_QUAT.left),
  right: WRIST_ANAT.clone().applyQuaternion(HAND_RIG_QUAT.right),
});

// Returns the grip-space orientation that puts the hand's anatomical frame
// at `anatFrame` in tracking space (identity = palm flat facing down, fingers
// pointing straight forward, thumb toward the player's midline). Used by the
// tests to build a natural palm-down floor push pose from the real rig.
export function gripQuatForHandFrame(side, anatFrame = new Quaternion()) {
  return anatFrame.clone().multiply(HAND_RIG_QUAT[side].clone().invert());
}

// Nominal lengths of the two arm segments (metres) when the hand is within
// rest reach. Farther away both segments stretch together.
export const ARM_SEGMENTS = Object.freeze({
  upper: 0.30,
  forearm: 0.32,
});
const REST_REACH = ARM_SEGMENTS.upper + ARM_SEGMENTS.forearm;

// The elbow bends toward a pole that hangs out to the side and slightly down
// behind the shoulder (in the yaw-rotated frame: x right, y up, z back).
const ELBOW_POLES = Object.freeze({
  left: Object.freeze(new Vector3(-0.80, -0.62, 0.24).normalize()),
  right: Object.freeze(new Vector3(0.80, -0.62, 0.24).normalize()),
});

// Elbow bend (radians between the upper arm and the shoulder->wrist line):
// strongly folded when the hand is at the shoulder, easing to a visible bend
// when the arm is stretched far out, so the arm never collapses into a stick.
const BEND_NEAR = 1.75;
const BEND_FAR = 0.20;
const BEND_CURVE = 1.6;

// Radius profiles along the unit length of the upper arm and the forearm:
// [position 0..1, radius in metres]. Thick at the shoulder, tapering to the
// elbow, a slight swell on the forearm, then tapering into the wrist. The
// values are interpolated with a shape-preserving cubic (PCHIP) spline, so
// the surface is smooth and has no ring-shaped bulges.
const UPPER_RADIUS_PROFILE = [
  [0.00, 0.0840],
  [0.14, 0.0860],
  [0.32, 0.0820],
  [0.55, 0.0750],
  [0.78, 0.0675],
  [1.00, 0.0595],
];
const FOREARM_RADIUS_PROFILE = [
  [0.00, 0.0595],
  [0.14, 0.0635],
  [0.33, 0.0610],
  [0.56, 0.0555],
  [0.76, 0.0480],
  [0.90, 0.0395],
  [1.00, 0.0340],
];

function makeRadiusCurve(points) {
  const n = points.length;
  const ts = points.map((p) => p[0]);
  const rs = points.map((p) => p[1]);
  const h = [];
  const d = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(ts[i + 1] - ts[i]);
    d.push((rs[i + 1] - rs[i]) / h[i]);
  }
  const m = new Array(n);
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  const endSlope = (h0, h1, d0, d1) => {
    let s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1);
    if (s * d0 <= 0) s = 0;
    else if (d0 * d1 <= 0 && Math.abs(s) > 3 * Math.abs(d0)) s = 3 * d0;
    return s;
  };
  m[0] = endSlope(h[0], h[1], d[0], d[1]);
  m[n - 1] = endSlope(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  return (t) => {
    if (t <= ts[0]) return rs[0];
    if (t >= ts[n - 1]) return rs[n - 1];
    let i = 0;
    while (i < n - 2 && t > ts[i + 1]) i++;
    const hi = h[i];
    const s = (t - ts[i]) / hi;
    const s2 = s * s;
    const s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * rs[i]
      + (s3 - 2 * s2 + s) * hi * m[i]
      + (-2 * s3 + 3 * s2) * rs[i + 1]
      + (s3 - s2) * hi * m[i + 1];
  };
}

const upperRadius = makeRadiusCurve(UPPER_RADIUS_PROFILE);
const forearmRadius = makeRadiusCurve(FOREARM_RADIUS_PROFILE);
const SHOULDER_RADIUS = upperRadius(0);
const WRIST_RADIUS = forearmRadius(1);

// Hand and wrist geometry. The hand is a compact procedural sculpt (see
// handData.js): a rounded palm, two drooping tapered fingers and one thumb.
// HAND_PIECES holds the palm and the digits (0 = lateral/pinkie side,
// 1 = medial/index side with the thumb); digit vertices are relative to their
// knuckle pivot. The wrist is a fixed loft from the circular forearm end to
// the palm's wrist cut, living in the same hand frame as the palm.
const FINGER_PIECES = Object.freeze(['pinkie', 'index']);
const WRIST_CUT_Z = HAND_WRIST.z;
const WRIST_LOOP_CENTER_Y = HAND_WRIST.centerY;

// Fur UVs for the hand are projected in the same physical scale and direction
// as the forearm tube. U follows the angle around the wrist axis (clockwise
// around +y so it continues the forearm ring on both hands), V follows -z so
// strands run from the forearm through the wrist and palm toward the fingers.
function handFurU(side, x, y) {
  let f = Math.atan2(y - WRIST_LOOP_CENTER_Y, x) / (Math.PI * 2);
  f -= Math.floor(f);
  let u = side === 'left' ? 1 - f : f;
  u -= Math.floor(u);
  return u;
}
function handFurV(z) { return -z / REST_REACH; }

function buildHandPieceGeometry(piece, side) {
  const mirror = side === 'right';
  const sign = mirror ? -1 : 1;
  const src = piece.positions;
  const count = src.length / 3;
  const piv = piece.pivot;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const baseV = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    // canonical hand-frame position, then relative to the piece pivot
    const cx = src[i * 3] + piv[0];
    const cy = src[i * 3 + 1] + piv[1];
    const cz = src[i * 3 + 2] + piv[2];
    positions[i * 3] = sign * (cx - piv[0]);
    positions[i * 3 + 1] = cy - piv[1];
    positions[i * 3 + 2] = cz - piv[2];
    const u = handFurU(side, cx, cy);
    const v = handFurV(cz);
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
    baseV[i] = v;
  }
  const index = piece.index.slice();
  if (mirror) {
    // mirroring flips triangle winding; swap two corners back to front-facing
    for (let i = 0; i < index.length; i += 3) {
      const t = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = t;
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // the wrist mesh copies these boundary normals at the palm cut so the
  // shading flows across the join without a visible crease
  geo.userData.furBaseV = baseV;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// Fixed wrist bridge: five spans from the circular forearm ring at
// WRIST_ANAT to the superellipse palm cut at WRIST_CUT_Z, in the hand frame.
// It rotates and bends rigidly with the hand, so it can never fold, tear or
// pinch when the palm rolls relative to the forearm.
const WRIST_STEPS = 5;
const WRIST_RING_ROWS = WRIST_STEPS + 1;
const WRIST_COLS = HAND_WRIST.segments + 1;

function buildWristGeometry(side, palmGeo) {
  const SEG = HAND_WRIST.segments;
  const cols = SEG + 1;
  const rows = WRIST_STEPS + 1;
  const vertexCount = rows * cols;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const baseV = new Float32Array(vertexCount);
  const CY = WRIST_LOOP_CENTER_Y;
  for (let r = 0; r < rows; r++) {
    const t = r / WRIST_STEPS;
    // ease the cross-section so the bridge leaves the forearm ring parallel to
    // the forearm and enters the palm parallel to the palm (no shoulder/cuff)
    const e = smoothstep(t);
    const z = WRIST_ANAT.z + (WRIST_CUT_Z - WRIST_ANAT.z) * t;
    const w = WRIST_RADIUS + (HAND_WRIST.halfWidth - WRIST_RADIUS) * e;
    const h = WRIST_RADIUS + (HAND_WRIST.halfHeight - WRIST_RADIUS) * e;
    const n = 2 + (HAND_WRIST.exponent - 2) * e;
    for (let k = 0; k < cols; k++) {
      const a = (k / SEG) * Math.PI * 2;
      // Left: the arm ring parameter a meets the palm cut at polar angle -a.
      // Right: the mirrored ring runs the other way around the wrist, meeting
      // the canonical cut at +a (local polar angle PI - a).
      const beta = side === 'left' ? -a : Math.PI - a;
      const [dx, dy] = superellipsePoint(w, h, n, beta);
      const vi = r * cols + k;
      positions[vi * 3] = dx;
      positions[vi * 3 + 1] = CY + dy;
      positions[vi * 3 + 2] = z;
      uvs[vi * 2] = k / SEG;
      const bv = -z / REST_REACH;
      uvs[vi * 2 + 1] = bv;
      baseV[vi] = bv;
    }
  }
  const index = [];
  for (let r = 0; r < WRIST_STEPS; r++) {
    for (let k = 0; k < SEG; k++) {
      const a = r * cols + k;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // make sure the strip faces outwards from the wrist axis
  let outward = 0;
  const nrm = geo.attributes.normal.array;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < SEG; k++) {
      const i = (r * cols + k) * 3;
      outward += nrm[i] * positions[i] + nrm[i + 1] * (positions[i + 1] - CY);
    }
  }
  if (outward < 0) {
    for (let i = 0; i < index.length; i += 3) {
      const t = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = t;
    }
    geo.setIndex(index);
    geo.computeVertexNormals();
  }
  // weld the duplicated UV seam columns so there is no shading line
  const weldRow = (r) => {
    const a = (r * cols) * 3;
    const b = (r * cols + cols - 1) * 3;
    let nx = nrm[a] + nrm[b];
    let ny = nrm[a + 1] + nrm[b + 1];
    let nz = nrm[a + 2] + nrm[b + 2];
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    nrm[a] = nrm[b] = nx;
    nrm[a + 1] = nrm[b + 1] = ny;
    nrm[a + 2] = nrm[b + 2] = nz;
  };
  for (let r = 0; r < rows; r++) weldRow(r);
  // palm end of the wrist: copy the normals of the palm's wrist cut vertices
  const ppos = palmGeo.attributes.position.array;
  const pnrm = palmGeo.attributes.normal.array;
  const lastRow = rows - 1;
  for (let k = 0; k < cols; k++) {
    const srcK = k === SEG ? 0 : k;
    const ti = (lastRow * cols + srcK) * 3;
    let best = 0;
    let bd = Infinity;
    for (let vi = 0, o = 0; o < ppos.length; o += 3, vi++) {
      const dx = ppos[o] - positions[ti];
      const dy = ppos[o + 1] - positions[ti + 1];
      const dz = ppos[o + 2] - positions[ti + 2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; best = vi; }
    }
    const o = (lastRow * cols + k) * 3;
    nrm[o] = pnrm[best * 3];
    nrm[o + 1] = pnrm[best * 3 + 1];
    nrm[o + 2] = pnrm[best * 3 + 2];
  }
  geo.userData.furBaseV = baseV;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildHandGeometries(side) {
  const out = {};
  for (const name of Object.keys(HAND_PIECES)) {
    out[name] = buildHandPieceGeometry(HAND_PIECES[name], side);
  }
  out.wrist = buildWristGeometry(side, out.palm);
  return out;
}
const HAND_GEOS = Object.freeze({
  left: buildHandGeometries('left'),
  right: buildHandGeometries('right'),
});

// One fur colour and material for the whole arm and hand: the hand is not a
// separate glove, it is covered in the same fur as the forearm.
export const FUR_COLOR = 0x5c4737;
export const HAND_COLOR = FUR_COLOR; // compatibility alias: the hand is covered in the same fur

function makeFurTexture() {
  if (typeof document === 'undefined') return null; // Node tests import this module too
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const g = canvas.getContext('2d');
  g.fillStyle = '#f2ece6';
  g.fillRect(0, 0, canvas.width, canvas.height);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  // fine strands along the arm read as fur once wrapped around it; strands
  // that cross a tile edge are repeated on the opposite side so the texture
  // repeats without visible seams
  for (let i = 0; i < 900; i++) {
    const x = rnd() * canvas.width;
    const y = rnd() * canvas.height;
    const len = 14 + rnd() * 44;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(255,248,240,0.13)' : 'rgba(30,20,14,0.16)';
    g.lineWidth = 0.8 + rnd() * 1.2;
    const c1 = (rnd() - 0.5) * 4;
    const c2 = (rnd() - 0.5) * 6;
    const dxs = [0];
    if (x < 8) dxs.push(canvas.width);
    else if (x > canvas.width - 8) dxs.push(-canvas.width);
    const dys = [0];
    if (y + len > canvas.height) dys.push(-canvas.height);
    for (const dx of dxs) {
      for (const dy of dys) {
        g.beginPath();
        g.moveTo(x + dx, y + dy);
        g.quadraticCurveTo(x + dx + c1, y + dy + len * 0.5, x + dx + c2, y + dy + len);
        g.stroke();
      }
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

function smoothstep(t) {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
}

// How far before/after the elbow the rounded corner starts and ends (metres).
const ELBOW_ROUNDING = 0.085;
// Largest angle (radians) the forearm bends toward the hand's wrist axis;
// beyond this the hand tilts further on its own rigid wrist joint.
const MAX_WRIST_BEND = (95 * Math.PI) / 180;

// Tube tessellation, shared by both arms: the shoulder cap, upper arm, rounded
// elbow corner and forearm up to the wrist are all rings of the same tube.
const RADIAL_SEGMENTS = 36;
const RING_STRIDE = RADIAL_SEGMENTS + 1; // +1 duplicates the texture seam
const CAP_RINGS = 6;      // rounded shoulder cap behind the shoulder joint
const UPPER_RINGS = 12;   // upper arm up to the rounded elbow
const CORNER_RINGS = 14;  // rounded elbow
const FOREARM_RINGS = 18; // forearm up to the wrist ring
const RING_COUNT = CAP_RINGS + UPPER_RINGS + CORNER_RINGS + FOREARM_RINGS;
// shoulder pole: ring-centre slot after the RING_COUNT rings and its vertex id
const RING_POLE_SHOULDER = RING_COUNT;
const POLE_SHOULDER = RING_COUNT * RING_STRIDE;
const TUBE_VERTICES = POLE_SHOULDER + 1;

function buildArmIndex() {
  const idx = [];
  // rounded shoulder cap
  for (let j = 0; j < RADIAL_SEGMENTS; j++) {
    idx.push(POLE_SHOULDER, j + 1, j);
  }
  // tube rings
  for (let i = 0; i < RING_COUNT - 1; i++) {
    const r0 = i * RING_STRIDE;
    const r1 = (i + 1) * RING_STRIDE;
    for (let j = 0; j < RADIAL_SEGMENTS; j++) {
      idx.push(r0 + j, r0 + j + 1, r1 + j);
      idx.push(r0 + j + 1, r1 + j + 1, r1 + j);
    }
  }
  return idx;
}
const ARM_INDEX = buildArmIndex();

function makeArmMesh() {
  const geo = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(TUBE_VERTICES * 3), 3);
  const normals = new BufferAttribute(new Float32Array(TUBE_VERTICES * 3), 3);
  const uvs = new BufferAttribute(new Float32Array(TUBE_VERTICES * 2), 2);
  positions.setUsage(DynamicDrawUsage);
  normals.setUsage(DynamicDrawUsage);
  uvs.setUsage(DynamicDrawUsage);
  for (let i = 0; i < RING_COUNT; i++) {
    for (let j = 0; j <= RADIAL_SEGMENTS; j++) {
      uvs.setX(i * RING_STRIDE + j, j / RADIAL_SEGMENTS);
    }
  }
  geo.setAttribute('position', positions);
  geo.setAttribute('normal', normals);
  geo.setAttribute('uv', uvs);
  geo.setIndex(new BufferAttribute(new Uint16Array(ARM_INDEX), 1));
  return geo;
}

// scratch objects reused every frame
const _head = new Vector3();
const _headQ = new Quaternion();
const _euler = new Euler();
const _yawQ = new Quaternion();
const _handQ = new Quaternion();
const _dir = new Vector3();
const _pole = new Vector3();
const _perp = new Vector3();
const _upperDir = new Vector3();
const _foreDir = new Vector3();
const _wrist = new Vector3();
const _A = new Vector3();
const _B = new Vector3();
const _frameQ = new Quaternion();
const _U = new Vector3();
const _V = new Vector3();
const _prevT = new Vector3();
const _ref = new Vector3();
const _lastTangent = new Vector3();
const _wristQ = new Quaternion();
const _handX = new Vector3();
const _handY = new Vector3();
const _handZ = new Vector3();
const _P0 = new Vector3();
const _P1 = new Vector3();
const _P2 = new Vector3();
const _P3 = new Vector3();
const _fc = new Vector3();
const _ft = new Vector3();
const _fT = new Vector3();
const _fU = new Vector3();
const _fNext = new Vector3();
// forearm arc-length table: re-samples the wrist Bezier evenly so the ring
// spacing (and the shading of sharp wrist bends) stays smooth at any stretch
const FORE_ARC_SAMPLES = 64;
const _foreArcLen = new Float64Array(FORE_ARC_SAMPLES + 1);
const _forePrev = new Vector3();
const _foreCur = new Vector3();
const _seamNormals = new Float32Array(RING_STRIDE * 3);

export class GorillaModel {
  constructor({ visible = false } = {}) {
    this.root = new Group();
    this.root.name = 'gorilla-model';
    this.root.visible = visible;

    const furTex = makeFurTexture();
    // one fur material and texture for the whole limb: arm tube, wrist bridge,
    // palm, fingers and thumb. Double-sided so the hand surface never culls.
    this.furMat = new MeshLambertMaterial({ color: FUR_COLOR, map: furTex, side: DoubleSide });
    this.handMat = this.furMat;

    this.arms = {};
    for (const side of SIDES) {
      const arm = this._makeArm(side);
      this.arms[side] = arm;
      this.root.add(arm.mesh, arm.wristMesh, arm.hand);
    }
  }

  setVisible(visible) {
    this.root.visible = visible;
  }

  _makeArm(side) {
    // one seamless stretchy tube: shoulder cap, upper arm, elbow, forearm
    const mesh = new Mesh(makeArmMesh(), this.furMat);
    mesh.name = `arm-${side}`;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;

    // fixed fur wrist: turns the forearm's last ring into the palm opening
    // and moves rigidly with the hand
    const wristMesh = new Mesh(HAND_GEOS[side].wrist, this.furMat);
    wristMesh.name = `wrist-${side}`;
    wristMesh.frustumCulled = false;
    wristMesh.matrixAutoUpdate = false;

    const hand = new Group();
    hand.name = `hand-${side}`;

    // hand meshes live in an anatomical hand frame; the rig rotates them into
    // the controller's WebXR grip space, turned toward the thumb side so the
    // hands point inward/right like in the gorilla reference
    const rig = new Group();
    rig.name = `hand-rig-${side}`;
    rig.quaternion.copy(HAND_RIG_QUAT[side]);

    const geos = HAND_GEOS[side];
    const flip = side === 'left' ? 1 : -1; // +x is the thumb side: left +x, right -x

    // sculpted palm: its superellipse wrist cut is joined to the open forearm
    // end by the fixed fur wrist bridge, so the hand grows out of the arm
    // with no gap or seam
    const palm = new Mesh(geos.palm, this.furMat);
    palm.name = `palm-${side}`;
    rig.add(palm);

    // two long jointed fingers: 0 is the lateral (pinkie-side) finger,
    // 1 is the medial (index, thumb-side) finger. Each digit is its own mesh
    // hanging from a knuckle pivot so finger bending can be added later.
    for (let i = 0; i < FINGER_PIECES.length; i++) {
      const piece = FINGER_PIECES[i];
      const finger = new Mesh(geos[piece], this.furMat);
      finger.name = `finger-${side}-${i}`;
      const pivot = new Group();
      pivot.name = `finger-pivot-${side}-${i}`;
      const p = HAND_PIECES[piece].pivot;
      pivot.position.set(flip * p[0], p[1], p[2]);
      pivot.add(finger);
      rig.add(pivot);
    }

    // one large thumb on the thumb side (+x left / -x right), hinged at its
    // base knuckle and lifted slightly so its pad clears the floor
    const thumb = new Mesh(geos.thumb, this.furMat);
    thumb.name = `thumb-${side}`;
    const thumbPivot = new Group();
    thumbPivot.name = `thumb-pivot-${side}`;
    const tp = HAND_PIECES.thumb.pivot;
    thumbPivot.position.set(flip * tp[0], tp[1], tp[2]);
    thumbPivot.add(thumb);
    rig.add(thumbPivot);

    hand.add(rig);

    return {
      side,
      mesh,
      wristMesh,
      hand,
      rig,
      geometry: mesh.geometry,
      shoulder: new Vector3(),
      elbow: new Vector3(),
      wrist: new Vector3(),
      handPos: new Vector3(),
      handQuat: new Quaternion(),
      length: 0,
      upperLength: 0,
      forearmLength: 0,
      wristU: new Vector3(),
      wristV: new Vector3(),
      wristArcV: 0,
      // centreline samples of the current tube: the first RING_COUNT entries
      // are the rings, the last one is the rounded shoulder pole
      ringCenters: new Float32Array((RING_COUNT + 1) * 3),
      ringRadii: new Float32Array(RING_COUNT + 1),
      _tangents: new Float32Array(RING_COUNT * 3),
      _frameU: new Float32Array(RING_COUNT * 3),
      _frameV: new Float32Array(RING_COUNT * 3),
    };
  }

  /** Places shoulders, arms, elbows and hands from the player's current tracked pose. */
  update(player) {
    // Head world pose: the head is where the shoulders hang from.
    player.headPosition(_head);
    _headQ.copy(player.rotation).multiply(player.headLocalQuat);
    _euler.setFromQuaternion(_headQ, 'YXZ');
    _yawQ.setFromAxisAngle(Y_AXIS, _euler.y);

    for (const side of SIDES) {
      const arm = this.arms[side];
      const isLeft = side === 'left';

      // shoulder beside the headset, rotated by head yaw only
      arm.shoulder.copy(SHOULDERS[side]).applyQuaternion(_yawQ).add(_head);

      // hand follows the physical hand (which is what touches the world)
      const handPos = isLeft ? player.lastLeftHandPosition : player.lastRightHandPosition;
      _handQ.copy(player.rotation).multiply(isLeft ? player.leftLocalQuat : player.rightLocalQuat);
      arm.handPos.copy(handPos);
      arm.handQuat.copy(_handQ);
      arm.hand.position.copy(handPos);
      arm.hand.quaternion.copy(_handQ);
      // the fixed wrist bridge shares the hand's rig frame
      arm.wristMesh.position.copy(handPos);
      arm.wristMesh.quaternion.copy(_handQ).multiply(HAND_RIG_QUAT[side]);
      arm.wristMesh.updateMatrix();

      // wrist point in the fist
      _wrist.copy(WRIST_LOCAL[side]).applyQuaternion(_handQ).add(handPos);
      arm.wrist.copy(_wrist);

      // shoulder -> wrist
      _dir.copy(_wrist).sub(arm.shoulder);
      let distance = _dir.length();
      if (distance > 1e-4) {
        _dir.divideScalar(distance);
      } else {
        // degenerate: hand exactly at the shoulder, point the arm forward
        _dir.set(0, 0, -1).applyQuaternion(_yawQ);
        distance = 0;
      }
      arm.length = distance;

      // Stretch both segments together once the hand is beyond rest reach.
      const stretch = Math.max(1, distance / REST_REACH);
      const close = Math.min(Math.max(1 - distance / REST_REACH, 0), 1);
      const bend = BEND_FAR + (BEND_NEAR - BEND_FAR) * Math.pow(close, BEND_CURVE);
      const upperLength = ARM_SEGMENTS.upper * stretch;

      // elbow pole projected onto the plane perpendicular to shoulder -> wrist
      _pole.copy(ELBOW_POLES[side]).applyQuaternion(_yawQ);
      _perp.copy(_pole).addScaledVector(_dir, -_pole.dot(_dir));
      if (_perp.lengthSq() < 1e-8) {
        // arm points straight along the pole: bend toward a yaw-rotated fallback axis
        _perp.set(0, 0, 1).applyQuaternion(_yawQ);
        if (Math.abs(_perp.dot(_dir)) > 0.9) _perp.set(1, 0, 0).applyQuaternion(_yawQ);
        _perp.addScaledVector(_dir, -_perp.dot(_dir));
      }
      _perp.normalize();

      // upper arm from the shoulder to the elbow, bent toward the pole
      _upperDir.copy(_dir).multiplyScalar(Math.cos(bend)).addScaledVector(_perp, Math.sin(bend));
      arm.elbow.copy(arm.shoulder).addScaledVector(_upperDir, upperLength);

      // forearm from the elbow to the wrist
      _foreDir.copy(_wrist).sub(arm.elbow);
      let forearmLength = _foreDir.length();
      if (forearmLength > 1e-4) {
        _foreDir.divideScalar(forearmLength);
      } else {
        _foreDir.copy(_upperDir);
        forearmLength = 1e-4;
      }
      arm.upperLength = upperLength;
      arm.forearmLength = forearmLength;

      this._rebuildArm(arm);
    }
  }

  /** Rebuilds the continuous arm tube from the current shoulder, elbow and wrist. */
  _rebuildArm(arm) {
    const geo = arm.geometry;
    const pos = geo.attributes.position.array;
    const nrm = geo.attributes.normal.array;
    const uv = geo.attributes.uv.array;
    const side = arm.side;
    const sign = side === 'left' ? 1 : -1;
    const S = arm.shoulder;
    const E = arm.elbow;
    const W = arm.wrist;
    const d0 = _upperDir; // shoulder -> elbow
    const d1 = _foreDir;  // elbow -> wrist
    const upLen = arm.upperLength;
    const foreLen = arm.forearmLength;

    // hand rig frame in world space (anatomical x = thumb side, y = back of
    // hand, z = toward the wrist). The forearm must enter the wrist along
    // -handZ with its last ring aligned to the hand's x/y plane; that makes
    // the arm's last ring coincide with the fixed wrist bridge ring and lets
    // palm rolls travel up the forearm as a smooth twist.
    _wristQ.copy(arm.handQuat).multiply(HAND_RIG_QUAT[side]);
    _handX.set(1, 0, 0).applyQuaternion(_wristQ);
    _handY.set(0, 1, 0).applyQuaternion(_wristQ);
    _handZ.set(0, 0, 1).applyQuaternion(_wristQ);

    // rounded elbow: straight upper arm up to A, quadratic Bezier A-E-B
    const cut = Math.min(ELBOW_ROUNDING, 0.4 * upLen, 0.4 * foreLen);
    const uA = 1 - cut / upLen;
    const vB = cut / foreLen;
    _A.copy(E).addScaledVector(d0, -cut);
    _B.copy(E).addScaledVector(d1, cut);
    const rA = upperRadius(uA);
    const rB = forearmRadius(vB);

    // forearm centerline: cubic Bezier from B to the wrist W. Its start
    // tangent continues the elbow (d1); its end tangent bends toward the
    // hand's wrist axis (-handZ), so the forearm enters the wrist smoothly.
    // A wrist can only bend so far, though: asking the forearm to arrive
    // almost end-on or folding back makes the curve hook sharply just before
    // the wrist. The forearm therefore turns at most MAX_WRIST_BEND toward
    // the hand axis and the rigid wrist bridge takes the remaining angle at
    // the wrist joint (a natural wrist crease at extreme poses).
    _P0.copy(_B);
    _P3.copy(W);
    const remain = Math.max(W.distanceTo(_B), 1e-5);
    _ft.copy(_handZ).multiplyScalar(-1); // desired end tangent
    let bendAngle = d1.angleTo(_ft);
    if (bendAngle > MAX_WRIST_BEND) {
      _fT.crossVectors(d1, _ft);
      if (_fT.lengthSq() > 1e-12) {
        _fT.normalize();
        _frameQ.setFromAxisAngle(_fT, MAX_WRIST_BEND);
        _ft.copy(d1).applyQuaternion(_frameQ);
      } else {
        _ft.copy(d1);
      }
      bendAngle = MAX_WRIST_BEND;
    }
    // handle lengths fitted to keep the curvature of the bend even (shorter
    // elbow-side handle, longer wrist-side handle as the bend grows)
    const bendDeg = (bendAngle * 180) / Math.PI;
    const startHandle = remain * (1 / 3 - 0.0005 * bendDeg);
    const endHandle = remain * (1 / 3 + 0.0028 * bendDeg);
    _P1.copy(_B).addScaledVector(d1, startHandle);
    _P2.copy(W).addScaledVector(_ft, -endHandle);
    const forePoint = (t, out) => {
      const it = 1 - t;
      const b0 = it * it * it;
      const b1 = 3 * it * it * t;
      const b2 = 3 * it * t * t;
      const b3 = t * t * t;
      out.set(
        b0 * _P0.x + b1 * _P1.x + b2 * _P2.x + b3 * _P3.x,
        b0 * _P0.y + b1 * _P1.y + b2 * _P2.y + b3 * _P3.y,
        b0 * _P0.z + b1 * _P1.z + b2 * _P2.z + b3 * _P3.z,
      );
      return out;
    };
    const foreTangent = (t, out) => {
      const it = 1 - t;
      const b0 = 3 * it * it;
      const b1 = 6 * it * t;
      const b2 = 3 * t * t;
      out.set(
        b0 * (_P1.x - _P0.x) + b1 * (_P2.x - _P1.x) + b2 * (_P3.x - _P2.x),
        b0 * (_P1.y - _P0.y) + b1 * (_P2.y - _P1.y) + b2 * (_P3.y - _P2.y),
        b0 * (_P1.z - _P0.z) + b1 * (_P2.z - _P1.z) + b2 * (_P3.z - _P2.z),
      );
      return out.normalize();
    };

    const centers = arm.ringCenters;
    const radii = arm.ringRadii;
    const tangents = arm._tangents;
    const setTangent = (i, v) => {
      tangents[i * 3] = v.x;
      tangents[i * 3 + 1] = v.y;
      tangents[i * 3 + 2] = v.z;
    };
    let ring = 0;
    const setRing = (x, y, z, r) => {
      centers[ring * 3] = x;
      centers[ring * 3 + 1] = y;
      centers[ring * 3 + 2] = z;
      radii[ring] = r;
      ring++;
    };

    // rounded shoulder cap: hemisphere of radius SHOULDER_RADIUS centred on the shoulder
    for (let k = 1; k <= CAP_RINGS; k++) {
      const phi = (k / CAP_RINGS) * (Math.PI / 2);
      const axial = -SHOULDER_RADIUS * Math.cos(phi);
      const r = SHOULDER_RADIUS * Math.sin(phi);
      setRing(
        S.x + d0.x * axial, S.y + d0.y * axial, S.z + d0.z * axial, r,
      );
      setTangent(ring - 1, d0);
    }

    // upper arm up to the rounded elbow
    for (let k = 1; k <= UPPER_RINGS; k++) {
      const u = uA * (k / UPPER_RINGS);
      const dist = upLen * u;
      setRing(
        S.x + d0.x * dist, S.y + d0.y * dist, S.z + d0.z * dist,
        upperRadius(u),
      );
      setTangent(ring - 1, d0);
    }

    // rounded elbow corner
    for (let k = 1; k <= CORNER_RINGS; k++) {
      const t = k / CORNER_RINGS;
      const it = 1 - t;
      const b0 = it * it;
      const b1 = 2 * it * t;
      const b2 = t * t;
      setRing(
        b0 * _A.x + b1 * E.x + b2 * _B.x,
        b0 * _A.y + b1 * E.y + b2 * _B.y,
        b0 * _A.z + b1 * E.z + b2 * _B.z,
        rA + (rB - rA) * smoothstep(t),
      );
      const tx = d0.x * (1 - t) + d1.x * t;
      const ty = d0.y * (1 - t) + d1.y * t;
      const tz = d0.z * (1 - t) + d1.z * t;
      _prevT.set(tx, ty, tz).normalize();
      setTangent(ring - 1, _prevT);
    }

    // forearm up to the wrist, bending into the hand's wrist axis. Sample the
    // curve uniformly by arc length (not by the Bezier parameter), otherwise
    // a wrist bent perpendicular to the forearm bunches all rings at the
    // elbow and leaves coarse, faceted segments right at the wrist.
    forePoint(0, _forePrev);
    _foreArcLen[0] = 0;
    for (let s = 1; s <= FORE_ARC_SAMPLES; s++) {
      forePoint(s / FORE_ARC_SAMPLES, _foreCur);
      _foreArcLen[s] = _foreArcLen[s - 1] + _foreCur.distanceTo(_forePrev);
      _forePrev.copy(_foreCur);
    }
    const foreArcTotal = _foreArcLen[FORE_ARC_SAMPLES] || 1e-9;
    let arcSeg = 1;
    for (let k = 1; k <= FOREARM_RINGS; k++) {
      let t;
      if (k === FOREARM_RINGS) {
        t = 1;
      } else {
        // denser rings toward the wrist: the last few centimetres carry the
        // whole wrist bend, so they need finer steps than the mid-forearm
        const target = foreArcTotal * (1 - Math.pow(1 - k / FOREARM_RINGS, 1.4));
        while (arcSeg < FORE_ARC_SAMPLES && _foreArcLen[arcSeg] < target) arcSeg++;
        const segLen = _foreArcLen[arcSeg] - _foreArcLen[arcSeg - 1];
        const f = segLen > 1e-12 ? (target - _foreArcLen[arcSeg - 1]) / segLen : 0;
        t = (arcSeg - 1 + f) / FORE_ARC_SAMPLES;
      }
      forePoint(t, _fc);
      setRing(
        _fc.x, _fc.y, _fc.z,
        forearmRadius(vB + (1 - vB) * t),
      );
      foreTangent(t, _ft);
      setTangent(ring - 1, _ft);
    }

    // shoulder cap tip (the wrist end continues into the fixed wrist bridge)
    centers[ring * 3] = S.x - d0.x * SHOULDER_RADIUS;
    centers[ring * 3 + 1] = S.y - d0.y * SHOULDER_RADIUS;
    centers[ring * 3 + 2] = S.z - d0.z * SHOULDER_RADIUS;
    radii[ring] = 0;
    ring++;

    // cumulative arc length along the centreline for the fur texture
    let cum = Math.hypot(
      centers[0] - centers[RING_POLE_SHOULDER * 3],
      centers[1] - centers[RING_POLE_SHOULDER * 3 + 1],
      centers[2] - centers[RING_POLE_SHOULDER * 3 + 2],
    );
    uv[POLE_SHOULDER * 2 + 1] = 0;
    uv[POLE_SHOULDER * 2] = 0.5;

    // Frame field: start at the wrist ring (locked to the hand's x/y plane)
    // and parallel-transport backwards along the whole arm. This removes any
    // twist discontinuity at the wrist; rolling the palm simply rolls the
    // forearm tube around its own axis, like pronation/supination.
    const frameU = arm._frameU;
    const frameV = arm._frameV;
    const loadTangent = (i, out) => out.set(
      tangents[i * 3], tangents[i * 3 + 1], tangents[i * 3 + 2],
    );
    const storeFrame = (i, u, v) => {
      frameU[i * 3] = u.x; frameU[i * 3 + 1] = u.y; frameU[i * 3 + 2] = u.z;
      frameV[i * 3] = v.x; frameV[i * 3 + 1] = v.y; frameV[i * 3 + 2] = v.z;
    };
    const lastRing = RING_COUNT - 1;
    const tLast = loadTangent(lastRing, _fT).clone().normalize();
    // the wrist ring itself lies exactly in the hand's wrist plane (it has to
    // match the fixed wrist bridge ring), while the tube frame follows the
    // actual forearm end tangent from the ring before it
    _U.copy(_handX).multiplyScalar(sign);
    _V.copy(_handY).multiplyScalar(-sign);
    storeFrame(lastRing, _U, _V);
    for (let i = lastRing - 1; i >= 0; i--) {
      loadTangent(i + 1, _fNext).normalize();
      loadTangent(i, _fT).normalize();
      _fU.set(
        frameU[(i + 1) * 3], frameU[(i + 1) * 3 + 1], frameU[(i + 1) * 3 + 2],
      );
      _frameQ.setFromUnitVectors(_fNext, _fT);
      _U.copy(_fU).applyQuaternion(_frameQ);
      _U.addScaledVector(_fT, -_U.dot(_fT));
      if (_U.lengthSq() < 1e-10) {
        _ref.set(0, 1, 0).applyQuaternion(_yawQ);
        _U.copy(_ref).addScaledVector(_fT, -_ref.dot(_fT));
        if (_U.lengthSq() < 1e-10) {
          _ref.set(1, 0, 0).applyQuaternion(_yawQ);
          _U.copy(_ref).addScaledVector(_fT, -_ref.dot(_fT));
        }
      }
      _U.normalize();
      _V.crossVectors(_fT, _U);
      storeFrame(i, _U, _V);
    }

    // sweep the rings along the centerline
    for (let i = 0; i < RING_COUNT; i++) {
      if (i > 0) {
        cum += Math.hypot(
          centers[i * 3] - centers[(i - 1) * 3],
          centers[i * 3 + 1] - centers[(i - 1) * 3 + 1],
          centers[i * 3 + 2] - centers[(i - 1) * 3 + 2],
        );
      }
      const cx = centers[i * 3];
      const cy = centers[i * 3 + 1];
      const cz = centers[i * 3 + 2];
      const r = radii[i];
      const v = cum / REST_REACH;
      _U.set(frameU[i * 3], frameU[i * 3 + 1], frameU[i * 3 + 2]);
      _V.set(frameV[i * 3], frameV[i * 3 + 1], frameV[i * 3 + 2]);
      const base = i * RING_STRIDE;
      for (let j = 0; j <= RADIAL_SEGMENTS; j++) {
        const a = (j / RADIAL_SEGMENTS) * Math.PI * 2;
        const ca = Math.cos(a) * r;
        const sa = Math.sin(a) * r;
        const vi = base + j;
        pos[vi * 3] = cx + _U.x * ca + _V.x * sa;
        pos[vi * 3 + 1] = cy + _U.y * ca + _V.y * sa;
        pos[vi * 3 + 2] = cz + _U.z * ca + _V.z * sa;
        uv[vi * 2 + 1] = v;
      }
    }
    const o = POLE_SHOULDER * 3;
    pos[o] = centers[RING_POLE_SHOULDER * 3];
    pos[o + 1] = centers[RING_POLE_SHOULDER * 3 + 1];
    pos[o + 2] = centers[RING_POLE_SHOULDER * 3 + 2];

    // remember the wrist ring frame and fur phase for the hand meshes
    const wb = lastRing * RING_STRIDE;
    arm.wristU.set(frameU[lastRing * 3], frameU[lastRing * 3 + 1], frameU[lastRing * 3 + 2]);
    arm.wristV.set(frameV[lastRing * 3], frameV[lastRing * 3 + 1], frameV[lastRing * 3 + 2]);
    arm.wristArcV = uv[wb * 2 + 1];

    geo.attributes.position.needsUpdate = true;
    geo.attributes.uv.needsUpdate = true;
    geo.computeVertexNormals();
    // weld the duplicated texture seam so there is no shading line
    for (let i = 0; i < RING_COUNT; i++) {
      const a = (i * RING_STRIDE) * 3;
      const b = (i * RING_STRIDE + RADIAL_SEGMENTS) * 3;
      let nx = nrm[a] + nrm[b];
      let ny = nrm[a + 1] + nrm[b + 1];
      let nz = nrm[a + 2] + nrm[b + 2];
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      nrm[a] = nrm[b] = nx;
      nrm[a + 1] = nrm[b + 1] = ny;
      nrm[a + 2] = nrm[b + 2] = nz;
    }
    geo.attributes.normal.needsUpdate = true;
    // Share the forearm's smooth end-ring normals with the rigid wrist bridge:
    // the bridge's first ring gets exactly the normals the bent forearm ends
    // with (in the hand frame), so the fur shades across the wrist joint as
    // one continuous surface instead of showing a seam line at extreme bends.
    _frameQ.copy(_wristQ).invert();
    const wnrm = arm.wristMesh.geometry.attributes.normal;
    const sideSign = sign;
    const seamNormals = _seamNormals;
    for (let j = 0; j <= RADIAL_SEGMENTS; j++) {
      const vi = wb + j;
      _fT.set(nrm[vi * 3], nrm[vi * 3 + 1], nrm[vi * 3 + 2]).applyQuaternion(_frameQ).normalize();
      // split the difference between the oblique forearm end and the wrist
      // ring's own radial direction so the crease softens on both sides
      const aj = (j / RADIAL_SEGMENTS) * Math.PI * 2;
      _fT.x += 0.5 * sideSign * Math.cos(aj);
      _fT.y += -0.5 * sideSign * Math.sin(aj);
      _fT.normalize();
      const k = j === RADIAL_SEGMENTS ? 0 : j;
      wnrm.setXYZ(k, _fT.x, _fT.y, _fT.z);
      if (j === 0) wnrm.setXYZ(RADIAL_SEGMENTS, _fT.x, _fT.y, _fT.z);
      seamNormals[j * 3] = _fT.x;
      seamNormals[j * 3 + 1] = _fT.y;
      seamNormals[j * 3 + 2] = _fT.z;
    }
    wnrm.needsUpdate = true;
    // the arm's last ring carries the exact same welded normals (world space)
    for (let j = 0; j <= RADIAL_SEGMENTS; j++) {
      const vi = wb + j;
      _fT.set(seamNormals[j * 3], seamNormals[j * 3 + 1], seamNormals[j * 3 + 2]).applyQuaternion(_wristQ);
      nrm[vi * 3] = _fT.x;
      nrm[vi * 3 + 1] = _fT.y;
      nrm[vi * 3 + 2] = _fT.z;
    }
    geo.attributes.normal.needsUpdate = true;

    this._updateHandUVs(arm);
  }

  /**
   * Keeps the hand and fixed wrist fur V phase aligned with the forearm's
   * wrist ring. The wrist bridge and palm start exactly at the forearm V.
   */
  _updateHandUVs(arm) {
    const offset = arm.wristArcV + WRIST_ANAT.z / REST_REACH;
    const apply = (geo) => {
      const baseV = geo.userData.furBaseV;
      const uv = geo.attributes.uv;
      if (!baseV || !uv) return;
      for (let i = 0; i < baseV.length; i++) uv.setY(i, baseV[i] + offset);
      uv.needsUpdate = true;
    };
    apply(arm.wristMesh.geometry);
    for (const child of arm.rig.children) {
      const mesh = child.isMesh ? child : child.children[0];
      if (mesh && mesh.isMesh) apply(mesh.geometry);
    }
  }
}
