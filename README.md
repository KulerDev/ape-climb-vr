# Ape Climb VR

A WebXR game that runs in the browser (Quest Browser) and uses arm-based locomotion like Gorilla Tag. There's no joystick movement: you push the ground and walls with your hands to run, jump and climb.

By default the page opens the **warm painted-cave retro hub** (`src/hub.js`): a slightly elongated, safe low-poly hollow (~2.1 m across, ceiling ~2.0–2.6 m, 34 × 8 faceted wall columns) with soft painted/blurred rock-like canvas textures instead of pixel blocks; walls, floor and ceiling are the same painterly family, and that warm texture doubles as this world's "wood" for the built-in ledge, shelf, crates and board backing. The back bay is deeper and asymmetric, with a ~0.5 m high organic ledge whose top uses the floor texture and whose rise/sides use the wall texture, holding a big **CHANGE LOG** board (1.4 × 0.7 m screen on a 2.08 × 0.98 m panel, 4 pages) and three A4 flyers, one reading **Beta 0.0.1**. Flip board pages by touching the board in VR, clicking its left third / right side, or pressing ← / →. Two irregular **arch mouths touching the floor** (not perfect circles) open through short dark receding tunnels into black fog — there is still no exterior world. A big beige computer with a pixel screen, teal glow and magenta corner wash sits on an organic shelf growing out of the side wall (shelf top = floor texture, sides = wall texture); nearby are larger framed crates with a corner candle, a cream floor lamp, pixel notes, bunting strung under the ceiling, a ceiling hole onto the blocky twilight sky and drifting warm pixel dust. The warm lighting (hemisphere + directional fill, sky-hole, bay, lamp, candle, PC and magenta point lights) is unchanged from the approved reference look. An original procedural soundtrack (`src/music.js`: a swung 24-bar lounge-jazz "elevator jam" at 138 BPM with walking upright bass, ride cymbal, brushed snare, comping piano, reedy lead, organ pad and an elevator ding-dong) starts on the first click/key press or when entering VR, re-unlocks itself if Web Audio is suspended/interrupted, and stops when the VR session ends. Append `?map=test` to the URL for the older obstacle test course (`src/map.js`), which is what the automated tests use. Every project change should get a line on the first page of the in-world change log (`CHANGELOG` in `src/hub.js`).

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

For now the player is a pair of long gorilla arms — no body or head yet. The shoulders hang at headset height (7.5 cm below the eyes, 20.5 cm to each side, 4 cm behind the face) and follow the head's **yaw only**, so pitching or rolling your head in VR never rolls the arms. Each hairy arm is **one seamless tube** — rounded shoulder cap, upper arm, smoothly rounded bent elbow, forearm and a rounded wrist tip buried inside the palm — swept along shoulder → elbow → wrist with 36 radial segments and 50 rings, so there are no ball joints, seams or facets. The radius follows a smooth spline (thick at the shoulder, tapering to the elbow, a slight forearm swell, then tapering to the wrist). The elbow bends out to its side and slightly down: it folds strongly when the hand is near the shoulder and keeps a visible bend when the arm is stretched far out. Nominal segment lengths are 0.30 m (upper arm) and 0.32 m (forearm); past 0.62 m reach both segments stretch together.

The hands are drawn exactly where `player.lastLeft/RightHandPosition` keeps the physical hands and follow the controller's WebXR **grip** orientation. Each hand is a **copy of the sculpted Gilla hand** from the uploaded `gilla_model_from_website.glb`: the left hand is cut out of the skinned Gilla body mesh at the wrist, placed in an anatomical hand frame (`+x` toward the thumb side, `+y` out of the back of the hand so the palm faces `-y`, `+z` toward the wrist so the fingers point `-z`), scaled to 0.95 and baked into `src/handData.js`; the right hand is its mirror image. The hand is rigged into grip space with the unchanged deliberate **inward turn of `HAND_TURN = 0.52` rad (~30°)** toward the thumb side: with the hand held flat palm-down, the fingers of the unturned rig would toe outward by 30°, and the turn yaws both hands inward (the left hand to the right, the right hand to the left) so they point straight ahead/toward the centre like in the Gilla reference. In the default holding pose (controllers pointing ahead) the palms still face inward, the backs face outward, the fingers point nearly level forward and the thumbs sit inner/upper. A `gripQuatForHandFrame(side, frame)` helper converts a desired anatomical world frame into the matching controller grip quaternion.

The copied hand is one organic, continuous Gilla surface (about 1,552 triangles per hand) split into **four meshes** under the rig: the palm with its wrist cuff (`392` vertices / `472` triangles, `0.107 m` wide × `0.153 m` long including the cuff, wrist opening radius `≈0.052 m` wrapped around the forearm tube), **two long fingers** hinged at the Gilla knuckle line (`finger-pivot-<side>-0` lateral/pinkie side, `208` vertices / `316` triangles; `finger-pivot-<side>-1` medial/index side, `242` vertices / `370` triangles) and **one large thumb** hinged at its base on the medial side (`278` vertices / `394` triangles). There is no separate cuff, capsule or fist blob: the palm's woven wrist cuff overlaps the rounded end of the forearm tube, whose tip stays buried inside the palm heel at the wrist (`WRIST_ANAT = (0, 0.0025, 0.083)`). The hand material `handMat` is a double-sided `MeshLambertMaterial` textured with `src/assets/hand.jpg` — a recoloured crop of the Gilla hand atlas: mottled brown fur (matching the arm's fur colour) on the back and sides of the hand, and bare warm-grey skin on the palm, inner fingers and thumb pad, with the soft Gilla fur/skin boundary. In Node (no DOM/Image) the material falls back to the flat matching fur colour `HAND_COLOR = 0x5a4534`.

The fingers are the floor contact: in a flat palm-down pose at the physical hand height (`handPos.y = 0.05`, the 5 cm collision radius) the fingertip surfaces reach `y ≈ 0.0000 m` and `-0.0002 m`, while the palm stays at `≈ 0.0027 m`, the thumb at `≈ 0.0069 m` and the forearm tube at `≈ 0.0035 m`, and the forearm tip stays buried in the palm heel. The knuckle pivots and the thumb base pivot are real groups with zero rest rotation (ready for a later finger-bending stage), and the small static curl needed for floor contact is baked smoothly into the copied vertices; fingers are not animated yet (the controllers do not track them).

The body is intentionally absent: in multiplayer a third-person body/head can be added in its own group (seen by remote players) while the local player keeps only these arms, e.g. with `camera.layers` or per-player visibility. `GorillaModel` exposes `arms.left/right` (`mesh`, `hand`, `rig`, `geometry`, `shoulder`, `elbow`, `wrist`, `handPos`, `handQuat`, `length`, `upperLength`, `forearmLength`, `ringCenters`, `ringRadii`); the anatomical `rig` holds `palm-<side>`, two `finger-pivot-<side>-<i>` groups (`i = 0, 1`) with `finger-<side>-<i>` meshes, and `thumb-pivot-<side>` with the `thumb-<side>` mesh (4 children per hand). It only reads the player's pose — it never writes to the locomotion state.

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
- **Hub change-log board**: touch the board with a hand in VR to flip to the next page; in the desktop preview, click the board (left third = previous page, right side = next) or press **← / →**. The first page always shows the newest changes.
- **Test map**: climb the tall tower and touch the **gold pad** to stop the timer.

## Test map
Staircase of blocks · 3 m climbing wall · 7 m tower with ledges (goal) · 20° and 45° ramps · platforms with growing gaps · low tunnel (1 m) · tree with branches · thin poles · overhanging tilted wall · "slip" surface · solid sign.

## Tests
```sh
npm install
npx playwright install chromium
npm test           # 26 Node tests (19 physics/locomotion + 7 model), no browser needed
npm run test:e2e   # real Chromium + Quest 2 emulator (IWER): 18-19 checks, 0 console errors
```
- **Unit tests**: sphere casts checked against brute force; 1:1 lift when pushing down; jump capped at exactly 6.5 m/s; running; wall climbing; one hand carrying the whole body on a ledge; arm length; unsticking; snap turn; slide factors; plus fuzzing on the real map (chaotic movement, sprinting into every obstacle, irregular frame rates) that checks hands and head never enter geometry and the player never leaves the arena.
- **Model tests** (`test/model.test.mjs`, 7 tests): shoulders beside the headset and upright under head pitch/roll; one seamless tube per arm bending at an elbow and reaching the wrist of the physics hands at any length; the forearm tube entering the palm at the wrist with its rounded end buried behind the wrist; hands visibly resting on the floor when the physical hands do; the deliberate inward `HAND_TURN` (palm-down pose yawed inward by exactly `HAND_TURN` relative to the unturned grip mapping, unrotated grip frame, and Quest forward-pointing grip orientations); each hand being the copied sculpted Gilla hand (palm, two knuckle-pivoted fingers, one base-pivoted thumb; arm keeps the fur material and the hand uses the shared double-sided textured `handMat` with atlas UVs; hand-sized palm mesh with a wrist opening matching the forearm tube; Gilla-sized finger/thumb meshes; zero rest pivot rotations; left/right mirror copies); and pushing off the floor with palms flat, where the fingertips are the lowest surface and touch `y ≈ 0` while palm, thumb and forearm stay above them and the forearm tip stays buried.
- **E2E**: an emulated Quest 2 starts a real WebXR session and the test drives the head and controllers: sitting on the body collider, standing on your hands, running and getting stopped by the wall without passing through it, snap turn, B button, jump, exiting VR. Screenshots go in `test-results/`. If there's no GPU, set `E2E_SOFTWARE_GL=1`.

## Licenses
Code: MIT. Locomotion ported from GorillaLocomotion (MIT, © 2021 Another-Axiom, see `vendor/GorillaLocomotion-LICENSE`). three.js (MIT, `vendor/three-LICENSE`). Hand mesh and hand texture are adapted from **“Gilla - Player, Right Arm Torn Off”** by **stripes** (Sketchfab, <https://sketchfab.com/stripesvr>), licensed under **CC BY 4.0** (<https://creativecommons.org/licenses/by/4.0/>); changes: the hand was cropped from the skinned mesh, rescaled/re-posed, split into palm/fingers/thumb and its atlas texture was cropped and recoloured. This is a fan project, not affiliated with Another Axiom.
