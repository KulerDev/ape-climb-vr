// First-person gorilla model: long hairy arms with an upper arm, an elbow and a
// forearm that grow out of the shoulders at headset height and stretch to the
// hands.
//
// The hands are drawn exactly where the locomotion code keeps the physical
// hands (player.lastLeft/RightHandPosition), so what you see is what you push
// off with. The body and head are deliberately not built yet: when multiplayer
// arrives a third-person body can live in its own group that other players see,
// while the local player keeps only these arms.
import {
  CanvasTexture, Euler, Group, LatheGeometry, Mesh, MeshLambertMaterial, Quaternion,
  RepeatWrapping, SRGBColorSpace, SphereGeometry, Vector2, Vector3,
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

// Where the arm ends inside the fist, in hand space. Hand space is the WebXR
// grip space: -z points out of the knuckles, +y is the thumb side, +z back
// toward the wrist/forearm.
export const WRIST_LOCAL = Object.freeze(new Vector3(0, 0.002, 0.038));

// Nominal lengths of the two arm segments (metres) when the hand is within
// rest reach. Farther away both segments stretch like the old one-piece arm.
export const ARM_SEGMENTS = Object.freeze({
  upper: 0.30,
  forearm: 0.32,
});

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

// Upper arm profile along its unit length: [radius, position 0..1]. Thick at
// the shoulder, tapering to the elbow where the elbow ball covers the joint.
const UPPER_ARM_PROFILE = [
  [0.070, 0.0],
  [0.086, 0.07],
  [0.088, 0.18],
  [0.084, 0.34],
  [0.078, 0.52],
  [0.072, 0.70],
  [0.067, 0.86],
  [0.062, 0.96],
  [0.050, 1.0],
];

// Forearm profile along its unit length: swells slightly around the elbow,
// then tapers to the wrist and closes into a rounded tip that hides inside the
// fist. Scaling the mesh along Y stretches the segment without changing its
// thickness.
const FOREARM_PROFILE = [
  [0.058, 0.0],
  [0.066, 0.05],
  [0.068, 0.16],
  [0.065, 0.32],
  [0.060, 0.50],
  [0.055, 0.68],
  [0.051, 0.84],
  [0.048, 0.95],
  [0.036, 0.992],
  [0.001, 1.0],
];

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
  // fine strands along the arm read as fur once wrapped around it
  for (let i = 0; i < 900; i++) {
    const x = rnd() * canvas.width;
    const y = rnd() * canvas.height;
    const len = 14 + rnd() * 44;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(255,248,240,0.13)' : 'rgba(30,20,14,0.16)';
    g.lineWidth = 0.8 + rnd() * 1.2;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + (rnd() - 0.5) * 4, y + len * 0.5, x + (rnd() - 0.5) * 6, y + len);
    g.stroke();
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

function makeLatheGeometry(profile) {
  return new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 20);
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

export class GorillaModel {
  constructor({ visible = false } = {}) {
    this.root = new Group();
    this.root.name = 'gorilla-model';
    this.root.visible = visible;

    const furTex = makeFurTexture();
    this.furMat = new MeshLambertMaterial({ color: FUR_COLOR, map: furTex });
    this.handMat = new MeshLambertMaterial({ color: HAND_COLOR });

    this.upperArmGeo = makeLatheGeometry(UPPER_ARM_PROFILE);
    this.forearmGeo = makeLatheGeometry(FOREARM_PROFILE);
    this.shoulderGeo = new SphereGeometry(0.090, 16, 12);
    this.elbowGeo = new SphereGeometry(0.072, 16, 12);
    this.blobGeo = new SphereGeometry(1, 18, 14);

    this.arms = {};
    for (const side of SIDES) {
      const arm = this._makeArm(side);
      this.arms[side] = arm;
      this.root.add(
        arm.upper, arm.shoulderBall, arm.elbowBall, arm.forearm, arm.hand,
      );
    }
  }

  setVisible(visible) {
    this.root.visible = visible;
  }

  _makeArm(side) {
    // rounded shoulder cap that hides the open base of the upper arm
    const shoulderBall = new Mesh(this.shoulderGeo, this.furMat);
    shoulderBall.scale.set(1, 1.08, 1);

    // stretchy upper arm: a 1 m lathe placed at the shoulder and scaled along its axis
    const upper = new Mesh(this.upperArmGeo, this.furMat);
    upper.frustumCulled = false;

    // furry elbow ball that hides the joint between the two segments
    const elbowBall = new Mesh(this.elbowGeo, this.furMat);
    elbowBall.frustumCulled = false;

    // stretchy forearm: a 1 m lathe placed at the elbow and scaled to the wrist
    const forearm = new Mesh(this.forearmGeo, this.furMat);
    forearm.frustumCulled = false;

    const hand = new Group();
    hand.name = `hand-${side}`;

    // fur cuff where the forearm disappears into the fist
    const cuff = new Mesh(this.blobGeo, this.furMat);
    cuff.position.set(0, 0.002, 0.048);
    cuff.scale.set(0.064, 0.058, 0.042);

    // the fist: one rounded mass around the physical hand sphere (r = 0.05 m)
    const palm = new Mesh(this.blobGeo, this.handMat);
    palm.position.set(0, -0.001, -0.008);
    palm.scale.set(0.054, 0.048, 0.062);

    hand.add(cuff, palm);

    // knuckles across the front-top of the fist
    for (let i = 0; i < 4; i++) {
      const knuckle = new Mesh(this.blobGeo, this.handMat);
      knuckle.position.set((i - 1.5) * 0.023, 0.016, -0.052);
      knuckle.scale.set(0.0205, 0.0195, 0.022);
      hand.add(knuckle);
    }

    // thumb on the inner side, lying across the curled fingers
    const medial = side === 'left' ? 1 : -1;
    const thumb = new Mesh(this.blobGeo, this.handMat);
    thumb.position.set(medial * 0.042, 0.010, -0.021);
    thumb.scale.set(0.020, 0.023, 0.041);
    thumb.rotation.y = medial * 0.45;
    hand.add(thumb);

    return {
      side,
      upper,
      forearm,
      shoulderBall,
      elbowBall,
      hand,
      shoulder: new Vector3(),
      elbow: new Vector3(),
      wrist: new Vector3(),
      handPos: new Vector3(),
      handQuat: new Quaternion(),
      length: 0,
      upperLength: 0,
      forearmLength: 0,
    };
  }

  /** Places shoulders, arms, elbows and hands from the player's current tracked pose. */
  update(player) {
    // Head world pose: the head is where the shoulders hang from.
    player.headPosition(_head);
    _headQ.copy(player.rotation).multiply(player.headLocalQuat);
    _euler.setFromQuaternion(_headQ, 'YXZ');
    _yawQ.setFromAxisAngle(Y_AXIS, _euler.y);

    const restReach = ARM_SEGMENTS.upper + ARM_SEGMENTS.forearm;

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
      _wrist.copy(WRIST_LOCAL).applyQuaternion(_handQ).add(handPos);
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
      const stretch = Math.max(1, distance / restReach);
      const close = Math.min(Math.max(1 - distance / restReach, 0), 1);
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
      const forearmLength = _foreDir.length();
      if (forearmLength > 1e-6) {
        _foreDir.divideScalar(forearmLength);
      } else {
        _foreDir.copy(_upperDir);
      }
      arm.upperLength = upperLength;
      arm.forearmLength = forearmLength;

      arm.upper.position.copy(arm.shoulder);
      arm.upper.quaternion.setFromUnitVectors(Y_AXIS, _upperDir);
      arm.upper.scale.set(1, upperLength, 1);

      arm.shoulderBall.position.copy(arm.shoulder);

      arm.elbowBall.position.copy(arm.elbow);

      arm.forearm.position.copy(arm.elbow);
      arm.forearm.quaternion.setFromUnitVectors(Y_AXIS, _foreDir);
      arm.forearm.scale.set(1, forearmLength, 1);
    }
  }
}
