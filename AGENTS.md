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

## World and hub (`src/hub.js`, `src/music.js`)

- Default world is `src/hub.js`: a warm, hand-painted-cave low-poly hollow,
  slightly elongated along Z (`EX_Z = 0.34`; floor radius ~2.1–2.5 m, low
  uneven ceiling ~2.0–2.6 m, 34 faceted wall columns × 8 rows). Walls, floor
  and ceiling use soft painted canvas tiles (`paintTex`, `LinearFilter` +
  mipmaps + `RepeatWrapping`; no pixel blocks on the cave surfaces) and close
  warm vertex colours. **Do not add a separate plank texture:** the painted
  floor/wall textures are this world's "wood". An asymmetric back bay
  (columns 15–21, `BAY`) holds an organic ~0.5 m high ledge (`PLAT_PTS`,
  `makeSlabGeometry`): top = floor-painted texture, sides/rise = wall-painted
  texture; collision is adaptive z-slices (`PLAT_BOXES`, named `platform`),
  denser where the footprint edge runs steeply in x so each slice stays
  within ~1 cm of the painted edge. The bay wall carries a big **CHANGE LOG**
  board (`BOARD` 1.4 × 0.7 m, canvas 200 × 100, 4 pages in `CHANGELOG`,
  newest first) on an organic backing panel (`BACKING` 2.08 × 0.98 m) with
  three A4 flyers (NEWS, SOON, Beta 0.0.1; outside the frame, no overlap).
  Flip pages by touching the board in VR (`hub.update(time, player)` checks
  `lastLeft/RightHandPosition` in board-local space, 550 ms latch), clicking
  the canvas in desktop (left third local x > 0.16 = previous; otherwise
  next), or ←/→ (`window` keydown). **Every project change must be added as a
  line on the top (first) page of `CHANGELOG` in `src/hub.js`.**
- Two openings (`EXIT_COLS = [0, 11]`) are irregular **arches touching the
  floor** (`archLocal`: flat feet on y=0, half-rounded uneven shoulders/leaning
  top, not perfect circles), built by `makeOpeningGeometry` (a wall patch
  replacing 5 skipped faces, outer rim exactly the neighbour lat vertices,
  inner rim the arch, swept by polar angle) plus a short receding
  `makeTunnelGeometry` that fades to black; no exterior world is modelled.
  Collision skips the same 5 wall faces per opening (`EXIT_FACES`) and
  rebuilds the visible opening patch as a polar fan of thin `arch` slabs
  using the same angle samples/hits, with slab fronts recessed a few mm
  behind the paint and radially subdivided; the two short bay-shoulder wall
  faces (14, 21) use 2.2 cm backing, normal wall faces 12 cm, and tunnel
  sleeves get thin `tunnel-floor` / `tunnel-wall` slabs. Passage stays open
  at least ±0.52 m wide up to ~1.0 m high with an apex around 1.32 m. There
  is no black-fog backstop mesh; the black comes from `scene.background` and
  the dark tunnel.
- Wall colliders are built from the exact jittered lat vertices of every
  visible painted wall quad (`columnRows`), split bilinearly where a quad
  twists/gets wide, with the winding-based outward normal (column edges run
  CCW around the cave, including bay shoulders) so thickness sits behind the
  paint. Floor collision is one flat sector per wall column reaching the
  visible floor edge (`roundR(a,0)+0.16`, bay columns out to their bay
  vertex) and ending at the short tunnel sleeves — no invisible apron.
- A proper floor-standing wooden desk (`DESK` 1.35 × 0.68 m, top 0.76 m, four
  legs on the floor, yaw −π/2 against the +X wall) carries the classic beige
  computer: a bigger CRT (`PC.monW/H = 0.86 × 0.62 m`) on a chunky horizontal
  case, a plain white `MeshBasicMaterial` screen for now, keyboard, mouse,
  floppy slot/LED and cable. A wooden chair with a cushion (`CHAIR`, seat
  0.46 m, back 0.56 m) is tucked in front facing the desk. Collision boxes
  use the same `DESK`/`PC`/`CHAIR` local numbers for the tabletop, four legs,
  case, monitor, keyboard, mouse, seat, cushion, back, back cap, stretcher
  and four legs. Nearby are pixel notes, magenta and teal point lights.
  Larger framed crates (0.78 × 0.64 × 0.66 etc., built from the painted floor
  texture with corner posts, collision `crate-big/mid/small`) carry a candle;
  a cream floor lamp stands beside them (three tight `lamp-base/pole/shade`
  boxes). Bunting (colored triangle flags + cord line, no collision) is
  strung across the bay front and both side walls. A real ceiling hole
  (`HOLE`) shows a blocky twilight sky, plus 46 drifting pixel-dust `Points`.
  **Lighting is tuned and approved — leave colour/intensity/positions alone**
  (hemisphere `0xffe6c8/0x6a4634 0.82`, directional `0xffd8b0 0.32`, sky-hole
  `0xffc27a 8.2`, bay `0xffb870 2.9`, pink `0xff5fc8 2.0`, PC `0x63e6d2 4.4`,
  lamp `0xffc070 2.5`, candle `0xffa94d 1.45`, fog `FogExp2(0x0d0805, 0.03)`).
  Spawn is `(0, 0, 0.12)` facing the front arch (`HUB_SPAWN_YAW = 0`);
  `HUB_KILL_Y = -4` respawns you if you leave an arch and fall. Desktop orbit
  starts at `Math.PI` (facing the bay/board) and slowly circles at 1.2 m
  radius, camera height 1.55 m.
- `src/music.js` (`createHubMusic`, returns `{ start, stop, resume }`) is the
  current hub soundtrack, “Dawn of the Hollow”: a transformed, fully
  procedural Web Audio arrangement of the owner's attached “Dawn of the
  Doors” m4a (the recording is never shipped or sampled; `src/music_old_ai.js`
  is the earlier unused soundtrack). The source was transcribed as 64 bars of
  4/4 at ~72 BPM with a repeating B–D–G–A chord loop and two 4-bar lead
  themes (A: A#4–C#5 / D5–G4 / A4–E4 / G4–F#4; B: B4–C#5 / D5–E5 / F#5–A5 /
  B5–F#5; syncopated pairs at ~beats 3.5 and 4.5, the second note
  anticipating the next bar's chord); the earlier MIDI-derived
  piano transcription (`06946ed`) sounded unlike the track and was replaced.
  The new score is transposed down a whole tone to A–C–F–G and played at
  76 BPM (beat = 60/76 s, bar = 3.158 s) for 15 four-bar cycles = 60 bars
  (189.47 s, loops seamlessly). It keeps the two source themes and adds an
  original answer theme C (E5–D5 / C5–A4 / A4–G4 / F4–E4), a sparse high
  “Lift” (B5, C6, G5, E5), an 8-bar bridge (F–G–A–C, F–G–C–G with rising
  pairs), a counter-line on beat 2, an intro (pad/bass/quarter-note arps)
  and an outro that loops into it. Voices: triangle+detuned-saw pad through
  a slow lowpass, sub bass (sine + triangle + octave-below sine), glass
  bell (decaying sine partials + tine noise), felt piano (additive partials
  + hammer tick), music-box pluck arpeggio (8ths; 16th shimmer in fuller
  cycles), soft heartbeat kick + noise shaker, slow band-passed wind swells,
  a compact algorithmic stereo room (pre-delayed bank of four damped feedback
  delays + two allpass diffusers per side; replaced the CPU-heavy 2.8 s
  convolution reverb) + dotted-eighth echo. `buildEvents()` expands
  `CYCLES`/`THEMES`/`CHORDS` into ~1440 sorted events scheduled with a 1.6 s
  lookahead, the same re-anchor rule, and
  `if (i >= EVENTS.length) { i = 0; base += TOTAL; }` for the loop.
  `start()` is idempotent, creates the context lazily on the first user
  gesture/key or VR entry with `latencyHint: 'playback'` (larger,
  glitch-resistant buffer), always calls `kick()` (`ctx.resume()`) when
  suspended, and schedules notes only while `ctx.state === 'running'`; after
  a clock jump the re-anchor places the next event 0.25 s ahead and eases the
  master back in (50 ms down, 0.6 s up) so a restart never pops; `stop()`
  fades the master over 0.7 s, clears timers and after 1.1 s disconnects the
  buses, master and reverb feedback loops. `src/main.js` calls `wakeAudio()`
  on `pointerdown`/`keydown`/`touchend`, before/after `requestSession`, on
  XR controller `select`/`selectstart`/`squeeze` (fresh user gesture inside
  VR), resumes in `xrFrame`, and calls `stop()` when the XR session ends;
  its hand-touch tap buffer has a 2 ms fade-in and uses an `'interactive'`
  context. The soundtrack is hub-only; **future requirement:** when other
  locations are added, the music must change to a matching atmospheric
  variation on travel (nothing to switch yet — `?map=test` simply has no
  music).
- `?map=test` loads the old obstacle course from `src/map.js`. `src/main.js`
  selects the world, skips building box meshes for hub collision boxes,
  forwards canvas `pointerdown` to `hub.pointer(clientX, clientY, camera)`,
  passes `(time, player)` to `hub.update`, and exposes `window.__game`
  (including `hub` for debugging). Do not touch `src/model.js`,
  `src/handData.js`, `src/player.js` or `src/physics.js` for hub work — the
  hand model and locomotion are owned separately.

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
- `WRIST_ANAT = (0, 0, 0.085)` is the anatomical centre of the circular
  forearm end ring, which **is** the palm's base ring (`HAND_WRIST` in
  `handData.js`: circle of radius `0.034 m`, centerY 0, exponent 2.0,
  segments 36, z 0.085). There is no separate wrist mesh or hinge; the palm
  starts directly on the forearm's last ring. `WRIST_LOCAL[side]` is that
  point rotated into grip space: left `(0, 0.0738, 0.0422)`, right
  `(0, 0.0738, 0.0422)`.
  `wrist = handPos + WRIST_LOCAL[side]` rotated by the hand's grip quaternion.

### Arm tube

- Each arm is **one seamless tube** (no shoulder/elbow balls, no separate
  forearm): rounded shoulder cap → upper arm → quadratic-Bezier rounded elbow
  → Bezier forearm ending in an **open wrist ring** that is the palm's base
  ring (welded to the hand in the anatomical hand frame). It is rebuilt every
  frame in `_rebuildArm(arm)`. There is no rounded forearm tip, no separate
  wrist mesh and no wrist bridge.
- The forearm keeps a **clean round cross-section right up to the wrist**
  (radius spline → `WRIST_RADIUS = 0.0340 m`); only the palm piece itself
  carries the hand shape. Do not morph the last forearm rings toward the palm
  contour — that read as a crooked forearm near the wrist and was removed.
- Nominal segments: `ARM_SEGMENTS.upper = 0.30`, `ARM_SEGMENTS.forearm = 0.32`
  (`REST_REACH = 0.62`). Past rest reach both segments stretch together.
- Elbow direction is the shoulder→wrist line rotated toward `ELBOW_POLES`
  (out to the side and slightly down/back) by an analytic bend angle
  (`BEND_NEAR = 1.75` when folded, `BEND_FAR = 0.20` when stretched,
  `BEND_CURVE = 1.6`). `ELBOW_ROUNDING = 0.085` makes the rounded corner.
  The elbow point `E` lies on the straight shoulder→wrist line; the rounded
  corner is the quadratic Bezier `A-E-B` with `A = E - d1*cut`,
  `B = E + d1*cut` along the forearm direction `d1 = normalize(W - E)`.
- Radius profiles (`UPPER_RADIUS_PROFILE`, `FOREARM_RADIUS_PROFILE`) are
  interpolated with a shape-preserving cubic (PCHIP, `makeRadiusCurve`) to
  avoid ring-shaped bulges. `FOREARM_RADIUS_PROFILE` ends with a gentle
  taper: `0.0595` elbow → `0.0635` swell → `0.0610` → `0.0555` → `0.0480` →
  `0.0395` → `WRIST_RADIUS = 0.0340 m` at the wrist ring.
- Tessellation: `RADIAL_SEGMENTS = 36`, `RING_COUNT = 50` rings
  (`CAP_RINGS = 6`, `UPPER_RINGS = 12`, `CORNER_RINGS = 14`,
  `FOREARM_RINGS = 18`) plus one shoulder pole (`1,851` vertices / `3,564`
  triangles per arm). The `+1` duplicated seam vertex gets `u = j / 36`;
  after `computeVertexNormals()` the seam normals are welded so there is no
  shading line.
- **Bezier forearm + wrist bend:** the forearm is a cubic Bezier from `B` to
  `W` whose start tangent is `d1` and whose end tangent bends toward the
  hand's wrist axis `-handZ`. The total bend is capped at
  `MAX_WRIST_BEND = 95°`: the end tangent turns at most that far toward
  `-handZ`, and any extra hand tilt (e.g. a wrist bent back 115° in a stress
  test) is taken at the palm base. Handles:
  `P1 = B + d1 * remain * (1/3 - 0.0005 * bendDeg)`,
  `P2 = W - endTangent * remain * (1/3 + 0.0028 * bendDeg)`
  (`remain = |W - B|`). The Bezier is sampled uniformly by arc length, with
  rings denser toward the wrist: arc fraction
  `1 - (1 - k / 18)^1.4`. This keeps the bend spread along the forearm and
  avoids the hairpin hook/kink a naive endpoint-tangent Bezier produces when
  the hand is tilted far from the forearm (the old version had ~57° turns
  between adjacent rings; now max is ~26°).
- **Framing:** the frame field is seeded at the wrist ring —
  `frameU[lastRing] = sign * handX` (`sign = +1` left, `-1` right) and
  `frameV[lastRing] = -sign * handY` — so the last ring lies exactly in the
  hand's wrist plane and coincides with the palm's base ring. From there
  it is parallel-transported backward along the arm using the stored ring
  tangents (`_tangents`, from `foreTangent`; the last one is the capped end
  tangent). This lets palm roll propagate up the forearm as a smooth twist.
  `mesh.frustumCulled = false`, `mesh.matrixAutoUpdate = false`.
- **Seam shading:** after `computeVertexNormals()` and the seam weld, the
  forearm's last-ring normals are blended 50/50 in hand-local space with the
  palm base ring's outward normal, written back to the arm's last ring (world)
  and to every copy of the palm's base ring (hand-local, seam columns). Both
  meshes therefore share identical welded normals at the join in every pose,
  and the crease at extreme bends is split across both sides.
- UV `v` is cumulative arc length along the swept tube / `REST_REACH`; `u`
  runs around the tube. `makeFurTexture()` builds a 128×256 canvas of strands
  (returns `null` in Node because there is no `document`), with wrap-safe
  strands and `repeat.set(2, 3)`.
- `arm.ringCenters` holds `RING_COUNT` ring centres followed by the shoulder
  pole (`RING_POLE_SHOULDER = RING_COUNT`, `ringRadii[RING_POLE_SHOULDER] =
  0`). `arm.ringRadii` mirrors this (`RING_COUNT + 1` entries). The last ring
  centre is exactly `arm.wrist`. Keep this layout if you edit tests.

### Hand geometry (adapted from the reference gorilla model)

- **Explicit triangle hand baked in `src/handData.js`** (no runtime GLB, no
  per-frame hand generation, no CylinderGeometry/CapsuleGeometry sculpting).
  The geometry was adapted from the owner's reference GLB, **Fearing Gorilla
  New Player Model** by octoprosxl (Sketchfab, CC-BY-4.0; source link and
  credit are in `README.md` under Licenses). Only the left-hand surface is
  stored (canonical left-hand frame, right hand mirrored at build time).
  How it was derived from the reference (read-only; the GLB is never loaded
  by the game and no reference asset, texture or file is shipped):
  - took every reference triangle whose dominant skin joint is one of the
    left-hand joints `Hand_L_05`, `Index1_L_06`, `Index2_L_07`,
    `Middle1_L_08`, `Middle2_L_09`, `Thumb1_L_010`, `Thumb2_L_011` (rest
    pose, LBS, welded by canonical rest position): 310 triangles, 160
    vertices; its only boundary is the 8-vertex slanted wrist opening;
  - the reference canonical frame (X medial/thumb side, Y dorsal, Z toward
    wrist, origin at the Hand joint) already matches the game's anatomical
    hand frame (+x medial, +y dorsal, +z toward wrist);
  - uniformly scaled by `0.9387` so the wrist opening's mean radius is the
    forearm's `0.034 m`; wrist ring plane at `z = 0.085`, centred on `(0, 0)`
    (wrist-hole centre `(0.0124, -0.0104)`, mean hole z `-0.0189` in the
    canonical frame → origin/ring at z `0.085`);
  - distal joints posed about the canonical X axis: `Index2 -33.55°`,
    `Middle2 -28.38°`, `Thumb2 +19.57°`, chosen so the two fingertips reach
    `y = -0.0498` and the thumb's lowest point is `-0.0470` (above the
    fingertips); `Index1/Middle1/Thumb1` stay in the reference rest pose;
  - an 8↔36-vertex **wrist collar** (44 triangles) zips the slanted wrist
    opening to the circular 36-vertex base ring; it is part of the palm
    piece, its hole-side edges run opposite to the region's boundary edges
    (consistent winding), and three of those hole edges belong to
    Thumb1-dominant triangles so the thumb piece is watertight against the
    collar at rest;
  - split into pieces by dominant joint: `palm` = Hand 67 reference tris
    (plus the 44 collar tris), `pinkie` = Middle1+Middle2 (72), `index` =
    Index1+Index2 (81), `thumb` = Thumb1+Thumb2 (90).
- **Data layout:** `HAND_PIECES` holds `palm`, `pinkie` (finger 0),
  `index` (finger 1) and `thumb`; each is `{ pivot, positions, index }`
  where `positions` is a `Float32Array` of **unique** vertices and `index`
  is a flat triangle index list. Palm vertices are absolute in the canonical
  left-hand frame; digit vertices are relative to their rest pivot. The
  first 36 palm vertices are the circular base ring, counter-clockwise
  around +Z from +X (so `model.js` can map forearm ring columns to base-ring
  copies). The right hand is the mirror image (x negated, winding swapped).
- `buildHandPieceGeometry(piece, side)` emits an **unindexed**
  `BufferGeometry` (every triangle owns 3 vertices) so `computeVertexNormals()`
  gives crisp flat-shaded facets. It projects fur UVs from canonical
  hand-frame positions (`handFurU`, `handFurV`; stored base V in
  `geo.userData.furBaseV`) and stores `geo.userData.seamColumns` for the palm
  (forearm ring column j → base-ring vertex copies). `HAND_GEOS[side]`
  caches `palm`, `pinkie`, `index`, `thumb` per side.
- **`HAND_WRIST`** = `{ z: 0.085, centerY: 0, halfWidth: 0.034,
  halfHeight: 0.034, exponent: 2.0, segments: 36 }` — a circle that is
  exactly the forearm's last ring. `superellipsePoint/Normal` stay exported
  (with w = h and n = 2 they are a circle / its radial normal) and are used
  by `model.js` for the welded seam normals. `PALM_FRONT` is gone.
- **Piece stats (per hand, left-canonical before mirroring):** 354
  triangles total, 225 unique vertices, all unindexed flat triangles sharing
  `furMat`:
  - `palm` — 85 unique vertices, 111 triangles (67 reference Hand tris + 44
    collar tris; 333 render vertices). Pivot `(0, 0, 0)`. Bounds
    x -0.0651..0.0340, y -0.0340..0.0457, z -0.0195..0.1053 (the reference
    wrist skin reaches ~2 cm back over the forearm ring, which reads as a
    chunky wrist cuff). About 0.099 m wide × 0.125 m long × 0.080 m tall.
  - `pinkie` (finger 0, lateral) — 41 unique vertices, 72 triangles (216
    render vertices). Pivot = reference Middle1 `(-0.05386, 0.02045,
    -0.02218)`. Bounds x -0.0827..-0.0249, y -0.0498..0.0442,
    z -0.0906..0.0014.
  - `index` (finger 1, medial) — 46 unique vertices, 81 triangles (243
    render vertices). Pivot = reference Index1 `(-0.00438, 0.02045,
    -0.02046)`. Bounds x -0.0304..0.0200, y -0.0498..0.0424,
    z -0.1030..0.0137. The two fingers are separate thick curved digits
    (no longer converging on the centreline), both curling their tips down
    to y = -0.0498.
  - `thumb` — 53 unique vertices, 90 triangles (270 render vertices). Pivot
    = reference Thumb1 `(0.02443, -0.02093, 0.04290)` (beside the wrist end
    of the palm). Bounds x -0.0196..0.0695, y -0.0470..0.0374,
    z -0.0140..0.0945: a heavy medial mass running from the wrist toward the
    front, hanging just above the fingertips.
- **Rig structure:** rig children per hand are `palm-<side>`,
  `finger-pivot-<side>-<i>` (`i = 0, 1`) each containing
  `finger-<side>-<i>`, and `thumb-pivot-<side>` containing `thumb-<side>`
  (4 children per hand). Pivots are real `Group`s with **zero rest
  rotation** — rotating them is the later finger-bending stage. `root`
  children per side are only `arm-<side>` and `hand-<side>` (4 root
  children total); there is no `wrist-<side>` mesh, no bridge and no hinge.
- **Material and texture:** one shared material for the entire limb:
  `this.furMat = new MeshLambertMaterial({ color: FUR_COLOR, map: furTex,
  side: DoubleSide })` with `FUR_COLOR = 0x5c4737`, where `makeFurTexture()`
  returns the procedural strand `CanvasTexture` in a browser and `null` in
  Node. Arm, palm, fingers and thumb all use `this.furMat` (`this.handMat`
  is only an alias for compatibility; there is no separate hand material,
  texture or image asset). `DoubleSide` guards against any inward-facing
  triangle. `HAND_COLOR` is an alias of `FUR_COLOR`.
  `buildHandPieceGeometry` projects fur UVs around the wrist axis at the
  same physical scale as the arm (`u = angle / 2π` in left-canonical
  coords, `v = -z / REST_REACH`, shifted at runtime to the forearm ring's
  `V`), so the strands run continuously from forearm through palm toward
  the fingers. The palm's base-ring copies get the welded seam normals from
  `_rebuildArm` (so palm faces containing ring vertices are not purely flat
  shaded at the seam; all other faces, and all finger/thumb faces, are flat
  shaded).
- **Floor contact values** (palm flat at `handPos.y = 0.05`, measured by
  `test/model.test.mjs`): fingertips `y ≈ 0.0002 m` (both fingers); palm
  `≈ 0.0160 m`; thumb `≈ 0.0030 m` (still >2 mm above the fingertips, which
  the floor-contact test requires); forearm tube `≈ 0.0160 m`. The
  fingertip tips are the contact surface; the palm and forearm clear them
  by ~1.6 cm. If you change the finger rest pose, the collar, `HAND_WRIST`,
  `WRIST_ANAT` or the forearm profile, rerun the floor-contact test and
  re-check these numbers.

## Tests

```sh
npm test           # 27 Node tests: 19 physics/locomotion + 8 model
npm run test:e2e   # Playwright + IWER emulated Quest; needs browsers installed
```

- `test/model.test.mjs` (8 tests) covers: shoulders/head yaw only; one
  seamless tube per arm with a real bent elbow and open wrist ring that is
  the palm's base ring (no separate wrist mesh); stretching, snap turns, and
  floor contact; the hand rigs' deliberate inward `HAND_TURN`; the adapted
  reference gorilla hand (piece data and mesh counts: palm 111 tris / 85
  unique verts, pinkie 72/41, index 81/46, thumb 90/53, i.e. 354 tris per
  hand; the first 36 palm vertices form the circular `HAND_WRIST` ring in
  CCW order; palm is a chunky block; the two thick fingers hang from the
  reference knuckle pivots, curl their tips to y = -0.0498 and reach forward
  past the palm; the heavy thumb sits on the medial side just above the
  fingertips; arm and hand share one double-sided `furMat`, unindexed
  triangles with finite unit normals and in-scale fur UVs; fingers/thumb
  flat-shaded, palm ring carries welded seam normals; zero rest pivot
  rotations; left and right hands exact mirrors); the palm-down push-off
  pose where fingertips are the lowest surface at `y ≈ 0`, the palm, thumb
  and forearm stay above; and the hand pitch/roll/yaw/combined poses with
  palm geometry rigid in the hand frame, the forearm's last ring rolling
  with the palm, and the frame and tangent turning gradually between rings
  even at extreme wrist angles.
- `assertGlued()` checks physics-hand attachment, the hand group copying the
  controller quaternion 1:1, finite positions/normals, unit normals, smooth
  ring steps/radii, the tube ending exactly at the wrist ring, the palm base
  ring matching the arm's last ring (positions, normals, UVs, circular hoop
  in the hand wrist plane), no `wristMesh`/`wrist-<side>` node, and `root`
  holding only `arm-<side>` + `hand-<side>` per side. When changing hand/arm
  geometry, update tests deliberately (do not just delete failing
  assertions).
- Quick visual checks can be done in a temporary local preview harness with
  poses `photo`, `floor`, etc. and close-up camera views. The harness is
  **not** part of the repository; if you recreate one, always cache-bust ES
  module imports (`?v=Date.now()`), because a plain static server may serve
  stale modules.
- Agents normally cannot wear the headset: a Quest 3 connected over USB can
  be used to open the local page in Quest Browser and inspect it via
  `adb forward tcp:9222 localabstract:chrome_devtools_remote` + Playwright
  `connectOverCDP` (page load, WebGL render, XR support), but starting and
  feeling an immersive session still needs the owner wearing it. Report
  honestly what was and was not verified in VR.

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
- **Fur unification + wrist skin bridge (previous version, superseded):**
  hands switched to the **same `furMat` and procedural fur texture** as the
  arms (no separate hand material, texture or image asset); hand UVs are
  projected in the same physical scale/direction as the arm; the forearm
  tube ended at `WRIST_ANAT = (0, 0.0025, 0.1015)`; a dynamic
  `wrist-<side>` bridge connected the open wrist ring to the palm's cut
  contour and folded like skin when the wrist bent. Floor contact was
  fingertips-first. Finger-bending animation is still **not** implemented
  (pivot groups remain ready).
- **Rigid wrist + compact hand sculpt (superseded by the low-poly rework):** owner feedback
  was that the hands behaved unnaturally, the wrist connection layer broke
  and the palms looked crude/giant. The dynamic skin bridge was replaced by
  a **rigid 5-span fur wrist bridge** (`wrist-<side>`, 6 rows × 37 columns,
  fixed in the hand rig frame, `WRIST_ANAT = (0, 0.002, 0.100)` → palm cut
  `HAND_WRIST.z = 0.070`, 0.034 round forearm → 0.036×0.018 superellipse)
  that can never fold/tear; the forearm's last ring is locked to it and
  shares welded blended normals; the forearm is now a **cubic Bezier** that
  bends into the wrist axis (capped at `MAX_WRIST_BEND = 95°`, circular-arc-
  style asymmetric handles) with **18 rings packed toward the wrist**
  (arc fraction `1-(1-k/18)^1.4`); ring 50/+1 = 50 rings, wrist radius
  0.034 m; frame field is seeded at the wrist ring (`sign*handX`,
  `-sign*handY`) and parallel-transported backward so palm roll twists the
  forearm smoothly. `handData.js` was resculpted: slimmer rounded palm
  (0.077 wide × 0.128 long × 0.036 thick, 433 v / 828 t, front narrowed
  behind the finger roots, hidden front pole), two wide-rooted chunky
  fingers (`698` v / `1,392` t each, 0.033 m root, droop curve with tip at
  local `y ≈ -0.050`, no root collar, knuckle swell replaced by gentle
  `bulge 0.035`), one thick thumb starting deep in the palm heel
  (`698` v / `1,392` t). `HAND_COLOR = FUR_COLOR` alias restored in
  `model.js`. Floor contact at `handPos.y = 0.05`: fingertips `0.0003` /
  `0.0001 m`, thumb `0.0209`, wrist bridge `0.0180`, arm `0.0177`, palm
  `0.0340`. Tests rewritten to 8 model tests (27 total); verified only with
  Node tests + local browser preview renders (front/dorsal/three-quarter/
  side/palmar, floor and forward FP views, bent stress poses) — **not on a
  real headset**, owner confirms on Quest 3.
- **Live site (GitHub Pages):** the game is served from
  **https://kulerdev.github.io/ape-climb-vr/** (Pages rebuilds from `main`
  ~30–60 s after a push). The old **https://wx1935393.github.io/ape-climb-vr/**
  is a separate, outdated copy and must not be linked. GitHub Pages sends
  `Cache-Control: max-age=600`, so a Quest Browser that loaded the previous
  build can keep showing it for up to ~10 minutes after a push (even on
  reload), plus the build lag. When the owner reports "nothing changed",
  first confirm which URL they opened and have them reload/reopen the tab
  after the cache has expired (or clear site data).
- **Low-poly procedural hand rework (superseded by the reference-adapted hand):** the owner asked to rework
  the hand model completely as a low-poly procedural model, using the
  `hand.glb` / reference gorilla model only as a proportions and silhouette
  reference (never loaded into the game, no vertices copied, no asset or
  attribution in the game). The sculpted palm/digits and the rigid wrist
  bridge were removed entirely:
  - no separate wrist mesh (`wrist-<side>`, `wristMesh`, bridge, hinge);
    `root` now holds only `arm-<side>` + `hand-<side>` (4 children), and the
    arm's last ring is the palm's circular base ring (`HAND_WRIST` z 0.100,
    r 0.034, 36 segments) welded in position, normal and UV;
  - `src/handData.js` now holds explicit flat-face triangles only (no
    CylinderGeometry/CapsuleGeometry and no lofted sculpt): 36-segment round
    base ring → wider, thinner superellipse knuckle ring (`PALM_FRONT` z
    -0.030, halfWidth 0.0455, halfHeight 0.0112, exponent 3.4) closed by a
    flat front cap = 108 unindexed triangles; two closed triangular fingers
    (6 triangles each) with roots flush on the knuckle edge, inner edges on
    the centreline and tips converging/nearly touching at y -0.0498
    (pinkie z -0.128, index z -0.131; pivots ±0.02275, -0.001, -0.030); one
    lateral triangular thumb wedge (6 triangles, pivot 0.035, 0, 0.004, tip
    0.080, -0.006, -0.023). Total 126 flat-shaded triangles per hand;
  - `buildHandPieceGeometry` emits unindexed BufferGeometry (crisp facets),
    mirrors the right hand and keeps the shared double-sided `furMat`,
    procedural fur texture and in-scale fur UVs; `HAND_COLOR = FUR_COLOR`;
  - forearm fixed back to a clean round taper right up to the wrist: the
    morph of the last forearm rings toward the palm contour (which read as a
    crooked forearm near the wrist in preview shots) was reverted; the round
    forearm ring itself is the palm base ring;
  - floor contact at `handPos.y = 0.05`: fingertips `0.0002 m`, palm
    `0.0180 m`, thumb `0.0405 m`, arm `0.0177 m`.
  Tests (8 model / 27 total) and docs updated; verified only with Node tests
  + local browser preview renders — not on a real headset, owner confirms on
  Quest 3.
- **Reference-adapted gorilla hand (current):** the owner asked to stop
  hand-authoring the hand triangles and instead adapt the reference GLB
  ("скопировать все с модели ... не прям перенести, а адаптировать").
  `src/handData.js` now holds the adapted reference left-hand surface
  (354 triangles / 225 unique vertices): palm block + 44-triangle wrist
  collar to the round forearm ring (`HAND_WRIST` = circle r 0.034 at
  z 0.085, `WRIST_ANAT = (0, 0, 0.085)`, `WRIST_LOCAL` both sides
  `(0, 0.0738, 0.0422)`), two thick curled fingers (72 + 81 tris) on
  reference knuckle pivots (Middle1 `-0.05386, 0.02045, -0.02218`; Index1
  `-0.00438, 0.02045, -0.02046`) and a heavy medial thumb (90 tris, pivot
  `0.02443, -0.02093, 0.04290`). Reference scale 0.9387, distal joints posed
  (`Index2 -33.55°`, `Middle2 -28.38°`, `Thumb2 +19.57°`) so fingertips rest
  at y = -0.0498 and thumb at -0.0470. The GLB is not loaded or shipped; the
  source model is credited in `README.md` Licenses (CC-BY-4.0, octoprosxl).
  Everything else is unchanged: rig/pivot/root structure, `HAND_TURN`,
  shared `furMat`, fur UV projection, stretchy arm tube, locomotion code.
  `PALM_FRONT` removed; tests (`test/model.test.mjs` hand test) rewritten for
  the new data; floor contact at `handPos.y = 0.05`: fingertips `0.0002 m`,
  thumb `0.0030 m`, palm and forearm `0.0160 m`.
- **Hub collision-matching + desk/chair round (current, after `1605bda`):**
  owner asked for all map collisions to match the textured geometry, the
  table to stand on the floor and be bigger (the computer especially), a
  plain white screen for now, and a chair beside the table; also connected
  their Quest 3 over USB. Done in `src/hub.js`: the old shelf computer was
  replaced by a floor-standing desk against the +X wall (`DESK`), a bigger
  CRT (`0.86 × 0.62 m`) on a horizontal case with a plain white
  `MeshBasicMaterial` screen, keyboard/mouse, and a tucked-in wooden chair
  (`CHAIR`); each visible part has its own tight collider. Wall colliders are
  built from the exact jittered lat vertices of each painted wall quad
  (bilinear splitting where quads twist; 2.2 cm backing on bay shoulders
  faces 14/21, 12 cm elsewhere) with the winding-based outward normal.
  The arch patch colliders mirror the visible polar fan (same samples/hits,
  thin 10 cm `arch` slabs, radially subdivided); tunnel sleeves use thin
  `tunnel-floor` / `tunnel-wall` slabs; the ledge uses adaptive z-slices
  (`PLAT_BOXES`, ~1 cm edge tolerance); floor sectors reach only to the
  wall/tunnel ends (no invisible apron); crates and lamp got tight boxes.
  World now has 1576 boxes: 726 `trunk`, 482 `arch`, 224 `platform`, 70
  `tunnel-wall`, 34 `floor`, 16 `tunnel-floor`, plus props. Ray probe (9
  origins × 6 heights × 72 horizontal + 36 slanted shell-only rays, 5320
  steep both-hit): p50 0.8 cm, p90 2.0 cm, p99 3.5 cm, 3 rays >6 cm (all
  grazing the opening-1 fan edge at the bay-mouth corner, physically flush),
  zero collider-only room rays. Passage clearance grid clear at least
  ±0.52 m wide up to ~1.0 m, apex ~1.32 m. `src/main.js` only adds `hub` to
  `window.__game` for debugging. Board top page now lists 8 lines (the board
  tightens spacing to 8 px when there are more than 7): `NEW HUB TUNE: DAWN,
  REARRANGED`, `HUB MUSIC SMOOTHER, LIGHTER`, the reference-hand note `NEW
  HANDS FROM REFERENCE MODEL` last, and desk/PC merged into `DESK + CHAIR +
  BIGGER WHITE PC`.
  Verified: `node --check`, `npm test` (27 pass after the hand rework),
  desktop browser preview (screenshots of desk/chair/PC, bay/board, front
  arch; board flips via ←/→, desktop click left/right, VR-hand-touch
  simulation with 550 ms latch; music start/stop smoke, zero app console
  errors except a benign favicon 404). Quest 3 over USB:
  `adb reverse tcp:8080 tcp:8080`, opened `http://localhost:8080/` in Quest
  Browser via adb, inspected via `adb forward tcp:9222
  localabstract:chrome_devtools_remote` + Playwright `connectOverCDP`: page
  title "Ape Climb VR", `window.__game` present, WebGL canvas renders the
  hub, `navigator.xr.isSessionSupported` = true, status "Ready...". A CDP
  click on ENTER VR did not enter VR while the headset was not being worn
  (request stayed pending / reported an already active session); immersive
  VR still needs the owner to wear and confirm in the headset. Do not treat
  CDP clicks as a real VR test.
- **Hub soundtrack rework (current):** owner attached the “Dawn of the Doors”
  m4a and asked for that real tune in the hub, altered/re-converted enough to
  avoid problems. Analysis of the attached file (decoded 213.44 s, 48 kHz
  stereo): slow ambient piece, 64 bars of 4/4 at ~72 BPM, chord cycle
  B → D → G → A repeated 16 times, two 4-bar lead themes with syncopated
  note pairs around beats 3.5–4.5 (theme A: A#4–C#5 / D5–G4 / A4–E4 / G4–F#4;
  theme B: B4–C#5 / D5–E5 / F#5–A5 / B5–F#5), ~94 % of energy below 250 Hz.
  The old
  `src/music.js` (~65 KB MIDI-derived additive piano transcription, commit
  `06946ed`) did not match the audio (median note 0.03 s, bass-heavy,
  chroma mismatch) and was replaced. New `src/music.js` = “Dawn of the
  Hollow”: fully procedural Web Audio arrangement (no audio files, the m4a
  is not shipped/sampled), transposed down 2 semitones to A–C–F–G, 76 BPM,
  60 bars = 189.47 s seamless loop. Keeps themes A and B, adds original
  answer theme C, sparse high Lift, 8-bar bridge (F–G–A–C / F–G–C–G),
  beat-2 counter-line, intro/outro, and new voices (pad, sub bass, glass
  bell, felt piano, music-box arpeggio, soft kick/shaker, wind, synthetic
  2.8 s convolution room, dotted-eighth echo). `buildEvents()` creates 1443
  sorted events; scheduler keeps the old `kick`/lookahead/re-anchor/loop
  logic and `{ start, stop, resume }` API. Board top page first line:
  `NEW HUB TUNE: DAWN, REARRANGED` (8 lines together with the owner's
  `NEW HANDS FROM REFERENCE MODEL` note); README/AGENTS updated.
  Verified: `node --check` (music/hub/main), `npm test` 27/27; fake
  Web Audio harness ran the real module through two loops (4815 scheduled
  sources, 0 param/start-stop problems, loop wrap exactly +189.474 s,
  stop clears timers, restart/rapid toggles OK); desktop browser preview
  (fresh load: no context before gesture; pointerdown starts ctx running;
  intro RMS 0.080/peak 0.25, verse RMS 0.090/peak 0.30, climax-slice RMS
  0.119–0.124/peak 0.48–0.50; stop → RMS 0; restart and repeated `start()`
  OK; only benign favicon 404 in console); hub screenshot shows the board
  with the new first line and unchanged room. Not auditioned by ear by the
  agent and not tested in an immersive headset session — owner should
  listen on Quest 3 and report mix/taste tweaks.
- **Hub music glitch fix (current):** owner reported occasional sharp
  roughness/crackle and music cutting off, and clarified that music must play
  only in the hub and change atmospherically when travelling to another
  location (future requirement). Quick fixes applied: replaced the 2.8 s
  stereo `ConvolverNode` room with a cheap algorithmic stereo reverb
  (pre-delay + 4 damped feedback delays + 2 allpass diffusers per side,
  disposed on stop); music `AudioContext` now uses `latencyHint: 'playback'`
  for a larger glitch-resistant buffer; dropped the faintest bell/piano
  partials (non-soft bell 5 → 4 partials, piano 5 → 4); after a clock jump
  the re-anchor schedules the next event 0.25 s ahead and eases master down
  50 ms / up 0.6 s; `main.js` unlocks audio on XR controller
  `select`/`selectstart`/`squeeze` (in case Quest Browser suspends audio in
  VR without a DOM gesture) and the hand-touch tap buffer gets a 2 ms
  fade-in (no start click) on an `'interactive'` context. Board top page now:
  `NEW HUB TUNE: DAWN, REARRANGED`, `HUB MUSIC SMOOTHER, LIGHTER`, `DESK +
  CHAIR + BIGGER WHITE PC` (merged to stay at 8 lines), etc. Verified:
  `node --check`, `npm test` 27/27, fake Web Audio harness two loops (4567
  sources, 0 problems, loop wrap +189.474 s, stop/restart/rapid toggles OK);
  desktop browser preview (fresh load: no context before gesture; play RMS
  0.084/peak 0.27; stop → RMS 0; restart RMS 0.083/peak 0.27; climax slice
  RMS 0.120–0.122/peak 0.47–0.51, 0 clipped samples, bands sub ~42 / low
  ~40 / mid 16–20 / hi 0.1–0.2; only benign favicon 404). Not auditioned on
  Quest 3 — owner should confirm whether crackle/cut-offs are gone; if they
  persist, the likely next step is a lower-polyphony arrangement or a
  pre-rendered offline audio buffer, and the hub-only/adaptive-location music
  requirement is logged for when other locations exist.
- Known simplifications: fingers are static (no finger tracking, pivots
  unrotated); hand pieces are cut from one reference surface into
  palm / finger / thumb meshes that meet edge-to-edge at rest (rotating a
  pivot would open the cut); the collar lives in the palm piece; no body or
  head mesh yet; `makeFurTexture` is canvas-only.
