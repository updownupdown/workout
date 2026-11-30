# Realistic 3D figure

Every figure in the app is one 3D person, Ava. The player, the move sheet in the library and the done screen show her live; lists (library, session preview, up next) show a pre-rendered cover of each move (`public/covers/<id>.webp`), which also stands in while the model loads or if WebGL is unavailable. There is no 2D drawing any more; the 2D side/front keyframes remain the authoring format. Playground with every move: `https://updownupdown.github.io/workout/realistic.html`.

## What it is

- A rigged, textured human rendered with three.js, driven by the move's 2D keyframes plus 3D extras. Every move in the app plays; there is no per-move 3D animation work.
- Source: `src/figure/real/` (`rig.ts` retargeting, `dqs.ts` dual-quaternion skinning, `scene.ts` stage and loading), `src/figure/FigureReal.tsx` for the player, `src/realistic/` for the playground page. Asset pipeline: `scripts/realistic/`.

## How the pose data drives the rig

Moves are planar (side view = sagittal plane, front view = frontal plane). The 2D forward kinematics already give each body segment's angle, so each bone just turns by the change in its segment angle relative to the app's `NEUTRAL` pose:

```
boneWorld = Rz(-(θ_pose − θ_neutral)) · boneWorld_neutral
```

No per-bone axis conventions and no twist singularities. Then, per keyframe with ≥2 declared floor contacts, the whole-body rotation is re-solved against the actual skinned mesh (the model's arms are ~6 cm shorter than the 2D mannequin's), and each frame is grounded on the lowest skinned vertex and pinned at the move's anchor. Cost: ~0.4 ms per frame on CPU.

## Making poses physically plausible

The 2D keyframes are only a starting point. Three layers turn them into poses a real body could hold:

1. **3D extras in the pose data** (`Pose` in `figure/skeleton.ts`): `lShX/rShX`, `lHipX/rHipX` (limb out of the move's plane), `lShTw/rShTw`, `lHipTw/rHipTw` (twist), `twist` and `headTw` (upper body / head turn), `tilt` (whole-body lean out of plane) and `bendX` (trunk bend out of plane).
2. **Hand corrections** in `src/data/poses3d.ts` for things the 2D drawing faked: cross-legged sitting, butterfly, hugs and crossed arms in front view, hands behind the head or on the hips, the top of an upright row, arms resting on the floor when lying down, child's pose and pigeon. It can also add floor contacts (`touch`) and targets (`reach`: a hand, or with `from` any bone, kept a set distance from a bone, e.g. hands on knees, soles together).

   The limb values for the harder shapes (cross-legged, butterfly, hug, upright row, hands on hips) were fitted numerically to elbow/wrist or knee/ankle target positions on both bodies rather than guessed.

   In front view the rig also turns a bent leg out at the hip so the kneecap faces away from the shin and the foot follows the knee (warrior II, goddess, tree). A knee only hinges one way, so a knee bent in the frontal plane with the toes still facing the camera is not possible.
3. **Settle on the real mesh** (`figure/real/physics.ts`). For every keyframe a coordinate-descent optimiser minimises
   - floating floor contacts (declared parts must touch the floor),
   - balance: the centre of mass (Winter segment masses over the skinned vertices) must sit at least 2.5 cm inside the support polygon of the parts touching the floor,
   - clipping: capsules fitted to each body segment must not overlap (beyond 2 cm of soft tissue),
   - joint limits,
   - and the distance from the authored angles, so the move keeps its shape.

   Search directions include coupled moves that keep the feet flat (lean from the ankles, hips back, squat), the same move on both legs at once, and a sideways weight shift over one foot. Limb twists are free parameters too.

   Each keyframe is solved from two starts: as authored, and with the whole body's orientation held first so the limbs adapt before the body may roll. Rolling the whole body is cheap and otherwise wins too early (in hook-lying it lifted the hips off the floor instead of moving the feet). The better of the two is kept.

   Results are baked per body into `src/data/settled3d.ts`:

   ```
   npx vite --port 5173 &
   node scripts/realistic/bake-poses.cjs            # every move (~70 min; split over parallel runs to go faster)
   node scripts/realistic/bake-poses.cjs squat,plank # just these
   ```

   The file is rewritten after every move, so an interrupted run keeps its progress. To bake in parallel, give each run some of the moves and its own part file, then merge (see the header of the script).

   A keyframe that is symmetric (both sides alike, no sideways lean, contacts on both sides) is made symmetric again after settling: the two sides are averaged and any lateral lean dropped, so the legs do not drift apart and wobble between keyframes (calf raises).

   The script prints the energy before and after, the balance margin, clip and float counts per keyframe.

## At runtime: planted hands and feet, props

- **Pinning** (`Driver.pins`, `rig.ts`). Each move is sampled 48 times per cycle (or over a hold's entry) and two corrections are cached per move and side:
  - a drift of the whole body over the floor, from a least-squares fit that keeps the parts touching the floor (feet, knees, seat count most, hands less) where they were;
  - for each planted hand and foot, how far it must reach to stay where it was put down, applied with two-bone IK that keeps the limb's bend plane and the hand or foot's orientation.

  - before both, a whole-body rotation that keeps the floor contacts two keyframes share level with each other in between (`levelBetween`): when hands and toes are both planted, as in a push-up, lerping the joint angles alone would lift the toes mid-rep, so the rotation is solved on the mesh for every sample and the keyframes' own values subtracted.

  Measured slide per rep of planted parts (sum of frame-to-frame motion while touching): 90 moves over 3 cm before, 52 after, mostly 3–9 cm (push-up hands 37 → under 3 cm). Moves that should leave the floor say so in `poses3d.ts` (`hop`: star jacks, squat jump) instead of sliding the feet.
- **Smoothness rules** (round 3). A detector (frame-to-frame bone jumps against the move's own pace, plus joints past their limits) traced every twitch to a hard switch somewhere; each one is now continuous:
  - the reach IK bends each limb in its anatomical hinge plane (measured once from the rig with the knee and elbow bent), never from the current joint position, which is ambiguous on a straight limb and flipped knees backwards; it also applies only the change in reach, so zero reach is exactly the authored pose, with no on/off threshold;
  - a part only counts as planted while it is both near the floor and nearly still, and the drift and reach curves are smoothed round the loop, so a foot swinging through or a hand landing at a hold doesn't snap;
  - `levelBetween` interpolates samples where it can't solve instead of dropping them to zero; hand-planting pivots blend by elbow height rather than switching;
  - breathing starts at rest, and doesn't lift arms that bear weight;
  - knees and elbows can't hyperextend (limits 0 and −4°), and in front view the leg turns out fully as soon as the knee bends, so a knee never bends sideways.
- **Splines.** A loop with `spline: true` plays through Catmull-Rom curves instead of straight lines between keyframes (arm circles trace a real circle).
- **Sequences.** Moves that need weight shifts are authored as steps (`replace` in `poses3d.ts`): forearm plank puts one forearm down, then the other, then lifts the knees; pigeon draws the front knee forward before the back leg slides long.
- **Forearm pronation** (`lPr`/`rPr`, + = palm down/forward) turns the hand about the forearm, e.g. palms forward for an overhead press.
- **Flat hands.** A hand on the floor with the palm turned down turns flat about the wrist, and if the palm would then float the forearm (elbow down) or whole arm swings down until it rests.
- **Props** (`figure/real/props.ts`): a dumbbell in each hand, or a flat band (4 cm wide, gathering to 2 cm in the hand) between hands and feet, or a loop round the thighs. A band on a foot wraps under the forefoot like a stirrup: one hand loops it back to that hand, two hands share one band. Its colour runs from orange-yellow to red as it stretches past the slackest it has been in the move. A one-sided side-view pair is shared with the other hand or foot when both limbs move together. The fingers close round a handle.

## Covers

`node scripts/realistic/render-covers.cjs [ids]` (dev server on 5173) renders each move's most telling keyframe (a hold's final pose, the loop keyframe furthest from the start, or an override in the script) with the camera fitted tightly, at 480×320 WebP (~14 KB each, 1.9 MB for all). A mat sized to the figure's footprint is drawn under every pose, so a cover shows at a glance whether the move is standing, kneeling or lying. Re-run after changing poses or re-baking.

Hold moves preview by playing in, pausing, then playing back out (ping-pong) instead of jumping back to the start.

## Costs

| | |
|---|---|
| Model download | ~0.6 MB: 0.18–0.2 MB geometry (glTF + meshopt) and ~0.4 MB WebP textures (1024² colour, normal, roughness for body and head) |
| Code | three.js core ~134 KB gzip (already shipped lazily for the 3D toggle) + ~26 KB gzip for loader, decoder and page |
| GPU | ~9k triangles, 3 draw calls, one 1024–2048² shadow map. Should hold 60 fps on any recent phone; the stats line on the page shows live fps |
| Offline | Not precached; cached by the service worker (CacheFirst) the first time a figure loads, then works offline |

## Licensing

Microsoft Rocketbox Avatar Library, MIT licence since Dec 2020 (commercial use allowed; keep the copyright notice). `public/realistic/LICENSE.txt` ships with the assets.

## Known limits / what "production" would add

- Skinning is dual-quaternion (GPU shader patch plus the same maths on the CPU for floor contacts), which removes the worst shoulder and hip pinching. Corrective blend shapes would be the next step for very deep hip flexion.
- Hands: the data only has wrist bend, so the forearm pronates as the wrist bends (palms flat for push-ups, down dog, planks); half the twist goes in the forearm, half at the wrist.
- Shoulders: collarbones lift slightly as arms go overhead; deep hip flexion tips the pelvis toward the thighs.
- Sided moves on the left side mirror the pose data (left and right swapped) rather than mirroring the mesh.
- Out-of-plane motion is limited to the extras above; feet can't turn out independently of the leg (e.g. the front foot in warrior II).
- Balance is checked at keyframes, not in between. Pinning is a runtime correction on top of the settled keyframes; a hold's entry (stepping into a lunge) may still slide the moving foot.
- Fingers are relaxed, or closed round a dumbbell or band.
- Muscle highlight would need a mask texture per muscle group.
- Rocketbox meshes are mid-poly (2010s game quality). A higher-end look means a custom character (e.g. MakeHuman/MPFB, CC0 output) at 2–4× the download.
