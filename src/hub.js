// Cozy retro tree-hollow hub: a tiny, irregular, low-poly room inside a giant
// trunk. Everything is faceted geometry with chunky palette colours and small
// pixel-art canvases (nearest-neighbour), lit atmospherically by a warm hole in
// the ceiling and an old glowing computer in the corner. Two small jagged
// openings in the wall (real gaps in the mesh and in the collision ring) lead
// out into black fog with no exterior world. No lamps, no foliage, no roots.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color,
  DirectionalLight, DoubleSide, FogExp2, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, NearestFilter, PlaneGeometry, PointLight, Points, PointsMaterial, Quaternion,
  RepeatWrapping, SRGBColorSpace, TubeGeometry, Vector3,
} from 'three';
import { Box as CollisionBox, World } from './physics.js';

export const HUB_SPAWN = new Vector3(0, 0, 0.15);
export const HUB_SPAWN_YAW = 0; // look across the small hollow toward the front opening
export const HUB_KILL_Y = -4;

// low-poly lattice: 34 faceted wall columns, 8 rows; chunky openings = 3 columns
const N = 34, M = 8;
const TAU = Math.PI * 2;
const EXIT_COLS = [0, 12]; // opening cell centres (front and back-right)
const R0 = 2.12, RTOP = 1.96;
const COMPUTER_ANGLE = 4.15;

const dir = (a, out = new Vector3()) => out.set(Math.sin(a), 0, -Math.cos(a));
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const colDist = (i, ce) => Math.min((i - ce + N) % N, (ce - i + N) % N);

function wallH(a) {
  return 2.68 + 0.20 * Math.sin(a + 1.1) + 0.10 * Math.sin(a * 3 + 0.4);
}
function wallR(a, y) {
  const base = R0 + (RTOP - R0) * Math.min(1, y / 2.8);
  const lumps = 0.10 * Math.sin(a * 2 + 0.7) + 0.07 * Math.sin(a * 3 + 2.1)
    + 0.05 * Math.sin(a * 5 + 0.3) + 0.045 * Math.sin(a * 8 + y * 1.7 + 1.0);
  return base + lumps + 0.10 * Math.exp(-y * 1.8);
}
const exitAngle = (ce) => ((ce + 0.5) / N) * TAU;

// ---------- collision world ----------
export function buildHubWorld() {
  const world = new World();
  // floor: no exterior floor, so walking out of an opening drops you into black fog
  world.add(new CollisionBox(new Vector3(0, -0.5, 0), new Vector3(4.9, 1, 4.9), new Quaternion(), { name: 'floor' }));
  const q = new Quaternion();
  const da = TAU / N;
  for (let i = 0; i < N; i++) {
    if (EXIT_COLS.some((ce) => colDist(i, ce) <= 1)) continue; // passage gap
    const a = (i + 0.5) * da;
    const r = wallR(a, 1.0) + 0.28;
    q.setFromAxisAngle(new Vector3(0, 1, 0), -(a + Math.PI / 2));
    world.add(new CollisionBox(
      new Vector3(Math.sin(a) * r, 1.7, -Math.cos(a) * r),
      new Vector3(0.5, 3.4, 0.5), q, { name: 'trunk' }));
  }
  // computer crate on its corner
  const rC = wallR(COMPUTER_ANGLE, 0) - 0.62;
  const pC = dir(COMPUTER_ANGLE).multiplyScalar(rC);
  q.setFromAxisAngle(new Vector3(0, 1, 0), -COMPUTER_ANGLE);
  world.add(new CollisionBox(new Vector3(pC.x, 0.44, pC.z), new Vector3(0.84, 0.88, 0.6), q, { name: 'computer' }));
  // stack of crates in another corner
  const aS = 5.5, rS = wallR(aS, 0) - 0.42;
  const pS = dir(aS).multiplyScalar(rS);
  q.setFromAxisAngle(new Vector3(0, 1, 0), -aS + 0.2);
  world.add(new CollisionBox(new Vector3(pS.x, 0.4, pS.z), new Vector3(0.56, 0.8, 0.52), q, { name: 'crates' }));
  return world;
}

// ---------- tiny pixel-art textures (nearest-neighbour canvases) ----------
function pixelTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = NearestFilter;
  t.minFilter = NearestFilter;
  t.generateMipmaps = false;
  if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

function woodTex(base, dark, light) {
  return pixelTex(16, 16, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, 16, 16);
    g.fillStyle = dark;
    for (let y = 0; y < 16; y += 4) g.fillRect(0, y, 16, 1);
    g.fillRect(7, 0, 1, 4); g.fillRect(3, 8, 1, 4); g.fillRect(12, 12, 1, 4);
    g.fillStyle = light;
    for (let i = 0; i < 14; i++) g.fillRect((i * 5 + 3) % 16, (i * 7 + 2) % 16, 2, 1);
  });
}

function beigeTex() {
  return pixelTex(8, 8, (g) => {
    g.fillStyle = '#8d8871'; g.fillRect(0, 0, 8, 8);
    g.fillStyle = '#7d7862';
    for (let i = 0; i < 10; i++) g.fillRect((i * 5) % 8, (i * 3) % 8, 1, 1);
  });
}

function keysTex() {
  return pixelTex(16, 6, (g) => {
    g.fillStyle = '#6f6a58'; g.fillRect(0, 0, 16, 6);
    g.fillStyle = '#3f3b30';
    for (let x = 1; x < 16; x += 2) for (let y = 1; y < 6; y += 2) g.fillRect(x, y, 1, 1);
    g.fillStyle = '#8e8873';
    g.fillRect(6, 3, 4, 1);
  });
}

function screenTex() {
  return pixelTex(32, 24, (g) => {
    g.fillStyle = '#031c19'; g.fillRect(0, 0, 32, 24);
    g.fillStyle = '#0a3a33'; g.fillRect(0, 0, 32, 3);
    g.fillStyle = '#8fffe0'; g.fillRect(2, 1, 9, 1);
    // faux terminal lines (chunky blocks instead of readable text)
    const rows = [
      [2, 4, 12, '#58d9c4'], [2, 6, 7, '#58d9c4'], [11, 6, 5, '#2f9d8f'], [3, 8, 14, '#58d9c4'],
      [3, 10, 6, '#2f9d8f'], [11, 10, 9, '#58d9c4'], [2, 12, 16, '#58d9c4'], [2, 14, 8, '#9dffb0'],
      [2, 17, 4, '#58d9c4'], [8, 17, 3, '#2f9d8f'], [12, 17, 2, '#58d9c4'], [2, 19, 10, '#2f9d8f'],
    ];
    for (const [x, y, w, c] of rows) { g.fillStyle = c; g.fillRect(x, y, w, 1); if (w > 5) g.fillRect(x + 1, y + 1, w - 2, 1); }
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (let y = 0; y < 24; y += 3) g.fillRect(0, y, 32, 1);
    g.fillStyle = '#b8fff0'; g.fillRect(4, 21, 2, 2);
  });
}

function noteTex() {
  return pixelTex(12, 16, (g) => {
    g.fillStyle = '#cfc6a8'; g.fillRect(0, 0, 12, 16);
    g.fillStyle = '#8d846b'; g.fillRect(1, 3, 8, 1); g.fillRect(1, 6, 6, 1); g.fillRect(1, 9, 9, 1); g.fillRect(1, 12, 5, 1);
  });
}

function skyTex() {
  return pixelTex(24, 24, (g) => {
    // blocky warm twilight sky seen through the hole in the ceiling
    const cols = ['#ffe7b0', '#ffd38a', '#e8a860', '#b97a48', '#7c4f35', '#4f3226', '#33211b'];
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const d = Math.hypot(x - 11.5, y - 13.5) / 15;
      g.fillStyle = cols[Math.max(0, Math.min(cols.length - 1, Math.floor(d * cols.length + hash(x * 31 + y * 17) * 0.9)))];
      g.fillRect(x, y, 1, 1);
    }
    g.fillStyle = '#fff6d8';
    for (const [x, y] of [[6, 5], [15, 4], [19, 9], [4, 12], [11, 8], [16, 13]]) g.fillRect(x, y, 1, 1);
    g.fillStyle = '#3a2a22';
    for (const [x, y] of [[18, 16], [20, 17], [5, 19], [3, 17], [21, 14]]) g.fillRect(x, y, 2, 1);
  });
}

// ---------- faceted geometry builders ----------
function pushTri(pos, col, a, b, c, color) {
  pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i < 3; i++) col.push(color.r, color.g, color.b);
}

function makeWallGeometry() {
  const lat = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    const H = wallH(a);
    const col = [];
    for (let j = 0; j <= M; j++) {
      const y = H * (j / M);
      let r = wallR(a, y);
      if (j > 0 && j < M) r += (hash(i * 17 + j * 31) - 0.5) * 0.07;
      const p = dir(a).multiplyScalar(r);
      p.y = y + (j > 0 && j < M ? (hash(i * 13 + j * 7) - 0.5) * 0.06 : 0);
      col.push(p);
    }
    lat.push(col);
  }
  const palette = [0x3b2616, 0x4a2f1c, 0x573823, 0x33200f, 0x61402a, 0x40291a].map((h) => new Color(h));
  const pos = [], col = [];
  for (let i = 0; i < N; i++) {
    const i1 = (i + 1) % N;
    for (let j = 0; j < M; j++) {
      if (EXIT_COLS.some((ce) => colDist(i, ce) <= 1 && (j < 6 || (j === 6 && i === ce)))) continue;
      const p00 = lat[i][j], p10 = lat[i1][j], p11 = lat[i1][j + 1], p01 = lat[i][j + 1];
      // chunky palette choice: darker low rows, lighter high rows, per-cell noise
      const pick = Math.floor(hash(i * 7 + j * 13 + 2) * palette.length);
      const c = palette[pick].clone().multiplyScalar(0.8 + 0.3 * (j / M));
      pushTri(pos, col, p00, p10, p11, c);
      pushTri(pos, col, p00, p11, p01, c);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.computeVertexNormals();
  return geo;
}

function makeFloorGeometry() {
  const NS = 12, levels = [0.55, 1.05, 1.55, 2.05, 2.62];
  const rings = [];
  for (let k = 0; k < levels.length; k++) {
    const ring = [];
    for (let i = 0; i < NS; i++) {
      const a = (i / NS) * TAU + 0.13;
      const r = levels[k] + (k > 0 ? (hash(k * 19 + i * 7) - 0.5) * 0.12 : 0.04);
      const y = k === 0 ? 0.02 + (hash(i * 3) - 0.5) * 0.02 : (hash(k * 11 + i * 23) - 0.45) * 0.055;
      const p = dir(a).multiplyScalar(r);
      p.y = Math.max(-0.025, Math.min(0.05, y));
      ring.push(p);
    }
    rings.push(ring);
  }
  const center = new Vector3(0.04, 0, 0.02);
  const palette = [0x3a2d1d, 0x463625, 0x32261a, 0x4c3a26, 0x3e3321, 0x423121].map((h) => new Color(h));
  const pos = [], col = [];
  const faceColor = (seed) => palette[Math.floor(hash(seed) * palette.length)].clone().multiplyScalar(0.85 + hash(seed * 3.1) * 0.3);
  for (let i = 0; i < NS; i++) {
    const i1 = (i + 1) % NS;
    pushTri(pos, col, center, rings[0][i], rings[0][i1], faceColor(i * 5 + 1));
    for (let k = 0; k < rings.length - 1; k++) {
      const c = faceColor(i * 17 + k * 29 + 3);
      const a0 = rings[k][i], a1 = rings[k][i1], b0 = rings[k + 1][i], b1 = rings[k + 1][i1];
      pushTri(pos, col, a0, b0, b1, c);
      pushTri(pos, col, a0, b1, a1, c.clone().multiplyScalar(0.9));
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.computeVertexNormals();
  return geo;
}

const HOLE = { x: 0.3, z: -0.12, r: 0.34, y: 3.12 };

function makeCeilingGeometry() {
  const NS = 16, K = 5;
  const rings = [];
  for (let k = 0; k <= K; k++) {
    const s = k / K;
    const ring = [];
    for (let i = 0; i < NS; i++) {
      const a = (i / NS) * TAU + 0.07;
      const rimR = wallR(a, wallH(a)) + 0.02;
      const rimY = wallH(a);
      const rh = HOLE.r * (0.82 + 0.3 * hash(i * 13 + 5));
      const inner = new Vector3(HOLE.x + Math.sin(a) * rh, HOLE.y + (hash(i * 7 + 2) - 0.5) * 0.1, HOLE.z - Math.cos(a) * rh);
      const outer = new Vector3(Math.sin(a) * rimR, rimY, -Math.cos(a) * rimR);
      const p = inner.lerp(outer, s);
      const bump = s > 0 && s < 1 ? (hash(k * 23 + i * 11 + 4) - 0.5) * 0.12 + 0.07 * Math.sin(a * 4 + s * 4 + 1.2) * Math.sin(Math.PI * s) : 0;
      p.y += bump;
      ring.push(p);
    }
    rings.push(ring);
  }
  const palette = [0x241811, 0x2e1f15, 0x1d130d, 0x38261a, 0x2a1c12].map((h) => new Color(h));
  const pos = [], col = [];
  for (let k = 0; k < K; k++) for (let i = 0; i < NS; i++) {
    const i1 = (i + 1) % NS;
    const c = palette[Math.floor(hash(i * 9 + k * 17 + 7) * palette.length)].clone().multiplyScalar(0.85 + hash(i * 5 + k) * 0.3);
    const a0 = rings[k][i], a1 = rings[k][i1], b0 = rings[k + 1][i], b1 = rings[k + 1][i1];
    pushTri(pos, col, a0, b0, b1, c);
    pushTri(pos, col, a0, b1, a1, c.clone().multiplyScalar(0.9));
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.computeVertexNormals();
  return geo;
}

// curved black-fog backstop behind an opening
function makeFogGeometry(ce) {
  const ea = exitAngle(ce), da = 0.42, r = 2.72, NS = 8, y0 = -0.3, y1 = 3.3;
  const pos = [], idx = [];
  for (let i = 0; i <= NS; i++) {
    const a = ea - da + (2 * da) * (i / NS);
    const p = dir(a).multiplyScalar(r);
    pos.push(p.x, y0, p.z, p.x, y1, p.z);
  }
  for (let i = 0; i < NS; i++) {
    const a0 = i * 2, b0 = a0 + 1, a1 = a0 + 2, b1 = a0 + 3;
    idx.push(a0, a1, b1, a0, b1, b0);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setIndex(idx);
  return geo;
}

// ---------- the classic corner computer ----------
function buildComputer(screenMat, cursorMat, ledMat) {
  const g = new Group();
  const wood = new MeshLambertMaterial({ map: woodTex('#4a3320', '#2b1b10', '#5f442b') });
  const beige = new MeshLambertMaterial({ map: beigeTex() });
  const dark = new MeshLambertMaterial({ color: 0x24201b });
  const keys = new MeshLambertMaterial({ map: keysTex() });

  const crate = new Mesh(new BoxGeometry(0.8, 0.46, 0.5), wood);
  crate.position.y = 0.23;
  g.add(crate);

  const monitor = new Mesh(new BoxGeometry(0.44, 0.34, 0.36), beige);
  monitor.position.set(0, 0.46 + 0.17, -0.02);
  g.add(monitor);
  const monitorBack = new Mesh(new BoxGeometry(0.3, 0.24, 0.08), beige);
  monitorBack.position.set(0, 0.63, -0.22);
  g.add(monitorBack);

  const screen = new Mesh(new PlaneGeometry(0.33, 0.24), screenMat);
  screen.position.set(0, 0.64, 0.162);
  g.add(screen);
  const cursor = new Mesh(new PlaneGeometry(0.024, 0.02), cursorMat);
  cursor.position.set(-0.055, 0.535, 0.164);
  g.add(cursor);

  const keyboard = new Mesh(new BoxGeometry(0.4, 0.032, 0.13), keys);
  keyboard.position.set(0, 0.478, 0.28);
  g.add(keyboard);
  const floppy = new Mesh(new BoxGeometry(0.085, 0.016, 0.085), new MeshLambertMaterial({ color: 0x35598a }));
  floppy.position.set(0.25, 0.468, 0.16);
  floppy.rotation.y = 0.3;
  g.add(floppy);
  const led = new Mesh(new BoxGeometry(0.02, 0.012, 0.012), ledMat);
  led.position.set(0.17, 0.5, 0.162);
  g.add(led);

  // pixelish cable running off the back of the crate
  const cablePts = [new Vector3(0.1, 0.55, -0.2), new Vector3(0.16, 0.3, -0.34), new Vector3(0.3, 0.04, -0.44), new Vector3(0.42, 0.02, -0.52)];
  const cable = new Mesh(new TubeGeometry(new CatmullRomCurve3(cablePts), 8, 0.018, 4, false), dark);
  g.add(cable);

  const light = new PointLight(0x57e6d2, 5.6, 5.2, 1.8);
  light.position.set(0, 0.7, 0.62);
  g.add(light);
  return { group: g, light, cursor, led };
}

// ---------- hub visuals + lights ----------
export function setupHub(scene) {
  scene.background = new Color(0x030303);
  scene.fog = new FogExp2(0x070504, 0.05);

  // dim, slightly cool ambient so the light pools read atmospherically
  scene.add(new HemisphereLight(0x6b7a8c, 0x1e130c, 0.55));
  const fill = new DirectionalLight(0xffd6a0, 0.16);
  fill.position.set(0.5, 4, -0.5);
  scene.add(fill);

  const room = new Group();
  scene.add(room);

  const wallMat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  room.add(new Mesh(makeWallGeometry(), wallMat));
  const floorMat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  room.add(new Mesh(makeFloorGeometry(), floorMat));
  const ceilMat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  room.add(new Mesh(makeCeilingGeometry(), ceilMat));

  // warm blocky sky seen through the irregular hole in the ceiling
  const sky = new Mesh(new PlaneGeometry(2.6, 2.6), new MeshBasicMaterial({ map: skyTex(), fog: false }));
  sky.rotation.x = Math.PI / 2;
  sky.position.set(HOLE.x, HOLE.y + 0.42, HOLE.z);
  room.add(sky);
  const holeLight = new PointLight(0xffc98a, 5.6, 6.5, 1.7);
  holeLight.position.set(HOLE.x, HOLE.y - 0.35, HOLE.z);
  scene.add(holeLight);

  // black fog backstops behind the two openings
  const fogMat = new MeshBasicMaterial({ color: 0x000000, fog: false, side: DoubleSide });
  for (const ce of EXIT_COLS) room.add(new Mesh(makeFogGeometry(ce), fogMat));

  // old computer glowing in the corner
  const screenMat = new MeshBasicMaterial({ map: screenTex(), fog: false });
  const cursorMat = new MeshBasicMaterial({ color: 0xb8fff0, fog: false });
  const ledMat = new MeshBasicMaterial({ color: 0x7dff8a, fog: false });
  const pc = buildComputer(screenMat, cursorMat, ledMat);
  const rC = wallR(COMPUTER_ANGLE, 0) - 0.62;
  const pC = dir(COMPUTER_ANGLE).multiplyScalar(rC);
  pc.group.position.set(pC.x, 0, pC.z);
  pc.group.rotation.y = -COMPUTER_ANGLE;
  room.add(pc.group);

  // pixel notes stuck on the wall above the computer
  const noteMat = new MeshLambertMaterial({ map: noteTex() });
  for (const [da, y, s] of [[-0.2, 1.42, 0.16], [0.06, 1.62, 0.14], [0.24, 1.28, 0.15]]) {
    const a = COMPUTER_ANGLE + da;
    const p = dir(a).multiplyScalar(wallR(a, y) - 0.03);
    const note = new Mesh(new PlaneGeometry(s, s * 1.25), noteMat);
    note.position.set(p.x, y, p.z);
    note.rotation.y = -a;
    note.rotateZ((hash(da * 17 + y) - 0.5) * 0.35);
    room.add(note);
  }

  // small stack of crates in another corner
  const crateMat = new MeshLambertMaterial({ map: woodTex('#53391f', '#322012', '#6b4a2c') });
  const aS = 5.5, rS = wallR(aS, 0) - 0.42;
  const pS = dir(aS).multiplyScalar(rS);
  const stack = new Group();
  stack.position.set(pS.x, 0, pS.z);
  stack.rotation.y = -aS + 0.2;
  const crate1 = new Mesh(new BoxGeometry(0.52, 0.44, 0.48), crateMat);
  crate1.position.y = 0.22;
  stack.add(crate1);
  const crate2 = new Mesh(new BoxGeometry(0.34, 0.3, 0.32), crateMat);
  crate2.position.set(0.05, 0.59, -0.02);
  crate2.rotation.y = 0.35;
  stack.add(crate2);
  const crate3 = new Mesh(new BoxGeometry(0.24, 0.2, 0.26), crateMat);
  crate3.position.set(-0.34, 0.1, 0.2);
  crate3.rotation.y = 0.5;
  stack.add(crate3);
  room.add(stack);

  // drifting pixel dust (warm near the hole, teal near the computer)
  const COUNT = 40;
  const base = new Float32Array(COUNT * 3), phase = new Float32Array(COUNT);
  const pPos = new Float32Array(COUNT * 3), pCol = new Float32Array(COUNT * 3);
  const warm = new Color(0xffc98a), teal = new Color(0x7defd8), c = new Color();
  for (let i = 0; i < COUNT; i++) {
    const a = hash(i * 3.7 + 1) * TAU, r = 0.25 + hash(i * 5.1 + 2) * 1.75;
    const x = Math.sin(a) * r + 0.15, y = 0.35 + hash(i * 7.3 + 3) * 1.9, z = -Math.cos(a) * r;
    base[i * 3] = x; base[i * 3 + 1] = y; base[i * 3 + 2] = z;
    pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
    phase[i] = hash(i * 11.3 + 4) * TAU;
    const nearPc = Math.exp(-Math.hypot(x - pC.x, z - pC.z) * 1.3);
    c.copy(warm).lerp(teal, nearPc * 0.85);
    pCol[i * 3] = c.r; pCol[i * 3 + 1] = c.g; pCol[i * 3 + 2] = c.b;
  }
  const dustGeo = new BufferGeometry();
  dustGeo.setAttribute('position', new BufferAttribute(pPos, 3));
  dustGeo.setAttribute('color', new BufferAttribute(pCol, 3));
  const dustTex = pixelTex(4, 4, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 4, 4); });
  const dust = new Points(dustGeo, new PointsMaterial({
    size: 0.02, map: dustTex, vertexColors: true, transparent: true, opacity: 0.75,
    depthWrite: false, sizeAttenuation: true, fog: false, alphaTest: 0.3,
  }));
  room.add(dust);

  return {
    update(time) {
      const t = time * 0.001;
      holeLight.intensity = 5.4 + 0.4 * Math.sin(t * 0.5);
      pc.light.intensity = 5.4 + 0.6 * Math.sin(t * 2.3) + 0.25 * Math.sin(t * 7.1);
      pc.cursor.visible = Math.floor(t * 2.2) % 2 === 0;
      pc.led.visible = Math.sin(t * 3.1) > -0.6;
      // slow drifting dust
      const arr = dustGeo.attributes.position.array;
      for (let i = 0; i < COUNT; i++) {
        const ph = phase[i];
        arr[i * 3] = base[i * 3] + Math.sin(t * 0.21 + ph) * 0.12;
        arr[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * 0.33 + ph * 1.7) * 0.1;
        arr[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * 0.17 + ph) * 0.1;
      }
      dustGeo.attributes.position.needsUpdate = true;
    },
  };
}
