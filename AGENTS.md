# AGENTS.md — notes for future agents

Handoff notes for anyone (human or AI) changing this repository. Read this
before touching `src/model.js`, the locomotion code, or the publishing setup.

## What this project is

`KulerDev/ape-climb-vr` is a browser WebXR game (Quest Browser) with
Gorilla-Tag-style arm locomotion: there is no joystick movement, you push off
the floor/walls with your physical hands. The repo owner tests on a Quest 3;
agents normally verify only with the Node tests and a local browser preview.

## Hard boundaries

- **Do not change movement/locomotion semantics for visual work.**
  `src/player.js` is a line-by-line port of GorillaLocomotion's `Player.cs`,
  and `src/physics.js` reproduces Unity/PhysX cast semantics. For an
  arm/hand visual task, treat `src/player.js`, `src/physics.js`, `src/main.js`
  and `src/map.js` as read-only unless the task explicitly asks for physics
  or gameplay changes.
- The visible hands must stay glued to the collision hands:
  `player.lastLeftHandPosition` / `player.lastRightHandPosition`, with
  orientation `player.rotation * player.leftLocalQuat/rightLocalQuat` (the
  WebXR grip pose). What the player sees is what they push off with.
- Known project state is published to `main`. Keep commits focused: model +
  model tests + README in one commit, agent docs separately. Never commit
  credentials, tokens, or local preview harnesses.

## Model overview (`src/model.js`)

`GorillaModel.update(player)` only reads the player; it never writes to the
locomotion state. `setVisible` toggles `root.visible`.

### Frames and axes

- World / tracking frame: `+X` right, `+Y` up, `-Z` forward.
- Shoulders: `SHOULDERS` relative to head centre (7.5 cm below, 20.5 cm to
  the side, 4 cm behind); they follow head **yaw only** so head pitch/roll
  never rolls the arms.
- WebXR **grip space** anatomy (same for both hands when controllers point
  forward; from WebXR spec and Meta `gripOffsetMatrix` for oculus-touch-v3):
  - `+X_grip` points out of the back of the right hand and out of the palm of
    the left hand (equivalently, the back of the left hand faces `-X_grip`).
  - `+Y_grip` points roughly toward the wrist/arm.
  - `-Z_grip` runs along the handle toward the thumb.
  - Default holding pose (controllers pointing ahead): right palm faces
    `-X` (inward, left), left palm faces `+X` (inward, right), backs face
    outward, fingers point forward/down, thumbs sit inner/up.
- **Anatomical hand frame** used by the hand meshes:
  - `+x` across the knuckles (thumb side for the left hand, pinky side for
    the right hand; `medial = +1` left, `-1` right).
  - `+y` out of the back of the hand (palm faces `-y`).
  - `+z` toward the wrist (fingers point `-z`).
- `handRigQuaternion(side)` maps anatomical → grip space:
  - right: `(x, y, z)_grip = (y_anat, z_anat, x_anat)`
  - left: `(x, y, z)_grip = (-y_anat, z_anat, -x_anat)`
  - In grip-space tests, `handFrame()` reads back/palm/knuckles/wrist/thumb
    directions from the rig's world quaternion.
- `WRIST_LOCAL[side]` is the grip-space point where the forearm tube meets
  the palm heel: left `(-0.002, 0.038, 0)`, right `(0.002, 0.038, 0)`
  (anatomical `(0, +0.002, +0.038)` for both hands).
  `wrist = handPos + WRIST_LOCAL[side]` rotated by the hand's grip quaternion.

### Arm tube

- Each arm is **one seamless tube** (no shoulder/elbow balls, no separate
  forearm): rounded shoulder cap → upper arm → quadratic-Bezier rounded elbow
  → forearm → rounded wrist tip. It is rebuilt every frame in
  `_rebuildArm(arm)`.
- Nominal segments: `ARM_SEGMENTS.upper = 0.30`, `ARM_SEGMENTS.forearm = 0.32`
  (`REST_REACH = 0.62`). Past rest reach both segments stretch together.
- Elbow direction is the shoulder→wrist line rotated toward `ELBOW_POLES`
  (out to the side and slightly down/back) by an analytic bend angle
  (`BEND_NEAR = 1.75` when folded, `BEND_FAR = 0.20` when stretched,
  `BEND_CURVE = 1.6`). `ELBOW_ROUNDING = 0.085` makes the rounded corner.
- Radius profiles (`UPPER_RADIUS_PROFILE`, `FOREARM_RADIUS_PROFILE`) are
  interpolated with a shape-preserving cubic (PCHIP, `makeRadiusCurve`) to
  avoid ring-shaped bulges. Wrist radius is `WRIST_RADIUS = 0.037 m`.
- Tessellation: `RADIAL_SEGMENTS = 36`, 50 rings (`CAP_RINGS = 6`,
  `UPPER_RINGS = 12`, `CORNER_RINGS = 14`, `FOREARM_RINGS = 14`,
  `TIP_RINGS = 4`) plus two end poles. The `+1` duplicated seam vertex gets
  `u = j / RADIAL_SEGMENTS`; after `computeVertexNormals()` the two seam
  normals are averaged/welded so there is no shading line.
- Framing: parallel-transport frame along the centreline; `_U` is initialised
  from yaw-rotated world up projected perpendicular to the first tangent.
  `mesh.frustumCulled = false`, `mesh.matrixAutoUpdate = false`.
- UV `v` is cumulative arc length / `REST_REACH`; `u` runs around the tube.
  `makeFurTexture()` builds a 128×256 canvas of strands (returns `null` in
  Node because there is no `document`), with wrap-safe strands and
  `repeat.set(2, 3)`.
- `arm.ringCenters` holds `RING_COUNT` ring centres followed by the shoulder
  pole and wrist pole (`RING_POLE_SHOULDER = RING_COUNT`,
  `RING_POLE_WRIST = RING_COUNT + 1`); `arm.ringRadii` mirrors this. Keep
  this layout if you edit tests or geometry.
- **Hand fusion:** the tube's last rings continue past `WRIST_LOCAL` by
  `WRIST_RADIUS` along the forearm direction; that rounded tip is buried
  inside the palm heel. There is deliberately **no fur cuff and no fist
  blob** anymore: the palm wraps the arm tip, so there is no visible gap at
  the wrist. Tests assert the pole is inside the palm geometry's bounding box
  at every tested pose. Do not move the wrist point out of the palm or make
  the palm heel thinner than the wrist radius without revisiting this.

### Hand geometry

- `PALM_GEO` is a static, shared superellipse loft (`PALM_EXPONENT = 2.5`,
  22 rings, 28 radial segments) along anatomical `z` from
  `PALM_HEEL_Z = +0.068` to `PALM_FRONT_Z = -0.058`:
  - `PALM_WIDTH_PROFILE` / `PALM_THICKNESS_PROFILE` are PCHIP curves. The
    heel is thick/round (`~0.082 m` thick, `~0.102 m` wide) to enclose the
    forearm tube; the front half flattens to roughly `0.04–0.055 m` thick.
  - The palm mesh is centred at anatomical `(0, +0.002, 0)` which matches
    the small `+y` offset in `WRIST_LOCAL`.
- **Three front fingers** (`FINGERS`): `x = -0.032, 0, +0.032`, straight
  capsule lengths `0.055, 0.067, 0.055 m`, radius `0.0155`; outer fingers
  splay outward, all curl gently toward the palm (`-y`). Pivots start at
  `z = -0.040` (inside the palm edge) so they are part of the hand, not
  floating sticks. Names: `finger-pivot-<side>-<i>` with mesh
  `finger-<side>-<i>`.
- **One big thumb**: radius `0.020`, straight length `0.052`, base at
  `medial * 0.050, +0.002, -0.014`, yawed inward by `THUMB_SPLAY = 0.42` and
  curled toward the palm by `THUMB_CURL = 0.24`. Names:
  `thumb-pivot-<side>` / `thumb-<side>`.
- `makeDigitMesh()` points the capsule down `-z` from a pivot: for a
  capsule total length `L = straight + 2r`, the mesh centre sits at
  `(0, -sin(curl) * L/2, -cos(curl) * L/2)` with
  `rotation.x = -PI/2 - curl`.
- Rig children per hand: `palm-<side>`, 3 × `finger-pivot-<side>-<i>`,
  `thumb-pivot-<side>` (5 children total). Tests rely on these names and on
  the absence of `cuff-*`/`fist-*`.
- Hand material `HAND_COLOR = 0x2f2620`, fur `FUR_COLOR = 0x5c4737`.

## Tests

```sh
npm test           # 25 Node tests: 19 physics/locomotion + 6 model
npm run test:e2e   # Playwright + IWER emulated Quest; needs browsers installed
```

- `test/model.test.mjs` covers: shoulders/head yaw only; one seamless tube
  per arm with a real bent elbow; stretching, snap turns, and floor contact;
  palms facing inward / fingers forward for both an unrotated grip frame and
  real Quest forward grip quaternions (oculus-touch-v3 `gripOffsetMatrix`);
  flat palm + exactly three fingers + one thumb + no cuff + forearm tip
  inside the palm.
- When changing hand/arm geometry, update `test/model.test.mjs` deliberately
  (do not just delete failing assertions) and keep `assertGlued()` checking
  physics-hand attachment, finite positions/normals, unit normals, smooth
  ring steps/radii, and wrist-tip burial.
- Quick visual checks were done in a temporary local preview harness with
  poses `forward`, `upright`, `run`, `reach`, `floor` and camera views from
  the player's POV and close-ups. The harness is **not** part of the
  repository; if you recreate one, always cache-bust ES module imports
  (`?v=Date.now()`), because a plain static server may serve stale modules.
- Agents cannot verify on a real headset; report honestly that only Node
  tests/preview were run, and let the owner confirm in Quest 3.

## Recent decisions log

- `386792d` — first hand-rig pass: anatomical frame → WebXR grip space,
  palms face inward; first continuous tube arm with fur texture.
- `575174a` — replaced the spherical fist + separate fur cuff with a flat
  superellipse palm, 3 front fingers + 1 large thumb, and buried the forearm
  tube tip inside the palm heel so the hand moves/reads as the end of the
  arm. Updated model tests to 6 and README to 25 tests. This AGENTS.md was
  added in the following docs-only commit.
- Known simplifications: fingers are static (no finger tracking); no body or
  head mesh yet; `makeFurTexture` is canvas-only.
