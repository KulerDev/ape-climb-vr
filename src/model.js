// First-person gorilla model: long furry arms that grow out of the shoulders
// at headset height and stretch to the hands.
//
// Each arm is one continuous limb: shoulder cap -> upper arm -> rounded elbow
// -> forearm -> a skin wrist bridge -> sculpted palm. The tube is swept along
// shoulder -> elbow -> wrist with no ball joints or seams, the elbow bends
// toward a pole at the side of the body, and the wrist bridge stretches and
// folds between the forearm ring and the palm opening when the hand bends, so
// the arm reads as one limb all the way into the hand even at sharp wrist
// angles. The radius follows a smooth spline from shoulder to wrist.
//
// The hands are drawn exactly where the locomotion code keeps the physical
// hands (player.lastLeft/RightHandPosition), so what you see is what you push
// off with. Each hand is a sculpted organic hand (see handData.js) with a palm,
// two long fingers and a large thumb, built in the anatomical hand frame
// (+x across the knuckles toward the thumb, +y out of the back of the hand,
// +z toward the wrist with the fingers pointing -z). Both the arm and the
// hand share one fur material and one fur texture; hand UVs are generated in
// the same physical scale and strand direction as the forearm, so there is no
// colour or pattern break at the wrist. The frame is rigged into the
// controller's WebXR grip space and turned 30 degrees toward the thumb side,
// so both hands toe inward instead of splaying outwards.
//
// The fingers and thumb are posed so that, when the physics hand (a 5 cm
// sphere) rests on the floor with the palm flat, it is the fingertips - not
// the palm, thumb or forearm - that touch the ground.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, DynamicDrawUsage, DoubleSide, Euler,
  Group, Matrix4, Mesh, MeshLambertMaterial, Quaternion, RepeatWrapping, SRGBColorSpace,
  Vector3,
} from 'three';
import { HAND_PIECES } from './handData.js';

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
// this far behind the palm opening and the dynamic wrist bridge folds from
// this ring into the palm's cut edge. It is mapped through the rig into grip
// space to get `WRIST_LOCAL`.
export const WRIST_ANAT = Object.freeze(new Vector3(0, 0.0025, 0.1015));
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
  [0.80, 0.0524],
  [0.92, 0.0499],
  [1.00, 0.0490],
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

// Hand geometry: the sculpted hand mesh (left hand, anatomical frame,
// already scaled and shifted so the palm centre sits on the hand origin).
// HAND_PIECES holds the palm and the two fingers (0 = lateral/pinkie side,
// 1 = medial/index side with the thumb) and the thumb; digit vertices are
// relative to their knuckle pivot.
const FINGER_PIECES = Object.freeze(['pinkie', 'index']);

// The palm opening is cut at this anatomical z; the forearm tube ends
// WRIST_SPAN behind it and a dynamic skin bridge joins the two rings, folding
// like skin when the hand bends relative to the forearm.
const WRIST_CUT_Z = 0.0855;
const WRIST_LOOP_CENTER_Y = 0.0025;

// Unique vertices of the palm's wrist cut contour, ordered around the opening
// (x, y, nx, ny, nz in the canonical left hand frame). The bridge ends exactly
// on these points, so the palm and forearm are one continuous surface.
const HAND_WRIST_LOOP = Object.freeze([
  [-0.0487, 0.0017, 0.0761, 0.0478, -0.996], [-0.0487, -0.0048, -0.0355, -0.0216, -0.9991], [-0.0483, -0.0068, -0.0765, -0.0432, -0.9961],
  [-0.0467, -0.0141, -0.1774, -0.1334, -0.9751], [-0.0451, -0.0179, -0.2218, -0.185, -0.9574], [-0.0435, -0.0222, -0.2734, -0.2337, -0.9331],
  [-0.0432, -0.0227, -0.291, -0.248, -0.924], [-0.0423, -0.024, -0.3431, -0.2907, -0.8932], [-0.0417, -0.0248, -0.3721, -0.3147, -0.8732],
  [-0.0414, -0.0253, -0.3813, -0.3185, -0.8678], [-0.038, -0.0306, -0.4571, -0.3716, -0.8081], [-0.0327, -0.0356, -0.5144, -0.444, -0.7336],
  [-0.0304, -0.0378, -0.5489, -0.4681, -0.6926], [-0.0296, -0.0385, -0.5597, -0.4768, -0.6778], [-0.0276, -0.0396, -0.5824, -0.4957, -0.6443],
  [-0.0233, -0.0428, -0.6404, -0.5335, -0.5525], [-0.0225, -0.0431, -0.6667, -0.5649, -0.4862], [-0.0194, -0.0444, -0.6887, -0.5835, -0.4303],
  [-0.017, -0.0451, -0.7045, -0.5974, -0.3831], [-0.0115, -0.047, -0.7275, -0.6159, -0.3021], [-0.0052, -0.0479, -0.747, -0.6353, -0.1959],
  [-0.0023, -0.0483, -0.7546, -0.6411, -0.1397], [0.0037, -0.0481, -0.7613, -0.6484, 0.0025], [0.0071, -0.0478, -0.7597, -0.6471, 0.0632],
  [0.0141, -0.0462, -0.7453, -0.633, 0.2093], [0.0146, -0.0461, -0.7438, -0.6316, 0.2188], [0.0158, -0.0455, -0.7397, -0.6277, 0.2427],
  [0.0214, -0.0435, -0.7173, -0.6034, 0.3486], [0.023, -0.0427, -0.7136, -0.6021, 0.3581], [0.0232, -0.0426, -0.7016, -0.5876, 0.403],
  [0.0258, -0.0409, -0.6686, -0.5663, 0.482], [0.0274, -0.04, -0.6465, -0.548, 0.5308], [0.0279, -0.0396, -0.641, -0.5436, 0.5419],
  [0.0352, -0.0338, -0.5861, -0.492, 0.6437], [0.0358, -0.033, -0.5679, -0.4789, 0.6695], [0.0406, -0.027, -0.4736, -0.3996, 0.7849],
  [0.0411, -0.0262, -0.4653, -0.3922, 0.7935], [0.0418, -0.0249, -0.4468, -0.3783, 0.8107], [0.0453, -0.0192, -0.3949, -0.2966, 0.8695],
  [0.0468, -0.0141, -0.2523, -0.2009, 0.9466], [0.0472, -0.0125, -0.2227, -0.1769, 0.9587], [0.0474, -0.0106, -0.2008, -0.1632, 0.9659],
  [0.0491, -0.0029, -0.1374, -0.0693, 0.9881], [0.0486, 0.0056, 0.0249, 0.002, 0.9997], [0.0486, 0.0074, 0.0485, 0.0225, 0.9986],
  [0.0484, 0.0081, 0.0614, 0.0333, 0.9976], [0.0471, 0.0141, 0.1643, 0.1291, 0.9779], [0.0437, 0.0227, 0.266, 0.2049, 0.942],
  [0.0435, 0.0232, 0.2755, 0.2118, 0.9377], [0.0418, 0.0257, 0.397, 0.2737, 0.8761], [0.0388, 0.0302, 0.4082, 0.2897, 0.8657],
  [0.0384, 0.0308, 0.4169, 0.2965, 0.8592], [0.0387, 0.0311, -0.6, -0.407, 0.6887], [0.0374, 0.0325, 0.5173, 0.3915, 0.761],
  [0.0318, 0.0377, 0.5818, 0.4323, 0.6889], [0.0298, 0.0391, 0.6069, 0.451, 0.6544], [0.0245, 0.0429, 0.6625, 0.4964, 0.561],
  [0.0177, 0.0459, 0.7128, 0.5304, 0.4588], [0.0163, 0.0466, 0.728, 0.5418, 0.4201], [0.0102, 0.0481, 0.7661, 0.5652, 0.3061],
  [0.0085, 0.0486, 0.7713, 0.57, 0.2834], [0.0077, 0.0487, 0.777, 0.5742, 0.258], [0.0029, 0.0492, 0.7966, 0.5907, 0.1286],
  [0.0003, 0.0493, 0.8002, 0.5934, 0.087], [-0.005, 0.0491, 0.8009, 0.5976, -0.0392], [-0.0073, 0.0488, 0.799, 0.5959, -0.0806],
  [-0.0154, 0.0469, 0.7769, 0.5811, -0.2424], [-0.0177, 0.046, 0.7653, 0.5728, -0.2936], [-0.0262, 0.0418, 0.7111, 0.5316, -0.4601],
  [-0.0275, 0.041, 0.6991, 0.5235, -0.487], [-0.0287, 0.0399, 0.6831, 0.5092, -0.5236], [-0.0351, 0.0347, 0.5858, 0.4642, -0.6644],
  [-0.0391, 0.0299, 0.5509, 0.393, -0.7362], [-0.0395, 0.0294, 0.5448, 0.3881, -0.7433], [-0.0398, 0.029, 0.5392, 0.3841, -0.7494],
  [-0.0429, 0.0244, 0.4432, 0.3469, -0.8266], [-0.0435, 0.0232, 0.4235, 0.3336, -0.8422], [-0.0459, 0.0179, 0.3328, 0.2884, -0.8978],
  [-0.0472, 0.0139, 0.2478, 0.1979, -0.9484], [-0.0478, 0.0117, 0.2155, 0.1733, -0.961], [-0.0485, 0.0055, 0.1386, 0.0919, -0.9861],
  [-0.0489, 0.0037, 0.1104, 0.0793, -0.9907],
]);

// Fur UVs for the hand are projected in the same physical scale and direction
// as the forearm tube (strands run along the arm toward the fingers), using
// the shared fur texture.
function handFurU(x, y) {
  let a = Math.atan2(y - WRIST_LOOP_CENTER_Y, x);
  if (a < 0) a += Math.PI * 2;
  return a / (Math.PI * 2);
}
function handFurV(z) { return -z / REST_REACH; }

// The copied hand sits one millimetre proud of the old palm plane (it is
// shifted along +y in the anatomical frame) so the palm, thumb and wrist
// clear the floor with room to spare underneath the fingertips.
const HAND_LIFT_Y = 0.001;

// Fingers are gently bent toward the palm side with a smooth, position-based
// bend that starts at the knuckle line and grows toward the fingertips (the
// same bend is applied to every shared vertex, so the hand mesh stays one
// watertight surface with no cracks at the knuckle seams). This brings both
// fingertips 5 cm below the hand origin so they, not the palm, touch the
// floor when the physics hand rests at its 5 cm collision radius. The thumb
// is left in its natural curl, which already clears the floor.
const FINGER_HINGE_Z = HAND_PIECES.index.pivot[2];
const FINGER_BEND_SPAN = 0.065;
const FINGER_BEND_X = 0.006;
const FINGER_BEND = Object.freeze({ pinkie: -0.081, index: -0.050 });

// The thumb hangs slightly below the palm plane, so the outer thumb
// (from the thumb base toward the pad, x > 5 cm) is softly rotated up around
// its base knuckle by the same smooth position-based deformation. The ramp in
// x starts beyond the index finger's width, so it only lifts the thumb.
const THUMB_LIFT = 0.150;
const THUMB_LIFT_X0 = 0.050;
const THUMB_LIFT_X1 = 0.070;

// The hand is covered in the same fur as the arm; HAND_COLOR is kept as an
// alias of FUR_COLOR for the shared material.
export const HAND_COLOR = 0x5c4737;

// Bends one hand-frame vertex (canonical left hand, +x = thumb side) toward
// the palm side by the smoothly ramped angle and rotates its normal to match.
function bendFingerVertex(p, n) {
  // soft thumb lift first
  const tw = smoothstep((p.x - THUMB_LIFT_X0) / (THUMB_LIFT_X1 - THUMB_LIFT_X0));
  if (tw > 0) {
    const tp = HAND_PIECES.thumb.pivot;
    const theta = tw * THUMB_LIFT;
    const c = Math.cos(theta);
    const sn = Math.sin(theta);
    const dy = p.y - tp[1];
    const dz = p.z - tp[2];
    p.y = tp[1] + dy * c - dz * sn;
    p.z = tp[2] + dy * sn + dz * c;
    const ny = n.y * c - n.z * sn;
    const nz = n.y * sn + n.z * c;
    n.y = ny;
    n.z = nz;
  }
  const w = smoothstep((FINGER_HINGE_Z - p.z) / FINGER_BEND_SPAN);
  if (w <= 0) return;
  const s = smoothstep((p.x + FINGER_BEND_X) / (2 * FINGER_BEND_X)); // 0 pinkie .. 1 index
  const theta = w * (s * FINGER_BEND.index + (1 - s) * FINGER_BEND.pinkie);
  const c = Math.cos(theta);
  const sn = Math.sin(theta);
  const dz = p.z - FINGER_HINGE_Z;
  const dy = p.y;
  p.y = dy * c - dz * sn;
  p.z = FINGER_HINGE_Z + dy * sn + dz * c;
  const ny = n.y * c - n.z * sn;
  const nz = n.y * sn + n.z * c;
  n.y = ny;
  n.z = nz;
}

function buildHandPieceGeometry(piece, mirror) {
  const verts = piece.verts;
  const positions = new Float32Array(verts.length * 3);
  const uvs = new Float32Array(verts.length * 2);
  const s = mirror ? -1 : 1;
  const piv = piece.pivot;
  // the palm mesh sits at the rig origin (absolute hand frame); digit meshes
  // hang from a pivot group whose origin is at pivot + lift
  const absolute = piv[0] === 0 && piv[1] === 0 && piv[2] === 0;
  const baseY = absolute ? 0 : piv[1] + HAND_LIFT_Y;
  const p = new Vector3();
  const n = new Vector3();
  for (let i = 0; i < verts.length; i++) {
    const v = verts[i];
    // hand-frame position: digit pieces are stored relative to their knuckle pivot
    p.set(piv[0] + v[0], piv[1] + v[1] + HAND_LIFT_Y, piv[2] + v[2]);
    n.set(v[3], v[4], v[5]);
    // rest-pose fur UVs around the wrist axis in arm physical scale; strands
    // continue toward the fingers (V phase is shifted per frame to follow the
    // forearm wrist ring exactly)
    const furU = handFurU(p.x, p.y - HAND_LIFT_Y);
    const furV = handFurV(p.z);
    bendFingerVertex(p, n);
    positions[i * 3] = s * (p.x - piv[0]);
    positions[i * 3 + 1] = p.y - baseY;
    positions[i * 3 + 2] = p.z - piv[2];
    uvs[i * 2] = furU;
    uvs[i * 2 + 1] = furV;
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
  // derive smooth normals from the actual triangle winding (the source mesh
  // has mixed winding; the shared fur material is double-sided)
  geo.computeVertexNormals();
  const baseV = new Float32Array(verts.length);
  for (let i = 0; i < verts.length; i++) baseV[i] = uvs[i * 2 + 1];
  geo.userData.furBaseV = baseV;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildHandGeometries(mirror) {
  const out = {};
  for (const name of Object.keys(HAND_PIECES)) {
    out[name] = buildHandPieceGeometry(HAND_PIECES[name], mirror);
  }
  return out;
}
const HAND_GEOS = Object.freeze({
  left: buildHandGeometries(false),
  right: buildHandGeometries(true),
});

// Samples the palm wrist contour at an angle (radians, CCW from +x) around
// the wrist centre, interpolating along the cut polygon.
function sampleWristLoop(theta) {
  const n = WRIST_LOOP.length;
  let th = ((theta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const first = WRIST_LOOP[0];
  const last = WRIST_LOOP[n - 1];
  let i0;
  let i1;
  let a0;
  let a1;
  if (th >= last.a) {
    // wrap segment past the last vertex up to +x (first vertex + 2*pi)
    i0 = n - 1; i1 = 0; a0 = last.a; a1 = first.a + Math.PI * 2;
  } else if (th <= first.a) {
    // wrap segment from the last vertex (treated as negative angle) to first
    i0 = n - 1; i1 = 0; a0 = last.a - Math.PI * 2; a1 = first.a;
  } else {
    let k = 0;
    while (k + 1 < n && WRIST_LOOP[k + 1].a < th) k++;
    i0 = k; i1 = k + 1; a0 = WRIST_LOOP[k].a; a1 = WRIST_LOOP[k + 1].a;
  }
  const p0 = WRIST_LOOP[i0];
  const p1 = WRIST_LOOP[i1];
  const t = a1 > a0 ? Math.min(Math.max((th - a0) / (a1 - a0), 0), 1) : 0;
  return {
    x: p0.x + (p1.x - p0.x) * t,
    y: p0.y + (p1.y - p0.y) * t,
    nx: p0.nx + (p1.nx - p0.nx) * t,
    ny: p0.ny + (p1.ny - p0.ny) * t,
    nz: p0.nz + (p1.nz - p0.nz) * t,
  };
}
const WRIST_LOOP = (() => {
  const pts = HAND_WRIST_LOOP.map((p) => ({
    x: p[0], y: p[1], nx: p[2], ny: p[3], nz: p[4],
  }));
  for (const pt of pts) {
    let a = Math.atan2(pt.y - WRIST_LOOP_CENTER_Y, pt.x);
    if (a < 0) a += Math.PI * 2;
    pt.a = a;
  }
  pts.sort((a, b) => a.a - b.a);
  return pts;
})();

// How far before/after the elbow the rounded corner starts and ends (metres).
const ELBOW_ROUNDING = 0.085;

// Tube tessellation, shared by both arms: the shoulder cap, upper arm, rounded
// elbow corner, forearm and rounded wrist tip are all rings of the same tube.
const RADIAL_SEGMENTS = 36;
const RING_STRIDE = RADIAL_SEGMENTS + 1; // +1 duplicates the texture seam
const CAP_RINGS = 6;      // rounded shoulder cap behind the shoulder joint
const UPPER_RINGS = 12;   // upper arm up to the rounded elbow
const CORNER_RINGS = 14;  // rounded elbow
const FOREARM_RINGS = 14; // forearm up to the wrist ring
const RING_COUNT = CAP_RINGS + UPPER_RINGS + CORNER_RINGS + FOREARM_RINGS;
// shoulder pole: ring-centre slot after the RING_COUNT rings and its vertex id
const RING_POLE_SHOULDER = RING_COUNT;
const POLE_SHOULDER = RING_COUNT * RING_STRIDE;
const TUBE_VERTICES = POLE_SHOULDER + 1;

// ---- dynamic wrist bridge (skin between forearm ring and palm opening) ----
const BRIDGE_STEPS = 5;             // spans from forearm ring to palm cut edge
const BRIDGE_RING_COUNT = BRIDGE_STEPS + 1;
const BRIDGE_ANGLES = (() => {
  const arr = WRIST_LOOP.map((p) => p.a);
  for (let j = 0; j < RADIAL_SEGMENTS; j++) {
    const a = (j / RADIAL_SEGMENTS) * Math.PI * 2;
    if (!arr.some((x) => Math.abs(x - a) < 1e-7)) arr.push(a);
  }
  arr.sort((a, b) => a - b);
  return arr;
})();
const BRIDGE_SAMPLES = BRIDGE_ANGLES.map((theta) => {
  const loop = sampleWristLoop(theta);
  return {
    theta,
    cos: Math.cos(theta),
    sin: Math.sin(theta),
    x: loop.x,
    y: loop.y + HAND_LIFT_Y,
    nx: loop.nx,
    ny: loop.ny,
    nz: loop.nz,
    u: theta / (Math.PI * 2),
    v: handFurV(WRIST_CUT_Z),
  };
});
{
  // duplicate the first column at theta = 2*pi so the bridge carries the
  // tube's U seam without a visible break
  const first = BRIDGE_SAMPLES[0];
  BRIDGE_SAMPLES.push({
    ...first, theta: Math.PI * 2, cos: 1, sin: 0, a: 0,
  });
}
const BRIDGE_COLS = BRIDGE_SAMPLES.length;
const BRIDGE_VERTICES = BRIDGE_RING_COUNT * BRIDGE_COLS;

// nearest palm vertex for every bridge boundary sample (for matching normals
// at the palm edge so shading flows across the join)
const WRIST_PALM_INDEX = (() => {
  const pos = HAND_GEOS.left.palm.attributes.position.array;
  return BRIDGE_SAMPLES.map((s) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0, vi = 0; i < pos.length; i += 3, vi++) {
      const dx = pos[i] - s.x;
      const dy = pos[i + 1] - s.y;
      const dz = pos[i + 2] - WRIST_CUT_Z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; best = vi; }
    }
    return best;
  });
})();

function makeWristBridgeGeometry() {
  const geo = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(BRIDGE_VERTICES * 3), 3);
  const normals = new BufferAttribute(new Float32Array(BRIDGE_VERTICES * 3), 3);
  const uvs = new BufferAttribute(new Float32Array(BRIDGE_VERTICES * 2), 2);
  positions.setUsage(DynamicDrawUsage);
  normals.setUsage(DynamicDrawUsage);
  uvs.setUsage(DynamicDrawUsage);
  geo.setAttribute('position', positions);
  geo.setAttribute('normal', normals);
  geo.setAttribute('uv', uvs);
  const idx = [];
  const S = BRIDGE_COLS;
  for (let ring = 0; ring < BRIDGE_RING_COUNT - 1; ring++) {
    const r0 = ring * S;
    const r1 = (ring + 1) * S;
    for (let j = 0; j < S - 1; j++) {
      idx.push(r0 + j, r0 + j + 1, r1 + j);
      idx.push(r0 + j + 1, r1 + j + 1, r1 + j);
    }
  }
  geo.setIndex(idx);
  return geo;
}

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
const _bPos = new Vector3();
const _bNrm = new Vector3();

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

    // dynamic skin bridge from the forearm's last ring into the palm opening
    const wristMesh = new Mesh(makeWristBridgeGeometry(), this.furMat);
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

    // sculpted palm: its cut wrist contour is joined to the open forearm end
    // by the dynamic wrist bridge in the same fur, so the hand grows out of
    // the arm with no gap or seam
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
      pivot.position.set(flip * p[0], p[1] + HAND_LIFT_Y, p[2]);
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
    thumbPivot.position.set(flip * tp[0], tp[1] + HAND_LIFT_Y, tp[2]);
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

    // shoulder cap tip (the wrist end continues into the dynamic palm bridge)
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
    let o = POLE_SHOULDER * 3;
    pos[o] = centers[RING_POLE_SHOULDER * 3];
    pos[o + 1] = centers[RING_POLE_SHOULDER * 3 + 1];
    pos[o + 2] = centers[RING_POLE_SHOULDER * 3 + 2];

    // remember the wrist ring frame for the dynamic palm bridge
    arm.wristU.copy(_U);
    arm.wristV.copy(_V);
    arm.wristArcV = uv[((RING_COUNT - 1) * RING_STRIDE) * 2 + 1];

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

    this._rebuildWristBridge(arm);
  }

  /**
   * Rebuilds the dynamic fur skin bridge between the forearm's last ring and
   * the palm's wrist cut contour. Its last ring sits exactly on the palm
   * vertices, and its rings blend from the forearm frame into the hand frame,
   * so bending the wrist stretches one side and folds/creases the other like
   * skin while the limb stays one continuous surface.
   */
  _rebuildWristBridge(arm) {
    const side = arm.side;
    const geo = arm.wristMesh.geometry;
    const pos = geo.attributes.position.array;
    const uv = geo.attributes.uv.array;
    const S = BRIDGE_COLS;
    const sign = side === 'left' ? 1 : -1;
    const W = arm.wrist;
    const U = arm.wristU;
    const V = arm.wristV;
    const R = WRIST_RADIUS;
    _wristQ.copy(arm.handQuat).multiply(HAND_RIG_QUAT[side]);

    // Keep the hand fur V phase aligned with the forearm wrist ring so the
    // bridge has no texture squeeze or colour band at the join.
    const handVOffset = arm.wristArcV + WRIST_ANAT.z / REST_REACH;
    for (const child of arm.rig.children) {
      const mesh = child.isMesh ? child : child.children[0];
      if (!mesh || !mesh.isMesh) continue;
      const uvAttr = mesh.geometry.attributes.uv;
      const baseV = mesh.geometry.userData.furBaseV;
      if (!uvAttr || !baseV) continue;
      for (let i = 0; i < baseV.length; i++) uvAttr.setY(i, baseV[i] + handVOffset);
      uvAttr.needsUpdate = true;
    }
    const bridgeVSpan = (WRIST_ANAT.z - WRIST_CUT_Z) / REST_REACH;

    for (let k = 0; k < S; k++) {
      const s = BRIDGE_SAMPLES[k];
      const theta = s.theta;
      // forearm ring point
      const ax = W.x + (U.x * s.cos + V.x * s.sin) * R;
      const ay = W.y + (U.y * s.cos + V.y * s.sin) * R;
      const az = W.z + (U.z * s.cos + V.z * s.sin) * R;
      // palm cut-edge vertex in world space (mirrored for the right hand)
      _bPos.set(sign * s.x, s.y, WRIST_CUT_Z).applyQuaternion(_wristQ).add(arm.handPos);
      const au = theta / (Math.PI * 2);
      const av = arm.wristArcV;
      // rough radial direction for the rounded mid-ring bulge
      _bNrm.set(ax - W.x, ay - W.y, az - W.z);
      const rl = Math.hypot(_bNrm.x, _bNrm.y, _bNrm.z) || 1;
      const rux = _bNrm.x / rl, ruy = _bNrm.y / rl, ruz = _bNrm.z / rl;

      for (let ring = 0; ring < BRIDGE_RING_COUNT; ring++) {
        const t = ring / BRIDGE_STEPS;
        let px = ax + (_bPos.x - ax) * t;
        let py = ay + (_bPos.y - ay) * t;
        let pz = az + (_bPos.z - az) * t;
        // tiny outward bulge in the middle of the skin fold so the wrist
        // reads as rounded skin rather than a flat cone
        if (ring > 0 && ring < BRIDGE_STEPS) {
          const bulge = 0.0007 * Math.sin(Math.PI * t);
          px += rux * bulge; py += ruy * bulge; pz += ruz * bulge;
        }
        const vi = ring * S + k;
        pos[vi * 3] = px;
        pos[vi * 3 + 1] = py;
        pos[vi * 3 + 2] = pz;
        uv[vi * 2] = au;
        uv[vi * 2 + 1] = av + bridgeVSpan * t;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.uv.needsUpdate = true;
    geo.computeVertexNormals();
    // weld the duplicated seam column so the bridge has no shading line
    const nrm = geo.attributes.normal.array;
    for (let ring = 0; ring < BRIDGE_RING_COUNT; ring++) {
      const a = (ring * S) * 3;
      const b = (ring * S + S - 1) * 3;
      let nx = nrm[a] + nrm[b];
      let ny = nrm[a + 1] + nrm[b + 1];
      let nz = nrm[a + 2] + nrm[b + 2];
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      nrm[a] = nrm[b] = nx;
      nrm[a + 1] = nrm[b + 1] = ny;
      nrm[a + 2] = nrm[b + 2] = nz;
    }
    // match the forearm ring normals at the tube end and the palm normals at
    // the palm edge so the fur shading flows smoothly across both joins
    const armNrm = arm.geometry.attributes.normal.array;
    const armPos = arm.geometry.attributes.position.array;
    const lastBase = (RING_COUNT - 1) * RING_STRIDE;
    const palmMesh = arm.rig.children.find((c) => c.isMesh);
    const palmNrm = palmMesh.geometry.attributes.normal.array;
    for (let k = 0; k < S; k++) {
      const s = BRIDGE_SAMPLES[k];
      const fj = (s.theta / (Math.PI * 2)) * RADIAL_SEGMENTS;
      const j0 = Math.floor(fj) % RADIAL_SEGMENTS;
      const j1 = (j0 + 1) % RADIAL_SEGMENTS;
      const ft = fj - Math.floor(fj);
      const an0 = (lastBase + j0) * 3;
      const an1 = (lastBase + j1) * 3;
      let nx = armNrm[an0] * (1 - ft) + armNrm[an1] * ft;
      let ny = armNrm[an0 + 1] * (1 - ft) + armNrm[an1 + 1] * ft;
      let nz = armNrm[an0 + 2] * (1 - ft) + armNrm[an1 + 2] * ft;
      const al = Math.hypot(nx, ny, nz) || 1;
      const a0 = k * 3;
      nrm[a0] = nx / al; nrm[a0 + 1] = ny / al; nrm[a0 + 2] = nz / al;
      const pvi = WRIST_PALM_INDEX[k] * 3;
      _bNrm.set(palmNrm[pvi], palmNrm[pvi + 1], palmNrm[pvi + 2]).applyQuaternion(_wristQ);
      const pl = Math.hypot(_bNrm.x, _bNrm.y, _bNrm.z) || 1;
      const b0 = ((BRIDGE_RING_COUNT - 1) * S + k) * 3;
      nrm[b0] = _bNrm.x / pl; nrm[b0 + 1] = _bNrm.y / pl; nrm[b0 + 2] = _bNrm.z / pl;
    }
    // keep the duplicated seam columns (k = 0 and k = S - 1) identical
    for (let ring = 0; ring < BRIDGE_RING_COUNT; ring++) {
      const a = (ring * S) * 3;
      const b = (ring * S + S - 1) * 3;
      nrm[b] = nrm[a]; nrm[b + 1] = nrm[a + 1]; nrm[b + 2] = nrm[a + 2];
    }
    geo.attributes.normal.needsUpdate = true;
  }
}
