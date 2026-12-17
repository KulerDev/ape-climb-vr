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

For now the player is a pair of long gorilla arms — no body or head yet. The shoulders hang at headset height (7.5 cm below the eyes, 20.5 cm to each side, 4 cm behind the face) and follow the head's **yaw only**, so pitching or rolling your head in VR never rolls the arms. Each hairy arm is **one seamless tube** — rounded shoulder cap, upper arm, smoothly rounded bent elbow, forearm and wrist tip — swept along shoulder → elbow → wrist with 36 radial segments and 50 rings, so there are no ball joints, seams or facets. The radius follows a smooth spline (thick at the shoulder, tapering to the elbow, a slight forearm swell, then tapering to the wrist). The elbow bends out to its side and slightly down: it folds strongly when the hand is near the shoulder and keeps a visible bend when the arm is stretched far out. Nominal segment lengths are 0.30 m (upper arm) and 0.32 m (forearm); past 0.62 m reach both segments stretch together.

The fists are drawn exactly where `player.lastLeft/RightHandPosition` keeps the physical hands and use the controller's WebXR **grip** orientation. The fist meshes are built in an anatomical hand frame and rigged into the grip space so that in the default holding pose (controllers pointing ahead) the palms face each other (inward), the backs of the hands face outward, the knuckles point forward and the thumbs sit on the inner/upper side of the fist. What you see is therefore what you push off with: shove the floor and the fists sit on the floor at the hands' 5 cm collision radius. Fingers are not animated (the controllers do not track them) — the hands are sculpted fists with knuckles and a thumb.

The body is intentionally absent: in multiplayer a third-person body/head can be added in its own group (seen by remote players) while the local player keeps only these arms, e.g. with `camera.layers` or per-player visibility. `GorillaModel` exposes `arms.left/right` (`mesh`, `hand`, `rig`, `geometry`, `shoulder`, `elbow`, `wrist`, `handPos`, `handQuat`, `length`, `upperLength`, `forearmLength`, `ringCenters`, `ringRadii`) and only reads the player's pose — it never writes to the locomotion state.

## Playing on a Quest 2/3

**Option A: GitHub Pages (HTTPS, nothing to install).** Open **https://wx1935393.github.io/ape-climb-vr/** in the Quest Browser, then press **ENTER VR**.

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
npm test           # 24 Node tests (19 physics/locomotion + 5 model), no browser needed
npm run test:e2e   # real Chromium + Quest 2 emulator (IWER): 18-19 checks, 0 console errors
```
- **Unit tests**: sphere casts checked against brute force; 1:1 lift when pushing down; jump capped at exactly 6.5 m/s; running; wall climbing; one hand carrying the whole body on a ledge; arm length; unsticking; snap turn; slide factors; plus fuzzing on the real map (chaotic movement, sprinting into every obstacle, irregular frame rates) that checks hands and head never enter geometry and the player never leaves the arena.
- **Model tests** (`test/model.test.mjs`): shoulders beside the headset and upright under head pitch/roll, one seamless tube per arm bending at an elbow and reaching the wrist of the physics hands at any length, hands turning with snap turns, fists visibly resting on the floor when the physical hands do, and palms facing inward with knuckles forward in the default controller pose (both with an unrotated grip frame and with Quest forward-pointing grip orientations).
- **E2E**: an emulated Quest 2 starts a real WebXR session and the test drives the head and controllers: sitting on the body collider, standing on your hands, running and getting stopped by the wall without passing through it, snap turn, B button, jump, exiting VR. Screenshots go in `test-results/`. If there's no GPU, set `E2E_SOFTWARE_GL=1`.

## Licenses
Code: MIT. Locomotion ported from GorillaLocomotion (MIT, © 2021 Another-Axiom, see `vendor/GorillaLocomotion-LICENSE`). three.js (MIT, `vendor/three-LICENSE`). This is a fan project, not affiliated with Another Axiom.
