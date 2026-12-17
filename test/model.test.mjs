import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Quaternion, Euler } from 'three';
import { GorillaPlayer } from '../src/player.js';
import { GorillaModel, SHOULDERS, WRIST_LOCAL, ARM_SEGMENTS } from '../src/model.js';
import { buildWorld } from '../src/map.js';

const V = (x, y, z) => new Vector3(x, y, z);
const Q = (x, y, z) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));

function segmentTip(mesh) {
  mesh.updateMatrixWorld(true);
  const q = mesh.getWorldQuaternion(new Quaternion());
  return new Vector3(0, mesh.scale.y, 0).applyQuaternion(q).add(mesh.getWorldPosition(new Vector3()));
}

function assertGlued(p, m, eps = 1e-6) {
  for (const side of ['left', 'right']) {
    const a = m.arms[side];
    const isLeft = side === 'left';
    const hand = isLeft ? p.lastLeftHandPosition : p.lastRightHandPosition;
    assert.ok(a.hand.position.distanceTo(hand) < eps, `${side} fist matches the physical hand`);
    const expectQuat = p.rotation.clone().multiply(isLeft ? p.leftLocalQuat : p.rightLocalQuat);
    assert.ok(a.hand.quaternion.angleTo(expectQuat) < 1e-6, `${side} fist follows the controller rotation`);
    const wrist = WRIST_LOCAL.clone().applyQuaternion(expectQuat).add(hand);
    assert.ok(a.wrist.distanceTo(wrist) < eps, `${side} wrist point`);
    assert.ok(Math.abs(a.length - a.wrist.distanceTo(a.shoulder)) < eps, `${side} arm length`);
    // upper arm: shoulder -> elbow
    assert.ok(a.upper.position.distanceTo(a.shoulder) < eps, `${side} upper arm starts at the shoulder`);
    assert.ok(a.shoulderBall.position.distanceTo(a.shoulder) < eps, `${side} shoulder cap sits on the shoulder`);
    assert.ok(segmentTip(a.upper).distanceTo(a.elbow) < 1e-6, `${side} upper arm reaches the elbow`);
    assert.ok(a.elbowBall.position.distanceTo(a.elbow) < eps, `${side} elbow ball sits on the elbow`);
    assert.ok(Math.abs(a.elbow.distanceTo(a.shoulder) - a.upperLength) < eps, `${side} upper arm length`);
    assert.ok(Math.abs(a.upper.scale.y - a.upperLength) < eps, `${side} upper arm mesh is stretched to length`);
    // forearm: elbow -> wrist
    assert.ok(a.forearm.position.distanceTo(a.elbow) < eps, `${side} forearm starts at the elbow`);
    assert.ok(segmentTip(a.forearm).distanceTo(wrist) < 1e-6, `${side} forearm reaches the wrist`);
    assert.ok(Math.abs(a.elbow.distanceTo(a.wrist) - a.forearmLength) < eps, `${side} forearm length`);
    assert.ok(Math.abs(a.forearm.scale.y - a.forearmLength) < eps, `${side} forearm mesh is stretched to length`);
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
  for (const side of ['left', 'right']) {
    const expect = SHOULDERS[side].clone().applyAxisAngle(V(0, 1, 0), yaw).add(head);
    assert.ok(m.arms[side].shoulder.distanceTo(expect) < 1e-9, `${side} shoulder position`);
  }
  assert.ok(Math.abs(m.arms.left.shoulder.y - m.arms.right.shoulder.y) < 1e-9, 'roll does not tilt the shoulders');
  assert.ok(Math.abs(head.y - m.arms.left.shoulder.y + SHOULDERS.left.y) < 1e-9, 'shoulders stay at camera level');
  assertGlued(p, m);
});

test('arms have an upper arm, a bent elbow and a forearm at any reach', () => {
  const p = new GorillaPlayer(buildWorld());
  const m = new GorillaModel();
  p.setTracking(V(0, 1.6, 0), new Quaternion(),
    V(-0.2, 2.6, -0.1), Q(1.2, 0.3, 0), V(0.7, 0.9, 0.6), Q(-0.6, -0.4, 0.5));
  p.teleport(V(0, 1.6, 4), 0);
  m.update(p);
  assertGlued(p, m);
  for (const side of ['left', 'right']) {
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
  assert.ok(Math.abs(m.arms.left.hand.position.y - 0.05) < 1e-3, 'visible fist rests on the floor');
  assert.ok(p.headPosition().y > 0.9, 'the body was pushed up by the arms');
  assertGlued(p, m);
});
