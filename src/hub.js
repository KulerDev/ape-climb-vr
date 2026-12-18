// Minimal liminal hub: a huge dark hall with a grid of columns, dead and live
// fluorescent strips, dense fog, a black monolith and a slowly turning ring of
// light. Boxes in HUB build the collision world; setupHub adds the atmosphere
// and the non-colliding ring. Decoration is deliberately minimal.
import {
  Color, DirectionalLight, Euler, FogExp2, Group, HemisphereLight, Mesh,
  MeshBasicMaterial, PointLight, Quaternion, TorusGeometry, Vector3,
} from 'three';
import { Box, World } from './physics.js';

export const HUB_SPAWN = new Vector3(0, 0, 16);
export const HUB_SPAWN_YAW = 0; // look down the hall toward -Z
export const HUB_KILL_Y = -15;

const C = {
  floor: 0x1a1d24,
  ceiling: 0x12141a,
  wall: 0x20242d,
  column: 0x2a2f3b,
  strip: 0xe8eeff,
  monolith: 0x030304,
  slit: 0x8e0f1c,
};

export const HUB = [];
function add(cx, cy, cz, sx, sy, sz, color, extra) {
  HUB.push([cx, cy, cz, sx, sy, sz, color, extra]);
}

// hall: 56 x 72 m, ceiling at 4.8 m
add(0, -0.5, -8, 56, 1, 72, C.floor, { name: 'floor' });
add(0, 5.0, -8, 56, 0.4, 72, C.ceiling);
add(0, 2.5, 27.8, 56, 5, 0.4, C.wall);
add(0, 2.5, -43.8, 56, 5, 0.4, C.wall);
add(-27.8, 2.5, -8, 0.4, 5, 72, C.wall);
add(27.8, 2.5, -8, 0.4, 5, 72, C.wall);

// two rows of columns receding into the fog
for (let z = 22; z >= -38; z -= 7.5) {
  add(-9, 2.4, z, 0.7, 4.8, 0.7, C.column);
  add(9, 2.4, z, 0.7, 4.8, 0.7, C.column);
}

// fluorescent strips on the ceiling; every ninth one is dead
let strip = 0;
for (let z = 20; z >= -38; z -= 6) {
  if (strip++ % 9 === 4) continue;
  add(0, 4.75, z, 0.32, 0.08, 3.2, C.strip, { emissive: 0xc9d8ff });
}

// black monolith with a thin red slit facing the spawn
add(0, 1.7, -18, 1.6, 3.4, 1.6, C.monolith);
add(0, 1.65, -17.16, 0.12, 2.6, 0.06, C.slit, { emissive: 0x6b0a12 });

export function buildHub(map = HUB) {
  const world = new World();
  for (const [cx, cy, cz, sx, sy, sz, color, extra = {}] of map) {
    const q = new Quaternion().setFromEuler(new Euler(
      (extra.rotX || 0) * Math.PI / 180, (extra.rotY || 0) * Math.PI / 180, (extra.rotZ || 0) * Math.PI / 180));
    world.add(new Box(new Vector3(cx, cy, cz), new Vector3(sx, sy, sz), q, { color, ...extra }));
  }
  return world;
}

export function setupHub(scene) {
  scene.background = new Color(0x020308);
  scene.fog = new FogExp2(0x080a12, 0.024);
  scene.add(new HemisphereLight(0x7486a3, 0x12131a, 1.25));
  const pale = new DirectionalLight(0x9fb4d9, 0.55);
  pale.position.set(-8, 18, 10);
  scene.add(pale);

  // ceiling lamps spread down the hall (physical light units in three r155+)
  const lamps = [
    { z: 14, phase: 0.0 },
    { z: 0, phase: 1.7 },
    { z: -14, phase: 3.1 },
  ].map(({ z, phase }) => {
    const lamp = new PointLight(0xd6e4ff, 30, 30, 1.6);
    lamp.position.set(0, 4.3, z);
    lamp.userData.phase = phase;
    scene.add(lamp);
    return lamp;
  });

  const red = new PointLight(0xff1830, 18, 17, 2.0);
  red.position.set(0, 2.0, -17);
  scene.add(red);

  // a thin ring of light far down the hall, barely visible through the fog
  const ringMat = new MeshBasicMaterial({ color: 0x7a5cff });
  const ring = new Mesh(new TorusGeometry(1.9, 0.035, 8, 64), ringMat);
  const ringGroup = new Group();
  ringGroup.position.set(0, 3.0, -34);
  ringGroup.add(ring);
  scene.add(ringGroup);

  return {
    update(time) {
      const t = time * 0.001;
      for (const lamp of lamps) {
        const ph = t + lamp.userData.phase;
        lamp.intensity = 30 + 6 * Math.sin(ph * 1.3) * Math.sin(ph * 0.41);
        if (Math.sin(ph * 31.0) > 0.985) lamp.intensity *= 0.3; // rare flicker
        lamp.color.setHSL(0.58 + 0.06 * Math.sin(ph * 0.17), 0.22, 0.82);
      }
      red.intensity = 16 + 5 * Math.sin(t * 0.8);
      ringGroup.rotation.y = t * 0.15;
      ringGroup.rotation.z = Math.sin(t * 0.1) * 0.35;
      ringMat.color.setHSL(0.72 + 0.08 * Math.sin(t * 0.13), 0.65, 0.55);
    },
  };
}
