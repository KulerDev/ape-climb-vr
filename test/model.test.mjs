import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Euler, Matrix4 } from 'three';
import { GorillaPlayer } from '../src/player.js';
import { GorillaModel, SHOULDERS, WRIST_LOCAL, ARM_SEGMENTS, SIDES } from '../src/model.js';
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

// Anatomical directions of a hand in world space, read from the hand rig:
// palm faces -Y of the anatomical frame, knuckles face -Z, +Z runs toward the
// wrist and the thumb sits on the medial side (+X for the left hand, -X for
// the right hand).
function handFrame(model, side) {
  const rig = model.arms[side].rig;
  const q = rig.getWorldQuaternion(new Quaternion());
  const medial = side === 'left' ? 1 : -1;
  return {
    rig,
    palm: V(0, -1, 0).applyQuaternion(q),
    back: V(0, 1, 0).applyQuaternion(q),
    knuckles: V(0, 0, -1).applyQuaternion(q),
    wrist: V(0, 0, 1).applyQuaternion(q),
    thumb: V(medial, 0, 0).applyQuaternion(q),
  };
}

function worldOffset(mesh, origin) {
  return mesh.getWorldPosition(new Vector3()).sub(origin);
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
    // the rounded tube tip sits inside the palm mesh, so the hand is fused to
    // the forearm with no gap at the wrist
    const palm = a.rig.getObjectByName(`palm-${side}`);
    const local = palm.worldToLocal(poleWrist.clone());
    const box = palm.geometry.boundingBox;
    assert.ok(
      local.x > box.min.x && local.x < box.max.x
      && local.y > box.min.y && local.y < box.max.y
      && local.z > box.min.z && local.z < box.max.z,
      `${side} forearm tip ends inside the palm`,
    );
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
  for (const side of SIDES) {
    const names = m.arms[side].rig.children.map((c) => c.name);
    assert.ok(names.includes(`palm-${side}`), `${side} hand has a palm`);
    assert.equal(names.filter((n) => n.startsWith(`finger-pivot-${side}-`)).length, 3, `${side} hand has three fingers`);
    assert.ok(names.includes(`thumb-pivot-${side}`), `${side} hand has a thumb`);
    assert.ok(!names.some((n) => n.startsWith('cuff-') || n.startsWith('fist-')), `${side} hand has no separate cuff or fist blob`);
  }
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.2, 2.6, -0.1), Q(1.2, 0.3, 0), V(0.7, 0.9, 0.6), Q(-0.6, -0.4, 0.5));
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  assertGlued(p, m);
  for (const side of SIDES) {
    const a = m.arms[side];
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

test('palms face inward and the fingers point forward in the default controller pose', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();

  // 1) Unrotated grip frame (the orientation the game starts with before any
  // controller tracking arrives): +X right, +Y up toward the wrist, -Z toward
  // the thumb. The palms must face each other, the backs of the hands outward.
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.24, 1.2, -0.3), new Quaternion(), V(0.24, 1.2, -0.3), new Quaternion());
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  for (const side of SIDES) {
    const f = handFrame(m, side);
    const inward = side === 'right' ? V(-1, 0, 0) : V(1, 0, 0);
    assert.ok(f.palm.dot(inward) > 0.999, `${side} palm faces inward`);
    assert.ok(f.back.dot(inward) < -0.999, `${side} back of the hand faces outward`);
    assert.ok(f.knuckles.dot(V(0, -1, 0)) > 0.999, `${side} knuckles point along the fingers`);
    assert.ok(f.thumb.dot(V(0, 0, -1)) > 0.999, `${side} thumb sits on the thumb side of the grip`);
    assert.ok(WRIST_LOCAL[side].clone().dot(f.wrist) > 0.02, `${side} wrist point lies on the wrist side`);
    // the sculpted hand parts sit where the anatomical frame says
    const handPos = m.arms[side].handPos;
    assert.ok(worldOffset(f.rig.getObjectByName(`thumb-pivot-${side}`), handPos).dot(f.thumb) > 0.04, `${side} thumb grows from the thumb side`);
    for (let i = 0; i < 3; i++) {
      assert.ok(worldOffset(f.rig.getObjectByName(`finger-${side}-${i}`), handPos).dot(f.knuckles) > 0.04, `${side} finger ${i} reaches forward`);
    }
    assert.ok(worldOffset(f.rig.getObjectByName(`palm-${side}`), handPos).length() < 0.01, `${side} palm is centred on the physical hand`);
  }

  // 2) Controllers pointing straight ahead as held on a Quest: fingertips
  // forward-down, thumbs up and in, the back of the right hand to the right
  // and the back of the left hand to the left, so the two palms face each other.
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.24, 1.15, -0.35), QUEST_FORWARD_GRIP.left, V(0.24, 1.15, -0.35), QUEST_FORWARD_GRIP.right);
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  assertGlued(p, m);
  const palms = {};
  for (const side of SIDES) {
    const f = handFrame(m, side);
    const inward = side === 'right' ? V(-1, 0, 0) : V(1, 0, 0);
    palms[side] = f.palm;
    assert.ok(f.palm.dot(inward) > 0.9, `${side} palm faces inward (${f.palm.dot(inward).toFixed(2)})`);
    assert.ok(f.back.dot(inward) < -0.9, `${side} back of the hand faces outward`);
    assert.ok(f.knuckles.dot(V(0, 0, -1)) > 0.55, `${side} knuckles face forward`);
    assert.ok(f.thumb.dot(V(0, 1, 0)) > 0.55, `${side} thumb is on the upper side`);
    assert.ok(f.wrist.dot(V(0, 0, 1)) > 0.55, `${side} wrist points back toward the arm`);
    const handPos = m.arms[side].handPos;
    const thumbBase = worldOffset(f.rig.getObjectByName(`thumb-pivot-${side}`), handPos);
    assert.ok(thumbBase.dot(f.thumb) > 0.04 && thumbBase.y > 0, `${side} thumb sits on the inner/upper side of the palm`);
  }
  // the two palms face each other
  assert.ok(palms.right.dot(V(-1, 0, 0)) > 0.9 && palms.left.dot(V(1, 0, 0)) > 0.9, 'palms face each other');
});

test('each hand is a flat gorilla palm with three fingers and one big thumb fused to the forearm', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.24, 1.15, -0.35), QUEST_FORWARD_GRIP.left, V(0.24, 1.15, -0.35), QUEST_FORWARD_GRIP.right);
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  m.root.updateMatrixWorld(true);
  for (const side of SIDES) {
    const a = m.arms[side];
    const rig = a.rig;
    const f = handFrame(m, side);
    const palm = rig.getObjectByName(`palm-${side}`);
    assert.ok(palm && palm.isMesh, `${side} palm mesh exists`);
    assert.equal(rig.children.filter((c) => c.name.startsWith(`finger-pivot-${side}-`)).length, 3, `${side} exactly three front fingers`);
    assert.equal(rig.children.filter((c) => c.name === `thumb-pivot-${side}`).length, 1, `${side} exactly one thumb`);
    assert.equal(rig.children.length, 5, `${side} hand is palm + three finger pivots + thumb pivot`);
    assert.ok(!rig.getObjectByName(`cuff-${side}`), `${side} no separate fur cuff at the wrist`);

    // the palm slab is broad and flat through the front half, while the heel
    // stays round and thick enough to wrap the forearm tube
    const geo = palm.geometry;
    geo.computeBoundingBox();
    const size = geo.boundingBox.getSize(new Vector3());
    assert.ok(size.x > 0.09 && size.z > 0.11, `${side} palm is hand-sized (${size.x.toFixed(3)} x ${size.z.toFixed(3)} m)`);
    const pos = geo.attributes.position.array;
    let frontHalfThick = 0;
    let heelThick = 0;
    for (let i = 0; i < pos.length; i += 3) {
      const z = pos[i + 2];
      const thick = Math.abs(pos[i + 1]) * 2;
      if (z < 0.015) frontHalfThick = Math.max(frontHalfThick, thick);
      if (z > 0.04) heelThick = Math.max(heelThick, thick);
    }
    assert.ok(frontHalfThick < 0.6 * size.x, `${side} palm is flat (${frontHalfThick.toFixed(3)} m thick vs ${size.x.toFixed(3)} m wide)`);
    assert.ok(heelThick > 1.3 * frontHalfThick, `${side} palm heel is rounder than the flat palm`);

    // fingers protrude well beyond the front edge of the palm and the big
    // thumb sticks out on the medial side
    const tips = [];
    for (let i = 0; i < 3; i++) {
      const finger = rig.getObjectByName(`finger-${side}-${i}`);
      const offset = worldOffset(finger, a.handPos);
      const forward = offset.dot(f.knuckles);
      assert.ok(forward > 0.08, `${side} finger ${i} extends forward (${forward.toFixed(3)} m)`);
      tips.push(forward);
    }
    assert.ok(tips[1] > tips[0] && tips[1] > tips[2], `${side} middle finger is the longest`);
    const thumb = rig.getObjectByName(`thumb-${side}`);
    const thumbBase = worldOffset(rig.getObjectByName(`thumb-pivot-${side}`), a.handPos);
    assert.ok(thumbBase.dot(f.thumb) > 0.04, `${side} thumb starts on the medial side`);
    assert.ok(thumb.getWorldPosition(new Vector3()).sub(a.handPos).dot(f.thumb) > 0.02, `${side} thumb mesh lies on the medial side`);
    assert.ok(worldOffset(thumb, a.handPos).dot(f.knuckles) > 0.03, `${side} thumb points forward alongside the palm`);
  }
});
