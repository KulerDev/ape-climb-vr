# Ape Climb VR

A WebXR game that runs in the browser (Quest Browser) and uses arm-based locomotion like Gorilla Tag. There's no joystick movement: you push the ground and walls with your hands to run, jump and climb. It comes with a test map full of obstacles.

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

For now the player is a pair of long gorilla arms — no body or head yet. The shoulders hang at headset height (7.5 cm below the eyes, 20.5 cm to each side, 4 cm behind the face) and follow the head's **yaw only**, so pitching or rolling your head in VR never rolls the arms. Each hairy arm is **one seamless tube** — rounded shoulder cap, upper arm, smoothly rounded bent elbow and forearm — swept along shoulder → elbow → wrist with 36 radial segments and 50 rings (1,851 vertices / 3,564 triangles), so there are no ball joints, seams or facets. The radius follows a smooth spline (thick at the shoulder, tapering to the elbow, a slight forearm swell, then tapering to the wrist). The elbow bends out to its side and slightly down: it folds strongly when the hand is near the shoulder and keeps a visible bend when the arm is stretched far out. Nominal segment lengths are 0.30 m (upper arm) and 0.32 m (forearm); past 0.62 m reach both segments stretch together. The forearm centreline is a cubic Bezier that leaves the elbow line and bends toward the hand's wrist axis (up to `MAX_WRIST_BEND = 95°`; a hand tilted further turns at its rigid wrist bridge), with rings packed more densely toward the wrist so the bend stays smooth at any pose.

The hands are drawn exactly where `player.lastLeft/RightHandPosition` keeps the physical hands and follow the controller's WebXR **grip** orientation. Each hand is a sculpted anatomical hand mesh baked into `src/handData.js` (left hand in the anatomical frame: `+x` toward the thumb side, `+y` out of the back of the hand so the palm faces `-y`, `+z` toward the wrist so the fingers point `-z`; the right hand is its mirror image). The hand is rigged into grip space with the unchanged deliberate **inward turn of `HAND_TURN = 0.52` rad (~30°)** toward the thumb side: with the hand held flat palm-down, the fingers of the unturned rig would toe outward by 30°, and the turn yaws both hands inward (the left hand to the right, the right hand to the left) so they point straight ahead/toward the centre. In the default holding pose (controllers pointing ahead) the palms still face inward, the backs face outward, the fingers point nearly level forward and the thumbs sit inner/upper. A `gripQuatForHandFrame(side, frame)` helper converts a desired anatomical world frame into the matching controller grip quaternion.

The wrist is part of the hand. The forearm tube ends in a circular ring at `WRIST_ANAT = (0, 0.002, 0.100)` in the anatomical hand frame, and a fixed **wrist bridge** (`wrist-<side>`, 5 spans, 222 vertices / 360 triangles) turns that ring into the palm's superellipse wrist cut at `z = 0.070` (`HAND_WRIST`: half-width 0.036, half-height 0.018, exponent 2.5). The bridge is built once and moves rigidly with the hand, so rotating or bending the palm can never fold, tear or pinch it: its first ring coincides position-for-position and UV-for-UV with the forearm's last ring, its last ring with the palm's wrist cut, and the forearm's last ring stays locked to the bridge in the hand frame with shared normals. The forearm twists smoothly to follow palm roll (the frame field is parallel-transported backward from the wrist), so palm rotation rolls the forearm like pronation instead of collapsing a hinge.

The hand is one organic, compact sculpted surface (5,004 triangles per hand) split into **four meshes** under the rig: the palm (`palm-<side>`, `433` vertices / `828` triangles, about `0.077 m` wide × `0.128 m` long × `0.036 m` thick, narrowing at the front behind the finger roots), **two chunky fingers** hinged at the knuckle line (`finger-pivot-<side>-0` lateral/pinkie side and `finger-pivot-<side>-1` medial/index side; each `finger-<side>-<i>`, `698` vertices / `1,392` triangles, about `0.033 m` wide at the root and `0.13 m` long, gently curved so the rounded tip droops toward the floor) and **one thick thumb** hinged at its base on the medial side (`thumb-pivot-<side>` with `thumb-<side>`, `698` vertices / `1,392` triangles, about `0.072 m` across, starting deep inside the heel of the palm). The vertices are baked in `src/handData.js`; the right hand is the mirror image. Arm, wrist bridge and hand all share the single double-sided `MeshLambertMaterial` `furMat` (brown fur texture generated procedurally in `makeFurTexture`, base colour `FUR_COLOR = 0x5c4737`); hand UVs are projected around the wrist axis in the same physical scale and strand direction as the forearm, with the V phase following the forearm ring every frame, so there is no seam, colour change or pattern break at the wrist. `HAND_COLOR` is kept as an alias of `FUR_COLOR`; in Node (no DOM/canvas) the texture map is `null` and the material is the flat fur colour.

The fingers are the floor contact: in a flat palm-down pose at the physical hand height (`handPos.y = 0.05`, the 5 cm collision radius) the fingertip surfaces reach `y ≈ 0.0003 m` and `0.0001 m`, while the palm stays at `≈ 0.034 m`, the thumb at `≈ 0.021 m`, the wrist bridge at `≈ 0.018 m` and the forearm tube at `≈ 0.018 m`. The knuckle pivots and the thumb base pivot are real groups with zero rest rotation (ready for a later finger-bending stage), and the gentle curl needed for floor contact is baked into the digit centreline; fingers are not animated yet (the controllers do not track them).

The body is intentionally absent: in multiplayer a third-person body/head can be added in its own group (seen by remote players) while the local player keeps only these arms, e.g. with `camera.layers` or per-player visibility. `GorillaModel` exposes `arms.left/right` (`mesh`, `wristMesh`, `hand`, `rig`, `geometry`, `shoulder`, `elbow`, `wrist`, `handPos`, `handQuat`, `length`, `upperLength`, `forearmLength`, `wristU`, `wristV`, `ringCenters`, `ringRadii`); its `root` holds the arm tube, the wrist bridge and the hand group per side (6 children). The anatomical `rig` holds `palm-<side>`, two `finger-pivot-<side>-<i>` groups (`i = 0, 1`) with `finger-<side>-<i>` meshes, and `thumb-pivot-<side>` with the `thumb-<side>` mesh (4 children per hand). It only reads the player's pose — it never writes to the locomotion state.

## Playing on a Quest 2/3

**Option A: GitHub Pages (HTTPS, nothing to install).** Open **https://kulerdev.github.io/ape-climb-vr/** in the Quest Browser, then press **ENTER VR**. (The old `wx1935393.github.io/ape-climb-vr/` site is a different, outdated copy and is not updated. GitHub Pages caches files for up to 10 minutes, so after a new commit reload the page — or close the tab and reopen it — if the previous build is still showing.)

**Option B: from the PC over USB.**
```sh
npm start                         # serves on :8080 (HTTP) and :8443 (HTTPS)
adb reverse tcp:8080 tcp:8080     # Quest connected over USB
```
Then open `http://localhost:8080` in the Quest Browser.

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
- **Model tests** (`test/model.test.mjs`, 8 tests): shoulders beside the headset and upright under head pitch/roll; one seamless arm tube per side bending at an elbow and reaching the wrist of the physics hands at any length, its cut forearm ring locked to the rigid wrist bridge ring and the bridge welded to the palm's wrist cut contour in position, normal and UV; hands visibly resting on the floor when the physical hands do; the deliberate inward `HAND_TURN` (palm-down pose yawed inward by exactly `HAND_TURN` relative to the unturned grip mapping, unrotated grip frame, and Quest forward-pointing grip orientations); each hand being a compact sculpted fur hand (palm, two knuckle-pivoted fingers, one base-pivoted thumb; arm, wrist bridge, palm, fingers and thumb all sharing one double-sided `furMat` with in-scale fur UVs; palm wrist cut matching the forearm via the bridge; hand-sized finger/thumb meshes with wide roots; zero rest pivot rotations; left/right mirror copies); pushing off the floor with palms flat, where the fingertips are the lowest surface and touch `y ≈ 0` while palm, thumb, wrist bridge and forearm stay above them; and the rigid wrist bridge staying welded and undeformed while the hand is pitched, rolled, yawed and combined relative to the forearm, with the forearm twisting gradually and bending smoothly between rings in every pose.
- **E2E**: an emulated Quest 2 starts a real WebXR session and the test drives the head and controllers: sitting on the body collider, standing on your hands, running and getting stopped by the wall without passing through it, snap turn, B button, jump, exiting VR. Screenshots go in `test-results/`. If there's no GPU, set `E2E_SOFTWARE_GL=1`.

## Licenses
Code: MIT. Locomotion ported from GorillaLocomotion (MIT, © 2021 Another-Axiom, see `vendor/GorillaLocomotion-LICENSE`). three.js (MIT, `vendor/three-LICENSE`). This is a fan project, not affiliated with Another Axiom.
