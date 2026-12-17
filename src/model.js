// First-person gorilla model: long smooth furry arms that grow out of the
// shoulders at headset height and stretch to the hands.
//
// Each arm is one seamless tube (shoulder cap -> upper arm -> rounded elbow ->
// forearm -> rounded wrist tip) swept along shoulder -> elbow -> wrist, so
// there are no ball joints, seams or facets. The elbow bends toward a pole
// that hangs out to the side of the body. The radius along the tube follows a
// smooth spline, so the silhouette tapers naturally from shoulder to wrist.
//
// The hands are drawn exactly where the locomotion code keeps the physical
// hands (player.lastLeft/RightHandPosition), so what you see is what you push
// off with. The fist meshes are modelled in an anatomical hand frame (x across
// the knuckles, y out of the back of the hand, z toward the wrist) and are
// rigged into the controller's WebXR grip space, where the palm faces inward
// and the knuckles face forward when the controller is held naturally.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, DynamicDrawUsage, Euler, Group,
  Matrix4, Mesh, MeshLambertMaterial, Quaternion, RepeatWrapping, SRGBColorSpace,
  SphereGeometry, Vector3,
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

// Where the arm ends inside the fist, in WebXR grip space (metres).
//
// Grip space is not mirrored between hands: its +X axis points out of the back
// of the right hand and out of the palm of the left hand (equivalently, the
// back of the left hand faces -X), +Y points roughly toward the wrist/arm and
// -Z runs along the gripped handle toward the thumb. So when the controllers
// are held in the default pose (fingers forward, thumbs up) the right palm
// faces -X (inward, to the left) and the left palm faces +X (inward, to the
// right), with both thumbs on the -Z side.
export const WRIST_LOCAL = Object.freeze({
  left: Object.freeze(new Vector3(-0.002, 0.038, 0)),
  right: Object.freeze(new Vector3(0.002, 0.038, 0)),
});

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
  [0.33, 0.0615],
  [0.56, 0.0560],
  [0.80, 0.0500],
  [1.00, 0.0440],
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
const TIP_RINGS = 4;      // rounded tip hidden inside the fist
const RING_COUNT = CAP_RINGS + UPPER_RINGS + CORNER_RINGS + FOREARM_RINGS + TIP_RINGS;
// end poles: ring-centre slots after the RING_COUNT rings, and their vertex ids
const RING_POLE_SHOULDER = RING_COUNT;
const RING_POLE_WRIST = RING_COUNT + 1;
const POLE_SHOULDER = RING_COUNT * RING_STRIDE;
const POLE_WRIST = POLE_SHOULDER + 1;
const TUBE_VERTICES = POLE_WRIST + 1;

export const FUR_COLOR = 0x5c4737;
export const HAND_COLOR = 0x2f2620;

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

// Maps the anatomical hand frame (x across the knuckles, y out of the back of
// the hand, z toward the wrist) into WebXR grip space:
//   right: grip (x, y, z) = (y_old, z_old, x_old)
//   left:  grip (x, y, z) = (-y_old, z_old, -x_old)
// In the neutral holding pose (controllers pointing forward, thumbs up) this
// puts the backs of both hands outward, the palms facing each other, the
// knuckles forward and both thumbs on the inner/upper side of the fist.
function handRigQuaternion(side) {
  const m = new Matrix4();
  if (side === 'right') {
    m.makeBasis(new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  } else {
    m.makeBasis(new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 1, 0));
  }
  return new Quaternion().setFromRotationMatrix(m);
}
const HAND_RIG_QUAT = Object.freeze({
  left: handRigQuaternion('left'),
  right: handRigQuaternion('right'),
});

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
  // rounded wrist tip hidden inside the fist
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
    this.handMat = new MeshLambertMaterial({ color: HAND_COLOR });
    this.blobGeo = new SphereGeometry(1, 24, 16);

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
    // the controller's WebXR grip space so the palms face inward
    const rig = new Group();
    rig.name = `hand-rig-${side}`;
    rig.quaternion.copy(HAND_RIG_QUAT[side]);

    // slim fur cuff wrapping the wrist where the forearm disappears into the
    // fist; it sits behind the knuckles so the fist stays visible from the
    // player's own point of view
    const cuff = new Mesh(this.blobGeo, this.furMat);
    cuff.name = `cuff-${side}`;
    cuff.position.set(0, 0.001, 0.056);
    cuff.scale.set(0.053, 0.050, 0.034);

    // the fist: one rounded mass around the physical hand sphere (r = 0.05 m),
    // a little oversized like a gorilla hand so it reads clearly in front of
    // the fur cuff from the player's own point of view
    const fist = new Group();
    fist.name = `fist-${side}`;
    fist.scale.setScalar(1.12);
    const palm = new Mesh(this.blobGeo, this.handMat);
    palm.name = `palm-${side}`;
    palm.position.set(0, -0.001, -0.008);
    palm.scale.set(0.054, 0.048, 0.062);
    fist.add(palm);

    // knuckles across the front-top of the fist
    for (let i = 0; i < 4; i++) {
      const knuckle = new Mesh(this.blobGeo, this.handMat);
      knuckle.name = `knuckle-${side}-${i}`;
      knuckle.position.set((i - 1.5) * 0.023, 0.018, -0.054);
      knuckle.scale.set(0.0205, 0.0195, 0.022);
      fist.add(knuckle);
    }

    // thumb on the inner (thumb) side, lying across the curled fingers
    const medial = side === 'left' ? 1 : -1;
    const thumb = new Mesh(this.blobGeo, this.handMat);
    thumb.name = `thumb-${side}`;
    thumb.position.set(medial * 0.041, 0.012, -0.024);
    thumb.scale.set(0.021, 0.024, 0.042);
    thumb.rotation.y = medial * 0.45;
    fist.add(thumb);

    rig.add(cuff, fist);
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

    // rounded tip past the wrist, hidden inside the fist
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
