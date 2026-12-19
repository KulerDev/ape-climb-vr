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
    the left hand (the back of the left hand faces `-X_grip`).
  - `+Y_grip` points roughly toward the wrist/arm.
  - `-Z_grip` runs along the handle toward the thumb.
  - Default holding pose (controllers pointing ahead): palms face inward,
    backs outward, fingers point forward/down, thumbs sit inner/up.
- **Anatomical hand frame** used by the hand meshes (both hands share one
  rig-frame geometry; the right hand is the mirror image in world space):
  - `+x` across the palm (`+x` = thumb side for the left hand, pinky side
    for the right hand).
  - `+y` out of the back of the hand (palm faces `-y`).
  - `+z` toward the wrist (fingers point `-z`).
- `HAND_TURN = 0.52` rad (~30°) is the deliberate inward turn of the whole
  hand inside grip space: `HAND_RIG_QUAT[side] = TURN * baseRigQuat(side)`
  where `TURN` is rotation about `+X_grip` by `HAND_TURN` and the unturned
  baseline mapping is
  - right: `(x, y, z)_grip = (y_anat, z_anat, x_anat)`
  - left: `(x, y, z)_grip = (-y_anat, z_anat, -x_anat)`
  With the hand flat palm-down the turned rig points the fingers straight
  ahead with the thumb toward the midline, while the unturned baseline would
  toe each hand outward by `HAND_TURN` (left hand swings right, right hand
  swings left). `rig.quaternion` is set to this in `_makeArm`; the `hand`
  group itself still copies the controller grip quaternion 1:1.
- `gripQuatForHandFrame(side, anatFrame = identity)` returns the controller
  grip-space quaternion that puts the hand's anatomical frame at
  `anatFrame` in tracking/world space (identity = palm flat facing down,
  fingers straight forward along `-Z`, thumb toward the midline). Tests and
  the preview lab use it to build the palm-down floor pose.
- `WRIST_ANAT = (0, 0.0025, 0.1015)` is the anatomical point where the open
  end of the forearm tube sits, a short span behind the palm's wrist cut
  plane (`WRIST_CUT_Z = 0.0855`). `WRIST_LOCAL[side]` is that point rotated
  into grip space: left `(-0.0025, 0.0881, 0.0504)`, right
  `(0.0025, 0.0881, 0.0504)`.
  `wrist = handPos + WRIST_LOCAL[side]` rotated by the hand's grip quaternion.

### Arm tube

- Each arm is **one seamless tube** (no shoulder/elbow balls, no separate
  forearm): rounded shoulder cap → upper arm → quadratic-Bezier rounded elbow
  → forearm ending in an **open wrist ring**. It is rebuilt every frame in
  `_rebuildArm(arm)`. There is no rounded wrist tip; the palm connection is
  the dynamic wrist bridge below.
- Nominal segments: `ARM_SEGMENTS.upper = 0.30`, `ARM_SEGMENTS.forearm = 0.32`
  (`REST_REACH = 0.62`). Past rest reach both segments stretch together.
- Elbow direction is the shoulder→wrist line rotated toward `ELBOW_POLES`
  (out to the side and slightly down/back) by an analytic bend angle
  (`BEND_NEAR = 1.75` when folded, `BEND_FAR = 0.20` when stretched,
  `BEND_CURVE = 1.6`). `ELBOW_ROUNDING = 0.085` makes the rounded corner.
- Radius profiles (`UPPER_RADIUS_PROFILE`, `FOREARM_RADIUS_PROFILE`) are
  interpolated with a shape-preserving cubic (PCHIP, `makeRadiusCurve`) to
  avoid ring-shaped bulges. `FOREARM_RADIUS_PROFILE` ends with a gentle
  taper: `0.0635` max swell → `0.0524` at 0.80 → `0.0499` at 0.92 →
  `WRIST_RADIUS = 0.0490 m`, matched to the hand's wrist opening.
- Tessellation: `RADIAL_SEGMENTS = 36`, 46 rings (`CAP_RINGS = 6`,
  `UPPER_RINGS = 12`, `CORNER_RINGS = 14`, `FOREARM_RINGS = 14`) plus one
  shoulder pole. The `+1` duplicated seam vertex gets `u = j / 36`; after
  `computeVertexNormals()` the seam normals are welded so there is no
  shading line.
- Framing: parallel-transport frame along the centreline; `_U` is initialised
  from yaw-rotated world up projected perpendicular to the first tangent.
  `mesh.frustumCulled = false`, `mesh.matrixAutoUpdate = false`.
- UV `v` is cumulative arc length / `REST_REACH`; `u` runs around the tube.
  `makeFurTexture()` builds a 128×256 canvas of strands (returns `null` in
  Node because there is no `document`), with wrap-safe strands and
  `repeat.set(2, 3)`.
- `arm.ringCenters` holds `RING_COUNT` ring centres followed by the shoulder
  pole (`RING_POLE_SHOULDER = RING_COUNT`, `ringRadii[RING_POLE_SHOULDER] =
  0`). `arm.ringRadii` mirrors this (`RING_COUNT + 1` entries). The last ring
  centre is exactly `arm.wrist`. Keep this layout if you edit tests.

### Dynamic wrist bridge

- `wrist-<side>` is an open-ended, 6-ring dynamic skin strip between the
  forearm's last ring and the palm wrist cut contour. It lives under `root`
  beside the arm mesh and hand group, in world space, sharing `furMat`.
- `HAND_WRIST_LOOP` stores the 82 unique palm cut-contour vertices
  (`[x, y, nx, ny, nz]`, canonical left frame, cut at `WRIST_CUT_Z = 0.0855`).
  `BRIDGE_ANGLES` is the sorted union of 36 arm-ring angles and the 82 polar
  angles of the contour vertices around `(0, WRIST_LOOP_CENTER_Y)`;
  `sampleWristLoop(theta)` interpolates along the closed contour (including
  the wrap segment across `+x`). Ring 0 matches forearm ring vertices and
  their UVs; ring 5 lands on the palm cut vertices and their UVs. There are
  `BRIDGE_COLS = 119` columns with the first column duplicated at the seam
  (`theta = 2π`, `u = 1`), and 5 spans (`BRIDGE_STEPS = 5`). Middle rings
  get a tiny outward bulge (`0.0007 m`).
- `_rebuildWristBridge(arm)` recomputes bridge positions/UVs and vertex
  normals every frame. Normals at ring 0 are matched to the arm ring and at
  ring 5 to the nearest palm boundary vertex; duplicated seam columns are
  welded. Hand fur UV `V` is shifted each frame by
  `arm.wristArcV + WRIST_ANAT.z / REST_REACH` (stored base V in
  `geo.userData.furBaseV`) so the palm starts exactly at the bridge's last
  ring.
- Wrist bending stretches one side and compresses/folds the other like skin
  while both joins remain continuous. There is deliberately **no separate fur
  cuff, capsule or fist blob**.

### Hand geometry

- **Sculpted hand mesh baked in `src/handData.js` (no procedural palm or
  capsule digits).** `HAND_PIECES` holds `palm`, `pinkie` (finger 0),
  `index` (finger 1) and `thumb`; each vertex is
  `[x, y, z, nx, ny, nz, u, v]` (the stored `u, v` are legacy and unused;
  `buildHandPieceGeometry` projects shared fur UVs instead). Digit vertices
  are relative to their knuckle pivot; the palm is absolute. The right hand
  is the mirror image (x mirrored, normals x mirrored, triangle winding
  swapped).
- **Piece stats (left/right identical by mirror):** 1552 triangles / 1120
  duplicated-corner vertices per hand:
  - `palm` — 392 vertices, 472 triangles, bounds x -0.0527..0.0543,
    y -0.0473..0.0503 (after lift/bend), z -0.0679..0.0855, pivot at rig
    origin. The wrist cut contour has 82 unique vertices at z = 0.0855.
  - `pinkie` = finger 0 (lateral/pinkie side) — 208 vertices, 316 triangles,
    pivot (x -0.0231, y 0.001, z -0.0456) on the left hand, mirrored to
    +0.0231 on the right.
  - `index` = finger 1 (medial/thumb side) — 242 vertices, 370 triangles,
    pivot (x +0.0231, y 0.001, z -0.0456) on the left, mirrored to -0.0231
    on the right.
  - `thumb` — 278 vertices, 394 triangles, pivot (x +0.041, y -0.0048,
    z +0.0195) on the left, mirrored to -0.041 on the right.
  The piece split boundaries are not clean edge loops (digit pieces include
  some palm-base triangles), which is fine while the pivots are unrotated.
  Before adding finger bending, re-split the mesh along clean knuckle/web
  boundaries or add blended weights so rotating a digit does not open seams.
- **Rig structure:** rig children per hand are `palm-<side>`,
  `finger-pivot-<side>-<i>` (`i = 0, 1`) each containing
  `finger-<side>-<i>`, and `thumb-pivot-<side>` containing `thumb-<side>`
  (4 children per hand). Pivots are real `Group`s with **zero rest
  rotation** — rotating them is the later finger-bending stage. `root`
  children per side are `arm-<side>`, `wrist-<side>` and `hand-<side>`
  (6 root children total).
- **Static curl for floor contact (smooth, baked):** `buildHandPieceGeometry`
  applies the same smooth position-based deformation to every vertex in the
  hand frame (`bendFingerVertex`): `HAND_LIFT_Y = 0.001` lifts the whole hand
  +1 mm, `THUMB_LIFT = 0.150` rad softly rotates the outer thumb (weight
  ramping in x from `THUMB_LIFT_X0 = 0.050` to `THUMB_LIFT_X1 = 0.070`) up
  around the thumb base, and fingers bend toward the palm with angle ramping
  from 0 at the knuckle line `FINGER_HINGE_Z` over `FINGER_BEND_SPAN = 0.065`,
  split pinkie/index across x = 0 over `±FINGER_BEND_X = 0.006` with
  `FINGER_BEND = { pinkie: -0.081, index: -0.050 }`. Because the deformation
  depends only on rest position, shared vertices between pieces move
  identically and no cracks appear.
- **Material and texture:** one shared material for the entire limb:
  `this.furMat = new MeshLambertMaterial({ color: FUR_COLOR, map: furTex,
  side: DoubleSide })` with `FUR_COLOR = 0x5c4737`, where `makeFurTexture()`
  returns the procedural strand `CanvasTexture` in a browser and `null` in
  Node. Arm, wrist bridge, palm, fingers and thumb all use `this.furMat`
  (`this.handMat` is only an alias for compatibility; there is no separate
  hand material or image asset). `DoubleSide` is required because some palm
  triangles wind inward. `HAND_COLOR` is an alias of `FUR_COLOR`.
  `buildHandPieceGeometry` projects fur UVs around the wrist axis at the
  same physical scale as the arm (`u = angle / 2π`, `v = -z / REST_REACH`,
  shifted at runtime to the forearm ring's `V`), so the strands run
  continuously from forearm through wrist and palm toward the fingers.
- **Floor contact values** (palm flat at `handPos.y = 0.05`, measured by
  `test/model.test.mjs`): fingertips `y ≈ 0.0000 m` (lateral finger) and
  `-0.0002 m` (medial finger); palm `≈ 0.0027 m`; wrist bridge `≈ 0.0027 m`;
  thumb `≈ 0.0069 m`; forearm tube `≈ 0.0367 m`. The fingers are the contact
  surface; the palm/bridge clear them by >2 mm. If you change `FINGER_BEND`,
  `HAND_LIFT_Y`, `THUMB_LIFT`, `WRIST_ANAT` or the bridge, rerun the
  floor-contact test and re-check these numbers.

## Tests

```sh
npm test           # 27 Node tests: 19 physics/locomotion + 8 model
npm run test:e2e   # Playwright + IWER emulated Quest; needs browsers installed
```

- `test/model.test.mjs` (8 tests) covers: shoulders/head yaw only; one
  seamless tube per arm with a real bent elbow and open wrist; stretching,
  snap turns, and floor contact; the hand rigs' deliberate inward
  `HAND_TURN`; the sculpted fur hand anatomy (arm, wrist bridge, palm, two
  knuckle-pivoted fingers and base-pivoted thumb all share `furMat` and have
  finite unit normals + in-scale fur UVs; zero rest pivot rotations; palm
  ~0.107 × 0.153 m with wrist contour at z = 0.0855 matching the forearm
  radius; two fingers on lateral/medial sides reaching past -0.10 m; a wide
  medial thumb; left and right palms exact mirrors); the palm-down push-off
  pose where fingertips are the lowest surface at `y ≈ 0`, the palm, wrist
  bridge, thumb and forearm stay above; and the wrist bridge folding like
  skin when the hand bends relative to the forearm.
- `assertGlued()` checks physics-hand attachment, the hand group copying the
  controller quaternion 1:1, finite positions/normals, unit normals, smooth
  ring steps/radii, the tube ending exactly at the wrist ring, and the wrist
  bridge matching the arm's last ring and the palm cut contour vertex-for-
  vertex and UV-for-UV. When changing hand/arm geometry, update tests
  deliberately (do not just delete failing assertions).
- Quick visual checks can be done in a temporary local preview harness with
  poses `photo`, `floor`, etc. and close-up camera views. The harness is
  **not** part of the repository; if you recreate one, always cache-bust ES
  module imports (`?v=Date.now()`), because a plain static server may serve
  stale modules.
- Agents cannot verify on a real headset; report honestly that only Node
  tests/preview were run, and let the owner confirm in Quest 3.

## Recent decisions log

- `386792d` — first hand-rig pass: anatomical frame → WebXR grip space,
  palms face inward; first continuous tube arm with fur texture.
- `575174a` — replaced the spherical fist + separate fur cuff with a flat
  superellipse palm, 3 front fingers + 1 large thumb, and buried the forearm
  tube tip inside the palm heel.
- `02944a2` — docs commit: added the AGENTS.md handoff notes.
- `89fcaa3` — hand/arm material unified and hands turned inward by
  `HAND_TURN = 0.52`; procedural palm and two thumbs recoloured in fur.
- `17e299b` — sculpted hand mesh from `handData.js` split into palm, two
  fingers and a thumb under the existing pivot groups; `WRIST_ANAT` moved to
  `(0, 0.0025, 0.083)` with the rounded forearm tip buried behind the palm
  heel; hand used a separate recoloured hand texture `handMat` at that point.
- **Current rework (fur unification + wrist skin bridge):** hands now use
  the **same `furMat` and procedural fur texture** as the arms (no separate
  hand material, texture or image asset); hand UVs are projected in the same
  physical scale/direction as the arm; the forearm tube has no rounded tip
  and ends at `WRIST_ANAT = (0, 0.0025, 0.1015)`; a dynamic `wrist-<side>`
  bridge connects the open wrist ring to the palm's cut contour and folds
  like skin when the wrist bends, so arm + palm are one continuous limb with
  no cuff seam. Floor contact remains fingertips-first (`0.0000` /
  `-0.0002` m below palm `0.0027`, thumb `0.0069`, bridge `0.0027`, arm
  `0.0367` at handPos.y = 0.05). Finger-bending animation is still **not**
  implemented (pivot groups remain ready). Tests updated to 8 model tests
  (27 total). Verified only with Node tests and local browser preview
  renders — **not on a real headset**, the owner confirms on Quest 3.
- **Live site (GitHub Pages):** the game is served from
  **https://kulerdev.github.io/ape-climb-vr/** (Pages rebuilds from `main`
  ~30–60 s after a push). The old **https://wx1935393.github.io/ape-climb-vr/**
  is a separate, outdated copy and must not be linked. GitHub Pages sends
  `Cache-Control: max-age=600`, so a Quest Browser that loaded the previous
  build can keep showing it for up to ~10 minutes after a push (even on
  reload), plus the build lag. When the owner reports "nothing changed",
  first confirm which URL they opened and have them reload/reopen the tab
  after the cache has expired (or clear site data).
- Known simplifications: fingers are static (no finger tracking, pivots
  unrotated); hand piece boundaries are not clean loops yet; no body or head
  mesh yet; `makeFurTexture` is canvas-only.
