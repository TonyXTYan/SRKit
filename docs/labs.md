# The labs

Every lab on [the front page](../index.html) is worked out in your browser by SRKit's WebAssembly build. This page derives what
each one shows, says which calls give its numbers, and which rows of the oracle they are checked against. The speed of light is 1
throughout: times in years go with light-years, seconds with light-seconds.

**Colour** is the Doppler factor D, by which the pitch of light has gone up on its way: blue above 1, red below, grey at 1. It goes by the
logarithm of D, so twice and half are equally strong. It is a scale and not what an eye would see. White and grey are what is measured.

- [Twin paradox](#twins)
- [A die at nearly the speed of light](#flyby)
- [The pole in the barn](#barn)
- [Lightning and the train](#train)
- [The light clock](#clock)
- [Bell's spaceships](#bell)
- [Hail a ship with light](#hail)
- [Put a lab in your own page or slides](#use-one)
- [How a lab is made](#make-one)

<a id="twins"></a>

## Twin paradox

A ship goes to a star at distance L and back, at speed v. By home's clocks that takes T = 2L/v. A clock that moves at v covers
dt of home's time in dτ = dt √(1 − v²) of its own, so the ship's clock gains τ = T √(1 − v²). For 4 light-years at
0.8 c that is 10 years at home and 6 aboard.

The ship can say just as well that home moves, so why is it not home that ends up younger? Follow the ship's own reckoning. At position x and
time t, going out at v, the events that it calls simultaneous lie on a line of slope v in the diagram, which meets home at

    t_now = t − v x


On the way out home's clock therefore does run slow by the ship's now, at √(1 − v²) of the ship's own. On the way back the same holds, with −v for v.
But at the turn v becomes −v at x = L, and the ship's now at home moves on by 2vL: 6.4 years in the example, which with 1.8 years on each leg makes ten.
Nothing happens at home then. The ship has changed what it means by now, and it is the one that felt a push.

What the ship *sees* knows no leap. Light that arrives left home at t − x, and home is seen to run at D = √((1 − v)/(1 + v)) on the way out and 1/D on the
way back: a third and three times, for equal times aboard. In the example one birthday arrives on the way out and nine on the way back.

With an engine the leap is spread over the burn. At rapidity φ the line of now has slope tanh φ, and it swings from one tilt to the other as the ship brakes and speeds up again.

SRKit: `plan.line` for each leg, `Worldline.atTau`, `recv` and `send` for the light, `optics.boost` for the line of now, `optics.aberrate` for D.
Oracle: SR-76 and SR-77 (Proxima at 1 g), SR-153 to SR-155 (both clocks of a trip with the engine, and the years that now sweeps over).

Settings: `way` (`sharp`, `burn`), `distance` in light-years, `speed`, `pull` in g, `show` (`both`, `now`, `seen`, `none`), `flashes` (`home`, `ship`, `none`).

<a id="flyby"></a>

## A die at nearly the speed of light

At one instant of the camera's frame a die that goes past at v is √(1 − v²) as long as at rest. That is what a row of helpers with synchronised clocks would find.
A camera is not such a row. It takes in light that *arrives* together, and light from a point at X that arrives at T left at the t that solves

    T − t = |X(t)|


When the die is squarely beside a distant camera, light from the far edge of its back left earlier by the edge's length ℓ, when the die was further back by vℓ. So the back
shows, vℓ wide, beside the near side, which is ℓ √(1 − v²) wide. Those are the sine and the cosine of one angle: the die looks like a whole one that is turned by arcsin v.

That is no accident of this place. The rays that reach the camera are, in the die's own frame, just rays that left it in another direction. For a die that is small or far away, the camera sees the
picture that a camera at rest with the die would see from there (Terrell and Penrose, 1959). In the die's frame a ray at angle θ to its way leaves at

    cos θ′ = (cos θ − v) / (1 − v cos θ)


and θ′ − θ is the turn that the lab shows. A map of directions like this takes circles to circles, which is why a ball keeps a round outline at any speed.

The picture moves along the track at v/(1 + v cos α), with α the angle between its way and the line from the camera to it. Coming nearly head-on that is close to v/(1 − v), far above 1, and nothing goes faster than light:
the die only follows close behind its own picture.

SRKit: `body.seenBatch` for where each corner's light left it and its Doppler factor, `body.pointAt` for one instant, `optics.aberrate` for the turn, `optics.searchlight` for the brightness.
Oracle: SR-127 (brightness squarely beside, 1/γ⁴ at 0.9 c), SR-128 (a ball's round image), SR-136 and SR-137 (a rod that comes and goes). The tests also compare every corner with the formula above.

Settings: `speed`, `what` (`die`, `ball`, `row`), `ghost` (`flat`, `turned`, `none`), `paint` (`shift`, `beam`, `plain`), `follow` (`yes`, `no`), `far` in edges.

<a id="barn"></a>

## The pole in the barn

A barn is L = 15 m long at rest, with a door at either end. A pole of 25 m comes through at v = 0.8 c. By the barn's now it is 25 √(1 − v²) = 15 m long, so there is an
instant at which all of it is inside, and at that instant both doors shut and open again. By the pole's now it is the barn that is short, 9 m. How can both doors have been shut with 25 m of pole in 9 m of barn?

They were not shut *together*. The two shuttings are events, at t = 0 and x = ∓L/2 by the barn. A frame that goes at u gives an event the time and the place

    t′ = γ (t − u x),    x′ = γ (x − u t)


so in it the far door shuts sooner than the near one by γ u L, which is 20 m of light time for u = v = 0.8 c. By the pole's now the far door opens again before the front of the pole is there, and the near door waits until its end is in.
"All of it inside at once" is about two places at one time, and depends on the frame. "The door hits the pole" is about one place and one time, and does not: a pole that is too long for the barn by the barn's now is hit in every frame.

The handle takes you from one frame to the other, by rapidity. The strip on top shows what you measure at your now, and is nothing but the cut through the diagram under it. A time and a distance have one scale there, so light would go at 45°.

SRKit: `optics.boost` for the events, `Worldline.at` for the doors and the pole's ends, met with your now.
Oracle: SR-152 (the 20 m).

Settings: `ride` from 0, with the barn, to 1, with the pole, `speed`, `pole` in metres at rest, `show` (`all`, `doors`).

<a id="train"></a>

## Lightning and the train

Einstein's own example. Lightning strikes both ends of a train, and marks the platform. The one who stands halfway between the marks sees both flashes at one time. The marks are equally far and light has one speed, so for the platform the strikes were simultaneous.
The one in the middle of the train meets the front flash first, as anybody can see. For the train, too, the marks on its ends are equally far and light has the same speed c. So the front was struck first.

By how much? The strikes are 0 apart in time and L/γ apart in distance for the platform, with L the length of the train at rest. In the train's frame that makes

    γ · v · L/γ = v L


sooner at the front: 24 m of light time for 40 m at 0.6 c. That is just what the platform finds wrong with the clocks at the ends of the train, which the train has set by a lamp in its middle: the rear one is ahead by vL.
The other choice, the lamp, shows them being set. Aboard its light gets to both ends at once. For the platform the rear comes to meet the light, and it is there sooner by γvL.

Light in the picture has its colour from its pitch in your frame against that at its source: the platform for the lightning, whose marks are there, and the train for the lamp.

SRKit: as for the barn, with `Worldline.tau` for the clocks aboard.
Oracle: SR-157 (the lamp).

Settings: `ride` from 0, on the platform, to 1, on the train, `what` (`strikes`, `lamp`), `speed`, `long` in metres at rest, `clocks` (`yes`, `no`).

<a id="clock"></a>

## The light clock

Light goes to and fro between two mirrors ℓ = 6 m apart, and each return is a tick: 2ℓ = 12 m of light time. Let the clock move at v across the line between its mirrors. In a tick of length T the light has to cover 2ℓ across and vT along, at the speed c = 1. So

    T² = (2ℓ)² + v² T²,    T = 2ℓ / √(1 − v²)


which is 15 m at 0.6 c. Nothing went into that but one speed of light for all, and that lengths across the way do not change. (If they did, two rings of one size that pass through each other could tell which of them moves.)

Now lay a clock along its way, and let its length be s. The light needs s/(1 − v) to catch the front mirror and s/(1 + v) to come back to the rear one, together 2s/(1 − v²). A rider with both clocks must find them in step, or they could tell that they move. So 2s/(1 − v²) = 2ℓ/√(1 − v²), and

    s = ℓ √(1 − v²)


The lab can also show a lying clock that does not get shorter. It then falls behind, which is what Michelson and Morley looked for and did not find.

SRKit: `shoot.lightDirection` for the slant of the light, `shoot.lightIntercept` for where it meets a moving mirror.
Oracle: SR-158 (the tick at 0.6 c).

Settings: `speed`, `which` (`both`, `up`, `lying`), `shrink` (`yes`, `no`).

<a id="bell"></a>

## Bell's spaceships

Two ships at rest, L apart, start at one time with engines that pull alike. Each does the same as the other at every instant, so for those left behind they stay L apart for good. A string joins them. Does it break?

It does (Dewan and Beran, 1959; Bell, 1976). A string on the move at v spans only √(1 − v²) of its length at rest, and here it has to span L still. In the ships' own frame, once both coast, the distance is

    γ L


and 2.29 L at 0.9 c. By the riders' own now the front ship started first and stopped first, by γvL, and drew ahead in between.

To keep the string whole the ships must keep their distance by their own now. Ships at 1/a and 1/a + L from one event of flat space, on hyperbolas about it, do that: a line of now through that event cuts both at right angles. The front one then pulls with

    a / (1 + a L)


and its clock gains (1 + aL) for each unit of the rear one's. That is the choice "The front one pulls less".

How long the string has to be is taken as the distance to the front ship by the rear one's now, and it breaks when that has grown by more than it gives. A real string has its own say on where and when, as strain runs along it more slowly than light.

SRKit: a `Worldline` of rest, `seg.mk.hyp` and coasting for each ship, `optics.boost` for the nows.
Oracle: SR-156 (how far apart they end), SR-138 (the front clock when the distance is kept).

Settings: `ride` from 0, the frame where they started, to 1, the one where they end, `engines` (`alike`, `rigid`), `speed` at which they stop their engines, `gap` in light-years, `pull` in g, `give` as a share.

<a id="hail"></a>

## Hail a ship with light

You see a ship at distance r as it was r ago. Light that you send now needs about as long to get out to it. So between the picture and the meeting the ship moves on for both, and aiming at the picture, or at where the ship is by now, misses.

The meeting is an event on the ship's worldline and on the cone of light that leaves you now. As the ship is slower than light, and none of these ships speeds up for ever, there is exactly one. (One that did would have a Rindler horizon: light sent late enough would never catch it. The ship that comes in and goes back out coasts once it has its speed again.) For a ship seen squarely at distance 1 that goes across at v, it is at the time s after you send with

    s² = 1 + v² (1 + s)²


which for 0.6 c gives s = 2.125 and a lead of 61.9° from the picture. The game judges a pulse at that event: it is a hit if the beam passes within 0.45 light-seconds of the ship there. The answer is back after 2s. A pulse that has to chase a ship off the map is not waited for.

SRKit: `Worldline.send` for the picture, `Worldline.recv` for the meeting, `optics.playback` for the Doppler factor. The ships are `lin`, `circ` and `hyp` segments.
Oracle: SR-169 (the lead) and SR-170 (the time to the meeting).

Settings: `speed`, `way` (`straight`, `round`, `back`), `help` (`no`, `yes`).

<a id="use-one"></a>

## Put a lab in your own page or slides

Paste this where the lab should be, in any page that takes HTML:

```html
<iframe src="https://tonyxtyan.github.io/SRKit/embed/twins/?distance=6&caption=on" title="The twin paradox"
  style="width: 100%; height: 480px; border: 0" loading="lazy"></iframe>
```

`embed/` in the address gives the lab by itself, where `lab/` gives its whole page. What follows the `?` sets it up, with `&` between:

| | |
|---|---|
| a setting of the lab | by the names above, such as `speed=0.9` |
| `theme=light` | for a light page. Labs are dark otherwise |
| `time=2` | stand still at this time, in the lab's own unit |
| `play=off` | wait for the reader to press Play |
| `controls=on` | the lab's sliders and choices, under the picture |
| `caption=on` | a sentence under the picture that says what is going on |
| `buttons=off`, `link=off` | no buttons on the picture, no link to the lab's page |
| `seed=1` | the same ships every time, in a game |

A frame is silent until its reader presses the loudspeaker. It loads from `tonyxtyan.github.io` alone, sets no cookies and stops working while it is off the screen.
On a lab's own page **Advanced** has a button that copies a frame as the lab stands there, and **Save a picture or a film** makes a picture, a film or a table of numbers in the browser.

From code, as modules:

```html
<div id="lab" style="height: 400px"></div>
<script type="module">
  import { mount } from "https://tonyxtyan.github.io/SRKit/lab/index.js";
  const view = mount(document.getElementById("lab"), "flyby", { params: { speed: 0.95 }, theme: "light", buttons: true });
  view.on("frame", () => console.log(view.readings.turned));
</script>
```

<a id="make-one"></a>

## How a lab is made

The labs are laid out as [QMKit's](https://github.com/TonyXTYan/QMKit), whose kit runs them: [its guide](https://github.com/TonyXTYan/QMKit/blob/main/docs/demos.md) says what a lab's file holds.
`labs/tools/from_qmkit.mjs` says which version of QMKit that is and what was changed. A lab is one file in `labs/`, with a line in `labs/all.js`, a part on this page, and tests of its numbers in `labs/tests/`.
Three layers stay apart: the physics is SRKit's and comes from `labs/srkit.js`, the simulation gives plain data for a time, and the pictures know only that data.

```sh
tools/build_labs.sh --serve           # builds and shows them at http://localhost:8000
node --test labs/tests/*.test.mjs     # their numbers and promises, after tools/build_js.py
```
