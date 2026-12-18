// Cozy tree-hollow hub: a safe, warm round room inside a giant tree trunk.
// Collision is a ring of boxes (buildHubWorld); the visuals, lights and the
// two exits filled with black fog are set up in setupHub(scene). No exterior.
import {
  BackSide, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, FogExp2,
  Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, PointLight, Quaternion,
  RepeatWrapping, RingGeometry, SphereGeometry, SRGBColorSpace, CanvasTexture, TorusGeometry, Vector3,
} from 'three';
import { Box as CollisionBox, World } from './physics.js';

export const HUB_SPAWN = new Vector3(0, 0, 0);
export const HUB_SPAWN_YAW = 0; // look into the room toward the far bark wall
export const HUB_KILL_Y = -15;

const ROOM_R = 7.1;   // visual trunk radius at the floor
const WALL_DIST = 7.42; // collision ring centre line
const SEGMENTS = 18;

// ---------- collision world ----------
export function buildHubWorld() {
  const world = new World();
  world.add(new CollisionBox(new Vector3(0, -0.5, 0), new Vector3(20, 1, 20), new Quaternion(), { name: 'floor' }));
  const q = new Quaternion();
  for (let i = 0; i < SEGMENTS; i++) {
    const a = (i / SEGMENTS) * Math.PI * 2;
    q.setFromAxisAngle(new Vector3(0, 1, 0), -(a + Math.PI / 2));
    world.add(new CollisionBox(
      new Vector3(Math.cos(a) * WALL_DIST, 3.2, Math.sin(a) * WALL_DIST),
      new Vector3(2.75, 7.2, 1.0), q, { name: 'trunk' }));
  }
  return world;
}

// ---------- procedural textures (canvas; browser only) ----------
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

function barkTexture() {
  return canvasTex(512, 512, (g, W, H) => {
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#5c3c22');
    grad.addColorStop(0.5, '#52341d');
    grad.addColorStop(1, '#432a16');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // broad soft vertical streaks (wood fibres)
    for (let i = 0; i < 120; i++) {
      const x0 = rnd() * W, amp = 1.5 + rnd() * 4, freq = 0.006 + rnd() * 0.012, ph = rnd() * 6.28;
      const dark = rnd() < 0.55;
      g.strokeStyle = dark ? `rgba(40,22,10,${0.07 + rnd() * 0.12})` : `rgba(188,140,90,${0.05 + rnd() * 0.09})`;
      g.lineWidth = 2 + rnd() * 6;
      g.beginPath();
      for (let y = -10; y <= H + 10; y += 16) {
        const x = x0 + Math.sin(y * freq + ph) * amp;
        if (y === -10) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    // thin sharp cracks
    for (let i = 0; i < 36; i++) {
      const x0 = rnd() * W, amp = 2 + rnd() * 5, freq = 0.01 + rnd() * 0.02, ph = rnd() * 6.28;
      g.strokeStyle = `rgba(28,15,7,${0.16 + rnd() * 0.18})`;
      g.lineWidth = 0.8 + rnd() * 1.4;
      g.beginPath();
      const y0 = rnd() * H, span = 60 + rnd() * 160;
      for (let y = y0; y <= y0 + span; y += 10) {
        const x = x0 + Math.sin(y * freq + ph) * amp;
        if (y === y0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    // fine grain
    for (let i = 0; i < 1400; i++) {
      const x = rnd() * W, y = rnd() * H;
      g.fillStyle = rnd() < 0.5 ? `rgba(30,17,8,${0.05 + rnd() * 0.08})` : `rgba(200,150,100,${0.03 + rnd() * 0.06})`;
      g.fillRect(x, y, 1 + rnd() * 1.5, 3 + rnd() * 9);
    }
    // subtle knots
    for (let i = 0; i < 3; i++) {
      const kx = 60 + rnd() * (W - 120), ky = 80 + rnd() * (H - 160), r = 10 + rnd() * 10;
      for (let k = 3; k >= 1; k--) {
        g.strokeStyle = `rgba(34,18,8,${0.10 + 0.06 * k})`;
        g.lineWidth = 1.6;
        g.beginPath(); g.ellipse(kx, ky, r * k / 3, r * k / 1.9, 0, 0, 6.283); g.stroke();
      }
      g.fillStyle = 'rgba(30,16,7,0.35)';
      g.beginPath(); g.ellipse(kx, ky, r * 0.3, r * 0.24, 0, 0, 6.283); g.fill();
    }
  }, [2, 1]);
}

function mossTexture() {
  return canvasTex(512, 512, (g, W, H) => {
    const cx = W / 2, cy = H / 2;
    const base = g.createRadialGradient(cx, cy, 10, cx, cy, W * 0.52);
    base.addColorStop(0, '#6a6a3a');
    base.addColorStop(0.45, '#55562f');
    base.addColorStop(0.8, '#40361f');
    base.addColorStop(1, '#2c2214');
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    let seed = 21;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // soft moss patches and earth mottling
    for (let i = 0; i < 420; i++) {
      const x = rnd() * W, y = rnd() * H;
      const d = Math.hypot(x - cx, y - cy) / (W * 0.5);
      if (d > 1.02) continue;
      const r = 3 + rnd() * 16;
      const moss = rnd() < 0.6 - d * 0.25;
      g.fillStyle = moss ? `rgba(112,132,60,${0.10 + rnd() * 0.16})` : `rgba(74,52,30,${0.10 + rnd() * 0.18})`;
      g.beginPath(); g.ellipse(x, y, r, r * (0.6 + rnd() * 0.5), rnd() * 3.14, 0, 6.283); g.fill();
    }
    // tiny fallen leaves / twigs
    for (let i = 0; i < 90; i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * W * 0.46;
      const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
      g.save(); g.translate(x, y); g.rotate(rnd() * 6.283);
      g.fillStyle = rnd() < 0.5 ? 'rgba(168,120,52,0.35)' : 'rgba(92,60,30,0.35)';
      g.beginPath(); g.ellipse(0, 0, 2 + rnd() * 4, 1 + rnd() * 2, 0, 0, 6.283); g.fill();
      g.restore();
    }
  });
}

function canopyTexture() {
  return canvasTex(512, 256, (g, W, H) => {
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#2a1c10');
    grad.addColorStop(1, '#3b2a16');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    let seed = 33;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * W, y = rnd() * H, r = 10 + rnd() * 26;
      const g1 = rnd() < 0.5;
      g.fillStyle = g1 ? `rgba(86,96,42,${0.12 + rnd() * 0.16})` : `rgba(34,24,12,${0.15 + rnd() * 0.2})`;
      g.beginPath(); g.ellipse(x, y, r, r * 0.62, rnd() * 3.14, 0, 6.283); g.fill();
    }
  }, [3, 1]);
}

function fogTexture() {
  return canvasTex(256, 256, (g, W, H) => {
    const grad = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    grad.addColorStop(0, '#000000');
    grad.addColorStop(0.62, '#000000');
    grad.addColorStop(0.86, '#0b0805');
    grad.addColorStop(1, '#1d130b');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
  });
}

// ---------- hub visuals + lights ----------
export function setupHub(scene) {
  scene.background = new Color(0x000000);
  scene.fog = new FogExp2(0x120b07, 0.03);

  scene.add(new HemisphereLight(0xffd7a3, 0x3a2413, 1.5));
  const fill = new DirectionalLight(0xffe0b0, 0.35);
  fill.position.set(2, 6, 3);
  scene.add(fill);

  const room = new Group();
  scene.add(room);

  // trunk wall (inside face) with bark
  const barkMat = new MeshLambertMaterial({ map: barkTexture(), side: BackSide });
  const trunk = new Mesh(new CylinderGeometry(6.0, ROOM_R, 6.7, 64, 6, true), barkMat);
  trunk.position.y = 3.35;
  room.add(trunk);

  // mossy floor
  const floor = new Mesh(new CircleGeometry(ROOM_R + 0.06, 64), new MeshLambertMaterial({ map: mossTexture() }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.005;
  room.add(floor);

  // canopy dome overhead
  const canopy = new Mesh(
    new SphereGeometry(7.05, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new MeshLambertMaterial({ map: canopyTexture(), side: BackSide }));
  canopy.scale.y = 0.26;
  canopy.position.y = 5.15;
  room.add(canopy);

  // soft skylight opening in the canopy
  const glowMat = new MeshBasicMaterial({ color: 0xffe2ac, fog: false });
  const skylight = new Mesh(new CircleGeometry(1.25, 40), glowMat);
  skylight.rotation.x = Math.PI / 2;
  skylight.position.y = 6.6;
  room.add(skylight);
  const halo = new Mesh(new RingGeometry(1.25, 2.0, 40), new MeshBasicMaterial({
    color: 0xffc87a, transparent: true, opacity: 0.28, side: DoubleSide, fog: false,
  }));
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 6.58;
  room.add(halo);

  // exits: dark archways filled with black fog (no exterior modelled)
  const fogMat = new MeshBasicMaterial({ map: fogTexture(), fog: false });
  const frameMat = new MeshLambertMaterial({ color: 0x452b17 });
  const EXITS = [0, Math.PI / 2];
  for (const a of EXITS) {
    const d = new Vector3(Math.sin(a), 0, -Math.cos(a));
    const arch = new Mesh(new CircleGeometry(1, 40), fogMat);
    arch.scale.set(1.5, 2.0, 1);
    arch.position.copy(d).multiplyScalar(6.72).setY(2.04);
    arch.rotation.y = -a;
    room.add(arch);

    const rim = new Mesh(new TorusGeometry(1, 0.14, 8, 48), frameMat);
    rim.scale.set(1.6, 2.1, 1.6);
    rim.position.copy(d).multiplyScalar(6.66).setY(2.04);
    rim.rotation.y = -a;
    room.add(rim);

    // rough knots/roots around the opening
    for (let i = 0; i < 5; i++) {
      const ang = -1.2 + i * 0.62;
      const knot = new Mesh(new SphereGeometry(0.16 + (i % 2) * 0.07, 8, 6), frameMat);
      knot.position.copy(d).multiplyScalar(6.66)
        .add(new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(Math.sin(ang) * 1.75))
        .setY(2.04 + Math.cos(ang) * 2.25);
      knot.scale.set(1.4, 1.0, 0.8);
      knot.rotation.y = -a;
      room.add(knot);
    }
  }

  // hanging warm lanterns
  const lanternMat = new MeshBasicMaterial({ color: 0xffd79a, fog: false });
  const stringMat = new MeshLambertMaterial({ color: 0x2e1d10 });
  const lanterns = [];
  const spots = [[-2.3, 3.7, -1.3], [2.5, 3.35, -0.4], [0.4, 4.15, 2.6]];
  for (const [x, y, z] of spots) {
    const pivot = new Group();
    pivot.position.set(x, 5.35, z);
    const len = 5.35 - y;
    const string = new Mesh(new CylinderGeometry(0.012, 0.012, len - 0.1, 5), stringMat);
    string.position.y = -(len - 0.1) / 2 - 0.11;
    pivot.add(string);
    const orb = new Mesh(new SphereGeometry(0.12, 12, 8), lanternMat);
    orb.position.y = -(len - 0.11);
    orb.scale.y = 1.25;
    pivot.add(orb);
    const phase = lanterns.length * 2.1 + 0.4;
    pivot.userData = { orb, phase, baseY: pivot.position.y };
    room.add(pivot);
    lanterns.push(pivot);
  }

  // lights: skylight wash + lantern light pools (warm, gentle breathing only)
  const skyLight = new PointLight(0xffd193, 60, 28, 1.8);
  skyLight.position.set(0, 5.1, 0);
  scene.add(skyLight);
  const lampA = new PointLight(0xffb469, 16, 13, 1.8);
  lampA.position.set(-2.3, 3.1, -1.3);
  scene.add(lampA);
  const lampB = new PointLight(0xffaa60, 13, 12, 1.8);
  lampB.position.set(2.5, 2.8, -0.4);
  scene.add(lampB);

  return {
    update(time) {
      const t = time * 0.001;
      for (const p of lanterns) {
        p.rotation.z = Math.sin(t * 0.5 + p.userData.phase) * 0.045;
        p.rotation.x = Math.cos(t * 0.4 + p.userData.phase) * 0.035;
      }
      skyLight.intensity = 58 + 5 * Math.sin(t * 0.35);
      lampA.intensity = 15 + 2.2 * Math.sin(t * 0.8 + 1);
      lampB.intensity = 12.5 + 2.0 * Math.sin(t * 0.65 + 2.4);
    },
  };
}
