import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Euler, Matrix4, DoubleSide } from 'three';
import { GorillaPlayer } from '../src/player.js';
import {
  GorillaModel, SHOULDERS, WRIST_LOCAL, WRIST_ANAT, ARM_SEGMENTS, SIDES, HAND_TURN,
  FUR_COLOR, HAND_COLOR, gripQuatForHandFrame,
} from '../src/model.js';
import { HAND_WRIST, PALM_FRONT, HAND_PIECES, superellipsePoint } from '../src/handData.js';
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

// World-space min/max of a mesh's transformed vertices along one axis.
function worldExtents(mesh, axis = 'y') {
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

// Canonical hand-frame vertices (rig-local, x mirrored per side) of a rig
// child, including its pivot offset for digits.
function canonicalVerts(rig, side, name) {
  const mesh = rig.getObjectByName(name);
  assert.ok(mesh, `${side} mesh ${name} exists`);
  const parent = mesh.parent;
  const off = parent === rig ? V(0, 0, 0) : parent.position;
  const pos = mesh.geometry.attributes.position;
  const out = [];
  for (let i = 0; i < pos.count; i++) {
    out.push(V().fromBufferAttribute(pos, i).add(off));
  }
  return out;
}

function assertMirrored(leftVerts, rightVerts, label) {
  assert.equal(leftVerts.length, rightVerts.length, `${label}: same vertex count`);
  for (const l of leftVerts) {
    let best = Infinity;
    for (const r of rightVerts) {
      best = Math.min(best, Math.hypot(l.x + r.x, l.y - r.y, l.z - r.z));
      if (best < 1e-5) break;
    }
    assert.ok(best < 1e-5, `${label}: mirrored vertex present (${best})`);
  }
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
    const ringCount = a.ringRadii.length - 1;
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
    const last = V(a.ringCenters[(ringCount - 1) * 3], a.ringCenters[(ringCount - 1) * 3 + 1], a.ringCenters[(ringCount - 1) * 3 + 2]);
    // the rounded shoulder cap wraps the shoulder joint and the tube ends open at the palm base
    assert.ok(poleShoulder.distanceTo(a.shoulder) < 0.1, `${side} tube shoulder cap is centred on the shoulder`);
    assert.ok(a.ringRadii[0] > 0 && a.ringRadii[ringCount - 1] > 0, `${side} cap and wrist rings are open hoops`);
    assert.ok(a.ringRadii[ringCount] === 0, `${side} shoulder pole closes the cap end`);
    assert.ok(last.distanceTo(a.wrist) < 1e-4, `${side} forearm tube ends exactly at the wrist ring`);
    assert.ok(Math.abs(a.ringRadii[ringCount - 1] - HAND_WRIST.halfWidth) < 1e-4, `${side} forearm wrist ring matches the palm base radius`);
    let nearestWrist = Infinity;
    for (let i = 0; i < ringCount; i++) {
      nearestWrist = Math.min(nearestWrist, Math.hypot(
        a.ringCenters[i * 3] - a.wrist.x,
        a.ringCenters[i * 3 + 1] - a.wrist.y,
        a.ringCenters[i * 3 + 2] - a.wrist.z,
      ));
    }
    assert.ok(nearestWrist < 1e-4, `${side} tube passes through the wrist`);

    // there is NO separate wrist mesh: each side is only an arm and its hand
    assert.equal(a.wristMesh, undefined, `${side} arm has no separate wrist mesh`);
    assert.equal(m.root.getObjectByName(`wrist-${side}`), undefined, `${side} scene graph has no wrist node`);
    assert.deepEqual(m.root.children.filter((c) => c.name.endsWith(`-${side}`)).map((c) => c.name), [
      `arm-${side}`, `hand-${side}`,
    ], `${side} root holds only the arm tube and the hand`);

    // direct join: the palm's base ring is the forearm's last ring, vertex for
    // vertex, normal for normal and UV for UV, with no bridging piece
    const palm = a.rig.getObjectByName(`palm-${side}`);
    assert.ok(palm && palm.isMesh, `${side} palm mesh exists`);
    const cols = palm.geometry.userData.seamColumns;
    assert.ok(Array.isArray(cols) && cols.length === HAND_WRIST.segments, `${side} palm exposes its base-ring seam columns`);
    const armPos = a.geometry.attributes.position;
    const armNrm = a.geometry.attributes.normal;
    const armUv = a.geometry.attributes.uv;
    const armStride = (armPos.count - 1) / ringCount;
    assert.equal(armStride, HAND_WRIST.segments + 1, `${side} forearm and palm base share radial resolution`);
    const lastBase = (ringCount - 1) * armStride;
    const rigQ = a.rig.getWorldQuaternion(new Quaternion());
    const rigQInv = rigQ.clone().invert();
    const rigPos = a.rig.getWorldPosition(new Vector3());
    const ppos = palm.geometry.attributes.position;
    const pnrm = palm.geometry.attributes.normal;
    const puv = palm.geometry.attributes.uv;
    for (let j = 0; j <= HAND_WRIST.segments; j++) {
      const ringWorld = V().fromBufferAttribute(armPos, lastBase + j);
      const ringLocal = ringWorld.clone().sub(rigPos).applyQuaternion(rigQInv);
      const armLocalN = V().fromBufferAttribute(armNrm, lastBase + j).applyQuaternion(rigQInv);
      for (const pi of cols[j % HAND_WRIST.segments]) {
        const palmLocal = V().fromBufferAttribute(ppos, pi);
        assert.ok(ringLocal.distanceTo(palmLocal) < 1e-4, `${side} palm base coincides with the forearm's last ring (${j})`);
        const palmN = V().fromBufferAttribute(pnrm, pi);
        assert.ok(armLocalN.distanceTo(palmN) < 1e-3, `${side} forearm and palm share welded seam normals (${j})`);
        const du = Math.abs(armUv.getX(lastBase + j) - puv.getX(pi));
        assert.ok(Math.min(du, 1 - du) < 1e-4, `${side} fur U continues from forearm into palm (${j})`);
        assert.ok(Math.abs(armUv.getY(lastBase + j) - puv.getY(pi)) < 1e-4, `${side} fur V continues from forearm into palm (${j})`);
      }
    }
    // the base ring is the round forearm hoop on the wrist plane in the hand frame
    for (let j = 0; j < HAND_WRIST.segments; j++) {
      const p = V().fromBufferAttribute(ppos, cols[j][0]);
      assert.ok(Math.abs(Math.hypot(p.x, p.y - HAND_WRIST.centerY) - HAND_WRIST.halfWidth) < 1e-4,
        `${side} palm base ring is circular at the forearm radius (${j})`);
      assert.ok(Math.abs(p.z - WRIST_ANAT.z) < 1e-4, `${side} palm base ring lies on the wrist plane (${j})`);
    }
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

test('each arm is one seamless tube with a shoulder cap, a bent elbow and a wrist flowing straight into the palm', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  // two arm tubes and two hand groups, no ball joints and no wrist meshes
  assert.equal(m.root.children.length, 4, 'one arm tube and one hand group per side');
  assert.deepEqual(m.root.children.map((c) => c.name), [
    'arm-left', 'hand-left', 'arm-right', 'hand-right',
  ], 'root holds arm and hand per side');
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.2, 2.6, -0.1), Q(1.2, 0.3, 0), V(0.7, 0.9, 0.6), Q(-0.6, -0.4, 0.5));
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  assertGlued(p, m);
  for (const side of SIDES) {
    const a = m.arms[side];
    const names = a.rig.children.map((c) => c.name);
    assert.deepEqual(names, [
      `palm-${side}`, `finger-pivot-${side}-0`, `finger-pivot-${side}-1`, `thumb-pivot-${side}`,
    ], `${side} hand is palm + two finger pivots + thumb pivot`);
    assert.ok(!m.root.getObjectByName(`wrist-${side}`), `${side} hand starts at the forearm, no wrist mesh`);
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
  assert.ok(m.arms.left.length > 1.0 && m.arms.right.length > 0.8, `arms reach out (${m.arms.left.length.toFixed(2)} m / ${m.arms.right.length.toFixed(2)} m)`);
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
    // the hand parts sit where the turned rig says
    const handPos = m.arms[side].handPos;
    assert.ok(worldOffset(f.rig.getObjectByName(`thumb-pivot-${side}`), handPos).dot(f.thumbAxis) > 0.025, `${side} thumb root sits on the thumb side`);
    assert.ok(worldOffset(f.rig.getObjectByName(`thumb-${side}`), handPos).dot(f.thumbAxis) > 0.02, `${side} thumb mesh sits on the thumb side`);
    for (let i = 0; i < 2; i++) {
      assert.ok(worldOffset(f.rig.getObjectByName(`finger-pivot-${side}-${i}`), handPos).dot(f.knuckles) > 0.02, `${side} finger ${i} root sits at the knuckle line`);
      assert.ok(worldOffset(f.rig.getObjectByName(`finger-${side}-${i}`), handPos).dot(f.knuckles) > 0.02, `${side} finger ${i} hangs forward from the palm`);
    }
    assert.ok(worldOffset(f.rig.getObjectByName(`palm-${side}`), handPos).length() < 0.01, `${side} palm is centred on the physical hand`);
  }

  // 2) Palm flat down on the floor (reference pose): the turned rig puts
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
    assert.ok(thumbBase.dot(f.thumbAxis) > 0.025 && thumbBase.y > 0, `${side} thumb sits on the inner/upper side of the palm`);
  }
});

test('each hand is an explicit low-poly fur hand: flat trapezoid palm, two converging triangular fingers, one lateral triangular thumb', () => {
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

    // ---- anatomy: palm + exactly two front fingers + one thumb, no wrist ----
    const palm = rig.getObjectByName(`palm-${side}`);
    assert.ok(palm && palm.isMesh, `${side} palm mesh exists`);
    assert.equal(rig.getObjectByName(`wrist-${side}`), undefined, `${side} no wrist mesh exists`);
    assert.equal(rig.children.filter((c) => c.name.startsWith(`finger-pivot-${side}-`)).length, 2, `${side} exactly two front fingers`);
    assert.equal(rig.children.filter((c) => c.name === `thumb-pivot-${side}`).length, 1, `${side} exactly one thumb`);
    assert.deepEqual(rig.children.map((c) => c.name), [
      `palm-${side}`, `finger-pivot-${side}-0`, `finger-pivot-${side}-1`, `thumb-pivot-${side}`,
    ], `${side} hand is palm + two finger pivots + thumb pivot`);
    assert.ok(!rig.getObjectByName(`cuff-${side}`), `${side} no separate cuff at the wrist`);
    for (let i = 0; i < 2; i++) {
      const pivot = rig.getObjectByName(`finger-pivot-${side}-${i}`);
      const finger = rig.getObjectByName(`finger-${side}-${i}`);
      assert.ok(pivot && pivot.isGroup && finger && finger.isMesh, `${side} finger ${i} is a pivot + mesh`);
      assert.ok(pivot.children.includes(finger), `${side} finger ${i} mesh hangs from its pivot`);
      assert.ok(Math.abs(pivot.rotation.x) < 1e-12 && Math.abs(pivot.rotation.y) < 1e-12 && Math.abs(pivot.rotation.z) < 1e-12,
        `${side} finger ${i} pivot is unbent at rest (finger bending is a later stage)`);
      assert.ok(Math.abs(pivot.position.z - HAND_PIECES.pinkie.pivot[2]) < 1e-9, `${side} finger ${i} pivots at the knuckle line`);
      if (i === 0) assert.ok(pivot.position.x * medial < -0.012, `${side} finger 0 is the lateral finger`);
      else assert.ok(pivot.position.x * medial > 0.012, `${side} finger 1 is the medial (thumb-side) finger`);
    }
    const thumbPivot = rig.getObjectByName(`thumb-pivot-${side}`);
    const thumb = rig.getObjectByName(`thumb-${side}`);
    assert.ok(thumbPivot && thumbPivot.isGroup && thumb && thumb.isMesh, `${side} thumb is a pivot + mesh`);
    assert.ok(thumbPivot.children.includes(thumb), `${side} thumb mesh hangs from its pivot`);
    assert.ok(Math.abs(thumbPivot.rotation.x) < 1e-12 && Math.abs(thumbPivot.rotation.y) < 1e-12 && Math.abs(thumbPivot.rotation.z) < 1e-12, `${side} thumb pivot is unbent at rest`);
    assert.ok(thumbPivot.position.x * medial > 0.025, `${side} thumb starts on the medial side`);
    assert.ok(thumbPivot.position.z > -0.01 && thumbPivot.position.z < 0.02, `${side} thumb root sits beside the palm`);

    // ---- materials: one fur material and UV scale for arm and hand ----
    assert.equal(a.mesh.material, m.furMat, `${side} arm uses the fur material`);
    assert.equal(m.furMat.color.getHex(), FUR_COLOR, `${side} arm keeps the fur colour`);
    assert.equal(m.furMat.side, DoubleSide, `${side} fur material is double-sided so the palm surface never culls`);
    assert.equal(m.handMat, m.furMat, `${side} there is no separate hand material`);
    assert.equal(HAND_COLOR, FUR_COLOR, 'the hand colour alias equals the arm fur colour');
    const handMeshes = [palm, thumb, rig.getObjectByName(`finger-${side}-0`), rig.getObjectByName(`finger-${side}-1`)];
    for (const mesh of handMeshes) {
      assert.equal(mesh.material, m.furMat, `${side} ${mesh.name} uses the same fur material as the arm`);
      const geo = mesh.geometry;
      assert.equal(geo.index, null, `${side} ${mesh.name} is explicit unindexed triangles (BufferGeometry)`);
      const pos = geo.attributes.position;
      const nrm = geo.attributes.normal;
      const uv = geo.attributes.uv;
      assert.ok(pos && nrm && uv && pos.count % 3 === 0 && uv.count === pos.count, `${side} ${mesh.name} carries explicit position, normal and uv attributes`);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `${side} ${mesh.name} positions are finite`);
        const len = Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
        assert.ok(Math.abs(len - 1) < 1e-3, `${side} ${mesh.name} normals are unit length (${len})`);
        assert.ok(Number.isFinite(uv.getX(i)) && Number.isFinite(uv.getY(i)), `${side} ${mesh.name} UVs are finite`);
        assert.ok(uv.getX(i) > -1e-3 && uv.getX(i) < 1.001, `${side} ${mesh.name} fur U wraps around the limb axis`);
        assert.ok(uv.getY(i) > 0.5 && uv.getY(i) < 4, `${side} ${mesh.name} fur V follows the arm strand phase (${uv.getY(i)})`);
      }
      let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        uMin = Math.min(uMin, uv.getX(i)); uMax = Math.max(uMax, uv.getX(i));
        vMin = Math.min(vMin, uv.getY(i)); vMax = Math.max(vMax, uv.getY(i));
      }
      assert.ok(uMax - uMin > 0.04 && vMax - vMin > 0.01, `${side} ${mesh.name} UVs cover the fur texture`);
    }

    // ---- palm: explicit flat trapezoid that starts as the forearm ring ----
    const seam = HAND_PIECES.palm;
    const SEG = HAND_WRIST.segments;
    assert.equal(seam.positions.length / 3, SEG * 2 + 1, 'palm data is two explicit rings plus a front centre');
    assert.equal(seam.index.length / 3, SEG * 2 + SEG, 'palm data is side trapezoids + a flat front cap');
    for (let k = 0; k < SEG; k++) {
      const x = seam.positions[k * 3], y = seam.positions[k * 3 + 1], z = seam.positions[k * 3 + 2];
      assert.ok(Math.abs(Math.hypot(x, y - HAND_WRIST.centerY) - HAND_WRIST.halfWidth) < 1e-6, `palm base ring vertex ${k} is the forearm hoop`);
      assert.ok(Math.abs(z - HAND_WRIST.z) < 1e-6, `palm base ring vertex ${k} lies on the wrist plane`);
    }
    for (let k = 0; k < SEG; k++) {
      const th = (k / SEG) * Math.PI * 2;
      const [dx, dy] = superellipsePoint(PALM_FRONT.halfWidth, PALM_FRONT.halfHeight, PALM_FRONT.exponent, th);
      const o = (SEG + k) * 3;
      assert.ok(Math.abs(seam.positions[o] - dx) < 1e-6 && Math.abs(seam.positions[o + 1] - (PALM_FRONT.centerY + dy)) < 1e-6,
        `palm front ring vertex ${k} lies on the knuckle superellipse`);
      assert.ok(Math.abs(seam.positions[o + 2] - PALM_FRONT.z) < 1e-6, `palm front ring vertex ${k} lies on the knuckle plane`);
    }
    assert.ok(PALM_FRONT.halfWidth > HAND_WRIST.halfWidth + 0.008, 'palm trapezoid widens toward the knuckles');
    assert.ok(PALM_FRONT.halfHeight < HAND_WRIST.halfHeight * 0.5, 'palm trapezoid flattens toward the knuckles');
    assert.ok(PALM_FRONT.z < HAND_WRIST.z - 0.1, 'palm continues forward from the forearm');
    const geo = palm.geometry;
    geo.computeBoundingBox();
    const size = geo.boundingBox.getSize(new Vector3());
    assert.ok(size.x > 0.085 && size.x < 0.10, `${side} palm is hand-sized and wide at the knuckles (${size.x.toFixed(3)} m)`);
    assert.ok(size.y > 0.060 && size.y < 0.075, `${side} palm base matches the forearm thickness (${size.y.toFixed(3)} m)`);
    assert.ok(size.z > 0.12 && size.z < 0.14, `${side} palm spans from forearm end to knuckles (${size.z.toFixed(3)} m)`);
    assert.equal(palm.geometry.attributes.position.count / 3, 108, 'palm is just 108 flat triangles');

    // ---- two explicit triangular fingers converging to closed tips ----
    for (let i = 0; i < 2; i++) {
      const piece = i === 0 ? HAND_PIECES.pinkie : HAND_PIECES.index;
      assert.equal(piece.positions.length / 3, 5, `finger ${i} is a 4-corner root + one tip (explicit vertices)`);
      assert.equal(piece.index.length / 3, 6, `finger ${i} is a 6-triangle triangular wedge`);
      const abs = [];
      for (let v = 0; v < piece.positions.length; v += 3) {
        abs.push([piece.positions[v] + piece.pivot[0], piece.positions[v + 1] + piece.pivot[1], piece.positions[v + 2] + piece.pivot[2]]);
      }
      const apex = abs[4];
      const root = abs.slice(0, 4);
      assert.ok(Math.abs(apex[1] + 0.0498) < 1e-6, `finger ${i} tip drops to y = -0.0498`);
      assert.ok(apex[2] < -0.12, `finger ${i} reaches forward past the palm`);
      for (const c of root) {
        assert.ok(Math.abs(c[2] - PALM_FRONT.z) < 1e-6, `finger ${i} root sits flush on the palm knuckle edge`);
        assert.ok(c[1] > -0.013 && c[1] < 0.011, `finger ${i} root matches the palm front thickness`);
      }
      const rootWidth = Math.max(...root.map((c) => c[0])) - Math.min(...root.map((c) => c[0]));
      assert.ok(rootWidth > 0.04, `finger ${i} spans half the knuckle width (${rootWidth.toFixed(3)} m)`);
      const innerEdge = Math.min(...root.map((c) => Math.abs(c[0])));
      assert.ok(innerEdge < 0.001, `finger ${i} root meets the other finger on the centreline (${innerEdge})`);
      assert.ok(Math.abs(apex[0]) < 0.001, `finger ${i} converges onto the centreline (${apex[0]})`);
      const finger = rig.getObjectByName(`finger-${side}-${i}`);
      assert.equal(finger.geometry.attributes.position.count, 18, `finger ${i} is 6 explicit flat triangles (18 vertices)`);
      // flat shaded: all three corner normals of each triangle are identical
      const nrm = finger.geometry.attributes.normal;
      for (let t = 0; t < nrm.count; t += 3) {
        const a0 = V().fromBufferAttribute(nrm, t);
        const a1 = V().fromBufferAttribute(nrm, t + 1);
        const a2 = V().fromBufferAttribute(nrm, t + 2);
        assert.ok(a0.distanceTo(a1) < 1e-9 && a0.distanceTo(a2) < 1e-9, `${side} finger ${i} faces are flat-shaded`);
      }
    }
    // closed fingers: the two tips nearly touch in front
    const tip0 = HAND_PIECES.pinkie.positions;
    const tip1 = HAND_PIECES.index.positions;
    const apex0 = V(tip0[12] + HAND_PIECES.pinkie.pivot[0], tip0[13] + HAND_PIECES.pinkie.pivot[1], tip0[14] + HAND_PIECES.pinkie.pivot[2]);
    const apex1 = V(tip1[12] + HAND_PIECES.index.pivot[0], tip1[13] + HAND_PIECES.index.pivot[1], tip1[14] + HAND_PIECES.index.pivot[2]);
    assert.ok(Math.abs(apex1.x - apex0.x) < 0.002 && Math.abs(apex1.z - apex0.z) < 0.006 && Math.abs(apex1.y - apex0.y) < 0.001,
      'closed fingers: the two tips converge on the centreline and nearly touch');

    // ---- one lateral triangular thumb wedge on the medial side ----
    const tp = HAND_PIECES.thumb;
    assert.equal(tp.positions.length / 3, 5, 'thumb is a 4-corner root + one tip (explicit vertices)');
    assert.equal(tp.index.length / 3, 6, 'thumb is a 6-triangle triangular wedge');
    const tabs = [];
    for (let v = 0; v < tp.positions.length; v += 3) {
      tabs.push([tp.positions[v] + tp.pivot[0], tp.positions[v + 1] + tp.pivot[1], tp.positions[v + 2] + tp.pivot[2]]);
    }
    const tApex = tabs[4];
    assert.ok(tApex[0] > PALM_FRONT.halfWidth + 0.03, `thumb sticks out sideways from the palm (${tApex[0].toFixed(3)} m)`);
    assert.ok(tabs.slice(0, 4).every((c) => c[0] < PALM_FRONT.halfWidth - 0.005), 'thumb root is buried in the palm side');
    assert.ok(Math.abs(tApex[1]) < 0.012 && tabs.slice(0, 4).every((c) => Math.abs(c[1]) < 0.012), 'thumb is a flat lateral wedge');
    const tb = thumb.geometry.boundingBox;
    const tsize = tb.getSize(Vector3.prototype.isVector3 ? new Vector3() : new Vector3());
    assert.ok(tsize.x > 0.045 && tsize.x < 0.055, `${side} thumb is a hand-sized lateral triangle (${tsize.x.toFixed(3)} m)`);
    assert.ok(tsize.y < 0.025, `${side} thumb is thin like a triangular fin (${tsize.y.toFixed(3)} m)`);
    assert.ok(tsize.z > 0.03 && tsize.z < 0.05, `${side} thumb root runs along the side of the palm`);
    assert.equal(thumb.geometry.attributes.position.count, 18, 'thumb is 6 explicit flat triangles (18 vertices)');
    const tnrm = thumb.geometry.attributes.normal;
    for (let t = 0; t < tnrm.count; t += 3) {
      const n0 = V().fromBufferAttribute(tnrm, t);
      const n1 = V().fromBufferAttribute(tnrm, t + 1);
      assert.ok(n0.distanceTo(n1) < 1e-9, `${side} thumb faces are flat-shaded`);
    }
  }
  // left and right hands are exact mirror copies
  const lr = m.arms.left.rig;
  const rr = m.arms.right.rig;
  for (const name of ['palm', 'thumb']) {
    assertMirrored(
      canonicalVerts(lr, 'left', `${name}-left`),
      canonicalVerts(rr, 'right', `${name}-right`),
      `${name} left/right mirror`,
    );
  }
  for (let i = 0; i < 2; i++) {
    assertMirrored(
      canonicalVerts(lr, 'left', `finger-left-${i}`),
      canonicalVerts(rr, 'right', `finger-right-${i}`),
      `finger ${i} left/right mirror`,
    );
  }
});

test('pushing off the floor: the fingertips are the contact surface, not the palm, thumb or forearm', () => {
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
    const palmY = worldExtents(palm);
    const fingerY = fingers.map((mesh) => worldExtents(mesh));
    const thumbY = worldExtents(thumb);
    const armY = worldExtents(a.mesh);
    // fingertips touch the floor: 0..2 mm above y = 0 at handPos.y = 0.05
    for (let i = 0; i < 2; i++) {
      assert.ok(fingerY[i].min > -5e-4 && fingerY[i].min < 0.002, `${side} finger ${i} tip touches the floor (y=${fingerY[i].min.toFixed(4)} m)`);
    }
    // everything else stays clearly above the fingertips
    assert.ok(palmY.min > Math.max(fingerY[0].min, fingerY[1].min) + 0.002, `${side} palm stays above the fingertips (palm ${palmY.min.toFixed(4)} vs finger ${fingerY[0].min.toFixed(4)})`);
    assert.ok(thumbY.min > Math.max(fingerY[0].min, fingerY[1].min) + 0.002 && thumbY.min > 0, `${side} thumb stays above the floor behind the fingertips (${thumbY.min.toFixed(4)} m)`);
    assert.ok(armY.min > Math.max(fingerY[0].min, fingerY[1].min) + 0.002, `${side} forearm tube never reaches the floor (${armY.min.toFixed(4)} m)`);
    // the fingertips are the lowest points of the whole arm + hand
    const lowestNonFinger = Math.min(palmY.min, thumbY.min, armY.min);
    assert.ok(Math.min(...fingerY.map((v) => v.min)) < lowestNonFinger - 0.002, `${side} fingers are the lowest part of the arm`);
    // and the fingertips are on the floor side (palm side) of the hand
    assert.ok(f.knuckles.dot(V(0, 0, -1)) > 0.999, `${side} fingers point forward`);
  }
});

test('the forearm joins the palm base directly and both shade as one surface while the arm bends and twists with the palm', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  const flat = flatPalmGrip();
  const leftPos = V(-0.24, 1.0, -0.36);
  const rightPos = V(0.24, 1.0, -0.36);
  p.setTracking(V(0, 1.6, 0), new Quaternion(), leftPos, flat.left, rightPos, flat.right);
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  m.root.updateMatrixWorld(true);
  assertGlued(p, m);
  const before = {};
  for (const side of SIDES) {
    // the palm geometry is a fixed rigid piece stored in its own hand frame
    before[side] = new Float32Array(m.arms[side].rig.getObjectByName(`palm-${side}`).geometry.attributes.position.array);
  }
  // pitch the hands up/down, roll them, yaw them and combine the three while
  // keeping the hand positions (and therefore the hand frames) fixed
  const poses = [
    ['pitch down', new Quaternion().setFromAxisAngle(V(1, 0, 0), -0.7)],
    ['pitch up', new Quaternion().setFromAxisAngle(V(1, 0, 0), 0.8)],
    ['roll', new Quaternion().setFromAxisAngle(V(0, 0, 1), 1.0)],
    ['yaw', new Quaternion().setFromAxisAngle(V(0, 1, 0), 0.9)],
    ['combined', new Quaternion().setFromAxisAngle(V(0, 0, 1), 0.7)
      .multiply(new Quaternion().setFromAxisAngle(V(1, 0, 0), -0.6))
      .multiply(new Quaternion().setFromAxisAngle(V(0, 1, 0), 0.5))],
    ['bent wrist', new Quaternion().setFromAxisAngle(V(1, 0, 0), -1.2)],
  ];
  for (const [name, rot] of poses) {
    p.setTracking(V(0, 1.6, 0), new Quaternion(), leftPos, rot.clone().multiply(flat.left), rightPos, rot.clone().multiply(flat.right));
    m.update(p);
    m.root.updateMatrixWorld(true);
    assertGlued(p, m);
    for (const side of SIDES) {
      const a = m.arms[side];
      const sign = side === 'left' ? 1 : -1;
      const palm = a.rig.getObjectByName(`palm-${side}`);
      // the hand starts at the forearm and never deforms as a bridging piece
      const ppos = palm.geometry.attributes.position.array;
      let maxMove = 0;
      for (let i = 0; i < ppos.length; i++) maxMove = Math.max(maxMove, Math.abs(ppos[i] - before[side][i]));
      assert.ok(maxMove < 1e-9, `${side} palm geometry stays rigid in the hand frame (${name}: moved ${maxMove})`);
      // the forearm's last ring turns with the hand: every vertex stays on
      // the hand's wrist circle (radius HAND_WRIST.halfWidth in the wrist
      // plane) and rolls/yaws with the palm relative to the fixed elbow
      const ringCount = a.ringRadii.length - 1;
      const armPos = a.geometry.attributes.position;
      const armStride = (armPos.count - 1) / ringCount;
      const lastBase = (ringCount - 1) * armStride;
      const rigQ = a.rig.getWorldQuaternion(new Quaternion());
      const rigQInv = rigQ.clone().invert();
      const rigPos = a.rig.getWorldPosition(new Vector3());
      for (const j of [0, 9, 18, 27]) {
        const vj = V().fromBufferAttribute(armPos, lastBase + j).sub(rigPos).applyQuaternion(rigQInv);
        const aj = (j / HAND_WRIST.segments) * Math.PI * 2;
        const R = HAND_WRIST.halfWidth;
        const expected = V(sign * R * Math.cos(aj), HAND_WRIST.centerY - sign * R * Math.sin(aj), HAND_WRIST.z);
        assert.ok(vj.distanceTo(expected) < 1e-4, `${side} forearm wrist ring lies on the palm base circle (${name}, ${j})`);
      }
      // the forearm's last ring is no longer circular only if it matches the
      // palm: verify the distance from the wrist point stays constant
      const ring0 = V().fromBufferAttribute(armPos, lastBase).sub(a.wrist);
      const palmX = V(sign, 0, 0).applyQuaternion(rigQ);
      assert.ok(ring0.distanceTo(palmX.multiplyScalar(HAND_WRIST.halfWidth)) < 1e-4, `${side} forearm wrist ring rolls with the palm (${name})`);
      // palm twist is spread up the forearm as a gradual twist between rings
      // (parallel transport) instead of a sudden flip at a single ring
      const fu = a._frameU;
      let maxStep = 0;
      for (let i = 1; i < ringCount; i++) {
        const prev = V(fu[(i - 1) * 3], fu[(i - 1) * 3 + 1], fu[(i - 1) * 3 + 2]);
        const cur = V(fu[i * 3], fu[i * 3 + 1], fu[i * 3 + 2]);
        maxStep = Math.max(maxStep, prev.angleTo(cur));
      }
      assert.ok(maxStep < 0.35, `${side} forearm frame turns gradually between rings (${name}: max ${maxStep.toFixed(3)} rad)`);
      // the forearm itself bends smoothly between rings: no hairpin hook or
      // crease bunched into the last few rings even at extreme wrist angles
      const tangents = a._tangents;
      let maxTurn = 0;
      for (let i = 1; i < ringCount; i++) {
        const prev = V(tangents[(i - 1) * 3], tangents[(i - 1) * 3 + 1], tangents[(i - 1) * 3 + 2]);
        const cur = V(tangents[i * 3], tangents[i * 3 + 1], tangents[i * 3 + 2]);
        maxTurn = Math.max(maxTurn, prev.angleTo(cur));
      }
      assert.ok(maxTurn < 0.5, `${side} forearm bends smoothly between rings (${name}: max ${maxTurn.toFixed(3)} rad)`);
    }
  }
});
