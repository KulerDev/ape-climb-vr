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
- **Anatomical hand frame** used by the hand meshes (both hands share one
  rig-frame geometry; the right hand is the mirror image in world space
  because `medial = +1` left / `-1` right places the thumb at `+x` for the
  left hand and `-x` for the right):
  - `+x` across the palm (`+x` = thumb side for the left hand, pinky side
    for the right hand).
  - `+y` out of the back of the hand (palm faces `-y`).
  - `+z` toward the wrist (fingers point `-z`).
- `HAND_TURN = 0.52` rad (~30°) is a deliberate inward turn of the whole
  hand inside grip space: `HAND_RIG_QUAT[side] = TURN * baseRigQuat(side)`
  where `TURN = rotation about +X_grip by HAND_TURN` and the unturned
  baseline mapping is
  - right: `(x, y, z)_grip = (y_anat, z_anat, x_anat)`
  - left: `(x, y, z)_grip = (-y_anat, z_anat, -x_anat)`
  In grip space this moves both hands' knuckles from straight `-Y_grip` to
  `(0, -cos(HAND_TURN), -sin(HAND_TURN))` (toward `-Z_grip`, the thumb side
  of each grip) and both thumbs to `(0, +sin(HAND_TURN), -cos(HAND_TURN))`.
  `+X_grip` is unchanged, so the palm/back normals are unchanged. With the
  hand flat palm-down the turned rig points the fingers straight ahead with
  the thumb toward the midline, while the unturned baseline would toe each
  hand outward by `HAND_TURN`; i.e. the turn is an inward yaw (left hand
  swings right, right hand swings left) like in the Gilla reference. With
  real Quest forward-pointing controllers it lifts the fingers from
  forward-down to nearly level forward. `rig.quaternion` is set to this in
  `_makeArm`; the `hand` group itself still copies the controller grip
  quaternion 1:1.
- `gripQuatForHandFrame(side, anatFrame = identity)` returns the controller
  grip-space quaternion that puts the hand's anatomical frame at
  `anatFrame` in tracking/world space (identity = palm flat facing down,
  fingers straight forward along `-Z`, thumb toward the midline). Tests and
  the preview lab use it to build the palm-down floor pose.
- `WRIST_ANAT = (0, 0.002, 0.056)` is the anatomical point where the forearm
  tube meets the palm heel. `WRIST_LOCAL[side]` is that point rotated into
  grip space: left `(-0.002, 0.0486, 0.0278)`, right
  `(0.002, 0.0486, 0.0278)`.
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
  avoid ring-shaped bulges. `FOREARM_RADIUS_PROFILE` ends with a gentle
  taper: `0.0635` max swell → `0.0515` at 0.80 → `0.0485` at 0.92 →
  `WRIST_RADIUS = 0.046 m` (so the wrist is not much thinner than the
  forearm and the hand does not look like a small paw on a log).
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
  `WRIST_RADIUS` along the forearm direction (4 tip rings + wrist pole); that
  rounded tip is buried inside the palm heel. There is deliberately **no fur
  cuff and no fist blob** anymore: the palm wraps the arm tip, so there is no
  visible gap at the wrist. Tests assert the tube enters the palm at the
  wrist ring inside the heel, that the first tip ring is inside the palm's
  bounding box at every tested pose, and that the last tip ring + wrist pole
  stay inside the palm in the natural palm-down push pose. Do not move the
  wrist point out of the palm or make the palm collar/heel thinner than the
  wrist radius without revisiting this.

### Hand geometry

- **One material for the whole arm and hand:** `furMat` (MeshLambertMaterial,
  `FUR_COLOR = 0x5c4737`, `makeFurTexture()` canvas) is shared by the arm
  tube, the palm, both fingers and the thumb. The old dark `HAND_COLOR` /
  `handMat` "glove" material is gone. Texture scale is kept physically
  consistent: arm `u` wraps 2 tiles around the tube, the palm UVs use
  `PALM_FUR_AROUND = 1.25` around the loft, and `makeDigitTextureUVs()` scales
  capsule UVs by `radius / WRIST_RADIUS` across and `totalLength / REST_REACH`
  along, so strands have the same physical size everywhere and run from the
  wrist toward the fingertips.
- `PALM_GEO` is a static, shared superellipse loft along anatomical `z` from
  `PALM_HEEL_Z = +0.074` (pole at `+0.080`) to `PALM_FRONT_Z = -0.064` (pole
  at `-0.070`), `PALM_RINGS = 30`, `PALM_RADIAL_SEGMENTS = 32`; the palm
  mesh is centred on the hand origin (no y offset).
  - `PALM_WIDTH_PROFILE` / `PALM_THICKNESS_PROFILE` / `PALM_EXPONENT_PROFILE`
    are PCHIP curves (`palmExponent` 2.0 round at the wrist → 2.55 slab-like
    at the knuckles). Key rings (t = 0..1, z = 0.074 → -0.064):
    - t=0.13 (z≈0.056, `WRIST_ANAT`): half-width `0.0460`, half-thickness
      `0.0456` — **flush with the forearm tube** at the wrist ring.
    - t=0.27 (z≈0.037): **fold waist** half-width `0.0425` (~8% narrower
      than the collar), half-thickness `0.0390` (~13% thinner) — the soft
      skin-like crease at the wrist joint.
    - t=0.66 (z≈-0.017): widest palm, half-width `0.0615` (palm `0.123 m`
      wide vs wrist diameter `0.092 m`, ≈1.3×).
    - front half: half-thickness `~0.025–0.030 m` (≈0.05 m thick, flat).
    Behind the wrist plane the heel shrinks (`0.010` half-size at t=0) so it
    starts hidden inside the forearm tube. Tests read the ring profile back
    from the geometry and check heel/collar/waist/widest/flatness relations.
    If you change `WRIST_ANAT.z` or the wrist radius, keep the collar ring at
    the new wrist plane flush.
- **Two front fingers** (`FINGERS`, Gilla style — not three):
  `{x: -0.026, straight: 0.080, splay: +0.27}`, `{x: +0.026, straight: 0.080,
  splay: -0.27}`, `FINGER_RADIUS = 0.0235` (thickness `0.047 m` ≈ 0.38×
  palm width), `FINGER_CURL = 0.24` rad toward the palm, base
  `(x, -0.002, -0.036)` embedded in the palm. Pivot `rotation.y = splay`
  splays the two fingers symmetrically to opposite sides (`±0.27 rad`,
  total V ≈ 31°): the finger on the lateral half of the palm toes outward,
  the one on the thumb half toes toward the thumb (`pivot.position.x *
  medial` tells which is which per side). Total length `straight + 2r =
  0.127 m`; the tip reaches ~0.155 m forward of the palm centre. Names:
  `finger-pivot-<side>-<i>` with mesh `finger-<side>-<i>`, `i = 0, 1`.
- **One large thumb**: `THUMB_RADIUS = 0.028` (thickness `0.056 m` ≈ 1.19×
  a finger, ≈0.46× palm width), `THUMB_STRAIGHT = 0.060` (total `0.116 m`),
  `THUMB_CURL = 0.19`, `THUMB_SPLAY = 1.02` rad (~58° from the palm axis,
  ~43° from the medial finger), base at `(medial * 0.042, -0.003, +0.004)`,
  pivot `rotation.y = -medial * THUMB_SPLAY`. Names:
  `thumb-pivot-<side>` / `thumb-<side>`.
- `makeDigitMesh()` points the capsule down `-z` from a pivot: for a
  capsule total length `L = straight + 2r`, the mesh centre sits at
  `(0, -sin(curl) * L/2, -cos(curl) * L/2)` with
  `rotation.x = -PI/2 - curl`. Tests derive the digit axis from
  `normalize(mesh.position)` rotated by the pivot quaternion.
- Rig children per hand: `palm-<side>`, 2 × `finger-pivot-<side>-<i>`,
  `thumb-pivot-<side>` (4 children total). Tests rely on these names and on
  the absence of `cuff-*`/`fist-*`.
- **Floor contact:** the curl values are tuned so that with the palm flat
  facing the floor at the physical hand height (`handPos.y = 0.05`), the
  lowest points are: fingertips `y ≈ 0.0002 m`, thumb `≈ 0.0025 m`, palm
  `≈ 0.0044 m`, forearm tube `≈ 0.0061 m` (all measured in
  `test/model.test.mjs`). The fingers — not the palm, wrist or forearm — are
  the contact surface when pushing off the floor. If you change
  `FINGER_CURL`, `FINGER_RADIUS`, `THUMB_CURL` or the palm thickness, rerun
  the floor-contact test and keep the fingertips lowest and just above
  `y = 0`.

## Tests

```sh
npm test           # 26 Node tests: 19 physics/locomotion + 7 model
npm run test:e2e   # Playwright + IWER emulated Quest; needs browsers installed
```

- `test/model.test.mjs` (7 tests) covers: shoulders/head yaw only; one
  seamless tube per arm with a real bent elbow; stretching, snap turns, and
  floor contact; the hand rigs' deliberate inward `HAND_TURN` (exact inward
  yaw relative to the unturned baseline in the palm-down `gripQuatForHandFrame`
  pose, `(0, -cos, -sin)` knuckles in the unrotated grip frame, and real
  Quest forward grip quaternions from oculus-touch-v3 `gripOffsetMatrix`);
  the fur-covered mitten anatomy (one `furMat`/`FUR_COLOR` for arm + palm +
  2 fingers + thumb, no cuff, palm heel hidden / collar flush with the
  forearm / soft fold waist / widest palm / flat front, two symmetric
  V-splayed thick fingers on the correct sides, one bigger thumb swept
  medially); and the palm-down push-off pose where the fingertips are the
  lowest surface at `y ≈ 0`, the palm/thumb/forearm stay above, and the
  full rounded forearm tip stays buried in the palm heel.
- When changing hand/arm geometry, update `test/model.test.mjs` deliberately
  (do not just delete failing assertions) and keep `assertGlued()` checking
  physics-hand attachment, finite positions/normals, unit normals, smooth
  ring steps/radii, the hand group copying the controller quaternion 1:1,
  the wrist ring inside the palm heel, and the start of the rounded tip
  inside the palm. Note: with the hand bent to anatomically extreme angles
  relative to the forearm, the far end of the buried tube tip can leave the
  palm bounding box while the tube still enters the heel at the wrist; the
  full-tip burial assertion is therefore made in the natural palm-down pose.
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
- `02944a2` — docs commit: added the AGENTS.md handoff notes above (remote
  `main` after the 3-finger / dark-glove hand).
- **Live site (GitHub Pages):** the game is served from **https://kulerdev.github.io/ape-climb-vr/** (Pages rebuilds from `main` ~30–60 s after a push; verified serving the exact `main` files). The old **https://wx1935393.github.io/ape-climb-vr/** is a separate, outdated copy (Dec 7, dark sphere hands, no `src/model.js`) and must not be linked. GitHub Pages sends `Cache-Control: max-age=600`, so a Quest Browser that loaded the previous build can keep showing it for up to ~10 minutes after a push (even on reload), plus the build lag. When the owner reports "nothing changed", first confirm which URL they opened and have them reload/reopen the tab after the cache has expired (or clear site data); do not assume the commit is missing.
- `89fcaa3` — **Gilla-style hand rework:** per the owner's Quest 3
  screenshots and Gilla reference photos: (1) hands turned inward by
  `HAND_TURN = 0.52` rad — a new `TURN_QUAT` applied to `handRigQuaternion`,
  with `gripQuatForHandFrame()` added; (2) hand and arm now share one fur
  material (`handMat` / `HAND_COLOR` removed) and the palm was resculpted
  (30-ring superellipse loft, hidden narrow heel, wrist collar flush with
  the thicker `WRIST_RADIUS = 0.046 m`, soft fold waist at t≈0.27, broad
  `0.123 m` palm); (3) three fingers replaced by **two thick fingers** in a
  symmetric V (`±0.026 m`, `r = 0.0235`, `±0.27 rad` splay) plus **one big
  thumb** (`r = 0.028`, `1.02 rad` splay); (4) finger curl (`0.24 rad`)
  tuned so the fingertips are the lowest surface (`y ≈ 0.0002 m`) and touch
  the floor when the physical hands rest at `handPos.y = 0.05`, with palm
  `≈ 0.0044 m`, thumb `≈ 0.0025 m`, forearm `≈ 0.0061 m`. Model tests
  rewritten to 7 (26 total), README updated. Verified with Node tests, a
  numerical probe and local browser preview renders only — **not on a real
  headset**, the owner confirms on Quest 3.
- Known simplifications: fingers are static (no finger tracking); no body or
  head mesh yet; `makeFurTexture` is canvas-only.
