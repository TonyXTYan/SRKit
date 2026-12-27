# SRKit homepage intros — three TeXCast storyboards (design only)

**Art direction:** silent, 16–22 s miniature films, hand-drawn/instrument-line character (like GRKit's apple and ants), not a trailer or another catalogue. Warm amber light, cyan moving objects, green station/home, magenta simultaneity; label the roles, never rely on color alone. The last beat holds a clear explanatory still with SRKit wordmark; gentle fade/reset rather than running physics backward. Each has a single visual surprise. **First choice: Train and lightning**, for a familiar object and a reveal even a non-physicist can understand.

## A. The train and lightning — 17 s (recommended)

| Time | Beat |
|---|---|
| 0–4 s | A thin-lined carriage slides right across a station. Two flashes strike station marks simultaneously; freeze them as distinct, labelled events in the station frame. |
| 4–8 s | The station's horizontal “now” ruler stretches through the event dots; morph the scene into an x–ct diagram, retaining the very same dots (amber null rays at ±45°). |
| 8–13 s | Smooth Lorentz-frame interpolation to a train moving +0.6c. Draw the train's own “now”; the forward flash is earlier, rear later. Show `t′ = γ(t − vx/c²)` only after the visual. |
| 13–17 s | Two event labels remain spacelike separated; common light cones remain intact. Final text “Same events. Different now.” and SRKit. |

**Physics/source:** [Lesson 2](https://github.com/TonyXTYan/demo_TeXCast_SRKit/blob/a630cc17a9a70c606138c1fffd528e531de7df8f/lessons/02-simultaneity/lesson.tex) already uses fixed flash events at x=±3 light-years, t=2 years, a +0.6c observer; t′=0.25 and 4.75 years with common origin. For a train graphic, use the identical dimensionless geometry in e.g. light-seconds/seconds or a scaled conventional example, and state the scale. The time difference is 4.5 in those natural time units; event order and invariant spacelike separation are the point. [`web/boost.js`](https://github.com/TonyXTYan/demo_TeXCast_SRKit/blob/a630cc17a9a70c606138c1fffd528e531de7df8f/web/boost.js), srkit-edu's lesson-2 staged figures, and [`sc-spacetime`](https://github.com/TonyXTYan/demo_TeXCast_SRKit/blob/a630cc17a9a70c606138c1fffd528e531de7df8f/showcase/scenes.js) provide an existing frame/diagram vocabulary; verify event positions with SRKit Lorentz boost. Don't confuse the emission order with the order in which a viewer receives light, or draw a Euclidean rotation of light cones. Frame interpolation is a change of description, not physical acceleration of those objects.

## B. A clock made of light — 16 s

| Time | Beat |
|---|---|
| 0–4 s | Two mirrors; one amber pulse bounces vertically and each return ticks. A second identical clock appears next to it. |
| 4–8 s | Cut to inertial motion: second clock passes at 0.6c. The same pulse runs diagonally between its moving mirrors; both rays have equal speed. |
| 8–12 s | Freeze a half tick, outline the right triangle: vertical mirror separation L, horizontal displacement vΔt, path cΔt. Let `γ = 1/√(1−v²/c²) = 1.25` appear. |
| 12–16 s | The clocks started together: five completed ticks on rest clock, four on the moving clock during the chosen station-frame interval. “Motion changes measured time.” SRKit. |

**Physics/source:** [`sc-clock`](https://github.com/TonyXTYan/demo_TeXCast_SRKit/blob/a630cc17a9a70c606138c1fffd528e531de7df8f/showcase/scenes.js#L663) already draws both clocks, diagonal trail and frozen triangle, with `beta=.6`; its readout is checked in [`showcase/numbers.js`](https://github.com/TonyXTYan/demo_TeXCast_SRKit/blob/a630cc17a9a70c606138c1fffd528e531de7df8f/showcase/numbers.js). Native SRKit light-clock lab and oracle SR-158 can independently check the tick ratio. Screen speed is illustrative, not literal c; labelled station-frame coordinate time and each clock's proper ticks. No viewpoint or reunion claim.

## C. How far could one lifetime go? — 22 s

| Time | Beat |
|---|---|
| 0–5 s | A small ship, home and a distant star; parallel home/ship clocks start together. A glowing trajectory builds from stationary departure into the 1g acceleration curve. |
| 5–10 s | Accelerate, then flip at the midpoint and brake to rest. Zoom the distance ladder from Proxima to the Galactic centre to Andromeda, keeping the target distance and home/ship clock labels visible. |
| 10–17 s | The linear scale stretches into a logarithmic ladder: ~3.54, 19.76 and 28.60 years aboard; home-frame elapsed times ~5.87, 26,002 and 2,500,002 years, respectively. The graphic is a comparison of three separate one-way journeys, not one continuous trip. |
| 17–22 s | A star field or schematic galaxy fades to the still of two clocks: “One journey. Two elapsed times.” SRKit. |

**Physics/source:** Direct rest-to-rest, constant proper-acceleration flip-and-burn at ±1g, flat spacetime, ideal stationary endpoints, distances 4.2465, 26,000, 2,500,000 ly. Existing `SRKit.trip.flipBurn(d, g)` / `SRKit.plan.line` and [`showcase/numbers.js`](https://github.com/TonyXTYan/demo_TeXCast_SRKit/blob/a630cc17a9a70c606138c1fffd528e531de7df8f/showcase/numbers.js) give the exact result; independent check with τ=2c/a acosh(1+aD/(2c²)). Reuse `sc-ladder`/`sc-sky` visual components if suited, not the existing **via-Galactic-centre** route's different 48.1-year/2,538,622-year values. Keep the sky schematic unless using credited SIMBAD/IAU star data and native observer rendering. No claim about feasibility, propellant, survivability, real Milky Way/Andromeda relative motion, or exceeding c.

## Implementation handoff (when approved)

- Work in the TeXCast demo repository, separate branch/directory such as `intro/`; reuse the pinned submodules and components rather than duplicating the SRKit solver. Exact source review: demo_TeXCast_SRKit `a630cc17a9a70c606138c1fffd528e531de7df8f`, TeXCast `b253f0e6ea4f94a457e3460a4bcb55aa1086287d`; the demo already has live component tweening, step/still rendering, role colors and `showcase/numbers.js` checks. Keep a short per-intro numerical fixture and text transcript.
- Native [TeXCast build interface](https://github.com/TonyXTYan/TeXCast/blob/b253f0e6ea4f94a457e3460a4bcb55aa1086287d/docs/BUILDING.md) supports strict fit checks, `-L` loop deck and `-A mp4` video export. Make a reviewed poster plus native HTML or recorded silent MP4; expose ordinary Play/Pause/Replay. The existing TeXCast `?motion=` preference is origin-persistent, so do **not** silently force/change it through iframe URLs. Homepage should use a dedicated local play lifecycle honoring OS reduced motion (static until explicit Play), offscreen/hidden pause, no auto-resume after user Pause. Hold a readable final still; mobile text legibility at 390px, keyboard and transcript/alt description. Preserve SVG/API provenance and asset licensing, verify event/timing accuracy and no frame/console errors with native browser tools before homepage integration. No production implementation or deployment authorized by this storyboard.
