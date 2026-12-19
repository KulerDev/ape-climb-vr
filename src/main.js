import * as THREE from 'three';
import { GorillaPlayer } from './player.js';
import { buildWorld, SPAWN as TEST_SPAWN, SPAWN_YAW as TEST_SPAWN_YAW, KILL_Y as TEST_KILL_Y } from './map.js';
import { buildHubWorld, setupHub, HUB_SPAWN, HUB_SPAWN_YAW, HUB_KILL_Y } from './hub.js';
import { createHubMusic } from './music.js';
import { GorillaModel } from './model.js';

// The cozy tree-hollow hub is the default world; ?map=test keeps the old
// obstacle course (used by the automated tests).
const USE_TEST_MAP = new URLSearchParams(location.search).get('map') === 'test';

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
let hub = null;
let music = null;
if (USE_TEST_MAP) {
  scene.background = new THREE.Color(0x9fd3ff);
  scene.fog = new THREE.Fog(0x9fd3ff, 30, 70);
  scene.add(new THREE.HemisphereLight(0xdff2ff, 0x55603a, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(8, 20, 6);
  scene.add(sun);
} else {
  hub = setupHub(scene);
  // Soundtrack belongs to the hub only. When more locations are added, the
  // music should switch to a matching atmospheric variation on travel.
  music = createHubMusic();
}

const dolly = new THREE.Group(); // the GorillaPlayer transform
scene.add(dolly);
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.03, 200);
dolly.add(camera);

// ---------- world ----------
const SPAWN = USE_TEST_MAP ? TEST_SPAWN : HUB_SPAWN;
const SPAWN_YAW = USE_TEST_MAP ? TEST_SPAWN_YAW : HUB_SPAWN_YAW;
const KILL_Y = USE_TEST_MAP ? TEST_KILL_Y : HUB_KILL_Y;
const world = USE_TEST_MAP ? buildWorld() : buildHubWorld();

if (USE_TEST_MAP) {
  function gridTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, 64, 64); g.fillRect(64, 64, 64, 64);
  g.strokeStyle = '#b8b8b8'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const grid = gridTexture();
const CELL = 1; // metres per texture tile
const materials = new Map();
for (const box of world.boxes) {
  const { x: sx, y: sy, z: sz } = box.size;
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  const uv = geo.attributes.uv;
  // faces: +x,-x,+y,-y,+z,-z (4 verts each) -> tile size in metres
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    uv.setXY(i, uv.getX(i) * dims[f][0] / CELL, uv.getY(i) * dims[f][1] / CELL);
  }
  const color = box.data.color;
  const emissive = box.data.emissive ?? (box.data.goal ? 0x664400 : 0x000000);
  const materialKey = color + '|' + emissive;
  if (!materials.has(materialKey)) {
    materials.set(materialKey, new THREE.MeshLambertMaterial({
      color, map: grid, emissive,
    }));
  }
  const mesh = new THREE.Mesh(geo, materials.get(materialKey));
  mesh.position.copy(box.center);
  mesh.quaternion.copy(box.quat);
  scene.add(mesh);
}
}

// ---------- player ----------
const player = new GorillaPlayer(world);
const goalBoxes = world.boxes.filter(b => b.data.goal);

// first-person gorilla arms (visible while in VR)
const model = new GorillaModel();
scene.add(model.root);

// ---------- sign (test map only; the hub has no hints) ----------
const signCanvas = document.createElement('canvas');
signCanvas.width = 1024; signCanvas.height = 600;
const signTex = new THREE.CanvasTexture(signCanvas);
signTex.colorSpace = THREE.SRGBColorSpace;
const signBox = world.boxes.find(b => b.data.sign);
if (signBox) {
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(signBox.size.x - 0.06, signBox.size.y - 0.06), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.quaternion.copy(signBox.quat);
  sign.position.copy(signBox.center).add(new THREE.Vector3(0, 0, signBox.half.z + 0.002).applyQuaternion(signBox.quat));
  scene.add(sign);
}

const state = {
  timerRunning: false, timerStart: 0, lastTime: null, best: null, finished: null,
  started: false, resets: 0, touches: 0, now: 0,
};
function drawSign() {
  if (!signBox) return;
  const g = signCanvas.getContext('2d');
  g.fillStyle = '#1d2433'; g.fillRect(0, 0, 1024, 600);
  g.fillStyle = '#ffd23f'; g.font = 'bold 64px system-ui, sans-serif';
  g.fillText('APE CLIMB — test map', 40, 90);
  g.fillStyle = '#ffffff'; g.font = '38px system-ui, sans-serif';
  const lines = [
    'Push the ground/walls with your hands to move.',
    'Swing your arms back to run, push down to jump.',
    'Climb the tall tower and touch the gold pad.',
    'B / Y: respawn     Right stick: snap turn',
  ];
  lines.forEach((l, i) => g.fillText(l, 40, 170 + i * 58));
  g.fillStyle = '#8fe388'; g.font = 'bold 56px system-ui, sans-serif';
  const t = state.timerRunning ? (state.now - state.timerStart) / 1000 : state.finished;
  g.fillText(`Time: ${t == null ? '--' : t.toFixed(2) + ' s'}`, 40, 470);
  g.fillText(`Best: ${state.best == null ? '--' : state.best.toFixed(2) + ' s'}`, 40, 550);
  signTex.needsUpdate = true;
}
drawSign();

// ---------- audio / haptics on hand contact ----------
function tapSound(strength) {
  if (!audioCtx) return;
  const len = Math.floor(audioCtx.sampleRate * 0.06);
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  const atk = Math.max(1, Math.floor(audioCtx.sampleRate * 0.002)); // short fade-in: no start click
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4) * Math.min(1, i / atk);
  const src = audioCtx.createBufferSource();
  src.buffer = buf;
  const f = audioCtx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 900;
  const gain = audioCtx.createGain();
  gain.gain.value = 0.15 + 0.5 * strength;
  src.connect(f).connect(gain).connect(audioCtx.destination);
  src.start();
}
const inputs = { left: null, right: null };
const lastTap = { left: -1, right: -1 };
player.onHandTouch = (isLeft, pos) => {
  state.touches++;
  const side = isLeft ? 'left' : 'right';
  if (state.now - lastTap[side] < 100) return;
  lastTap[side] = state.now;
  const speed = Math.min(1, player.velocity.length() / 6.5 + 0.2);
  tapSound(speed);
  const gp = inputs[side] && inputs[side].gamepad;
  const act = gp && gp.hapticActuators && gp.hapticActuators[0];
  if (act && act.pulse) { try { act.pulse(0.2 + 0.4 * speed, 30); } catch { /* ignore */ } }
  // goal pad?
  for (const b of goalBoxes) {
    const lp = b.toLocalPoint(pos, new THREE.Vector3());
    if (Math.abs(lp.x) <= b.half.x + 0.08 && Math.abs(lp.y) <= b.half.y + 0.08 && Math.abs(lp.z) <= b.half.z + 0.08) finish();
  }
};
function finish() {
  if (!state.timerRunning) return;
  state.timerRunning = false;
  state.finished = (state.now - state.timerStart) / 1000;
  if (state.best == null || state.finished < state.best) state.best = state.finished;
  drawSign();
}

// ---------- spawn / reset ----------
const tmpV = new THREE.Vector3();
function headYaw(q) {
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  return Math.atan2(-fwd.x, -fwd.z);
}
function respawn() {
  // put the head above the spawn point at the user's real height, facing the course
  const yaw = SPAWN_YAW - headYaw(player.headLocalQuat);
  player.teleport(tmpV.set(SPAWN.x, SPAWN.y + Math.max(0.6, player.headLocalPos.y), SPAWN.z), yaw);
  state.timerRunning = false;
  state.finished = null;
  state.resets++;
  drawSign();
}

// ---------- XR session ----------
const btn = document.getElementById('enter');
const status = document.getElementById('status');
let session = null;
let audioCtx = null;
// Every user gesture (desktop click/key, controller select) re-unlocks audio:
// start() is idempotent and always nudges a suspended/interrupted context.
function wakeAudio() {
  if (music) music.start();
  if (audioCtx && audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
}
async function enterVR() {
  if (session) { session.end(); return; }
  wakeAudio();
  if (!audioCtx) { try { audioCtx = new AudioContext({ latencyHint: 'interactive' }); } catch { audioCtx = null; } }
  wakeAudio();
  let s;
  try {
    s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] });
    renderer.xr.setReferenceSpaceType('local-floor');
  } catch {
    s = await navigator.xr.requestSession('immersive-vr');
    renderer.xr.setReferenceSpaceType('local');
  }
  s.addEventListener('end', () => {
    session = null;
    btn.textContent = 'ENTER VR';
    model.setVisible(false);
    state.started = false;
    if (music) music.stop();
  });
  s.addEventListener('inputsourceschange', refreshInputs);
  // controller presses are a fresh user gesture inside VR: use them to
  // re-unlock the soundtrack if the headset browser suspended audio
  for (const ev of ['select', 'selectstart', 'squeeze']) s.addEventListener(ev, wakeAudio);
  await renderer.xr.setSession(s);
  session = s;
  wakeAudio(); // XR sessions can interrupt Web Audio; resume once the session owns the loop
  refreshInputs();
  if (s.supportedFrameRates && s.updateTargetFrameRate) {
    const rates = Array.from(s.supportedFrameRates);
    const want = rates.includes(90) ? 90 : Math.max(...rates);
    s.updateTargetFrameRate(want).catch(() => {});
  }
  btn.textContent = 'EXIT VR';
  state.started = false;
  state.lastTime = null;
}
function refreshInputs() {
  inputs.left = inputs.right = null;
  if (!session) return;
  for (const src of session.inputSources) {
    if (src.handedness === 'left' || src.handedness === 'right') inputs[src.handedness] = src;
  }
}

if (navigator.xr) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    if (ok) { btn.disabled = false; status.textContent = 'Ready. Put on your headset and press ENTER VR.'; }
    else status.textContent = 'This browser has WebXR but no VR headset is available.';
  }).catch(() => { status.textContent = 'Could not query WebXR support.'; });
} else {
  status.textContent = window.isSecureContext
    ? 'WebXR is not available in this browser. Open this page in the Quest Browser.'
    : 'WebXR needs HTTPS (or localhost). Open this page over https:// or via adb reverse.';
}
btn.addEventListener('click', () => { enterVR().catch(e => { status.textContent = 'Failed to start VR: ' + e.message; }); });
// In the hub the soundtrack may also be heard in the desktop preview, and any
// later click/key press / controller input wakes audio again if it was suspended.
for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, wakeAudio, { passive: true });
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (hub && hub.pointer && !renderer.xr.isPresenting) hub.pointer(e.clientX, e.clientY, camera);
});

// ---------- frame loop ----------
const headPos = new THREE.Vector3(), headQuat = new THREE.Quaternion();
const lp = new THREE.Vector3(), lq = new THREE.Quaternion(), rp = new THREE.Vector3(), rq = new THREE.Quaternion();
const turnArmed = { ready: true };
const prevButtons = { left: false, right: false };
const spawnRadius = 1.5;

function readPose(frame, space, ref, outP, outQ) {
  const pose = space && frame.getPose(space, ref);
  if (!pose) return false;
  const t = pose.transform;
  outP.set(t.position.x, t.position.y, t.position.z);
  outQ.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w);
  return true;
}

function xrFrame(time, frame) {
  if (window.__testHook) window.__testHook(time); // automated tests drive the emulated headset here
  const ref = renderer.xr.getReferenceSpace();
  const vp = frame.getViewerPose(ref);
  if (!vp) return; // tracking lost: freeze the simulation
  if (music) music.resume(); // keep the soundtrack alive through XR audio interruptions
  const t = vp.transform;
  headPos.set(t.position.x, t.position.y, t.position.z);
  headQuat.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w);
  const okL = inputs.left && readPose(frame, inputs.left.gripSpace, ref, lp, lq);
  const okR = inputs.right && readPose(frame, inputs.right.gripSpace, ref, rp, rq);
  player.setTracking(headPos, headQuat, okL ? lp : null, okL ? lq : null, okR ? rp : null, okR ? rq : null);

  if (!state.started) {
    state.started = true;
    respawn();
    state.lastTime = time;
    model.setVisible(true);
    return;
  }
  const dt = Math.min(Math.max((time - state.lastTime) / 1000, 1 / 1000), 1 / 20);
  state.lastTime = time;

  // buttons: B / Y respawn (xr-standard index 5), right stick snap turn
  for (const side of ['left', 'right']) {
    const gp = inputs[side] && inputs[side].gamepad;
    const pressed = !!(gp && gp.buttons[5] && gp.buttons[5].pressed);
    if (pressed && !prevButtons[side]) respawn();
    prevButtons[side] = pressed;
  }
  const rgp = inputs.right && inputs.right.gamepad;
  const sx = rgp && rgp.axes.length >= 4 ? rgp.axes[2] : 0;
  if (turnArmed.ready && Math.abs(sx) > 0.7) { player.turn(sx > 0 ? 45 : -45); turnArmed.ready = false; }
  else if (Math.abs(sx) < 0.3) turnArmed.ready = true;

  player.frame(dt);

  const head = player.headPosition();
  if (head.y < KILL_Y || !Number.isFinite(head.y)) respawn();

  if (!state.timerRunning && state.finished == null &&
      Math.hypot(head.x - SPAWN.x, head.z - SPAWN.z) > spawnRadius) {
    state.timerRunning = true; state.timerStart = state.now;
  }
}

let lastSign = 0;
const clock = { orbit: Math.PI };
renderer.setAnimationLoop((time, frame) => {
  state.now = time;
  if (frame && renderer.xr.isPresenting) {
    xrFrame(time, frame);
  } else {
    // spectator orbit while not in VR
    clock.orbit += 0.002;
    dolly.position.set(0, 0, 0);
    dolly.quaternion.identity();
    if (USE_TEST_MAP) {
      camera.position.set(Math.sin(clock.orbit) * 22, 12, -6 + Math.cos(clock.orbit) * 22);
      camera.lookAt(0, 1, -6);
    } else {
      // slow look around the inside of the small hollow
      camera.position.set(Math.sin(clock.orbit) * 1.2, 1.55, Math.cos(clock.orbit) * 1.2);
      camera.lookAt(0, 1.35, 0);
    }
  }
  dolly.position.copy(player.position);
  dolly.quaternion.copy(player.rotation);
  if (!renderer.xr.isPresenting) { dolly.position.set(0, 0, 0); dolly.quaternion.identity(); }
  if (renderer.xr.isPresenting) model.update(player);
  if (hub) hub.update(time, player);
  if (state.timerRunning && time - lastSign > 100) { lastSign = time; drawSign(); }
  renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
  if (renderer.xr.isPresenting) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// exposed for automated tests / debugging
window.__game = { THREE, player, world, state, renderer, scene, camera, model, music, hub, respawn, get session() { return session; } };
