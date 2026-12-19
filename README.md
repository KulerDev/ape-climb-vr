# Ape Climb VR

A WebXR game that runs in the browser (Quest Browser) and uses arm-based locomotion like Gorilla Tag. There's no joystick movement: you push the ground and walls with your hands to run, jump and climb. It comes with a test map full of obstacles.

## Hub (default world, `src/hub.js`)

The default page opens a warm, safe painted-cave retro hollow: a slightly elongated low-poly cave (~2.1 m across, low ceiling ~2.0–2.6 m, 34 × 8 faceted wall columns) with soft painted canvas textures. Walls, floor and ceiling share one painterly family, and that painted texture doubles as this world's "wood" for the built-in ledge, desk, chair, crates, board backing and computer. The back bay is deeper and asymmetric, with a ~0.5 m high organic ledge (floor-paint top, wall-paint sides) holding a big **CHANGE LOG** board (1.4 × 0.7 m screen, 4 pages, newest first) and three A4 flyers, one reading **Beta 0.0.1**. Flip pages by touching the board in VR, clicking its left third / right side on desktop, or pressing ← / →. Two irregular **arch mouths touching the floor** open through short dark receding tunnels into black fog; there is no exterior world.

A proper floor-standing wooden desk (1.35 × 0.68 m, top at 0.76 m, four legs on the floor) stands against the +X wall carrying the classic beige computer: a much bigger CRT (0.86 × 0.62 m) on a chunky horizontal case, a **plain white screen for now**, keyboard, mouse, floppy slot and LED. A wooden chair with a cushion is tucked in front facing the desk. Nearby are larger framed crates with a corner candle, a cream floor lamp, pixel notes, bunting under the ceiling, a ceiling hole onto the blocky twilight sky and drifting warm pixel dust. The warm lighting (hemisphere + directional fill, sky-hole, bay, lamp, candle, PC and magenta point lights) is kept at the approved look.

Collision follows the visible geometry closely: wall boxes are built from the exact jittered lat vertices of every painted wall face (split bilinearly where a quad twists, with thin backing on the bay-shoulder faces), the arch patches mirror the visible polar fan, the tunnel sleeves have thin floor/wall slabs, the ledge uses adaptive z-slices, and the desk, computer, chair, crates and lamp each have tight boxes matching their visible parts. The floor ends at the short tunnel sleeves, so there is no invisible apron beyond the arches. The soundtrack (`src/music.js`) is an original, fully procedural Web Audio arrangement based on the attached “Dawn of the Doors” tune: the recording itself is not shipped or sampled — its harmony and lead were transcribed, transposed down a whole tone (A–C–F–G), played at 76 BPM and re-orchestrated with new synthesised voices (warm pad, sub bass, glass bell, felt piano, music-box arpeggio, soft pulse, wind, a lightweight algorithmic room reverb) plus an original intro, bridge and outro (~3:10, seamless loop). The music plays only in the hub (`?map=test` has no soundtrack); when other locations are added later, it should change to a matching atmospheric variation on travel. It starts on the first gesture or when entering VR, uses a larger glitch-resistant playback audio buffer, re-unlocks itself if Web Audio is suspended or interrupted (including on controller presses in VR), and stops when the VR session ends. Append `?map=test` to the URL for the older obstacle test course (`src/map.js`). Every project change should get a line on the first page of the in-world change log (`CHANGELOG` in `src/hub.js`).

## The movement

`src/player.js` is a **line-by-line port** of [`Player.cs` from GorillaLocomotion](https://github.com/Another-Axiom/GorillaLocomotion) (MIT, Another Axiom), the open-source locomotion system behind Gorilla Tag. The values come from its `Gorilla Rig` prefab:

| Parameter | Value |
|---|---|
| velocityHistorySize | 8 frames |
| velocityLimit | 0.4 m/s |
| maxJumpSpeed | 6.5 m/s |
| jumpMultiplier | 1.1 |
| maxArmLength | 1.5 m |
| unStickDistance | 1 m |
| minimumRaycastDistance (hand radius) | 0.05 m |
| defaultSlideFactor | 0.03 (0.001 with one hand) |
| defaultPrecision | 0.995 |
| Head | SphereCollider r = 0.15 |
| Body | CapsuleCollider r = 0.15, h = 0.5, offset (0, −0.24, 0.06) relative to the head |
| Rigidbody | mass 1, drag 0, Unity gravity −9.81, default PhysicMaterial (friction 0.6, bounce 0) |

The port keeps everything from the original: the iterative sphere casts (`IterativeCollisionSphereCast` / `CollisionsSphereCast`), the hand sticking to the point it touched, averaging when both hands touch, the `2·9.8·dt²` term that keeps contact, the 8-frame velocity history, the ×1.1 jump capped at 6.5 m/s, unsticking at 1 m, and `Surface.slipPercentage`. `src/physics.js` reproduces Unity/PhysX semantics: a cast ignores colliders it already overlaps, a zero direction never hits, and so on.

There are only two additions, and neither changes normal movement:
1. **Snap turn**: the original `Turn()` would yank the body back toward hands that are touching a surface. Here the hands rotate with the player instead.
2. **Hand safety net**: in acute creases (a tilted wall meeting the floor), the casts can let a hand sink into a surface a little more every frame. The hand gets pushed back out. This triggers only below the casts' own contact radius, so it never fires during normal contact.

## First-person model (`src/model.js`)

For now the player is a pair of long gorilla arms — no body or head yet. The shoulders hang at headset height (7.5 cm below the eyes, 20.5 cm to each side, 4 cm behind the face) and follow the head's **yaw only**, so pitching or rolling your head in VR never rolls the arms. Each hairy arm is **one seamless tube** — rounded shoulder cap, upper arm, smoothly rounded bent elbow and forearm — swept along shoulder → elbow → wrist with 36 radial segments and 50 rings (1,851 vertices / 3,564 triangles), so there are no ball joints, seams or facets. The radius follows a smooth spline (thick at the shoulder, tapering to the elbow, a slight forearm swell, then tapering to the wrist). The elbow bends out to its side and slightly down: it folds strongly when the hand is near the shoulder and keeps a visible bend when the arm is stretched far out. Nominal segment lengths are 0.30 m (upper arm) and 0.32 m (forearm); past 0.62 m reach both segments stretch together. The forearm centreline is a cubic Bezier that leaves the elbow line and bends toward the hand's wrist axis (up to `MAX_WRIST_BEND = 95°`; a hand tilted further turns at the palm base), with rings packed more densely toward the wrist so the bend stays smooth at any pose.

The hands are drawn exactly where `player.lastLeft/RightHandPosition` keeps the physical hands and follow the controller's WebXR **grip** orientation. Each hand is a **low-poly gorilla hand adapted from the reference player model** — [Fearing Gorilla New Player Model](https://sketchfab.com/3d-models/fearing-gorilla-new-player-model-529ba74072e4409d89695d9e3ba3d4be) by octoprosxl (CC-BY-4.0) — and baked into `src/handData.js` as explicit triangles; the GLB itself is not shipped or loaded at runtime. The reference's left-hand surface (palm block, two thick fingers, heavy thumb) was taken from its rest mesh, rescaled to the arm's wrist radius, re-posed so the fingertips rest on the floor and re-joined to the round forearm ring with a short wrist collar. It lives in the anatomical frame (`+x` toward the thumb side, `+y` out of the back of the hand so the palm faces `-y`, `+z` toward the wrist so the fingers point `-z`), and the right hand is its mirror image. The hand is rigged into grip space with the unchanged deliberate **inward turn of `HAND_TURN = 0.52` rad (~30°)** toward the thumb side: with the hand held flat palm-down, the fingers of the unturned rig would toe outward by 30°, and the turn yaws both hands inward (the left hand to the right, the right hand to the left) so they point straight ahead/toward the centre. In the default holding pose (controllers pointing ahead) the palms still face inward, the backs face outward, the fingers point nearly level forward and the thumbs sit inner/upper. A `gripQuatForHandFrame(side, frame)` helper converts a desired anatomical world frame into the matching controller grip quaternion.

There is **no separate wrist piece**: the forearm tube ends in a circular ring at `WRIST_ANAT = (0, 0, 0.085)` in the anatomical hand frame, and that ring **is** the palm's base ring (`HAND_WRIST`: circle of radius `0.034 m`, 36 segments, the first 36 vertices of the palm). The arm and the palm meet vertex for vertex, normal for normal and UV for UV, rigidly locked in the hand frame, so the forearm flows straight into the hand with no extra mesh, hinge or seam; the palm's own wrist collar bridges from that round ring to the reference hand's slanted wrist opening. The forearm itself stays a smooth round tube all the way to that ring. The forearm twists smoothly to follow palm roll (the frame field is parallel-transported backward from the wrist), so palm rotation rolls the forearm like pronation instead of collapsing a hinge.

The hand is **four meshes under the rig**, 354 flat-shaded triangles per hand (225 unique vertices): the palm block with its wrist collar (`palm-<side>`, 111 triangles, about `0.099 m` wide × `0.125 m` long × `0.080 m` tall), **two thick curled fingers** on knuckle pivots (`finger-pivot-<side>-0` lateral/pinkie-side finger, 72 triangles, and `finger-pivot-<side>-1` medial/index-side finger, 81 triangles; both arc forward and curl their tips down to the floor) and **one heavy thumb** (`thumb-pivot-<side>` with `thumb-<side>`, 90 triangles, running down the medial side of the palm from the wrist toward the front). The vertices are baked in `src/handData.js`; the right hand is the mirror image. Arm and hand share the single double-sided `MeshLambertMaterial` `furMat` (brown fur texture generated procedurally in `makeFurTexture`, base colour `FUR_COLOR = 0x5c4737`); hand UVs are projected around the wrist axis in the same physical scale and strand direction as the forearm, with the V phase following the forearm ring every frame, so there is no colour change or pattern break at the wrist. `HAND_COLOR` is kept as an alias of `FUR_COLOR`; in Node (no DOM/canvas) the texture map is `null` and the material is the flat fur colour.

The fingers are the floor contact: in a flat palm-down pose at the physical hand height (`handPos.y = 0.05`, the 5 cm collision radius) the fingertips curl down to `y ≈ 0.0002 m`, while the palm stays at `≈ 0.016 m`, the thumb hangs at `≈ 0.003 m` and the forearm tube stays at `≈ 0.016 m`. The knuckle pivots and the thumb base pivot are real groups with zero rest rotation (ready for a later finger-bending stage); the curl of the fingers and thumb needed for floor contact is baked into the adapted rest pose and the fingers are not animated yet (the controllers do not track them).

The body is intentionally absent: in multiplayer a third-person body/head can be added in its own group (seen by remote players) while the local player keeps only these arms, e.g. with `camera.layers` or per-player visibility. `GorillaModel` exposes `arms.left/right` (`mesh`, `hand`, `rig`, `geometry`, `shoulder`, `elbow`, `wrist`, `handPos`, `handQuat`, `length`, `upperLength`, `forearmLength`, `wristU`, `wristV`, `ringCenters`, `ringRadii`); its `root` holds only the arm tube and the hand group per side (4 children). The anatomical `rig` holds `palm-<side>`, two `finger-pivot-<side>-<i>` groups (`i = 0, 1`) with `finger-<side>-<i>` meshes, and `thumb-pivot-<side>` with the `thumb-<side>` mesh (4 children per hand). It only reads the player's pose — it never writes to the locomotion state.

## Playing on a Quest 2/3

**Option A: GitHub Pages (HTTPS, nothing to install).** Open **https://kulerdev.github.io/ape-climb-vr/** in the Quest Browser, then press **ENTER VR**. (The old `wx1935393.github.io/ape-climb-vr/` site is a different, outdated copy and is not updated. GitHub Pages caches files for up to 10 minutes, so after a new commit reload the page — or close the tab and reopen it — if the previous build is still showing.)

**Option B: from the PC over USB.**
```sh
npm start                         # serves on :8080 (HTTP) and :8443 (HTTPS)
adb reverse tcp:8080 tcp:8080     # Quest connected over USB
```
Then open `http://localhost:8080` in the Quest Browser. Verified on a Quest 3 over USB: `adb reverse` + opening the local URL loads the hub in Quest Browser with WebGL rendering and WebXR reported as supported; entering the immersive session still needs the headset to be worn and confirmed by the owner.

**Option C: over Wi-Fi.** Open `https://<PC-IP>:8443` and accept the self-signed certificate.

### Controls
- **Hands**: push, slap and swing your arms against surfaces.
- **B / Y**: respawn.
- **Right stick**: 45° snap turn.
- Climb the tall tower and touch the **gold pad** to stop the timer.

## Test map
Staircase of blocks · 3 m climbing wall · 7 m tower with ledges (goal) · 20° and 45° ramps · platforms with growing gaps · low tunnel (1 m) · tree with branches · thin poles · overhanging tilted wall · "slip" surface · solid sign.

## Tests
```sh
npm install
npx playwright install chromium
npm test           # 27 Node tests (19 physics/locomotion + 8 model), no browser needed
npm run test:e2e   # real Chromium + Quest 2 emulator (IWER): 18-19 checks, 0 console errors
```
- **Unit tests**: sphere casts checked against brute force; 1:1 lift when pushing down; jump capped at exactly 6.5 m/s; running; wall climbing; one hand carrying the whole body on a ledge; arm length; unsticking; snap turn; slide factors; plus fuzzing on the real map (chaotic movement, sprinting into every obstacle, irregular frame rates) that checks hands and head never enter geometry and the player never leaves the arena.
- **Model tests** (`test/model.test.mjs`, 8 tests): shoulders beside the headset and upright under head pitch/roll; one seamless arm tube per side bending at an elbow and reaching the wrist of the physics hands at any length, its round last ring being the palm's base ring (welded in position, normal and UV, no separate wrist mesh or hinge); hands visibly resting on the floor when the physical hands do; the deliberate inward `HAND_TURN` (palm-down pose yawed inward by exactly `HAND_TURN` relative to the unturned grip mapping, unrotated grip frame, and Quest forward-pointing grip orientations); each hand being the adapted reference gorilla hand (palm block with the round wrist base ring and 36-vertex seam, two thick fingers curled down to the floor, one heavy medial thumb; arm and hand sharing one double-sided `furMat` with in-scale fur UVs; 354 flat-shaded triangles as unindexed meshes; zero rest pivot rotations; left/right mirror copies); pushing off the floor with palms flat, where the fingertips are the lowest surface and touch `y ≈ 0` while palm, thumb and forearm stay above them; and the hand turned through pitch/roll/yaw/combined poses with the palm geometry rigid, the forearm's last ring rolling with the palm, and the frame and tangent turning gradually between rings.
- **E2E**: an emulated Quest 2 starts a real WebXR session and the test drives the head and controllers: sitting on the body collider, standing on your hands, running and getting stopped by the wall without passing through it, snap turn, B button, jump, exiting VR. Screenshots go in `test-results/`. If there's no GPU, set `E2E_SOFTWARE_GL=1`.

## Licenses
Code: MIT. Locomotion ported from GorillaLocomotion (MIT, © 2021 Another-Axiom, see `vendor/GorillaLocomotion-LICENSE`). three.js (MIT, `vendor/three-LICENSE`). The hand geometry in `src/handData.js` is adapted from **Fearing Gorilla New Player Model** by octoprosxl ([Sketchfab](https://sketchfab.com/3d-models/fearing-gorilla-new-player-model-529ba74072e4409d89695d9e3ba3d4be)), licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/): the reference's left-hand surface was rescaled, re-posed and re-joined to the game's forearm ring; no reference asset, texture or GLB file is shipped. This is a fan project, not affiliated with Another Axiom.
