// Cozy tree-hollow hub: a small, safe, warm round room sculpted inside a
// giant tree trunk. The room is real geometry (displaced bark wall with carved
// arch openings, lumpy moss floor, leafy canopy with a skylight hole, roots,
// hanging lanterns), not a textured cylinder. Collision is a floor box plus a
// ring of invisible trunk boxes (buildHubWorld). No exterior world: the two
// exits open onto black fog.
import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry,
  DirectionalLight, DoubleSide, FogExp2, Group, HemisphereLight, IcosahedronGeometry, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, PointLight, Quaternion, SphereGeometry, TubeGeometry,
  Vector3,
} from 'three';
import { Box as CollisionBox, World } from './physics.js';

export const HUB_SPAWN = new Vector3(0, 0, 0);
export const HUB_SPAWN_YAW = 0; // look across the small hollow toward the far arch
export const HUB_KILL_Y = -15;

const R0 = 4.25;       // trunk radius at the floor
const RTOP = 3.65;     // trunk radius at the canopy rim
const H = 4.4;         // wall top height
const EXITS = [0, Math.PI / 2]; // angles from -Z toward +X
const EXIT_HALF = 0.85;         // arch half-width
const EXIT_SPRING = 1.85;       // where the round arch begins
const WALL_OFFSET = 0.5;        // collision wall sits just outside the visual wall
const SEGMENTS = 16;

// ---------- collision world ----------
export function buildHubWorld() {
  const world = new World();
  world.add(new CollisionBox(new Vector3(0, -0.5, 0), new Vector3(14, 1, 14), new Quaternion(), { name: 'floor' }));
  const q = new Quaternion();
  const dist = R0 + WALL_OFFSET;
  for (let i = 0; i < SEGMENTS; i++) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    q.setFromAxisAngle(new Vector3(0, 1, 0), -(a + Math.PI / 2));
    world.add(new CollisionBox(
      new Vector3(Math.cos(a) * dist, 3.0, Math.sin(a) * dist),
      new Vector3(1.95, 6.0, 1.0), q, { name: 'trunk' }));
  }
  return world;
}

// ---------- sculpted hollow geometry helpers ----------
const dir = (a, out = new Vector3()) => out.set(Math.sin(a), 0, -Math.cos(a));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Bark wall radius: tapered trunk, vertical ribs, root flare near the floor.
function wallR(a, y) {
  const base = R0 + (RTOP - R0) * Math.min(1, y / H);
  const ribs = 0.125 * Math.sin(a * 7 + 0.5 * Math.sin(y * 1.4))
    + 0.075 * Math.sin(a * 13 + 1.6 + y * 0.9)
    + 0.06 * Math.sin(a * 3 + 1.1 + y * 0.35)
    + 0.03 * Math.sin(a * 31 + y * 3.1 + 0.6);
  return base + ribs + 0.20 * Math.exp(-y * 1.5);
}

// Height of the arch opening at a given angle, or 0 if the wall is solid there.
function openingYMin(a) {
  for (const ea of EXITS) {
    const d = wrapPi(a - ea);
    const x = R0 * Math.sin(d);
    if (Math.abs(d) < Math.PI / 2 && Math.abs(x) < EXIT_HALF) {
      return EXIT_SPRING + Math.sqrt(EXIT_HALF * EXIT_HALF - x * x);
    }
  }
  return 0;
}

// Point on the inner wall surface at horizontal offset x from the exit centre.
function wallPoint(ea, x, y, offset = 0.04) {
  let a = ea + Math.asin(clamp(x / R0, -0.99, 0.99));
  a = ea + Math.asin(clamp(x / wallR(a, y), -0.99, 0.99));
  const p = dir(a).multiplyScalar(wallR(a, y) + offset);
  p.y = y;
  return p;
}

function makeWallGeometry() {
  const N = 200, M = 14;
  const pos = [], col = [], idx = [];
  const cDark = new Color(0x2c1a0b), cLight = new Color(0x9a6a40), cMoss = new Color(0x55612c), c = new Color();
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const yMin = openingYMin(a);
    for (let j = 0; j <= M; j++) {
      const y = yMin + (H - yMin) * (j / M);
      const r = wallR(a, y);
      const p = dir(a).multiplyScalar(r);
      pos.push(p.x, y, p.z);
      // bark colour from the rib pattern: dark crevices, warm ridges, moss low down
      const n = 0.5 + 0.36 * Math.sin(a * 7 + 0.5 * Math.sin(y * 1.4))
        + 0.20 * Math.sin(a * 13 + 1.6 + y * 0.9) + 0.12 * Math.sin(a * 23 + y * 2.1)
        + 0.08 * Math.sin(a * 31 + y * 3.1 + 0.6);
      c.copy(cDark).lerp(cLight, clamp(n, 0, 1));
      const moss = Math.max(0, 1 - y / 1.3) * (0.42 + 0.3 * Math.sin(a * 5 + 0.7));
      if (moss > 0) c.lerp(cMoss, Math.min(0.55, moss));
      c.multiplyScalar(0.86 + 0.14 * (1 - y / H));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < N; i++) {
    const i1 = (i + 1) % N;
    for (let j = 0; j < M; j++) {
      const a0 = i * (M + 1) + j, a1 = i1 * (M + 1) + j;
      idx.push(a0, a1, a1 + 1, a0, a1 + 1, a0 + 1);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeFloorGeometry() {
  const NR = 26, NC = 64, RMAX = R0 + 0.25;
  const pos = [], col = [], idx = [];
  const cMossA = new Color(0x6c783c), cMossB = new Color(0x57622f), cEarth = new Color(0x3f2d1b), c = new Color();
  const floorY = (r, a) => {
    const edge = clamp((r - 1.6) / 2.6, 0, 1);
    const bumps = 0.02 * Math.sin(a * 6 + r * 2.2) * Math.sin(r * 3.1) + 0.03 * edge * edge * (0.5 + 0.5 * Math.sin(a * 4 + 1.2));
    return Math.max(-0.01, bumps) * clamp((r - 1.0) / 1.2, 0, 1);
  };
  for (let i = 0; i <= NR; i++) {
    const r = RMAX * (i / NR);
    for (let j = 0; j < NC; j++) {
      const a = (j / NC) * Math.PI * 2;
      const p = dir(a).multiplyScalar(r);
      const y = floorY(r, a);
      pos.push(p.x, y, p.z);
      const patchN = 0.5 + 0.3 * Math.sin(a * 3 + r * 1.2) + 0.2 * Math.sin(r * 5.2 + a * 7);
      const edge = clamp((r - 2.6) / 1.8, 0, 1);
      c.copy(cMossA).lerp(cMossB, clamp(patchN, 0, 1)).lerp(cEarth, edge * 0.75);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NC; j++) {
    const j1 = (j + 1) % NC;
    const a0 = i * NC + j, a1 = i * NC + j1, b0 = (i + 1) * NC + j, b1 = (i + 1) * NC + j1;
    idx.push(a0, b0, b1, a0, b1, a1);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function makeCanopyGeometry() {
  const rHole = 0.62, rRim = 3.95, NR = 18, NC = 64;
  const yHole = 5.15, yRim = 4.22;
  const pos = [], col = [], idx = [];
  const cLeafA = new Color(0x3c4a21), cLeafB = new Color(0x2c3718), cBark = new Color(0x3a2815), c = new Color();
  for (let i = 0; i <= NR; i++) {
    const s = i / NR;
    const r = rHole + (rRim - rHole) * s;
    for (let j = 0; j < NC; j++) {
      const a = (j / NC) * Math.PI * 2;
      const bump = (0.07 * Math.sin(a * 8 + s * 5) + 0.05 * Math.sin(a * 15 + 2 * Math.sin(s * 4)) + 0.04 * Math.sin(s * 14 + a * 2)) * (0.35 + 0.65 * s);
      const y = yHole - (yHole - yRim) * Math.pow(s, 1.35) + bump;
      const p = dir(a).multiplyScalar(r);
      pos.push(p.x, y, p.z);
      const leaf = 0.5 + 0.35 * Math.sin(a * 9 + r * 2.6) + 0.15 * Math.sin(a * 17 + r * 4);
      c.copy(cLeafB).lerp(cLeafA, clamp(leaf, 0, 1)).lerp(cBark, clamp(s * 1.1 - 0.25, 0, 0.65));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NC; j++) {
    const j1 = (j + 1) % NC;
    const a0 = i * NC + j, a1 = i * NC + j1, b0 = (i + 1) * NC + j, b1 = (i + 1) * NC + j1;
    idx.push(a0, a1, b1, a0, b1, b0);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// black fog backstop curved behind an exit opening
function makeFogGeometry(ea) {
  const da = Math.asin(EXIT_HALF / R0) + 0.28;
  const r = R0 + 0.6, N = 12, M = 6, y0 = -0.05, y1 = H;
  const pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const a = ea - da + (2 * da) * (i / N);
    const p = dir(a).multiplyScalar(r);
    for (let j = 0; j <= M; j++) pos.push(p.x, y0 + (y1 - y0) * (j / M), p.z);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a0 = i * (M + 1) + j, a1 = (i + 1) * (M + 1) + j;
    idx.push(a0, a1, a1 + 1, a0, a1 + 1, a0 + 1);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setIndex(idx);
  return geo;
}

// ---------- hub visuals + lights ----------
export function setupHub(scene) {
  scene.background = new Color(0x000000);
  scene.fog = new FogExp2(0x140c07, 0.045);

  scene.add(new HemisphereLight(0xffd7a3, 0x3a2413, 1.25));
  const fill = new DirectionalLight(0xffe0b0, 0.3);
  fill.position.set(1.5, 5, 2);
  scene.add(fill);

  const room = new Group();
  scene.add(room);

  // sculpted bark wall
  const wallMat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  room.add(new Mesh(makeWallGeometry(), wallMat));

  // mossy lumpy floor
  const floorMat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  room.add(new Mesh(makeFloorGeometry(), floorMat));

  // leafy canopy with a real hole in the middle for the skylight
  const canopyMat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  room.add(new Mesh(makeCanopyGeometry(), canopyMat));

  // warm skylight seen through the hole
  const skylight = new Mesh(new CircleGeometry(0.78, 32), new MeshBasicMaterial({ color: 0xffe6b8, fog: false }));
  skylight.rotation.x = Math.PI / 2;
  skylight.position.y = 5.28;
  room.add(skylight);

  // a few sculpted foliage clumps hanging under the canopy rim
  const leafMats = [new MeshLambertMaterial({ color: 0x3d4a21, flatShading: true }), new MeshLambertMaterial({ color: 0x2f3a1a, flatShading: true })];
  const clumps = [
    [3.0, 3.95, 0.55], [2.75, 0.7, 0.42], [3.15, 1.8, 0.5], [2.6, 2.9, 0.38], [3.05, 3.7, 0.48],
    [2.85, 4.6, 0.4], [3.2, 5.35, 0.52], [2.55, 5.9, 0.36],
  ];
  clumps.forEach(([r, a, s], i) => {
    const p = dir(a).multiplyScalar(r);
    const m = new Mesh(new IcosahedronGeometry(s, 1), leafMats[i % 2]);
    m.position.set(p.x, 4.05 + 0.14 * Math.sin(a * 3 + i), p.z);
    m.scale.set(1.25, 0.62, 1.25);
    m.rotation.set(a, a * 2, i * 0.7);
    room.add(m);
  });

  // exits: real arch openings carved in the wall, rimmed with thick roots, black fog behind
  const rootMat = new MeshLambertMaterial({ color: 0x6a4527 });
  const fogMat = new MeshBasicMaterial({ color: 0x000000, fog: false, side: DoubleSide });
  for (const ea of EXITS) {
    const pts = [];
    for (let i = 0; i <= 5; i++) pts.push(wallPoint(ea, -EXIT_HALF, EXIT_SPRING * i / 5, 0.06));
    for (let i = 1; i <= 24; i++) {
      const phi = Math.PI * i / 24; // 0 = left spring, π/2 = top, π = right spring
      pts.push(wallPoint(ea, -EXIT_HALF * Math.cos(phi), EXIT_SPRING + EXIT_HALF * Math.sin(phi), 0.06));
    }
    for (let i = 1; i <= 5; i++) pts.push(wallPoint(ea, EXIT_HALF, EXIT_SPRING * (1 - i / 5), 0.06));
    const curve = new CatmullRomCurve3(pts, false, 'centripetal');
    room.add(new Mesh(new TubeGeometry(curve, 96, 0.16, 8, false), rootMat));
    room.add(new Mesh(makeFogGeometry(ea), fogMat));
  }

  // thick roots flowing down the trunk and onto the floor (start buried in the wall, end buried in the floor)
  const rootAngle = (a, y, dr = 0) => {
    const p = dir(a).multiplyScalar(wallR(a, y) + dr);
    p.y = y;
    return p;
  };
  for (const a0 of [2.05, 2.75, 3.55, 4.55, 5.65]) {
    const path = [
      rootAngle(a0 + 0.12, 3.0, 0.5),   // buried in the trunk (outside the wall surface)
      rootAngle(a0 + 0.07, 2.45, 0.24),
      rootAngle(a0 + 0.03, 1.85, 0.06),
      rootAngle(a0, 1.25, 0.05),
      rootAngle(a0 - 0.01, 0.65, 0.03),
      rootAngle(a0 + 0.02, 0.2, 0.02),
      dir(a0 + 0.12).multiplyScalar(3.75).setY(0.06),
      dir(a0 + 0.34).multiplyScalar(3.0).setY(0.03),
      dir(a0 + 0.42).multiplyScalar(2.45).setY(-0.24),
    ];
    const curve = new CatmullRomCurve3(path, false, 'centripetal');
    const tube = new Mesh(new TubeGeometry(curve, 40, 0.11, 6, false), rootMat);
    room.add(tube);
  }

  // hanging warm lanterns
  const lanternMat = new MeshBasicMaterial({ color: 0xffd79a, fog: false });
  const stringMat = new MeshLambertMaterial({ color: 0x2e1d10 });
  const lanterns = [];
  const spots = [[-1.65, 2.55, -0.55], [1.75, 2.35, 0.35], [0.25, 2.85, 1.55]];
  for (const [x, y, z] of spots) {
    const pivot = new Group();
    pivot.position.set(x, 4.85, z);
    const len = 4.85 - y;
    const string = new Mesh(new CylinderGeometry(0.012, 0.012, len - 0.1, 5), stringMat);
    string.position.y = -(len - 0.1) / 2 - 0.11;
    pivot.add(string);
    const orb = new Mesh(new SphereGeometry(0.13, 12, 8), lanternMat);
    orb.position.y = -(len - 0.11);
    orb.scale.y = 1.25;
    pivot.add(orb);
    pivot.userData = { phase: lanterns.length * 2.1 + 0.4 };
    room.add(pivot);
    lanterns.push(pivot);
  }

  // warm lights: skylight wash + two lantern pools (gentle breathing only)
  const skyLight = new PointLight(0xffd193, 26, 16, 1.9);
  skyLight.position.set(0, 4.1, 0);
  scene.add(skyLight);
  const lampA = new PointLight(0xffb469, 8, 9, 1.8);
  lampA.position.set(-1.65, 2.3, -0.55);
  scene.add(lampA);
  const lampB = new PointLight(0xffaa60, 7, 9, 1.8);
  lampB.position.set(1.75, 2.1, 0.35);
  scene.add(lampB);

  return {
    update(time) {
      const t = time * 0.001;
      for (const p of lanterns) {
        p.rotation.z = Math.sin(t * 0.5 + p.userData.phase) * 0.045;
        p.rotation.x = Math.cos(t * 0.4 + p.userData.phase) * 0.035;
      }
      skyLight.intensity = 25 + 2.2 * Math.sin(t * 0.35);
      lampA.intensity = 7.6 + 1.1 * Math.sin(t * 0.8 + 1);
      lampB.intensity = 6.6 + 1.0 * Math.sin(t * 0.65 + 2.4);
    },
  };
}
