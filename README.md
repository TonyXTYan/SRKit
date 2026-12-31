# SRKit media

This branch has its own root and shares no history with the source branches. Append commits here. Never merge, force-push or rewrite it. Earlier source revisions depend on the commits remaining available.

A source branch pins one commit in `assets-only.lock`. Pages copies the files in `media/` at that exact revision. Updating this branch alone runs no workflow and leaves the site unchanged. See `site/README.md` on the source branch for the update procedure.

## Two clocks to SGR 1806−20

- [Film](media/intro.mp4), [poster](media/intro.jpg), [full-resolution still](media/intro.png) and [PDF](media/intro.pdf).
- [Small film](media/intro-960.mp4) and [poster](media/intro-960.webp) for the front page, 960 × 540, made from the film with ffmpeg (libx264, CRF 30).
- [Explore](media/intro.html) uses the adjacent `intro.mp4` and switches to a live TeXCast scene on pause. [Transcript and credits](media/transcript.html).
- [Offline film and sandbox](downloads/SRKit-Watch.html), [live sandbox](downloads/SRKit-Gravity.html) and [native deck](downloads/SRKit-Native.html). Download an HTML file and open it in a browser. These standalone copies stay outside the Pages build.
- [TeXCast source and checks](https://github.com/TonyXTYan/demo_TeXCast_SRKit/tree/4f5a008fb8e9303ca6560a39bf5f3d9fc40601d1/intro), [catalogue terms](https://github.com/TonyXTYan/demo_TeXCast_SRKit/tree/4f5a008fb8e9303ca6560a39bf5f3d9fc40601d1/intro/GALAXY.md), [software licences](media/licences.txt) and [SHA-256 checksums](SHA256SUMS).

Every scene draws one map of the Milky Way: measured stars where Earth can see them, and a model of the Galaxy for the rest. The version before, with two lists of stars, is at [`01a5aa6`](https://github.com/TonyXTYan/SRKit/tree/01a5aa61fc151bfd5f065ad512555eda312b5fbf/media).

The movie uses flat-spacetime SRKit timing. It leaves the pull of the star out and ends at rest 180 km from the centre of an illustrative spherical star, whose light bending uses GRKit. The live version goes on into a free elliptical orbit around it.

Contains information from the SIMBAD database, operated at CDS, Strasbourg, France, which is made available under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). OGLE project, University of Warsaw, [Iwanek et al. (2023), Table 1](https://doi.org/10.5281/zenodo.7472598), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The positions of the measured stars were transformed and projected, and the OGLE stars check the shape of the model. The sandbox offers the measured stars and those drawn at each moment under **How it works**.

## Three shorter clips

The `media/sr-*` videos and posters show the sky at one gravity, the twin paradox and the apparent turn of a passing cube. The renderer lives in `tools/clips/` on the source branches.

## The Relativistic Navigator's card

`media/navigator.webp`, 800 × 500, is the map of the [Navigator](https://tonyxtyan.github.io/demo_SRKit_Navigator/) halfway through "Cross the galaxy in 22 years", with the labels of the selected places alone, cut from a screenshot of 31 December 2026. The bright points are its seeded model of the Milky Way. Its measured stars contain information from the SIMBAD database, under the ODbL as above.

## `thumbs/`

The pictures of the labs on the [page of all kits](https://tonyxtyan.github.io/PhysicsKits/), which takes them from here at the commit in `assets-only.lock` on `main`. Each lab has a picture and a clip for dark and for light: `LAB-dark.webp`, `LAB-dark.mp4`, `LAB-light.webp` and `LAB-light.mp4`, drawn by the lab itself, frame by frame. Each is 480 by 300 pixels, and its clip, where it has one, is 640 by 400 at 30 frames a second, with no sound. A picture may be larger, 8 by 5: that page makes its own smaller one. SRKit's own site doesn't use them: its front page runs the labs.

## `screenshots/labs/`

The labs as they were on 26 December 2026, at commit [`5b88cba`](https://github.com/TonyXTYan/SRKit/commit/5b88cba5e0715828d0ae66110897592c93294cc8), in Chromium. Each is 1280 by 860 pixels, but for the front page and the phone.

| Picture | Lab |
|---|---|
| [front-page-16-labs](screenshots/labs/front-page-16-labs.png) | the front page, with all 16 |
| [twin-paradox](screenshots/labs/twin-paradox.png), [on a phone](screenshots/labs/twin-paradox-phone.png) | Twin paradox |
| [fast-die](screenshots/labs/fast-die.png) | A die at nearly the speed of light |
| [pole-in-the-barn](screenshots/labs/pole-in-the-barn.png) | The pole in the barn |
| [einsteins-train](screenshots/labs/einsteins-train.png) | Lightning and the train |
| [light-clock](screenshots/labs/light-clock.png) | The light clock |
| [bells-spaceships](screenshots/labs/bells-spaceships.png) | Bell's spaceships |
| [whose-now](screenshots/labs/whose-now.png) | Whose now is it? |
| [adding-speeds](screenshots/labs/adding-speeds.png) | Adding speeds |
| [turned-without-turning](screenshots/labs/turned-without-turning.png) | Turned without turning |
| [out-of-lights-reach](screenshots/labs/out-of-lights-reach.png) | Out of light's reach |
| [sky-at-speed](screenshots/labs/sky-at-speed.png) | The sky at nearly the speed of light |
| [faster-than-light](screenshots/labs/faster-than-light.png) | Faster than light, to look at |
| [muons](screenshots/labs/muons.png) | Muons that reach the ground |
| [spinning-ring](screenshots/labs/spinning-ring.png) | Light round a spinning ring |
| [fast-billiards](screenshots/labs/fast-billiards.png) | Billiards near the speed of light |
| [hail-a-ship](screenshots/labs/hail-a-ship.png) | Hail a ship with light |

The labs with gravity added on, as they were on 26 December 2026 at commit [`0313dc7`](https://github.com/TonyXTYan/SRKit/commit/0313dc7) ([PR 11](https://github.com/TonyXTYan/SRKit/pull/11)), in Chromium, 1280 by 860 pixels.

| Picture | Lab |
|---|---|
| [front-page-gravity](screenshots/labs/front-page-gravity.png) | the front page, at the gravity labs |
| [starlight-past-a-star](screenshots/labs/starlight-past-a-star.png) | Starlight past a star |
| [star-as-a-lens](screenshots/labs/star-as-a-lens.png), [half and half with exact general relativity](screenshots/labs/star-as-a-lens-half-and-half.png), [at 0.6 c](screenshots/labs/star-as-a-lens-at-0.6c.png) | A star that bends light |
| [late-radar-echo](screenshots/labs/late-radar-echo.png) | The late radar echo |
| [clock-in-orbit](screenshots/labs/clock-in-orbit.png) | The clock in orbit |
| [open-orbit](screenshots/labs/open-orbit.png) | The orbit that never closes |
| [late-gravity](screenshots/labs/late-gravity.png) | Pulled to where it was |

The screenshots use the MIT licence.
