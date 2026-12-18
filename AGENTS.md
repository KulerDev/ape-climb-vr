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

## World and hub

- Default world is `src/hub.js`: a warm, hand-painted-cave low-poly hollow, slightly elongated along Z (`EX_Z = 0.34`; floor radius ~2.1–2.5 m, low uneven ceiling ~2.0–2.6 m, 34 faceted wall columns × 8 rows). Walls, floor and ceiling use soft painted canvas tiles (`paintTex`, `LinearFilter` + mipmaps + `RepeatWrapping`; no pixel blocks on the cave surfaces) and close warm vertex colours. **Do not add a separate plank texture:** the painted floor/wall textures are this world's "wood". An asymmetric back bay (columns 15–21, `BAY`) holds an organic ~0.5 m high ledge (`PLAT_PTS`, `makeSlabGeometry`): top = floor-painted texture, sides/rise = wall-painted texture; collision is three boxes (`PLAT_BOXES`) named `platform`. The bay wall carries a big **CHANGE LOG** board (`BOARD` 1.4 × 0.7 m, canvas 200 × 100, 4 pages in `CHANGELOG`, newest first) on an organic backing panel (`BACKING` 2.08 × 0.98 m) with three A4 flyers (NEWS, SOON, and Beta 0.0.1; all outside the frame, no overlap). Flip pages by touching the board in VR (`hub.update(time, player)` checks `lastLeft/RightHandPosition` in board-local space, 550 ms latch), clicking the canvas in desktop (left third local x > 0.16 = previous; otherwise next), or ←/→ (`window` keydown). **Every project change must be added as a line on the top (first) page of `CHANGELOG` in `src/hub.js`.**
- Two openings (`EXIT_COLS = [0, 11]`) are irregular **arches touching the floor** (`archLocal`: flat feet on y=0, half-rounded uneven shoulders/leaning top, not perfect circles), built by `makeOpeningGeometry` (a wall patch replacing 5 skipped faces, outer rim exactly the neighbour lat vertices, inner rim the arch, swept by polar angle) plus a short receding `makeTunnelGeometry` that fades to black; no exterior world is modelled. Collision skips the same 5 wall faces per opening (`EXIT_FACES`) and adds two `mouth-jamb` boxes + a `mouth-lintel` with its underside at `ARCH_TOP` (about 1.37 m), leaving the arched passage open (hand-sphere centre clears roughly ±0.65 m wide, ±0.50 m on the +X arch's bay side, up to ~1.3 m high). There is no black-fog backstop mesh; the black comes from `scene.background` and the dark tunnel.
- An old beige computer (`buildComputer`, scale 1.3) sits on an organic shelf growing from the side wall (angle `COMPUTER_COL = 5.1` columns; shelf top = floor texture, sides = wall texture; collision `shelf` + `computer`); this was intentionally moved off the floor crate. Nearby are pixel-screen details, notes, magenta and teal point lights. Larger framed crates (0.78 × 0.64 × 0.66 etc., built from the painted floor texture with corner posts, collision `crates` + `crate-small`) carry a candle; a cream floor lamp stands beside them (`lamp`). Bunting (colored triangle flags + cord line, no collision) is strung across the bay front and both side walls. A real ceiling hole (`HOLE`) shows a blocky twilight sky, plus 46 drifting pixel-dust `Points`. **Lighting is tuned and approved — leave colour/intensity/positions alone** (hemisphere `0xffe6c8/0x6a4634 0.82`, directional `0xffd8b0 0.32`, sky-hole `0xffc27a 8.2`, bay `0xffb870 2.9`, pink `0xff5fc8 2.0`, PC `0x63e6d2 4.4`, lamp `0xffc070 2.5`, candle `0xffa94d 1.45`, fog `FogExp2(0x0d0805, 0.03)`). Spawn is `(0, 0, 0.12)` facing the front arch (`HUB_SPAWN_YAW = 0`); `HUB_KILL_Y = -4` respawns you if you leave an arch and fall. Desktop orbit starts at `Math.PI` (facing the bay/board) and slowly circles at 1.2 m radius, camera height 1.55 m.
- `src/music.js` (`createHubMusic`, returns `{ start, stop, resume }`) is an original Web Audio soundtrack — no audio files, no third-party recordings. 24-bar swung lounge-jazz "elevator jam" in F at 138 BPM (offbeat eighths at 0.64 of a beat): original melody (A1/A2 + bridge B), reedy saw+triangle lead, FM comping piano, walking upright bass, ride cymbal + hi-hat + brushed snare + soft kick, organ pad, section swell, elevator ding-dong at the start of each 24-bar loop. `start()` is idempotent, creates the context lazily on the first user gesture/key or VR entry, and always calls `kick()` (`ctx.resume()`) when suspended; `pump()` schedules notes only while `ctx.state === 'running'`; two timers plus a `statechange` listener nudge it back after autoplay suspension or headset XR interruptions; master gain ~1.0. `src/main.js` calls `wakeAudio()` on `pointerdown`/`keydown`/`touchend` (not `{once:true}`), before/after `requestSession`, and resumes music in `xrFrame`; `stop()` is called when the XR session ends. `?map=test` has no hub music.
- `?map=test` loads the old obstacle course from `src/map.js` (used by the E2E test, sign/timer/hints only exist there). `src/main.js` selects the world and skips building box meshes for hub collision boxes; outside XR it forwards canvas `pointerdown` to `hub.pointer(clientX, clientY, camera)`, and passes `(time, player)` to `hub.update` so the board can sense VR hands.
- Do not touch `src/model.js`, `src/handData.js`, `src/assets/hand.jpg`, `src/player.js` or `src/physics.js` for hub decoration work — another agent owns the hands and the locomotion must stay unchanged. `src/main.js` changes for hub flipping/audio wiring are the only sanctioned edits there.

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
- `WRIST_ANAT = (0, 0.0025, 0.083)` is the anatomical point where the forearm
  tube meets the wrist cuff of the copied Gilla hand (just behind the cut
  edge of the hand mesh). `WRIST_LOCAL[side]` is that point rotated into
  grip space: left `(-0.0025, 0.0720, 0.0412)`, right
  `(0.0025, 0.0720, 0.0412)`.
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
  taper: `0.0635` max swell → `0.0524` at 0.80 → `0.0499` at 0.92 →
  `WRIST_RADIUS = 0.0490 m`, matched to the copied Gilla wrist cuff opening
  (radius ≈ 0.052 m) so the tube fills the cuff without a visible gap.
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
  rounded tip is buried inside the palm/wrist cuff, with the tube's wrist
  ring passing through the cuff opening. There is deliberately **no separate
  fur cuff or fist blob**: the copied Gilla wrist cuff wraps the arm tip, so
  there is no visible gap at the wrist. Tests assert the tube enters the hand
  at the wrist point inside the palm bounding box and the tip ends within
  6 cm behind the wrist, and that the last tip ring + wrist pole stay inside
  the palm in the natural palm-down push pose. With extreme wrist angles the
  far end of the buried tip may leave the palm bounding box while still
  entering through the wrist opening. Do not move the wrist point out of the
  cuff or shrink the forearm wrist radius far below the cuff opening without
  revisiting this.

### Hand geometry

- **Copied sculpted Gilla hands (no procedural palm or capsule digits).**
  Both hands come from the uploaded `gilla_model_from_website.glb` (Gilla
  body model, CC-BY-4.0, author `stripes`, see README Licenses). The left
  hand is cut from the skinned `Object_7` mesh (triangles whose vertices have
  >0.5 total weight on `lowerarm/hand/index/pinkie/thumb_L` joints, clipped by
  the plane z = 0.03 in the anatomical hand frame), placed in the anatomical
  frame (`+x` thumb side, `+y` back of hand, `+z` toward the wrist, fingers
  pointing `-z`), scaled by `HAND_SCALE = 0.95` and shifted by
  `Z_SHIFT = 0.06` before scaling so the palm sits near the hand origin and
  the cut wrist cuff lands at `WRIST_ANAT.z = 0.083`. The result is baked into
  `src/handData.js` (`HAND_PIECES.palm / pinkie / index / thumb`, each
  `[x, y, z, nx, ny, nz, u, v]`; digit vertices are relative to their knuckle
  pivot; palm vertices are absolute). The right hand is the mirror image
  (x mirrored, normals x mirrored, triangle winding swapped). Source
  extraction scripts were scratch tools and are not part of the repo.
- **Piece stats (left/right identical by mirror):** total 1552 triangles /
  1120 duplicated-corner vertices per hand:
  - `palm` — 392 vertices, 472 triangles, bounds x -0.0527..0.0543,
    y -0.0473..0.0503 (after lift/bend), z -0.0679..0.0855, pivot at rig
    origin (absolute mesh).
  - `pinkie` = finger 0 (lateral/pinkie side) — 208 vertices, 316 triangles,
    pivot (x -0.0231, y 0.001, z -0.0456) on the left hand, mirrored to
    +0.0231 on the right.
  - `index` = finger 1 (medial/thumb side) — 242 vertices, 370 triangles,
    pivot (x +0.0231, y 0.001, z -0.0456) on the left, mirrored to -0.0231
    on the right.
  - `thumb` — 278 vertices, 394 triangles, pivot (x +0.041, y -0.0048,
    z +0.0195) on the left, mirrored to -0.041 on the right.
  The piece split is by bone-weight majority from the Gilla skin; its
  boundaries are not clean edge loops (digit pieces include some palm-base
  triangles), which is fine while the pivots are unrotated. Before adding
  finger bending, re-split the mesh along clean knuckle/web boundaries or
  add blended weights so rotating a digit does not open seams.
- **Rig structure:** rig children per hand are `palm-<side>`,
  `finger-pivot-<side>-<i>` (`i = 0, 1`) each containing
  `finger-<side>-<i>`, and `thumb-pivot-<side>` containing `thumb-<side>`
  (4 children total). Pivots are real `Group`s at the Gilla joints with
  **zero rest rotation** — rotating them is the later finger-bending stage.
- **Static curl for floor contact (smooth, baked):** the copied Gilla hand
  rests with the palm lower than the fingertips, and the thumb hangs below
  the palm. Instead of rotating pivots (which opened cracks), `model.js`
  applies the same smooth position-based deformation to every vertex in the
  hand frame (`bendFingerVertex`): `HAND_LIFT_Y = 0.001` lifts the whole
  hand +1 mm, `THUMB_LIFT = 0.150` rad softly rotates the outer thumb
  (weight ramping in x from `THUMB_LIFT_X0 = 0.050` to `THUMB_LIFT_X1 =
  0.070`) up around the thumb base, and fingers bend toward the palm with
  angle ramping from 0 at the knuckle line `FINGER_HINGE_Z` over
  `FINGER_BEND_SPAN = 0.065`, split left/right across x = 0 over
  `±FINGER_BEND_X = 0.006` with `FINGER_BEND = { pinkie: -0.081, index:
  -0.050 }`. Because the deformation depends only on rest position, shared
  vertices between pieces move identically and no cracks appear.
- **Material and texture:** the forearm tube keeps `furMat`
  (`FUR_COLOR = 0x5c4737` + canvas strands). The hand meshes share
  `this.handMat = makeHandMaterial()`: `MeshLambertMaterial` with
  `side: DoubleSide` (the copied mesh presents inward-wound palm patches,
  so single-sided rendering culled the palm), initial colour `HAND_COLOR =
  0x5a4534`. In a browser it loads `src/assets/hand.jpg` (42 KB, recoloured
  crop of the Gilla atlas) via an `Image` + `Texture` with `flipY = false`,
  `SRGBColorSpace`, then sets `material.map`, colour white and
  `needsUpdate`; in Node there is no DOM so the map is absent and tests see
  the flat fallback colour `HAND_COLOR`. UVs in `handData.js` are remapped
  from the Gilla atlas crop x 225..1009, y 650..988 of the 1024² atlas
  (`hand_tex`: 768×336): brown mottled fur (source green fur luminance
  contrast ×2 around #5a4534) on back/sides and warm grey bare skin
  (#988674) on palm, inner fingers and thumb pad, hard/soft Gilla boundary.
  `hand.jpg` is regenerated by the scratch `make_tex.py` script (not
  committed). If the brown hand looks like a "glove" or flat dark blob, check
  the test/preview page re-renders after image `onload` (a one-shot render
  before texture load shows only the flat fallback colour).
- **Floor contact values** (palm flat at `handPos.y = 0.05`, measured by
  `test/model.test.mjs`): fingertips `y ≈ 0.0000 m` (lateral finger) and
  `-0.0002 m` (medial finger); palm `≈ 0.0027 m`; thumb `≈ 0.0069 m`;
  forearm tube `≈ 0.0035 m`. The fingers are the contact surface; the palm
  clears them by >2 mm (test requires palm > fingertips + 0.002). If you
  change `FINGER_BEND`, `HAND_LIFT_Y`, `THUMB_LIFT` or `WRIST_ANAT`, rerun
  the floor-contact test and re-check these numbers.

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
  the copied Gilla hand anatomy (arm keeps `furMat`/`FUR_COLOR`; palm, two
  knuckle-pivoted fingers and base-pivoted thumb share double-sided
  `handMat`/`HAND_COLOR` and have finite unit normals + atlas UVs in [0,1];
  zero rest pivot rotations; palm ~0.107 × 0.153 m with wrist cuff radius
  matching the forearm tube and cut at `WRIST_ANAT.z`; two Gilla fingers on
  lateral/medial sides reaching past -0.10 m; a wide medial thumb; left and
  right palms exact mirrors); and the palm-down push-off pose where the
  fingertips are the lowest surface at `y ≈ 0`, the palm/thumb/forearm stay
  above, and the rounded forearm tip stays buried in the palm cuff.
- When changing hand/arm geometry, update `test/model.test.mjs` deliberately
  (do not just delete failing assertions) and keep `assertGlued()` checking
  physics-hand attachment, finite positions/normals, unit normals, smooth
  ring steps/radii, the hand group copying the controller quaternion 1:1,
  the wrist ring inside the palm cuff, and the tip ending close behind the
  wrist. Note: with the hand bent to anatomically extreme angles relative to
  the forearm, the far end of the buried tube tip can leave the palm bounding
  box while the tube still enters the cuff at the wrist; the full-tip burial
  assertion is therefore made in the natural palm-down pose.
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
- **Gilla hand copy (current):** after the owner said the procedural palm
  and fingers still looked crude ("топорные") next to the uploaded Gilla
  models, the procedural superellipse palm + capsule digits were replaced
  with the actual sculpted Gilla hand mesh (left hand cut from the Gilla body
  model, baked into `src/handData.js`, right hand mirrored, split into
  palm / 2 fingers / thumb under the existing pivot groups with zero rest
  rotations). `WRIST_ANAT` moved to `(0, 0.0025, 0.083)` and the forearm
  wrist radius to `0.0490` to meet the copied wrist cuff; smooth baked
  position-based curl keeps the fingertips at `y ≈ 0` / -0.0002 with the
  palm at `0.0027`, thumb `0.0069`, arm `0.0035`. New hand material
  `handMat` (double-sided, recoloured Gilla atlas crop `src/assets/hand.jpg`,
  fur back + bare grey palm, fallback `HAND_COLOR = 0x5a4534`) replaces the
  shared `furMat` on the hand meshes. Finger-bending animation is explicitly
  **not** implemented yet (the pivot groups are ready for a later stage, but
  the current bone-weight piece boundaries should be cleaned up first).
  Model tests rewritten for the copied geometry/material; 26 tests pass
  locally. Attribution added to README Licenses (CC BY 4.0, Gilla by
  stripes). Verified only with Node tests and local browser preview renders
  (texture visible after image load) — not on a real headset.
- **Painted-cave hub rework (current, after `5af6234`):** the hub was
  rebuilt to the owner's warm low-poly cave reference and follow-up notes:
  soft painted blurred canvas tiles for walls/floor/ceiling (no pixel blocks
  on the cave), tuned warm lighting (approved — do not retune without a new
  request), ceiling hole + twilight sky, bunting, floor lamp with cream shade,
  candle on bigger framed crates, magenta wash near the PC. A wooden ledge
  (~0.5 m, one organic slab) in an asymmetric bay holds a big CHANGE LOG
  board (1.4 × 0.7 m, 200×100 canvas, 4 pages, ←/→ + desktop click + VR hand
  touch) and three A4 flyers (NEWS, SOON, **Beta 0.0.1**). The PC (scale 1.3)
  sits on an organic shelf growing out of the side wall. The status text
  ("STATUS: - SAFE") was removed. Music start/resume was hardened (`kick`/
  `pump`/idempotent `start`, `wakeAudio` on every gesture, `resume` in
  `xrFrame`, `hub.pointer` forwarding). Final owner round: the separate
  wavy-grain wood texture was dropped — the painted floor/wall textures are
  agreed to BE the "wood"; the ledge top and PC shelf top use the floor
  texture, their sides/rise use the wall texture; the round mouths became
  irregular **floor-touching arches** with receding dark tunnel (collision ring
  now skips all 5 faces of each arch patch, matching the mouths); the hollow
  was elongated front-to-back (`EX_Z`), the bay/board area enlarged, flyers
  moved outside the frame, the desktop click sides fixed (viewer's left =
  previous). Verified only with Node tests (26 pass), `node --check`, and
  desktop-browser checks (screenshots, board flips, touch simulation, music
  `running`/recovery/stop) — **not on a Quest 3**, the owner confirms in VR.
  Every future change must be added to the board's top `CHANGELOG` page.
- Known simplifications: fingers are static (no finger tracking, pivots
  unrotated); hand piece boundaries are not clean loops yet; no body or head
  mesh yet; `makeFurTexture` is canvas-only.
