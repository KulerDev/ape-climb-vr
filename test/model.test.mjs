import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Euler, Matrix4, DoubleSide } from 'three';
import { GorillaPlayer } from '../src/player.js';
import {
  GorillaModel, SHOULDERS, WRIST_LOCAL, WRIST_ANAT, ARM_SEGMENTS, SIDES, HAND_TURN,
  FUR_COLOR, HAND_COLOR, gripQuatForHandFrame,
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
    // the rounded shoulder cap wraps the shoulder joint and the tube is open at the wrist
    assert.ok(poleShoulder.distanceTo(a.shoulder) < 0.1, `${side} tube shoulder cap is centred on the shoulder`);
    assert.ok(a.ringRadii[0] > 0 && a.ringRadii[ringCount - 1] > 0, `${side} cap and wrist rings are open hoops`);
    assert.ok(a.ringRadii[ringCount] === 0, `${side} shoulder pole closes the cap end`);
    assert.ok(last.distanceTo(a.wrist) < 1e-4, `${side} forearm tube ends exactly at the wrist ring`);
    let nearestWrist = Infinity;
    for (let i = 0; i < ringCount; i++) {
      nearestWrist = Math.min(nearestWrist, Math.hypot(
        a.ringCenters[i * 3] - a.wrist.x,
        a.ringCenters[i * 3 + 1] - a.wrist.y,
        a.ringCenters[i * 3 + 2] - a.wrist.z,
      ));
    }
    assert.ok(nearestWrist < 1e-4, `${side} tube passes through the wrist`);

    // dynamic wrist bridge: closed skin between the forearm's last ring and
    // the palm opening, drawn with the same fur material as the arm
    const wristMesh = a.wristMesh;
    assert.ok(wristMesh && wristMesh.isMesh, `${side} wrist bridge mesh exists`);
    assert.equal(wristMesh.name, `wrist-${side}`, `${side} wrist bridge is named`);
    assert.equal(wristMesh.material, m.furMat, `${side} wrist bridge shares the arm fur material`);
    const wpos = wristMesh.geometry.attributes.position;
    const wnrm = wristMesh.geometry.attributes.normal;
    const wuv = wristMesh.geometry.attributes.uv;
    assert.ok(wpos && wnrm && wuv && wuv.count === wpos.count, `${side} wrist bridge has position, normal and uv attributes`);
    for (let i = 0; i < wpos.count; i++) {
      assert.ok(Number.isFinite(wpos.getX(i)) && Number.isFinite(wpos.getY(i)) && Number.isFinite(wpos.getZ(i)), `${side} wrist bridge positions are finite`);
      const len = Math.hypot(wnrm.getX(i), wnrm.getY(i), wnrm.getZ(i));
      assert.ok(Math.abs(len - 1) < 1e-3, `${side} wrist bridge normals are unit length (${len})`);
      assert.ok(Number.isFinite(wuv.getX(i)) && Number.isFinite(wuv.getY(i)), `${side} wrist bridge uvs are finite`);
    }
    // first bridge ring coincides with the forearm tube's last ring
    const armPos = a.geometry.attributes.position;
    const armUv = a.geometry.attributes.uv;
    const armStride = (armPos.count - 1) / ringCount;
    const lastBase = (ringCount - 1) * armStride;
    const bridgeCols = wpos.count / 6;
    for (let j = 0; j < armStride - 1; j++) {
      const p = V().fromBufferAttribute(armPos, lastBase + j);
      let best = -1;
      let bestD = Infinity;
      for (let k = 0; k < bridgeCols; k++) {
        const d = V(wpos.getX(k), wpos.getY(k), wpos.getZ(k)).distanceTo(p);
        if (d < bestD) { bestD = d; best = k; }
      }
      assert.ok(bestD < 1e-5, `${side} wrist bridge ring 0 joins the forearm ring (${bestD})`);
      assert.ok(Math.abs(wuv.getX(best) - armUv.getX(lastBase + j)) < 1e-4, `${side} wrist bridge U matches the forearm at the join`);
      assert.ok(Math.abs(wuv.getY(best) - armUv.getY(lastBase + j)) < 1e-4, `${side} wrist bridge V matches the forearm at the join`);
    }
    // last bridge ring coincides with the palm's wrist cut contour (positions and UVs)
    const palm = a.rig.getObjectByName(`palm-${side}`);
    const ppos = palm.geometry.attributes.position;
    const puv = palm.geometry.attributes.uv;
    const lastRingBase = 5 * bridgeCols;
    let cutVerts = 0;
    for (let i = 0; i < ppos.count; i++) {
      if (ppos.getZ(i) <= 0.0849) continue;
      cutVerts++;
      const pw = V().fromBufferAttribute(ppos, i).applyMatrix4(palm.matrixWorld);
      let best = -1;
      let bestD = Infinity;
      for (let k = 0; k < bridgeCols; k++) {
        const idx = lastRingBase + k;
        const d = V(wpos.getX(idx), wpos.getY(idx), wpos.getZ(idx)).distanceTo(pw);
        if (d < bestD) { bestD = d; best = k; }
      }
      assert.ok(bestD < 2e-4, `${side} wrist bridge last ring meets the palm opening (${bestD})`);
      const idx = lastRingBase + best;
      const du = Math.abs(wuv.getX(idx) - puv.getX(i));
      assert.ok(Math.min(du, 1 - du) < 2e-3, `${side} wrist bridge U continues the palm fur UVs`);
      assert.ok(Math.abs(wuv.getY(idx) - puv.getY(i)) < 1e-4, `${side} wrist bridge V continues the palm fur UVs`);
    }
    assert.ok(cutVerts >= 82, `${side} wrist bridge closes the whole palm cut contour (${cutVerts} vertices)`);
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
  // two arm tubes, two dynamic wrist bridges and two hand groups, no ball joints
  assert.equal(m.root.children.length, 6, 'one arm tube, one wrist bridge and one hand group per side');
  assert.deepEqual(m.root.children.map((c) => c.name), [
    'arm-left', 'wrist-left', 'hand-left', 'arm-right', 'wrist-right', 'hand-right',
  ], 'root holds arm, wrist and hand per side');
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
    // the sculpted hand parts sit where the turned rig says
    const handPos = m.arms[side].handPos;
    assert.ok(worldOffset(f.rig.getObjectByName(`thumb-pivot-${side}`), handPos).dot(f.thumbAxis) > 0.03, `${side} thumb grows from the thumb side`);
    assert.ok(worldOffset(f.rig.getObjectByName(`thumb-${side}`), handPos).dot(f.thumbAxis) > 0.02, `${side} thumb reaches the thumb side`);
    for (let i = 0; i < 2; i++) {
      assert.ok(worldOffset(f.rig.getObjectByName(`finger-${side}-${i}`), handPos).dot(f.knuckles) > 0.04, `${side} finger ${i} reaches along the fingers`);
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
    assert.ok(thumbBase.dot(f.thumbAxis) > 0.03 && thumbBase.y > 0, `${side} thumb sits on the inner/upper side of the palm`);
  }
});

test('each hand is a sculpted fur hand: shared arm material and UVs, two fingers and a big thumb', () => {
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
      assert.ok(Math.abs(pivot.rotation.x) < 1e-12 && Math.abs(pivot.rotation.y) < 1e-12 && Math.abs(pivot.rotation.z) < 1e-12,
        `${side} finger ${i} pivot is unbent at rest (finger bending is a later stage)`);
    }
    const thumbPivot = rig.getObjectByName(`thumb-pivot-${side}`);
    const thumb = rig.getObjectByName(`thumb-${side}`);
    assert.ok(thumbPivot && thumbPivot.isGroup && thumb && thumb.isMesh, `${side} thumb is a pivot + mesh`);
    assert.ok(thumbPivot.children.includes(thumb), `${side} thumb mesh hangs from its pivot`);
    assert.ok(Math.abs(thumbPivot.rotation.x) < 1e-12, `${side} thumb pivot is unbent at rest`);

    // ---- materials: one fur material and UV scale for arm, bridge and hand ----
    assert.equal(a.mesh.material, m.furMat, `${side} arm uses the fur material`);
    assert.equal(a.wristMesh.material, m.furMat, `${side} wrist bridge uses the fur material`);
    assert.equal(m.furMat.color.getHex(), FUR_COLOR, `${side} arm keeps the fur colour`);
    assert.equal(m.furMat.side, DoubleSide, `${side} fur material is double-sided so the palm surface never culls`);
    assert.equal(m.handMat, m.furMat, `${side} there is no separate hand material`);
    assert.equal(HAND_COLOR, FUR_COLOR, 'the hand colour alias equals the arm fur colour');
    const handMeshes = [palm, thumb, rig.getObjectByName(`finger-${side}-0`), rig.getObjectByName(`finger-${side}-1`)];
    for (const mesh of handMeshes) {
      assert.equal(mesh.material, m.furMat, `${side} ${mesh.name} uses the same fur material as the arm`);
      const geo = mesh.geometry;
      assert.ok(geo.attributes.uv && geo.attributes.uv.count === geo.attributes.position.count, `${side} ${mesh.name} carries fur UVs`);
      const pos = geo.attributes.position.array;
      const nrm = geo.attributes.normal.array;
      const uv = geo.attributes.uv.array;
      for (let i = 0; i < pos.length; i += 3) {
        assert.ok(Number.isFinite(pos[i]) && Number.isFinite(pos[i + 1]) && Number.isFinite(pos[i + 2]), `${side} ${mesh.name} positions are finite`);
        const len = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]);
        assert.ok(Math.abs(len - 1) < 1e-3, `${side} ${mesh.name} normals are unit length (${len})`);
      }
      let uMin = Infinity;
      let uMax = -Infinity;
      let vMin = Infinity;
      let vMax = -Infinity;
      for (let i = 0; i < uv.length; i += 2) {
        assert.ok(Number.isFinite(uv[i]) && Number.isFinite(uv[i + 1]), `${side} ${mesh.name} UVs are finite`);
        assert.ok(uv[i] > -1e-3 && uv[i] < 1.001, `${side} ${mesh.name} fur U wraps around the limb axis (${uv[i]})`);
        assert.ok(uv[i + 1] > 1.5 && uv[i + 1] < 4, `${side} ${mesh.name} fur V follows the arm strand phase (${uv[i + 1]})`);
        uMin = Math.min(uMin, uv[i]); uMax = Math.max(uMax, uv[i]);
        vMin = Math.min(vMin, uv[i + 1]); vMax = Math.max(vMax, uv[i + 1]);
      }
      assert.ok(uMax - uMin > 0.05 && vMax - vMin > 0.01, `${side} ${mesh.name} UVs cover the fur texture`);
    }

    // ---- palm: sculpted hand mesh, wider than the wrist and deep ----
    const geo = palm.geometry;
    geo.computeBoundingBox();
    const size = geo.boundingBox.getSize(new Vector3());
    assert.ok(size.x > 0.10 && size.x < 0.115, `${side} palm is hand-sized (${size.x.toFixed(3)} m wide)`);
    assert.ok(size.z > 0.14 && size.z < 0.17, `${side} palm + wrist cuff spans the hand length (${size.z.toFixed(3)} m)`);
    assert.ok(size.y > 0.085 && size.y < 0.11, `${side} sculpted palm has organic thickness (${size.y.toFixed(3)} m)`);
    assert.ok(geo.index.count / 3 > 400, `${side} palm is the smooth sculpted hand mesh (${geo.index.count / 3} triangles)`);
    // palm opening matches the forearm ring; the dynamic wrist bridge spans
    // from the open forearm end to this cut contour
    const wristReach = geo.attributes.position.array;
    let wristEdge = -Infinity;
    let wristRadius = 0;
    for (let i = 0; i < wristReach.length; i += 3) {
      if (wristReach[i + 2] > wristEdge) wristEdge = wristReach[i + 2];
      if (wristReach[i + 2] > 0.08) {
        wristRadius = Math.max(wristRadius, Math.hypot(wristReach[i], wristReach[i + 1] - 0.0025));
      }
    }
    let forearmWristRadius = 0;
    let nearest = Infinity;
    for (let i = 0; i < a.ringRadii.length - 1; i++) {
      const d = Math.hypot(
        a.ringCenters[i * 3] - a.wrist.x, a.ringCenters[i * 3 + 1] - a.wrist.y, a.ringCenters[i * 3 + 2] - a.wrist.z,
      );
      if (d < nearest) { nearest = d; forearmWristRadius = a.ringRadii[i]; }
    }
    assert.ok(wristRadius > 0.048 && wristRadius < 0.058, `${side} palm wrist opening is hand-sized (${wristRadius.toFixed(4)} m)`);
    assert.ok(Math.abs(wristRadius - forearmWristRadius) < 0.007, `${side} palm opening (${wristRadius.toFixed(4)}) matches the forearm tube (${forearmWristRadius.toFixed(4)})`);
    assert.ok(Math.abs(wristEdge - 0.0855) < 0.001, `${side} palm wrist contour is cut at z = 0.0855`);
    assert.ok(WRIST_ANAT.z > wristEdge + 0.01 && WRIST_ANAT.z < wristEdge + 0.025, `${side} forearm tube ends a short span behind the palm opening, joined by the wrist bridge`);

    // ---- two long fingers hinged at the knuckles, one on each side of the palm ----
    for (let i = 0; i < 2; i++) {
      const pivot = rig.getObjectByName(`finger-pivot-${side}-${i}`);
      const finger = rig.getObjectByName(`finger-${side}-${i}`);
      const fb = finger.geometry.boundingBox;
      const fsize = fb.getSize(new Vector3());
      assert.ok(pivot.position.z < -0.035, `${side} finger ${i} pivots at the knuckle line`);
      if (i === 0) {
        assert.ok(pivot.position.x * medial < -0.015, `${side} finger 0 is the lateral finger`);
      } else {
        assert.ok(pivot.position.x * medial > 0.015, `${side} finger 1 is the medial (thumb-side) finger`);
      }
      assert.ok(fb.min.z < -0.10, `${side} finger ${i} reaches well past the palm (${(-fb.min.z).toFixed(3)} m from the knuckle)`);
      assert.ok(fsize.x > 0.045 && fsize.x < 0.062, `${side} finger ${i} has finger thickness (${fsize.x.toFixed(3)} m)`);
      assert.ok(fsize.y > 0.06 && fsize.y < 0.09, `${side} finger ${i} has organic thickness (${fsize.y.toFixed(3)} m)`);
      assert.ok(finger.geometry.index.count / 3 > 280, `${side} finger ${i} is a smooth sculpted digit (${finger.geometry.index.count / 3} triangles)`);
    }

    // ---- one big thumb on the medial side, curving toward the palm ----
    assert.ok(thumbPivot.position.x * medial > 0.035, `${side} thumb starts on the medial side`);
    assert.ok(thumbPivot.position.z > -0.01 && thumbPivot.position.z < 0.03, `${side} thumb base sits beside the heel of the palm`);
    const tb = thumb.geometry.boundingBox;
    const tsize = tb.getSize(new Vector3());
    assert.ok(tsize.x > 0.085, `${side} thumb is a full, wide thumb (${tsize.x.toFixed(3)} m)`);
    assert.ok(tb.min.z < -0.085, `${side} thumb curves forward past the palm edge`);
    assert.ok(thumb.geometry.index.count / 3 > 350, `${side} thumb is a smooth sculpted thumb (${thumb.geometry.index.count / 3} triangles)`);
  }
  // left and right hands are mirror copies of the same sculpted hand
  const lp = m.arms.left.rig.getObjectByName('palm-left').geometry.boundingBox;
  const rp = m.arms.right.rig.getObjectByName('palm-right').geometry.boundingBox;
  assert.ok(Math.abs(lp.min.x + rp.max.x) < 1e-5 && Math.abs(lp.max.x + rp.min.x) < 1e-5, 'right palm is the mirrored left palm');
  assert.ok(Math.abs(lp.min.z - rp.min.z) < 1e-6 && Math.abs(lp.min.y - rp.min.y) < 1e-6, 'both palms share the same wrist and palm depths');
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
    const wristY = worldMinY(a.wristMesh);
    // the whole limb is one continuous skin: forearm, wrist bridge, palm, digits
    const ringCount = a.ringRadii.length - 1;
    const ringBox = palm.geometry.boundingBox;
    const ringLocal = palm.worldToLocal(V(
      a.ringCenters[(ringCount - 1) * 3],
      a.ringCenters[(ringCount - 1) * 3 + 1],
      a.ringCenters[(ringCount - 1) * 3 + 2],
    ));
    assert.ok(ringLocal.z > ringBox.max.z - 1e-4, `${side} forearm ring sits just behind the palm opening`);
    assert.ok(wristY.min > fingerY[0].min + 0.002, `${side} wrist bridge stays above the fingertips (${wristY.min.toFixed(4)} m)`);
    // fingertips touch the floor: 0..2 mm above y = 0 at handPos.y = 0.05
    for (let i = 0; i < 2; i++) {
      assert.ok(fingerY[i].min > -5e-4 && fingerY[i].min < 0.002, `${side} finger ${i} tip touches the floor (y=${fingerY[i].min.toFixed(4)} m)`);
    }
    // everything else stays clearly above the fingertips
    assert.ok(palmY.min > fingerY[0].min + 0.002, `${side} palm stays above the fingertips (palm ${palmY.min.toFixed(4)} vs finger ${fingerY[0].min.toFixed(4)})`);
    assert.ok(palmY.min > fingerY[1].min + 0.002, `${side} palm stays above both fingertips`);
    assert.ok(thumbY.min > fingerY[0].min && thumbY.min > 0, `${side} thumb stays above the floor behind the fingertips (${thumbY.min.toFixed(4)} m)`);
    assert.ok(armY.min > fingerY[0].min + 0.002, `${side} forearm tube never reaches the floor (${armY.min.toFixed(4)} m)`);
    // the fingertips are the lowest points of the whole arm + wrist + hand
    const lowestNonFinger = Math.min(palmY.min, thumbY.min, armY.min, wristY.min);
    assert.ok(Math.min(...fingerY.map((v) => v.min)) < lowestNonFinger - 0.002, `${side} fingers are the lowest part of the arm`);
    // and the fingertips are on the floor side (palm side) of the hand
    assert.ok(f.knuckles.dot(V(0, 0, -1)) > 0.999, `${side} fingers point forward`);
  }
});

test('wrist bridge folds like skin when the hand bends relative to the forearm', () => {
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
  const before = {
    left: new Float32Array(m.arms.left.wristMesh.geometry.attributes.position.array),
    right: new Float32Array(m.arms.right.wristMesh.geometry.attributes.position.array),
  };
  // pitch the hands by ~40 degrees at the wrist while keeping the hand
  // positions (and therefore the forearm) fixed
  const bend = new Quaternion().setFromAxisAngle(V(1, 0, 0), -0.7);
  p.setTracking(V(0, 1.6, 0), new Quaternion(), leftPos, bend.clone().multiply(flat.left), rightPos, bend.clone().multiply(flat.right));
  m.update(p);
  m.root.updateMatrixWorld(true);
  assertGlued(p, m);
  for (const side of SIDES) {
    const geo = m.arms[side].wristMesh.geometry;
    const pos = geo.attributes.position;
    const cols = pos.count / 6;
    let movedOuter = 0;
    let movedMid = 0;
    for (let k = 0; k < cols; k++) {
      const i2 = (2 * cols + k) * 3;
      const i5 = (5 * cols + k) * 3;
      movedMid = Math.max(movedMid, Math.abs(pos.array[i2] - before[side][i2]), Math.abs(pos.array[i2 + 1] - before[side][i2 + 1]), Math.abs(pos.array[i2 + 2] - before[side][i2 + 2]));
      movedOuter = Math.max(movedOuter, Math.hypot(pos.array[i5] - before[side][i5], pos.array[i5 + 1] - before[side][i5 + 1], pos.array[i5 + 2] - before[side][i5 + 2]));
    }
    assert.ok(movedOuter > 0.01, `${side} bridge stretches and folds with the bending hand (${movedOuter.toFixed(4)} m)`);
    assert.ok(movedMid > 0.005, `${side} middle rings of the bridge deform between the forearm and palm`);
    // opposite sides of the wrist span stretch and compress relative to each other
    let minSpan = Infinity;
    let maxSpan = -Infinity;
    for (let k = 0; k < cols; k++) {
      const a = (k * 3);
      const b = ((5 * cols + k) * 3);
      const span = Math.hypot(pos.array[b] - pos.array[a], pos.array[b + 1] - pos.array[a + 1], pos.array[b + 2] - pos.array[a + 2]);
      minSpan = Math.min(minSpan, span);
      maxSpan = Math.max(maxSpan, span);
    }
    assert.ok(maxSpan - minSpan > 0.005, `${side} wrist skin spans compress on the crease side and stretch on the far side (${minSpan.toFixed(4)}..${maxSpan.toFixed(4)} m)`);
  }
});
