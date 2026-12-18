import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Euler, Matrix4 } from 'three';
import { GorillaPlayer } from '../src/player.js';
import {
  GorillaModel, SHOULDERS, WRIST_LOCAL, WRIST_ANAT, ARM_SEGMENTS, SIDES, HAND_TURN,
  FUR_COLOR, gripQuatForHandFrame,
} from '../src/model.js';
import { buildWorld } from '../src/map.js';

const V = (x, y, z) => new Vector3(x, y, z);
const Q = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));

// WebXR grip orientations of Quest-style controllers pointing straight ahead
// (oculus-touch-v3 grip offset matrices). Each array holds the grip-space X, Y
// and Z axes in the tracking frame (-Z forward, +Y up, +X right): +X comes out
// of the back of the right hand (and out of the palm of the left hand), +Y
// points roughly toward the wrist and -Z toward the thumb.
function gripQuat(columns) {
  const m = new Matrix4().makeBasis(...columns.map((c) => V(...c)));
  return new Quaternion().setFromRotationMatrix(m).normalize();
}
const QUEST_FORWARD_GRIP = Object.freeze({
  left: gripQuat([
    [0.9925461411476135, 2.0823669899527886e-8, -0.12186937034130096],
    [0.08617465198040009, 0.7071067094802856, 0.701836109161377],
    [0.08617466688156128, -0.7071067690849304, 0.7018360495567322],
  ]),
  right: gripQuat([
    [0.9925461411476135, -8.329467959811154e-8, 0.12186941504478455],
    [-0.08617465943098068, 0.7071066498756409, 0.7018361687660217],
    [-0.08617471158504486, -0.7071068286895752, 0.7018359303474426],
  ]),
});

// Hand rig mapping WITHOUT the inward turn (the baseline the turn is measured
// against): grip (x, y, z) = (y, z, x) for the right hand and (-y, z, -x) for
// the left, so +X = back of the right hand / palm of the left hand, +Y toward
// the wrist and -Z toward the thumb.
function baseRigQuat(side) {
  const m = new Matrix4();
  if (side === 'right') {
    m.makeBasis(V(0, 0, 1), V(1, 0, 0), V(0, 1, 0));
  } else {
    m.makeBasis(V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0));
  }
  return new Quaternion().setFromRotationMatrix(m);
}

// Anatomical directions of the rig frame (thumb = +X in the shared
// frame for the left hand, -X for the right hand).
function handAxes(model, side) {
  const rig = model.arms[side].rig;
  const q = rig.getWorldQuaternion(new Quaternion());
  const medial = side === 'left' ? 1 : -1;
  return {
    rig,
    q,
    medial,
    palm: V(0, -1, 0).applyQuaternion(q),
    back: V(0, 1, 0).applyQuaternion(q),
    knuckles: V(0, 0, -1).applyQuaternion(q),
    wrist: V(0, 0, 1).applyQuaternion(q),
    thumbAxis: V(medial, 0, 0).applyQuaternion(q),
    lateralAxis: V(-medial, 0, 0).applyQuaternion(q),
  };
}

function worldOffset(mesh, origin) {
  return mesh.getWorldPosition(new Vector3()).sub(origin);
}

// World-space bounding box of a mesh's transformed vertices.
function worldMinY(mesh, axis = 'y') {
  const pos = mesh.geometry.attributes.position;
  const v = new Vector3();
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    min = Math.min(min, v[axis]);
    max = Math.max(max, v[axis]);
  }
  return { min, max };
}

// The anatomical frame that lies flat palm-down on the floor (fingers forward
// along world -Z, palm facing the floor, thumb toward the player's midline),
// expressed as controller grip-space quaternions for the turned hand rig.
function flatPalmGrip() {
  return {
    left: gripQuatForHandFrame('left', new Quaternion()),
    right: gripQuatForHandFrame('right', new Quaternion()),
  };
}

// Puts the player crouched low with both hands resting at the physical 5 cm
// collision height above the floor, palms flat down and fingers pointing
// forward, i.e. the pose the hands are in while pushing off the floor.
function pushOffFloorPose() {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  const flat = flatPalmGrip();
  p.setTracking(V(0, 1.3, 0), new Quaternion(),
    V(-0.22, 0.05, -0.32), flat.left, V(0.22, 0.05, -0.32), flat.right);
  p.teleport(V(0, 1.3, 4), 0);
  m.update(p);
  m.root.updateMatrixWorld(true);
  return { p, m };
}

function assertGlued(p, m, eps = 1e-6) {
  m.root.updateMatrixWorld(true);
  for (const side of SIDES) {
    const a = m.arms[side];
    const isLeft = side === 'left';
    const hand = isLeft ? p.lastLeftHandPosition : p.lastRightHandPosition;
    assert.ok(a.hand.position.distanceTo(hand) < eps, `${side} hand matches the physical hand`);
    const expectQuat = p.rotation.clone().multiply(isLeft ? p.leftLocalQuat : p.rightLocalQuat);
    assert.ok(a.hand.quaternion.angleTo(expectQuat) < 1e-6, `${side} hand follows the controller rotation`);
    // the hand rig keeps its own fixed anatomical-to-grip mapping (turned
    // inward by HAND_TURN) inside the hand group, so the hand group itself
    // still follows the controller 1:1
    const wrist = WRIST_LOCAL[side].clone().applyQuaternion(expectQuat).add(hand);
    assert.ok(a.wrist.distanceTo(wrist) < eps, `${side} wrist point`);
    assert.ok(Math.abs(a.length - a.wrist.distanceTo(a.shoulder)) < eps, `${side} arm length`);
    // the single tube runs shoulder -> elbow -> wrist
    assert.ok(a.elbow.distanceTo(a.shoulder) > 0.1, `${side} elbow is away from the shoulder`);
    assert.ok(Math.abs(a.elbow.distanceTo(a.shoulder) - a.upperLength) < eps, `${side} upper arm reaches the elbow`);
    assert.ok(Math.abs(a.elbow.distanceTo(a.wrist) - a.forearmLength) < eps, `${side} forearm reaches the wrist`);
    assert.ok(Math.abs(a.upperLength + a.forearmLength - (a.elbow.distanceTo(a.shoulder) + a.elbow.distanceTo(a.wrist))) < eps, `${side} segment lengths`);
    // geometry stays valid and smooth at this pose
    const pos = a.geometry.attributes.position.array;
    const nrm = a.geometry.attributes.normal.array;
    for (let i = 0; i < pos.length; i++) {
      assert.ok(Number.isFinite(pos[i]), `${side} arm position is finite`);
      assert.ok(Number.isFinite(nrm[i]), `${side} arm normal is finite`);
    }
    for (let i = 0; i < nrm.length; i += 3) {
      const len = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]);
      assert.ok(Math.abs(len - 1) < 1e-3, `${side} arm normal is unit length (${len})`);
    }
    const ringCount = a.ringRadii.length - 2;
    for (let i = 1; i < ringCount; i++) {
      const step = Math.hypot(
        a.ringCenters[i * 3] - a.ringCenters[(i - 1) * 3],
        a.ringCenters[i * 3 + 1] - a.ringCenters[(i - 1) * 3 + 1],
        a.ringCenters[i * 3 + 2] - a.ringCenters[(i - 1) * 3 + 2],
      );
      assert.ok(step < 0.05, `${side} arm rings are evenly swept (${step.toFixed(3)} m)`);
      assert.ok(Math.abs(a.ringRadii[i] - a.ringRadii[i - 1]) < 0.03, `${side} arm radius changes smoothly`);
    }
    const poleShoulder = V(a.ringCenters[ringCount * 3], a.ringCenters[ringCount * 3 + 1], a.ringCenters[ringCount * 3 + 2]);
    const poleWrist = V(a.ringCenters[(ringCount + 1) * 3], a.ringCenters[(ringCount + 1) * 3 + 1], a.ringCenters[(ringCount + 1) * 3 + 2]);
    const last = V(a.ringCenters[(ringCount - 1) * 3], a.ringCenters[(ringCount - 1) * 3 + 1], a.ringCenters[(ringCount - 1) * 3 + 2]);
    // the rounded shoulder cap wraps the shoulder joint and the tube ends at the wrist
    assert.ok(poleShoulder.distanceTo(a.shoulder) < 0.1, `${side} tube shoulder cap is centred on the shoulder`);
    assert.ok(a.ringRadii[0] > 0 && a.ringRadii[ringCount - 1] > 0, `${side} cap and tip are rounded hoops`);
    assert.ok(a.ringRadii[ringCount] === 0 && a.ringRadii[ringCount + 1] === 0, `${side} end poles close the tube`);
    assert.ok(last.distanceTo(a.wrist) > 0.01 && last.distanceTo(a.wrist) < 0.06, `${side} rounded tip continues just past the wrist`);
    let nearestWrist = Infinity;
    for (let i = 0; i < ringCount; i++) {
      nearestWrist = Math.min(nearestWrist, Math.hypot(
        a.ringCenters[i * 3] - a.wrist.x,
        a.ringCenters[i * 3 + 1] - a.wrist.y,
        a.ringCenters[i * 3 + 2] - a.wrist.z,
      ));
    }
    assert.ok(nearestWrist < 1e-4, `${side} tube passes through the wrist`);
    assert.ok(poleWrist.distanceTo(a.wrist) > 0.03 && poleWrist.distanceTo(a.wrist) < 0.06, `${side} rounded wrist tip continues past the wrist into the palm`);
    // the rounded tube tip sits inside the palm heel, so the hand is fused to
    // the forearm with no gap at the wrist. (For extreme wrist bends the far
    // end of the buried tip may leave the palm's bounding box, but the tube
    // always enters the palm through the wrist ring inside the heel.)
    const palm = a.rig.getObjectByName(`palm-${side}`);
    const box = palm.geometry.boundingBox;
    const insidePalm = (worldPoint) => {
      const local = palm.worldToLocal(worldPoint.clone());
      return local.x > box.min.x && local.x < box.max.x
        && local.y > box.min.y && local.y < box.max.y
        && local.z > box.min.z && local.z < box.max.z;
    };
    assert.ok(insidePalm(a.wrist), `${side} tube enters the palm through the wrist ring inside the heel`);
    const firstTip = V(
      a.ringCenters[(ringCount - 4) * 3], a.ringCenters[(ringCount - 4) * 3 + 1], a.ringCenters[(ringCount - 4) * 3 + 2],
    );
    assert.ok(insidePalm(firstTip), `${side} the rounded forearm tip starts inside the palm heel`);
  }
}

test('shoulders sit beside the headset and follow head yaw only (no pitch/roll)', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  p.setTracking(V(0.1, 1.55, -0.1), Q(-0.5, 0.7, 0.3),
    V(-0.45, 1.1, -0.55), Q(1.1, -0.6, 0.4), V(0.5, 1.4, 0.25), Q(-0.9, 1.2, -0.2));
  p.teleport(V(10, 2, -7), 1.1);
  m.update(p);
  const head = p.headPosition();
  const yaw = new Euler().setFromQuaternion(p.headRotation(new Quaternion()), 'YXZ').y;
  for (const side of SIDES) {
    const expect = SHOULDERS[side].clone().applyAxisAngle(V(0, 1, 0), yaw).add(head);
    assert.ok(m.arms[side].shoulder.distanceTo(expect) < 1e-9, `${side} shoulder position`);
  }
  assert.ok(Math.abs(m.arms.left.shoulder.y - m.arms.right.shoulder.y) < 1e-9, 'roll does not tilt the shoulders');
  assert.ok(Math.abs(head.y - m.arms.left.shoulder.y + SHOULDERS.left.y) < 1e-9, 'shoulders stay at camera level');
  assertGlued(p, m);
});

test('each arm is one seamless tube with a shoulder cap, a bent elbow and a wrist', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  // two arm tubes plus their two hand groups, no separate ball joints
  assert.equal(m.root.children.length, 4, 'one mesh and one hand group per side');
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.2, 2.6, -0.1), Q(1.2, 0.3, 0), V(0.7, 0.9, 0.6), Q(-0.6, -0.4, 0.5));
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  assertGlued(p, m);
  for (const side of SIDES) {
    const a = m.arms[side];
    const names = a.rig.children.map((c) => c.name);
    assert.ok(names.includes(`palm-${side}`), `${side} hand has a palm`);
    assert.equal(names.filter((n) => n.startsWith(`finger-pivot-${side}-`)).length, 2, `${side} hand has two fingers`);
    assert.ok(names.includes(`thumb-pivot-${side}`), `${side} hand has one thumb`);
    assert.ok(!names.some((n) => n.startsWith('cuff-') || n.startsWith('fist-')), `${side} hand has no separate cuff or fist blob`);
    // the elbow is a real joint off the straight shoulder->wrist line
    const line = a.wrist.clone().sub(a.shoulder).normalize();
    const toElbow = a.elbow.clone().sub(a.shoulder);
    const offLine = toElbow.clone().addScaledVector(line, -toElbow.dot(line)).length();
    assert.ok(offLine > 0.02, `${side} elbow is bent off the straight arm line (${offLine.toFixed(3)} m)`);
    // the elbow bends out to its own side, not across the body
    assert.ok(side === 'left' ? a.elbow.x < a.shoulder.x : a.elbow.x > a.shoulder.x, `${side} elbow points outward`);
    assert.ok(a.forearmLength > 0.1 && a.upperLength >= ARM_SEGMENTS.upper - 1e-9, `${side} both segments have length`);
  }
  // short reach folds the elbow strongly, far reach still leaves a visible bend
  p.setTracking(null, null, V(-0.25, 1.55, -0.2), null, V(0.25, 1.55, -0.2), null);
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  const foldedLeft = m.arms.left.elbow.distanceTo(m.arms.left.shoulder);
  assert.ok(foldedLeft >= ARM_SEGMENTS.upper - 1e-9, 'upper arm keeps its length when folded');
  assert.ok(m.arms.left.forearmLength < ARM_SEGMENTS.forearm, 'forearm folds up when the hand is near the shoulder');
  assertGlued(p, m);
});

test('arms stretch to the physics hands at any length and follow snap turns', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  // one hand high above the head, the other thrown far behind the body
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.2, 2.6, -0.1), Q(1.2, 0.3, 0), V(0.7, 0.9, 0.6), Q(-0.6, -0.4, 0.5));
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  assertGlued(p, m);
  assert.ok(m.arms.left.length > 1.0 && m.arms.right.length > 0.9, 'arms reach out');
  assert.ok(m.arms.left.upperLength > ARM_SEGMENTS.upper, 'upper arm stretches beyond rest reach');
  const before = { player: p.position.clone(), wrists: [m.arms.left.wrist.clone(), m.arms.right.wrist.clone()] };
  p.turn(45);
  m.update(p);
  assertGlued(p, m);
  assert.ok(p.position.distanceTo(before.player) < 1e-9, 'snap turn pivots around the head');
  assert.ok(m.arms.left.wrist.distanceTo(before.wrists[0]) > 0.1, 'arms turned with the player');
});

test('shoving the floor: visual hands rest on the floor where the physics hands stop', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  p.setTracking(V(0, 1.6, 0), new Quaternion(), V(-0.3, 0.8, -0.3), Q(0.5, -0.25, 0), V(0.3, 0.8, -0.3), Q(0.5, 0.25, 0));
  p.teleport(V(0, 1.6, 4), 0);
  for (let i = 0; i < 120; i++) {
    const y = Math.max(0.3, 0.8 - i * 0.02);
    p.setTracking(null, null, V(-0.3, y, -0.3), null, V(0.3, y, -0.3), null);
    p.frame(1 / 60);
    m.update(p);
  }
  assert.ok(p.wasLeftHandTouching && p.wasRightHandTouching, 'both hands touch the floor');
  assert.ok(Math.abs(p.lastLeftHandPosition.y - 0.05) < 1e-3, 'physics hand stays one radius above the floor');
  assert.ok(Math.abs(m.arms.left.hand.position.y - 0.05) < 1e-3, 'visible hand rests on the floor');
  assert.ok(p.headPosition().y > 0.9, 'the body was pushed up by the arms');
  assertGlued(p, m);
});

test('hands are turned inward by HAND_TURN in the rig (palm-down, grip and forward-controller poses)', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  const cos = Math.cos(HAND_TURN);
  const sin = Math.sin(HAND_TURN);
  assert.ok(HAND_TURN > 0.45 && HAND_TURN < 0.6, `HAND_TURN is a deliberate ~30 degree inward turn (${(HAND_TURN * 180 / Math.PI).toFixed(1)} deg)`);

  // 1) Unrotated grip frame (the orientation the game starts with before any
  // controller tracking arrives): +X right, +Y up toward the wrist, -Z toward
  // the thumb. The palms face each other, the backs outward, and the inward
  // turn swings both sets of knuckles from straight down toward the thumb side
  // (-Z_grip = forward in this frame): fingers point down-forward, thumbs
  // forward-up.
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.24, 1.2, -0.3), new Quaternion(), V(0.24, 1.2, -0.3), new Quaternion());
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  for (const side of SIDES) {
    const f = handAxes(m, side);
    const inward = side === 'right' ? V(-1, 0, 0) : V(1, 0, 0);
    assert.ok(f.palm.dot(inward) > 0.999, `${side} palm faces inward`);
    assert.ok(f.back.dot(inward) < -0.999, `${side} back of the hand faces outward`);
    assert.ok(f.knuckles.dot(V(0, -cos, -sin)) > 0.999, `${side} knuckles point down and toward the thumb side by HAND_TURN`);
    assert.ok(f.wrist.dot(V(0, cos, sin)) > 0.999, `${side} wrist points up and back`);
    assert.ok(f.thumbAxis.dot(V(0, sin, -cos)) > 0.999, `${side} thumb sits on the forward-up thumb side`);
    assert.ok(WRIST_LOCAL[side].clone().dot(f.wrist) > 0.02, `${side} wrist point lies on the wrist side`);
    // the sculpted hand parts sit where the turned rig says
    const handPos = m.arms[side].handPos;
    assert.ok(worldOffset(f.rig.getObjectByName(`thumb-pivot-${side}`), handPos).dot(f.thumbAxis) > 0.03, `${side} thumb grows from the thumb side`);
    assert.ok(worldOffset(f.rig.getObjectByName(`thumb-${side}`), handPos).dot(f.thumbAxis) > 0.02, `${side} thumb reaches the thumb side`);
    for (let i = 0; i < 2; i++) {
      assert.ok(worldOffset(f.rig.getObjectByName(`finger-${side}-${i}`), handPos).dot(f.knuckles) > 0.05, `${side} finger ${i} reaches along the fingers`);
    }
    assert.ok(worldOffset(f.rig.getObjectByName(`palm-${side}`), handPos).length() < 0.01, `${side} palm is centred on the physical hand`);
  }

  // 2) Palm flat down on the floor (Gilla reference pose): the turned rig puts
  // the palm flat facing the floor, the fingers pointing straight forward and
  // the thumb toward the midline. The same controller orientation with the
  // unturned baseline mapping would toe each hand OUTWARD by HAND_TURN, so the
  // turn is exactly an inward yaw of HAND_TURN (the left hand swings to the
  // right, the right hand to the left).
  const flat = flatPalmGrip();
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.24, 0.3, -0.3), flat.left, V(0.24, 0.3, -0.3), flat.right);
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  for (const side of SIDES) {
    const f = handAxes(m, side);
    const inward = side === 'left' ? V(1, 0, 0) : V(-1, 0, 0);
    assert.ok(f.palm.dot(V(0, -1, 0)) > 0.999, `${side} palm lies flat facing the floor`);
    assert.ok(f.knuckles.dot(V(0, 0, -1)) > 0.999, `${side} fingers point straight ahead`);
    assert.ok(f.thumbAxis.dot(inward) > 0.999, `${side} thumb points toward the midline`);
    // unturned baseline in the same controller orientation
    const handQ = side === 'left' ? flat.left : flat.right;
    const unturned = handQ.clone().multiply(baseRigQuat(side));
    const unKnuckles = V(0, 0, -1).applyQuaternion(unturned);
    const medial = side === 'left' ? 1 : -1;
    assert.ok(Math.abs(unKnuckles.x * medial + sin) < 1e-9, `${side} unturned fingers would toe outward by HAND_TURN`);
    assert.ok(Math.abs(unKnuckles.y) < 1e-9 && Math.abs(unKnuckles.z + cos) < 1e-9, `${side} unturned fingers stay flat on the floor`);
    const yaw = unKnuckles.angleTo(f.knuckles);
    assert.ok(Math.abs(yaw - HAND_TURN) < 1e-9, `${side} fingers are yawed inward by exactly HAND_TURN (${(yaw * 180 / Math.PI).toFixed(1)} deg)`);
  }

  // 3) Controllers pointing straight ahead as held on a Quest: the turn lifts
  // the fingers from forward-down to nearly level forward while the palms
  // still face each other and the thumbs stay up and in.
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.24, 1.15, -0.35), QUEST_FORWARD_GRIP.left, V(0.24, 1.15, -0.35), QUEST_FORWARD_GRIP.right);
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  assertGlued(p, m);
  for (const side of SIDES) {
    const f = handAxes(m, side);
    const inward = side === 'right' ? V(-1, 0, 0) : V(1, 0, 0);
    assert.ok(f.palm.dot(inward) > 0.9, `${side} palm faces inward (${f.palm.dot(inward).toFixed(2)})`);
    assert.ok(f.back.dot(inward) < -0.9, `${side} back of the hand faces outward`);
    assert.ok(f.knuckles.dot(V(0, 0, -1)) > 0.9, `${side} knuckles point forward (${f.knuckles.dot(V(0, 0, -1)).toFixed(2)})`);
    assert.ok(f.knuckles.y > -0.35, `${side} fingers are lifted nearly level (y=${f.knuckles.y.toFixed(2)})`);
    assert.ok(f.thumbAxis.dot(V(0, 1, 0)) > 0.9, `${side} thumb is on the upper side`);
    assert.ok(f.wrist.dot(V(0, 0, 1)) > 0.9, `${side} wrist points back toward the arm`);
    const handPos = m.arms[side].handPos;
    const thumbBase = worldOffset(f.rig.getObjectByName(`thumb-pivot-${side}`), handPos);
    assert.ok(thumbBase.dot(f.thumbAxis) > 0.03 && thumbBase.y > 0, `${side} thumb sits on the inner/upper side of the palm`);
  }
});

test('each hand is a fur-covered gorilla mitten: flat palm, two fingers in a V, one big thumb', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  // palm-down anatomical pose (rig frame = world), so rig-local axes read
  // directly: fingers forward = -Z, medial/thumb side = +X for the left hand
  // and -X for the right, palm side = -Y.
  const flat = flatPalmGrip();
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.24, 0.3, -0.3), flat.left, V(0.24, 0.3, -0.3), flat.right);
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  m.root.updateMatrixWorld(true);
  for (const side of SIDES) {
    const a = m.arms[side];
    const rig = a.rig;
    const f = handAxes(m, side);
    const medial = f.medial;
    assert.ok(f.palm.dot(V(0, -1, 0)) > 0.999 && f.knuckles.dot(V(0, 0, -1)) > 0.999, `${side} rig is aligned with the anatomical axes`);

    // ---- anatomy: palm + exactly two front fingers + one thumb ----
    const palm = rig.getObjectByName(`palm-${side}`);
    assert.ok(palm && palm.isMesh, `${side} palm mesh exists`);
    assert.equal(rig.children.filter((c) => c.name.startsWith(`finger-pivot-${side}-`)).length, 2, `${side} exactly two front fingers`);
    assert.equal(rig.children.filter((c) => c.name === `thumb-pivot-${side}`).length, 1, `${side} exactly one thumb`);
    assert.equal(rig.children.length, 4, `${side} hand is palm + two finger pivots + thumb pivot`);
    assert.ok(!rig.getObjectByName(`cuff-${side}`), `${side} no separate fur cuff at the wrist`);
    for (let i = 0; i < 2; i++) {
      const pivot = rig.getObjectByName(`finger-pivot-${side}-${i}`);
      const finger = rig.getObjectByName(`finger-${side}-${i}`);
      assert.ok(pivot && pivot.isGroup && finger && finger.isMesh, `${side} finger ${i} is a pivot + mesh`);
      assert.ok(pivot.children.includes(finger), `${side} finger ${i} mesh hangs from its pivot`);
    }
    const thumbPivot = rig.getObjectByName(`thumb-pivot-${side}`);
    const thumb = rig.getObjectByName(`thumb-${side}`);
    assert.ok(thumbPivot && thumbPivot.isGroup && thumb && thumb.isMesh, `${side} thumb is a pivot + mesh`);
    assert.ok(thumbPivot.children.includes(thumb), `${side} thumb mesh hangs from its pivot`);

    // ---- the hand is not a dark glove: same fur material as the forearm ----
    assert.equal(m.arms[side].mesh.material, m.furMat, `${side} arm uses the fur material`);
    assert.equal(palm.material, m.furMat, `${side} palm shares the arm fur material`);
    for (let i = 0; i < 2; i++) {
      assert.equal(rig.getObjectByName(`finger-${side}-${i}`).material, m.furMat, `${side} finger ${i} shares the arm fur material`);
    }
    assert.equal(thumb.material, m.furMat, `${side} thumb shares the arm fur material`);
    assert.equal(m.furMat.color.getHex(), FUR_COLOR, `${side} fur colour is the single arm/hand colour`);
    for (const mesh of [palm, thumb, rig.getObjectByName(`finger-${side}-0`), rig.getObjectByName(`finger-${side}-1`)]) {
      assert.ok(mesh.geometry.attributes.uv && mesh.geometry.attributes.uv.count > 0, `${side} ${mesh.name} carries the fur texture coordinates`);
    }

    // ---- palm profile: hidden heel, flush wrist collar, soft fold waist, wide flat palm ----
    const geo = palm.geometry;
    geo.computeBoundingBox();
    const size = geo.boundingBox.getSize(new Vector3());
    assert.ok(size.x > 0.11 && size.z > 0.125, `${side} palm is hand-sized (${size.x.toFixed(3)} x ${size.z.toFixed(3)} m)`);
    const pos = geo.attributes.position.array;
    const ringSize = 32;
    const ringCount = (geo.attributes.position.count - 2) / ringSize;
    const rings = [];
    for (let i = 0; i < ringCount; i++) {
      let halfW = 0;
      let halfH = 0;
      let z = 0;
      for (let j = 0; j < ringSize; j++) {
        const o = (i * ringSize + j) * 3;
        halfW = Math.max(halfW, Math.abs(pos[o]));
        halfH = Math.max(halfH, Math.abs(pos[o + 1]));
        z = pos[o + 2];
      }
      rings.push({ halfW, halfH, z });
    }
    const wristRing = rings.reduce((best, r) => (Math.abs(r.z - WRIST_ANAT.z) < Math.abs(best.z - WRIST_ANAT.z) ? r : best));
    // heel starts hidden behind the wrist plane and is narrower than the arm tube
    assert.ok(rings[0].halfW < 0.5 * wristRing.halfW && rings[0].z > WRIST_ANAT.z, `${side} palm heel starts narrow behind the wrist`);
    // collar is flush with the forearm tube at the wrist joint
    const collar = rings.filter((r) => Math.abs(r.z - WRIST_ANAT.z) < 0.02).reduce((mx, r) => Math.max(mx, r.halfW), 0);
    // forearm radius at the wrist ring of the arm tube
    let forearmWristRadius = 0;
    let nearest = Infinity;
    for (let i = 0; i < a.ringRadii.length - 2; i++) {
      const d = Math.hypot(
        a.ringCenters[i * 3] - a.wrist.x, a.ringCenters[i * 3 + 1] - a.wrist.y, a.ringCenters[i * 3 + 2] - a.wrist.z,
      );
      if (d < nearest) { nearest = d; forearmWristRadius = a.ringRadii[i]; }
    }
    assert.ok(Math.abs(collar - forearmWristRadius) < 0.002, `${side} palm collar (${collar.toFixed(4)}) is flush with the forearm at the wrist (${forearmWristRadius.toFixed(4)})`);
    // soft skin-like fold: a shallow waist just ahead of the wrist roll ...
    const ahead = rings.filter((r) => r.z < WRIST_ANAT.z - 0.008 && r.z > -0.01);
    const waist = ahead.reduce((mn, r) => (r.halfW < mn.halfW ? r : mn));
    assert.ok(waist.z < WRIST_ANAT.z && waist.z > WRIST_ANAT.z - 0.035, `${side} fold waist sits just ahead of the wrist`);
    assert.ok(waist.halfW < 0.96 * collar && waist.halfW > 0.82 * collar, `${side} fold waist is a soft crease (${waist.halfW.toFixed(4)} vs collar ${collar.toFixed(4)})`);
    assert.ok(waist.halfH < 0.93 * collar, `${side} fold also dips through the palm thickness`);
    // ... then the palm widens beyond the wrist into a broad gorilla palm
    const widest = rings.reduce((mx, r) => (r.halfW > mx.halfW ? r : mx));
    assert.ok(widest.z < waist.z, `${side} palm is widest in front of the fold`);
    assert.ok(widest.halfW > 1.25 * collar, `${side} palm flares wider than the wrist (${widest.halfW.toFixed(4)} vs ${collar.toFixed(4)})`);
    assert.ok(widest.halfW > 1.2 * forearmWristRadius, `${side} palm is wider than the forearm`);
    // flat through the front half, thick and round at the heel/wrist
    const frontRings = rings.filter((r) => r.z < 0);
    const frontThick = Math.max(...frontRings.map((r) => 2 * r.halfH));
    const heelThick = Math.max(...rings.map((r) => 2 * r.halfH));
    assert.ok(frontThick < 0.55 * size.x, `${side} palm is flat (${frontThick.toFixed(3)} m thick vs ${size.x.toFixed(3)} m wide)`);
    assert.ok(heelThick > 1.4 * frontThick, `${side} wrist roll is much thicker than the flat palm (${heelThick.toFixed(3)} vs ${frontThick.toFixed(3)})`);

    // ---- two thick fingers in a V and one bigger thumb ----
    const fingerDirs = [];
    const fingerThickness = [];
    for (let i = 0; i < 2; i++) {
      const pivot = rig.getObjectByName(`finger-pivot-${side}-${i}`);
      const finger = rig.getObjectByName(`finger-${side}-${i}`);
      const axis = finger.position.clone().normalize().applyQuaternion(pivot.quaternion).normalize();
      fingerDirs.push(axis);
      const splay = Math.atan2(axis.x * medial, -axis.z);
      assert.ok(Math.abs(splay) > 0.2 && Math.abs(splay) < 0.38, `${side} finger ${i} is splayed ${(splay * 180 / Math.PI).toFixed(0)} deg from the palm axis`);
      assert.ok(axis.y < -0.15 && axis.y > -0.35, `${side} finger ${i} curls slightly toward the palm side (y=${axis.y.toFixed(2)})`);
      // reaches well beyond the front edge of the palm
      const length = finger.position.length() * 2;
      const tip = axis.clone().multiplyScalar(length).add(pivot.position);
      assert.ok(-tip.z > 0.13, `${side} finger ${i} reaches forward (${(-tip.z).toFixed(3)} m from the palm centre)`);
      finger.geometry.computeBoundingBox();
      const fb = finger.geometry.boundingBox;
      const thick = fb.max.x - fb.min.x;
      fingerThickness.push(thick);
      assert.ok(thick > 0.042 && thick < 0.052, `${side} finger ${i} is thick (${thick.toFixed(3)} m)`);
      assert.ok(thick > 0.33 * size.x && thick < 0.43 * size.x, `${side} finger ${i} thickness matches the Gilla ratio to the palm (${(thick / size.x).toFixed(2)})`);
    }
    // opposite splay -> a narrow V of comparable fingers
    for (let i = 0; i < 2; i++) {
      const pivot = rig.getObjectByName(`finger-pivot-${side}-${i}`);
      const splay = Math.atan2(fingerDirs[i].x * medial, -fingerDirs[i].z);
      // the finger on the lateral half of the palm toes outward, the finger on
      // the thumb half toes toward the thumb, giving the splayed V of the hand
      const sideOfPalm = pivot.position.x * medial; // < 0 lateral, > 0 thumb side
      assert.ok(splay * sideOfPalm > 0, `${side} finger ${i} splays ${sideOfPalm < 0 ? 'outward on the lateral side' : 'inward toward the thumb side'}`);
    }
    const s0 = Math.atan2(fingerDirs[0].x * medial, -fingerDirs[0].z);
    const s1 = Math.atan2(fingerDirs[1].x * medial, -fingerDirs[1].z);
    assert.ok(s0 * s1 < 0, `${side} the two fingers splay to opposite sides`);
    assert.ok(Math.abs(s0 + s1) < 0.02, `${side} the two fingers are splayed symmetrically`);
    const vAngle = fingerDirs[0].angleTo(fingerDirs[1]);
    assert.ok(vAngle > 0.45 && vAngle < 0.7, `${side} the fingers form a narrow V (${(vAngle * 180 / Math.PI).toFixed(0)} deg)`);
    // thumb: on the medial side, wide splay from the fingers, clearly the fattest digit
    const thumbAxis = thumb.position.clone().normalize().applyQuaternion(thumbPivot.quaternion).normalize();
    const thumbSplay = Math.atan2(thumbAxis.x * medial, -thumbAxis.z);
    assert.ok(thumbPivot.position.x * medial > 0.035, `${side} thumb starts on the medial side`);
    assert.ok(thumbSplay > 0.85 && thumbSplay < 1.2, `${side} thumb is swept widely toward the thumb side (${(thumbSplay * 180 / Math.PI).toFixed(0)} deg)`);
    const medialFingerSplay = Math.max(s0, s1);
    assert.ok(medialFingerSplay > 0.2, `${side} the finger on the thumb side toes toward the thumb`);
    const thumbToMedialFinger = thumbSplay - medialFingerSplay;
    assert.ok(thumbToMedialFinger > 0.6 && thumbToMedialFinger < 0.95, `${side} thumb opens ${(thumbToMedialFinger * 180 / Math.PI).toFixed(0)} deg from the medial finger`);
    assert.ok(thumbSplay - medialFingerSplay > 0.6, `${side} thumb opens much wider from the palm axis than the fingers`);
    assert.ok(thumbAxis.y < -0.1 && thumbAxis.y > -0.3, `${side} thumb curls slightly toward the palm side`);
    thumb.geometry.computeBoundingBox();
    const tb = thumb.geometry.boundingBox;
    const thumbThick = tb.max.x - tb.min.x;
    for (const ft of fingerThickness) {
      assert.ok(thumbThick > 1.12 * ft && thumbThick < 1.45 * ft, `${side} thumb is a large digit, thicker than a finger (${thumbThick.toFixed(3)} vs ${ft.toFixed(3)} m)`);
    }
    assert.ok(thumbThick > 0.4 * size.x && thumbThick < 0.52 * size.x, `${side} thumb thickness matches the Gilla ratio to the palm (${(thumbThick / size.x).toFixed(2)})`);
    assert.ok(thumb.position.length() * 2 > 0.1, `${side} thumb is a full-length digit`);
  }
});

test('pushing off the floor: the fingertips are the contact surface, not the palm, wrist or forearm', () => {
  const { p, m } = pushOffFloorPose();
  assert.ok(Math.abs(p.lastLeftHandPosition.y - 0.05) < 1e-6 && Math.abs(p.lastRightHandPosition.y - 0.05) < 1e-6, 'physical hands rest at the 5 cm collision radius');
  assertGlued(p, m);
  for (const side of SIDES) {
    const a = m.arms[side];
    const rig = a.rig;
    const f = handAxes(m, side);
    assert.ok(f.palm.dot(V(0, -1, 0)) > 0.999, `${side} palm lies flat facing the floor`);
    const palm = rig.getObjectByName(`palm-${side}`);
    const fingers = [0, 1].map((i) => rig.getObjectByName(`finger-${side}-${i}`));
    const thumb = rig.getObjectByName(`thumb-${side}`);
    const arm = a.mesh;
    const palmY = worldMinY(palm);
    const fingerY = fingers.map((mesh) => worldMinY(mesh));
    const thumbY = worldMinY(thumb);
    const armY = worldMinY(arm);
    // in the natural floor push the whole rounded forearm tip stays buried in
    // the palm heel, so there is no gap and no tube poking out of the hand
    const ringCount = a.ringRadii.length - 2;
    const palmLocal = (i) => palm.worldToLocal(V(
      a.ringCenters[i * 3], a.ringCenters[i * 3 + 1], a.ringCenters[i * 3 + 2],
    ));
    const box = palm.geometry.boundingBox;
    for (const i of [ringCount - 1, ringCount + 1]) {
      const l = palmLocal(i);
      assert.ok(
        l.x > box.min.x && l.x < box.max.x && l.y > box.min.y && l.y < box.max.y && l.z > box.min.z && l.z < box.max.z,
        `${side} forearm tip ring ${i} stays buried inside the palm heel`,
      );
    }
    // fingertips touch the floor: 0..2 mm above y = 0 at handPos.y = 0.05
    for (let i = 0; i < 2; i++) {
      assert.ok(fingerY[i].min > -5e-4 && fingerY[i].min < 0.002, `${side} finger ${i} tip touches the floor (y=${fingerY[i].min.toFixed(4)} m)`);
    }
    // everything else stays clearly above the fingertips
    assert.ok(palmY.min > fingerY[0].min + 0.002, `${side} palm stays above the fingertips (palm ${palmY.min.toFixed(4)} vs finger ${fingerY[0].min.toFixed(4)})`);
    assert.ok(palmY.min > fingerY[1].min + 0.002, `${side} palm stays above both fingertips`);
    assert.ok(thumbY.min > fingerY[0].min && thumbY.min > 0, `${side} thumb stays above the floor behind the fingertips (${thumbY.min.toFixed(4)} m)`);
    assert.ok(armY.min > fingerY[0].min + 0.002, `${side} forearm tube never reaches the floor (${armY.min.toFixed(4)} m)`);
    // the fingertips are the lowest points of the whole arm + hand
    const lowestNonFinger = Math.min(palmY.min, thumbY.min, armY.min);
    assert.ok(Math.min(...fingerY.map((v) => v.min)) < lowestNonFinger - 0.002, `${side} fingers are the lowest part of the arm`);
    // and the fingertips are on the floor side (palm side) of the hand
    assert.ok(f.knuckles.dot(V(0, 0, -1)) > 0.999, `${side} fingers point forward`);
  }
});
