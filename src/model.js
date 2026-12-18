// First-person gorilla model: long furry arms that grow out of the shoulders
// at headset height and stretch to the hands.
//
// Each arm is one seamless tube (shoulder cap -> upper arm -> rounded elbow ->
// forearm -> rounded wrist tip) swept along shoulder -> elbow -> wrist, so
// there are no ball joints, seams or facets. The elbow bends toward a pole
// that hangs out to the side of the body. The radius along the tube follows a
// smooth spline, so the silhouette tapers naturally from shoulder to wrist.
//
// The hands are drawn exactly where the locomotion code keeps the physical
// hands (player.lastLeft/RightHandPosition), so what you see is what you push
// off with. Each hand is one big gorilla mitten: a wide palm that continues
// the forearm, two thick splayed fingers and one large thumb. It is modelled
// in an anatomical hand frame (+x across the knuckles, +y out of the back of
// the hand, +z toward the wrist with the fingers pointing -z; the thumb sits
// on the medial side, +x for the left hand and -x for the right). The frame is
// rigged into the controller's WebXR grip space and turned 30 degrees toward
// the thumb side, so both hands toe inward like in the Gilla reference instead
// of splaying outwards.
//
// The hand is not a separate glove: the palm heel starts hidden inside the
// forearm tube and emerges flush with it at the wrist, the palm, fingers and
// thumb share the arm's fur material and fur direction, and the forearm tube
// runs past the wrist point into the palm and ends inside it. A small swell
// followed by a waist in the palm profile just ahead of the wrist forms a
// skin-like fold where the hand bends into the forearm, so the two read as one
// piece at any wrist angle.
//
// The fingers and thumb curl toward the palm side by just the right amount
// that, when the physics hand (a 5 cm sphere) rests on the floor with the palm
// flat, it is the fingertips - not the palm or the wrist - that touch the
// ground.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, DynamicDrawUsage,
  Euler, Group, Matrix4, Mesh, MeshLambertMaterial, Quaternion, RepeatWrapping,
  SRGBColorSpace, Vector3,
} from 'three';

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
// the fingers point toward the centre like in the Gilla reference instead of
// splaying outwards.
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

// The anatomical point where the forearm tube meets the heel of the palm
// (just behind the palm centre). It is mapped through the rig into grip
// space to get `WRIST_LOCAL`; the tube runs through that point and its
// rounded tip ends inside the palm.
export const WRIST_ANAT = Object.freeze(new Vector3(0, 0.002, 0.056));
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
  [0.33, 0.0620],
  [0.56, 0.0570],
  [0.80, 0.0515],
  [0.92, 0.0485],
  [1.00, 0.0460],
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

// Hand proportions in the anatomical hand frame (metres). The palm is one
// superellipse loft along z: it starts hidden inside the forearm tube, emerges
// flush with the wrist as a round collar about as thick as the forearm, swells
// into a soft wrist roll, narrows into a slight waist (the skin-like fold at
// the wrist joint), then widens and flattens into a broad gorilla palm with a
// rounded front edge from which the fingers grow.
const PALM_HEEL_Z = 0.074;
const PALM_FRONT_Z = -0.064;
const PALM_RINGS = 30;
const PALM_RADIAL_SEGMENTS = 32;
const PALM_FUR_AROUND = 1.25; // fur tiles around the palm relative to the arm
const PALM_WIDTH_PROFILE = [
  [0.00, 0.0100],
  [0.05, 0.0280],
  [0.10, 0.0430],
  [0.13, 0.0460], // wrist plane: flush with the forearm radius
  [0.17, 0.0465], // soft wrist roll
  [0.22, 0.0460],
  [0.27, 0.0425], // skin-like fold waist
  [0.36, 0.0475],
  [0.50, 0.0550],
  [0.66, 0.0615], // widest part of the palm
  [0.81, 0.0605],
  [0.92, 0.0510],
  [1.00, 0.0300],
];
const PALM_THICKNESS_PROFILE = [
  [0.00, 0.0100],
  [0.05, 0.0280],
  [0.10, 0.0430],
  [0.13, 0.0456],
  [0.17, 0.0452],
  [0.22, 0.0432],
  [0.27, 0.0390], // skin-like fold waist
  [0.36, 0.0345],
  [0.50, 0.0305],
  [0.66, 0.0280],
  [0.81, 0.0248],
  [0.92, 0.0185],
  [1.00, 0.0090],
];
// Superellipse exponent along the loft: round at the wrist collar, slab-like
// across the palm.
const PALM_EXPONENT_PROFILE = [
  [0.00, 2.00],
  [0.15, 2.05],
  [0.27, 2.10],
  [0.50, 2.35],
  [0.85, 2.55],
  [1.00, 2.40],
];
const palmWidth = makeRadiusCurve(PALM_WIDTH_PROFILE);
const palmThickness = makeRadiusCurve(PALM_THICKNESS_PROFILE);
const palmExponent = makeRadiusCurve(PALM_EXPONENT_PROFILE);

function makePalmGeometry() {
  const ringStride = PALM_RADIAL_SEGMENTS;
  const ringVertices = PALM_RINGS * ringStride;
  const poleHeel = ringVertices;
  const poleFront = ringVertices + 1;
  const positions = new Float32Array((ringVertices + 2) * 3);
  const uvs = new Float32Array((ringVertices + 2) * 2);
  const indices = [];
  for (let i = 0; i < PALM_RINGS; i++) {
    const t = i / (PALM_RINGS - 1);
    const z = PALM_HEEL_Z + (PALM_FRONT_Z - PALM_HEEL_Z) * t;
    const w = palmWidth(t);
    const h = palmThickness(t);
    const exp = 2 / palmExponent(t);
    for (let j = 0; j < ringStride; j++) {
      const a = (j / ringStride) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const o = (i * ringStride + j) * 3;
      positions[o] = w * Math.sign(ca) * Math.pow(Math.abs(ca), exp);
      positions[o + 1] = h * Math.sign(sa) * Math.pow(Math.abs(sa), exp);
      positions[o + 2] = z;
      // fur strands run from the wrist toward the fingers, as on the arm
      const u = (i * ringStride + j) * 2;
      uvs[u] = (j / ringStride) * PALM_FUR_AROUND;
      uvs[u + 1] = 0.30 + (PALM_HEEL_Z - z) / REST_REACH;
    }
  }
  const ph = poleHeel * 3;
  positions[ph] = 0;
  positions[ph + 1] = 0;
  positions[ph + 2] = PALM_HEEL_Z + 0.006;
  uvs[poleHeel * 2] = 0.5 * PALM_FUR_AROUND;
  uvs[poleHeel * 2 + 1] = 0.30 - 0.006 / REST_REACH;
  const pf = poleFront * 3;
  positions[pf] = 0;
  positions[pf + 1] = 0;
  positions[pf + 2] = PALM_FRONT_Z - 0.006;
  uvs[poleFront * 2] = 0.5 * PALM_FUR_AROUND;
  uvs[poleFront * 2 + 1] = 0.30 + (PALM_HEEL_Z - PALM_FRONT_Z + 0.006) / REST_REACH;
  // rounded heel cap (+z)
  for (let j = 0; j < ringStride; j++) {
    indices.push(poleHeel, j, (j + 1) % ringStride);
  }
  // side walls, wound so the normals face outwards
  for (let j = 0; j < ringStride; j++) {
    const j1 = (j + 1) % ringStride;
    for (let i = 0; i < PALM_RINGS - 1; i++) {
      const r0 = i * ringStride;
      const r1 = (i + 1) * ringStride;
      indices.push(r0 + j, r1 + j, r0 + j1);
      indices.push(r0 + j1, r1 + j, r1 + j1);
    }
  }
  // rounded knuckle edge cap (-z)
  const last = (PALM_RINGS - 1) * ringStride;
  for (let j = 0; j < ringStride; j++) {
    indices.push(poleFront, last + ((j + 1) % ringStride), last + j);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  return geo;
}

const PALM_GEO = makePalmGeometry();

// Two long, thick front fingers forming a narrow V: the lateral one splays
// outward and the medial one splays to the thumb side. They curl toward the
// palm side (-y) so that, with the palm flat, their rounded tips hang 5 cm
// below the palm centre - exactly down to the floor when the 5 cm physical
// hand sphere rests on it.
const FINGERS = Object.freeze([
  Object.freeze({ x: -0.0260, straight: 0.080, splay: 0.27 }),
  Object.freeze({ x: 0.0260, straight: 0.080, splay: -0.27 }),
]);
const FINGER_RADIUS = 0.0235;
const FINGER_CURL = 0.24; // radians toward the palm
const FINGER_BASE_Y = -0.002;
const FINGER_BASE_Z = -0.036; // embedded inside the front of the palm

// One large thumb on the thumb side (medial: +x for the left hand, -x for the
// right), growing out of the side of the palm near the wrist fold and swept
// widely forward-inwards, curled slightly toward the palm.
const THUMB_RADIUS = 0.0280;
const THUMB_STRAIGHT = 0.060;
const THUMB_CURL = 0.19; // radians toward the palm
const THUMB_SPLAY = 1.02; // radians from the fingers toward the thumb side
const THUMB_BASE = Object.freeze({ x: 0.042, y: -0.003, z: 0.004 });

// Rescales a capsule's UVs so its fur strands have the same physical size and
// run along the digit, continuing the arm's fur onto the fingers and thumb.
function makeDigitTextureUVs(geo, radius, straight) {
  const total = straight + 2 * radius;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * (radius / WRIST_RADIUS), uv.getY(i) * (total / REST_REACH));
  }
  uv.needsUpdate = true;
  return geo;
}

const FINGER_GEOS = FINGERS.map(({ straight }) => makeDigitTextureUVs(
  new CapsuleGeometry(FINGER_RADIUS, straight, 6, 18), FINGER_RADIUS, straight,
));
const THUMB_GEO = makeDigitTextureUVs(
  new CapsuleGeometry(THUMB_RADIUS, THUMB_STRAIGHT, 6, 20), THUMB_RADIUS, THUMB_STRAIGHT,
);

// Builds one finger/thumb: a capsule that starts at the pivot and points down
// the palm (-z) with a curl toward the palm side (-y). The pivot's yaw splays
// it sideways.
function makeDigitMesh(geo, radius, straight, curl, material) {
  const total = straight + 2 * radius;
  const mesh = new Mesh(geo, material);
  mesh.rotation.x = -Math.PI / 2 - curl;
  mesh.position.set(0, -Math.sin(curl) * total * 0.5, -Math.cos(curl) * total * 0.5);
  return mesh;
}

// How far before/after the elbow the rounded corner starts and ends (metres).
const ELBOW_ROUNDING = 0.085;

// Tube tessellation, shared by both arms: the shoulder cap, upper arm, rounded
// elbow corner, forearm and rounded wrist tip are all rings of the same tube.
const RADIAL_SEGMENTS = 36;
const RING_STRIDE = RADIAL_SEGMENTS + 1; // +1 duplicates the texture seam
const CAP_RINGS = 6;      // rounded shoulder cap behind the shoulder joint
const UPPER_RINGS = 12;   // upper arm up to the rounded elbow
const CORNER_RINGS = 14;  // rounded elbow
const FOREARM_RINGS = 14; // forearm up to the wrist
const TIP_RINGS = 4;      // rounded tip hidden inside the hand
const RING_COUNT = CAP_RINGS + UPPER_RINGS + CORNER_RINGS + FOREARM_RINGS + TIP_RINGS;
// end poles: ring-centre slots after the RING_COUNT rings, and their vertex ids
const RING_POLE_SHOULDER = RING_COUNT;
const RING_POLE_WRIST = RING_COUNT + 1;
const POLE_SHOULDER = RING_COUNT * RING_STRIDE;
const POLE_WRIST = POLE_SHOULDER + 1;
const TUBE_VERTICES = POLE_WRIST + 1;

// One fur colour and material for the whole arm and hand: the hand is not a
// separate glove, it is covered in the same fur as the forearm.
export const FUR_COLOR = 0x5c4737;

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
  // rounded wrist tip buried inside the palm
  const last = (RING_COUNT - 1) * RING_STRIDE;
  for (let j = 0; j < RADIAL_SEGMENTS; j++) {
    idx.push(POLE_WRIST, last + j, last + j + 1);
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

export class GorillaModel {
  constructor({ visible = false } = {}) {
    this.root = new Group();
    this.root.name = 'gorilla-model';
    this.root.visible = visible;

    const furTex = makeFurTexture();
    this.furMat = new MeshLambertMaterial({ color: FUR_COLOR, map: furTex });
    this.palmGeo = PALM_GEO;

    this.arms = {};
    for (const side of SIDES) {
      const arm = this._makeArm(side);
      this.arms[side] = arm;
      this.root.add(arm.mesh, arm.hand);
    }
  }

  setVisible(visible) {
    this.root.visible = visible;
  }

  _makeArm(side) {
    // one seamless stretchy tube: shoulder cap, upper arm, elbow, forearm, tip
    const mesh = new Mesh(makeArmMesh(), this.furMat);
    mesh.name = `arm-${side}`;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;

    const hand = new Group();
    hand.name = `hand-${side}`;

    // hand meshes live in an anatomical hand frame; the rig rotates them into
    // the controller's WebXR grip space, turned toward the thumb side so the
    // hands point inward/right like in the gorilla reference
    const rig = new Group();
    rig.name = `hand-rig-${side}`;
    rig.quaternion.copy(HAND_RIG_QUAT[side]);

    // gorilla palm: its rounded heel is a wrist collar around the end of the
    // forearm tube (which reaches past the wrist point and ends inside the
    // palm); a small roll and waist just in front of the wrist makes the
    // skin-like fold where the hand bends into the forearm. Same fur material
    // as the arm, so there is no glove seam.
    const palm = new Mesh(this.palmGeo, this.furMat);
    palm.name = `palm-${side}`;
    rig.add(palm);

    // two long fingers emerging from the front edge of the palm, splayed into
    // a V (the left one to the lateral side, the right one to the thumb side)
    for (let i = 0; i < FINGERS.length; i++) {
      const finger = makeDigitMesh(
        FINGER_GEOS[i], FINGER_RADIUS, FINGERS[i].straight, FINGER_CURL, this.furMat,
      );
      finger.name = `finger-${side}-${i}`;
      const pivot = new Group();
      pivot.name = `finger-pivot-${side}-${i}`;
      pivot.position.set(FINGERS[i].x, FINGER_BASE_Y, FINGER_BASE_Z);
      pivot.rotation.y = FINGERS[i].splay;
      pivot.add(finger);
      rig.add(pivot);
    }

    // large thumb on the thumb side (+x left / -x right), splayed widely
    // forward-inwards from the middle of the palm edge
    const medial = side === 'left' ? 1 : -1;
    const thumb = makeDigitMesh(
      THUMB_GEO, THUMB_RADIUS, THUMB_STRAIGHT, THUMB_CURL, this.furMat,
    );
    thumb.name = `thumb-${side}`;
    const thumbPivot = new Group();
    thumbPivot.name = `thumb-pivot-${side}`;
    thumbPivot.position.set(
      medial * THUMB_BASE.x, THUMB_BASE.y, THUMB_BASE.z,
    );
    thumbPivot.rotation.y = -medial * THUMB_SPLAY;
    thumbPivot.add(thumb);
    rig.add(thumbPivot);

    hand.add(rig);

    return {
      side,
      mesh,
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
      // centreline samples of the current tube: the first RING_COUNT entries
      // are the rings, the last two are the rounded end poles
      ringCenters: new Float32Array((RING_COUNT + 2) * 3),
      ringRadii: new Float32Array(RING_COUNT + 2),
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
    const S = arm.shoulder;
    const E = arm.elbow;
    const W = arm.wrist;
    const d0 = _upperDir; // shoulder -> elbow
    const d1 = _foreDir;  // elbow -> wrist
    const upLen = arm.upperLength;
    const foreLen = arm.forearmLength;

    // rounded elbow: straight upper arm up to A, quadratic Bezier A-E-B, straight forearm
    const cut = Math.min(ELBOW_ROUNDING, 0.4 * upLen, 0.4 * foreLen);
    const uA = 1 - cut / upLen;
    const vB = cut / foreLen;
    _A.copy(E).addScaledVector(d0, -cut);
    _B.copy(E).addScaledVector(d1, cut);
    const rA = upperRadius(uA);
    const rB = forearmRadius(vB);

    const centers = arm.ringCenters;
    const radii = arm.ringRadii;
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
    }

    // upper arm up to the rounded elbow
    for (let k = 1; k <= UPPER_RINGS; k++) {
      const u = uA * (k / UPPER_RINGS);
      const dist = upLen * u;
      setRing(
        S.x + d0.x * dist, S.y + d0.y * dist, S.z + d0.z * dist,
        upperRadius(u),
      );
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
    }

    // forearm up to the wrist
    for (let k = 1; k <= FOREARM_RINGS; k++) {
      const v = vB + (1 - vB) * (k / FOREARM_RINGS);
      const dist = foreLen * v;
      setRing(
        E.x + d1.x * dist, E.y + d1.y * dist, E.z + d1.z * dist,
        forearmRadius(v),
      );
    }

    // rounded tip past the wrist, buried inside the heel of the palm so the
    // hand is always fused to the forearm
    for (let k = 1; k <= TIP_RINGS; k++) {
      const alpha = (k / (TIP_RINGS + 1)) * (Math.PI / 2);
      const axial = WRIST_RADIUS * Math.sin(alpha);
      const r = WRIST_RADIUS * Math.cos(alpha);
      setRing(
        W.x + d1.x * axial, W.y + d1.y * axial, W.z + d1.z * axial, r,
      );
    }

    // end poles: shoulder cap tip and wrist tip
    centers[ring * 3] = S.x - d0.x * SHOULDER_RADIUS;
    centers[ring * 3 + 1] = S.y - d0.y * SHOULDER_RADIUS;
    centers[ring * 3 + 2] = S.z - d0.z * SHOULDER_RADIUS;
    radii[ring] = 0;
    ring++;
    centers[ring * 3] = W.x + d1.x * WRIST_RADIUS;
    centers[ring * 3 + 1] = W.y + d1.y * WRIST_RADIUS;
    centers[ring * 3 + 2] = W.z + d1.z * WRIST_RADIUS;
    radii[ring] = 0;

    // cumulative arc length along the centreline for the fur texture
    let cum = Math.hypot(
      centers[0] - centers[RING_POLE_SHOULDER * 3],
      centers[1] - centers[RING_POLE_SHOULDER * 3 + 1],
      centers[2] - centers[RING_POLE_SHOULDER * 3 + 2],
    );
    uv[POLE_SHOULDER * 2 + 1] = 0;
    uv[POLE_SHOULDER * 2] = 0.5;

    // sweep the rings along the centreline with a parallel-transported frame
    // so the tube never twists; tangents follow the straight parts, the
    // Bezier corner and the straight forearm
    const corner0 = CAP_RINGS + UPPER_RINGS;
    const fore0 = corner0 + CORNER_RINGS;
    _ref.set(0, 1, 0).applyQuaternion(_yawQ);
    for (let i = 0; i < RING_COUNT; i++) {
      if (i > 0) {
        cum += Math.hypot(
          centers[i * 3] - centers[(i - 1) * 3],
          centers[i * 3 + 1] - centers[(i - 1) * 3 + 1],
          centers[i * 3 + 2] - centers[(i - 1) * 3 + 2],
        );
      }
      let tx;
      let ty;
      let tz;
      if (i < corner0) {
        tx = d0.x; ty = d0.y; tz = d0.z;
      } else if (i < fore0) {
        const t = (i - corner0 + 1) / CORNER_RINGS;
        tx = d0.x * (1 - t) + d1.x * t;
        ty = d0.y * (1 - t) + d1.y * t;
        tz = d0.z * (1 - t) + d1.z * t;
      } else {
        tx = d1.x; ty = d1.y; tz = d1.z;
      }
      _prevT.set(tx, ty, tz).normalize();
      if (i === 0) {
        // any reference perpendicular to the first tangent works
        _U.copy(_ref).addScaledVector(_prevT, -_ref.dot(_prevT));
        if (_U.lengthSq() < 1e-8) {
          _U.set(0, 0, 1).applyQuaternion(_yawQ);
          _U.addScaledVector(_prevT, -_U.dot(_prevT));
        }
        _U.normalize();
      } else {
        // parallel transport from the previous tangent
        _frameQ.setFromUnitVectors(_V.copy(_lastTangent).normalize(), _prevT);
        _U.applyQuaternion(_frameQ);
        _U.addScaledVector(_prevT, -_U.dot(_prevT));
        if (_U.lengthSq() < 1e-8) _U.copy(_ref);
        _U.normalize();
      }
      _lastTangent.copy(_prevT);
      _V.crossVectors(_prevT, _U);

      const cx = centers[i * 3];
      const cy = centers[i * 3 + 1];
      const cz = centers[i * 3 + 2];
      const r = radii[i];
      const v = cum / REST_REACH;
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
    // wrist pole: continues the arc length from the last ring
    cum += Math.hypot(
      centers[RING_POLE_WRIST * 3] - centers[(RING_COUNT - 1) * 3],
      centers[RING_POLE_WRIST * 3 + 1] - centers[(RING_COUNT - 1) * 3 + 1],
      centers[RING_POLE_WRIST * 3 + 2] - centers[(RING_COUNT - 1) * 3 + 2],
    );
    uv[POLE_WRIST * 2] = 0.5;
    uv[POLE_WRIST * 2 + 1] = cum / REST_REACH;
    let o = POLE_SHOULDER * 3;
    pos[o] = centers[RING_POLE_SHOULDER * 3];
    pos[o + 1] = centers[RING_POLE_SHOULDER * 3 + 1];
    pos[o + 2] = centers[RING_POLE_SHOULDER * 3 + 2];
    o = POLE_WRIST * 3;
    pos[o] = centers[RING_POLE_WRIST * 3];
    pos[o + 1] = centers[RING_POLE_WRIST * 3 + 1];
    pos[o + 2] = centers[RING_POLE_WRIST * 3 + 2];

    geo.attributes.position.needsUpdate = true;
    geo.attributes.uv.needsUpdate = true;
    geo.computeVertexNormals();
    // weld the normals of the duplicated texture seam so there is no shading line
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
  }
}
