// Low-poly procedural gorilla hand geometry (canonical left hand, anatomical
// frame). It is built from a few explicit flat faces, not sculpted lofts or
// primitives:
//
//   * palm  - a flat trapezoid that starts as the forearm's last ring at
//             HAND_WRIST.z and widens and flattens toward the knuckles;
//   * two fingers - triangular pyramids with wide roots across the palm front
//             that converge toward nearly touching tips (closed fingers);
//   * thumb - one triangular lateral wedge on the medial side of the palm.
//
// Axes (metres): +x across the palm toward the thumb side, +y out of the back
// of the hand (the palm faces -y), +z toward the forearm (the fingers point
// -z). There is no separate wrist piece: the forearm tube ends directly in the
// palm's base ring, which is HAND_WRIST. The right hand is the mirror image
// (x negated) built by the model.
//
// `positions` are flat [x, y, z] arrays and `index` holds triangles. Palm
// vertices are absolute in the canonical hand frame; digit vertices are
// relative to their rest pivot (pivots are unbent for now).

// The palm's base ring is a circle of radius 0.034 m, exactly the forearm's
// last ring: the forearm tube ends here and the flat trapezoid palm begins.
export const HAND_WRIST = Object.freeze({
  z: 0.100,
  centerY: 0.002,
  halfWidth: 0.034,
  halfHeight: 0.034,
  exponent: 2.0,
  segments: 36,
});

// Knuckle end of the trapezoid palm: wider and thinner than the wrist ring.
export const PALM_FRONT = Object.freeze({
  z: -0.030,
  centerY: -0.001,
  halfWidth: 0.0455,
  halfHeight: 0.0112,
  exponent: 3.4,
});

// Point on a superellipse (|x/w|^n + |y/h|^n = 1) along the ray at polar
// angle `theta` from the centre. Used by the palm's base and knuckle rings.
export function superellipsePoint(w, h, n, theta) {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const r = 1 / Math.pow(Math.pow(Math.abs(c) / w, n) + Math.pow(Math.abs(s) / h, n), 1 / n);
  return [r * c, r * s];
}

// Outward unit normal of the superellipse at `theta` (the gradient of
// |x/w|^n + |y/h|^n). The forearm's last ring and the palm's base ring share
// welded seam normals built from it.
export function superellipseNormal(w, h, n, theta) {
  const [x, y] = superellipsePoint(w, h, n, theta);
  let nx = Math.pow(Math.abs(x) / w, n - 1) * Math.sign(x) / w;
  let ny = Math.pow(Math.abs(y) / h, n - 1) * Math.sign(y) / h;
  const len = Math.hypot(nx, ny) || 1;
  return [nx / len, ny / len];
}

function signedVolume(positions, index) {
  let v = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3;
    const b = index[i + 1] * 3;
    const c = index[i + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    v += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

function flipTriangles(index) {
  for (let i = 0; i < index.length; i += 3) {
    const t = index[i + 1];
    index[i + 1] = index[i + 2];
    index[i + 2] = t;
  }
}

// Flat trapezoid palm: two explicit superellipse rings (wrist base and
// knuckle front) closed by a flat front cap. The base ring is a single clean
// loop of HAND_WRIST.segments vertices: it is shared with the forearm's last
// ring, so the arm continues straight into the hand.
function buildPalm() {
  const SEG = HAND_WRIST.segments;
  const positions = [];
  for (let k = 0; k < SEG; k++) {
    const th = (k / SEG) * Math.PI * 2;
    const [dx, dy] = superellipsePoint(HAND_WRIST.halfWidth, HAND_WRIST.halfHeight, HAND_WRIST.exponent, th);
    positions.push(dx, HAND_WRIST.centerY + dy, HAND_WRIST.z);
  }
  for (let k = 0; k < SEG; k++) {
    const th = (k / SEG) * Math.PI * 2;
    const [dx, dy] = superellipsePoint(PALM_FRONT.halfWidth, PALM_FRONT.halfHeight, PALM_FRONT.exponent, th);
    positions.push(dx, PALM_FRONT.centerY + dy, PALM_FRONT.z);
  }
  const centre = positions.length / 3;
  positions.push(0, PALM_FRONT.centerY, PALM_FRONT.z);
  const index = [];
  for (let k = 0; k < SEG; k++) {
    const k1 = (k + 1) % SEG;
    const b0 = k, b1 = k1, f0 = SEG + k, f1 = SEG + k1;
    // outward-facing side trapezoid split into two triangles
    index.push(b0, f0, b1);
    index.push(b1, f0, f1);
    // flat front cap hidden behind the finger roots
    index.push(f0, centre, f1);
  }
  // make sure the faces point out of the palm (side faces away from the
  // wrist axis, cap toward the fingers)
  const pos = new Float32Array(positions);
  let out = 0;
  for (let t = 0; t < index.length; t += 3) {
    const ia = index[t] * 3, ib = index[t + 1] * 3, ic = index[t + 2] * 3;
    const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
    const e1x = pos[ib] - ax, e1y = pos[ib + 1] - ay, e1z = pos[ib + 2] - az;
    const e2x = pos[ic] - ax, e2y = pos[ic + 1] - ay, e2z = pos[ic + 2] - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const cx = (ax + pos[ib] + pos[ic]) / 3;
    const cy = (ay + pos[ib + 1] + pos[ic + 1]) / 3;
    const cz = (az + pos[ib + 2] + pos[ic + 2]) / 3;
    if (t < SEG * 6) {
      out += nx * cx + ny * (cy - 0.0015);
    } else {
      out += nz * -1;
    }
  }
  if (out < 0) flipTriangles(index);
  return { pivot: [0, 0, 0], positions: pos, index };
}

// One triangular wedge: a flat four-corner root and a single sharp tip.
// `corners` are canonical absolute points, `apex` is the tip, and every
// stored vertex is made relative to `pivot`.
function buildWedge(pivot, corners, apex) {
  const abs = [...corners, apex];
  const positions = [];
  for (const p of abs) positions.push(p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]);
  const index = [
    0, 1, 2, 0, 2, 3,       // root face (closed, hidden in the palm)
    0, 1, 4, 1, 2, 4,       // four flat triangular sides to the tip
    2, 3, 4, 3, 0, 4,
  ];
  const pos = new Float32Array(positions);
  if (signedVolume(pos, index) < 0) flipTriangles(index);
  return { pivot: pivot.slice(), positions: pos, index };
}

// Two closed fingers in front: each is a long flat triangular wedge starting
// flush on the palm's knuckle edge and converging to the centreline, where the
// two wedges meet and the tips touch. They droop to y = -0.0498 m in the
// anatomical frame so they rest on the floor when the palm is flat at the
// physical hand height (handPos.y = 0.05).
const pinkie = buildWedge(
  [-0.02275, -0.0010, -0.0300],
  [
    [-0.0004, -0.0120, -0.0300], // inner bottom (on the centreline seam)
    [-0.0004, 0.0100, -0.0300],  // inner top
    [-0.0440, 0.0072, -0.0300],  // outer top
    [-0.0440, -0.0120, -0.0300], // outer bottom
  ],
  [-0.0004, -0.0498, -0.1280],
);

const indexFinger = buildWedge(
  [0.02275, -0.0010, -0.0300],
  [
    [0.0004, -0.0120, -0.0300],
    [0.0440, -0.0120, -0.0300],
    [0.0440, 0.0072, -0.0300],
    [0.0004, 0.0100, -0.0300],
  ],
  [0.0004, -0.0498, -0.1310],
);

// One lateral triangular thumb on the medial (+x) side of the palm: its flat
// root is buried in the side of the palm and a single tip sticks out and a
// little forward. It stays clearly above the floor when the palm is flat.
const thumb = buildWedge(
  [0.0350, 0.0000, 0.0040],
  [
    [0.0310, -0.0095, -0.0160], // front bottom
    [0.0335, 0.0075, -0.0160],  // front top
    [0.0320, 0.0085, 0.0180],   // back top
    [0.0300, -0.0095, 0.0180],  // back bottom
  ],
  [0.0800, -0.0060, -0.0230],
);

const palm = buildPalm();

export const HAND_PIECES = Object.freeze({
  palm,
  pinkie,
  index: indexFinger,
  thumb,
});
