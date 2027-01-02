# The labs

Every lab on [the front page](../index.html) is worked out in your browser by SRKit's WebAssembly build. This page derives what
each one shows, says which calls give its numbers, and which rows of the oracle they are checked against. The speed of light is 1
throughout: times in years go with light-years, seconds with light-seconds.

**Colour** is the Doppler factor D, by which the pitch of light has gone up on its way: blue above 1, red below, grey at 1. It goes by the
logarithm of D, so twice and half are equally strong. It is a scale and not what an eye would see. White and grey are what is measured.

The menu behind the circle has **Graphics**: how finely every lab is drawn, on automatic by how fast this computer is. It changes only the drawing. [QMKit's guide](https://github.com/TonyXTYan/QMKit/blob/main/docs/demos.md#how-finely-it-is-drawn) says how it finds its level.

- [Twin paradox](#twins)
- [A die at nearly the speed of light](#flyby)
- [The pole in the barn](#barn)
- [Lightning and the train](#train)
- [The light clock](#clock)
- [Bell's spaceships](#bell)
- [Whose now is it?](#diagram)
- [Adding speeds](#speeds)
- [Turned without turning](#turn)
- [Out of light's reach](#horizon)
- [The sky at nearly the speed of light](#sky)
- [Faster than light, to look at](#jets)
- [Muons that reach the ground](#muons)
- [Light round a spinning ring](#ring)
- [Billiards near the speed of light](#billiards)
- [Gravity, added on](#gravity): what the correction is, and how far it goes
  - [Starlight past a star](#bend)
  - [A star that bends light](#lens)
  - [The late radar echo](#radar)
  - [The clock in orbit](#orbiter)
  - [The orbit that never closes](#orbit)
  - [Pulled to where it was](#laplace)
- [Hail a ship with light](#hail)
- [Put a lab in your own page or slides](#use-one)
- [How a lab is made](#make-one)

<a id="twins"></a>

## Twin paradox

A ship goes to a star at distance L and back, at speed v. By home's clocks that takes $T=2L/v$. A clock that moves at v covers
dt of home's time in $d\tau=dt\sqrt{1-v^2}$ of its own, so the ship's clock gains $\tau=T\sqrt{1-v^2}$. For 4 light-years at
0.8 c that is 10 years at home and 6 aboard.

The ship can say just as well that home moves, so why is it not home that ends up younger? Follow the ship's own reckoning. At position x and
time t, going out at v, the events that it calls simultaneous lie on a line of slope v in the diagram, which meets home at

```math
t_{\mathrm{now}}=t-vx
```


On the way out home's clock therefore does run slow by the ship's now, at $\sqrt{1-v^2}$ of the ship's own. On the way back the same holds, with −v for v.
But at the turn v becomes −v at $x=L$, and the ship's now at home moves on by $2vL$: 6.4 years in the example, which with 1.8 years on each leg makes ten.
Nothing happens at home then. The ship has changed what it means by now, and it is the one that felt a push.

What the ship *sees* knows no leap. Light that arrives left home at $t-x$, and home is seen to run at $D=\sqrt{\frac{1-v}{1+v}}$ on the way out and $1/D$ on the
way back: a third and three times, for equal times aboard. In the example one birthday arrives on the way out and nine on the way back.

The lab opens on a trip with the engine on all the way: a pull of g away from home to half way, a flip, the same pull towards home past the star and on to half way back, and a flip to stop at home. Each of the four parts covers half of L, and in it the rapidity goes between 0 and φ with $\cosh\varphi=1+gL/2$, so

```math
T=\frac{4}{g}\sinh\varphi,\qquad \tau=\frac{4}{g}\varphi
```

and 4 light-years at 1 g take 11.2 years at home and 6.9 aboard, at 0.95 c half way.

With an engine the leap is spread over the burn. At rapidity φ the line of now has slope tanh φ, and it swings from one tilt to the other as the ship brakes and speeds up again.

<a id="frames"></a>

### From frame to frame

The setting `frame` is `home` or `ship`, and the diagram goes over from the one to the other in about a second, unless you ask for less motion. Below, $s$ is how far it has come, from 0 to 1. Home keeps one velocity, so its frame is one thing. The ship doesn't, and `chart` is which of four things its frame is made of.
Let the ship be at the event $(t_s,x_s)$ with rapidity φ when its clock shows τ. With $u=t-x$ and $w=t+x$, its worldline has

```math
\frac{du}{d\tau}=e^{-\varphi},\qquad \frac{dw}{d\tau}=e^{\varphi}
```


Both only grow. So for every event there is one time τ₁ at which the ship would have to send a ping to it, and one time τ₂ at which the echo is back. This needs the ship to be somewhere at every time: it is taken to be at rest at home before the trip and after it.

**Its rest frame now** (`rest`) is the boost by φ about the ship's event. It is one to one, and light goes at 45° in it. It is a frame for one moment: at the turn φ changes sign, and all of the diagram changes with it. On the way from home's frame the boost is by a part of φ,
$s$ of it, so each picture in between is the frame of somebody who goes at $\tanh(s\varphi)$.

**Its nows, one on another** (`nows`) takes the level line of each of those frames at the moment it belongs to. The event at distance X by the now of τ is

```math
t=t_s(\tau)+X\sinh\varphi(\tau),\qquad x=x_s(\tau)+X\cosh\varphi(\tau)
```


While the ship is pulled by g these lines turn about one event, at $X=-1/g$. The area that the map keeps, its Jacobian, is $1+gX$. Where $1+gX>0$ the nows run forwards, and beyond that event they run backwards. That side changes with the sign of g, and the place where they cross is $c^2/|g|$ from the ship, 0.97 light-years at 1 g:

- While the ship speeds up away from home, and again while it brakes to stop there, they run backwards on *home's* side, further out than that.
- While it pulls for home, from the flip on the way out to the flip on the way back, they do so on the far side, past the star.

Home itself is never there. Speeding up from rest beside it the ship has it at $X=-(1-1/\cosh\varphi)/g$, always short of $-1/g$, and the stop is the same backwards in time. With coasting between there is a part like these for each burn, and none while the ship coasts.
Home, at the distance X, goes away at $v(1+gX)$ by these nows, with g above 0 for a pull towards home. The lab's engine changes its pull at once, so home's line has a corner where it starts, stops or flips, and so has all light that is on its way then. With a stop of the engine at 0.8 c, 6.2 light-years and 2 g, home's rate goes from 0.8 to 6.6 light-years per year aboard in no time.
A turn at once is the limit of a hard pull. The crossing is then at the ship itself, and the nows swing round it in no time:

- Towards home they pass over $2vL/c^2$ of home's years, 6.4 in the example, all at one time aboard. Home goes out from $L/\gamma$ to L and back meanwhile, because half way through the swing the ship is at rest. The diagram draws those years as one level line, which is the darker wedge of home's frame folded up.
- Past the star they pass over events again that they have been at, and so they do past home in the leaps at the start and at the end.

The lab shades every part where the nows run backwards. Such a part has an edge at $-1/g$ and none further out, so the shade only fades towards the edge of the picture. An event in it is on three nows or more, always one more forwards than backwards. What the lab draws, home, the star, the ship and the light between them, is never in one of these parts.

**Its radar** (`radar`) puts an event at the time $\frac12(\tau_1+\tau_2)$ and the distance $\frac12(\tau_2-\tau_1)$. On home's side a ping goes out with one w and comes back with one u, so time less place is a function of u alone and time plus place one of w alone.
Its slope goes by φ alone, so home's line and the star's have no corner by radar as long as the velocity doesn't leap, where by the nows they have one at each change of the pull. Both grow, so it is one to one, all of spacetime is in it once, and light goes at 45°. At a turn at once it has a kink but no leap. Home's years are then in three parts. Home stands still while pings that left before the turn come back after it, and in this stretch its clock runs at $e^{\varphi}$ of the ship's. Before and after, it runs at $1/\gamma$.
For 4 light-years at 0.8 c that is 1 year in $1\tfrac23$ aboard, 8 years in $2\tfrac23$, and 1 in $1\tfrac23$. Neither this now nor the other is what happens at home. They are two ways to give faraway events a time, and agree only where the ship keeps its velocity for long enough.

**What it sees** (`seen`) is for events whose light has come in. That light took a time $\ell$ by the ship's rest frame when it arrived at τ₂, and the event is put at the time $\tau_2-\ell$ and the distance $\ell$. Light that comes in goes at 45°. Home is at $\ell=xD$, so at a turn at once it leaps from $L/3$ to $3L$ away in the example,
which is how much smaller it looks. No event is lost or doubled, but the picture tears along the light that arrives at the turn, and the dots bridge the tear. What the ship hasn't seen yet is put by its rest frame now, and the two agree on the light that comes in now.

For `nows`, `radar` and `seen` the pictures on the way are only drawings: each point goes straight from its one place to its other. They are nobody's frame. By radar light keeps to 45° on the way, because a mixture of two functions of u is one of u. The line of the ship's now, and the clock for it, are those of the radar when `chart` is `radar`, in home's frame as well. There `chart` can't be changed in the panel, and they go by the last one picked. The lab starts with that one, because nothing leaps in it.

The ship has two rows beside it: its speed $dx/dt$ for home, and the pull g of its engine as felt aboard, $d\varphi/d\tau$, each with an arrow, to the right for away from home in every frame. The panel has both in words, and the times aboard at which the engine changes. Triangles on the ship's line point the way the engine pulls, with a ring where it flips, starts or stops. Home's line has marks for home's years and the ship's for the years aboard, in every frame: one a year, or every few years on a long trip, with smaller ones between where there is room. So the ship's marks lie further apart in home's frame the faster it goes, by $\gamma$ up the page. The places where the ship's now and the light it sees leave home's line have their names beside them, and a year of the calendar makes way where it would be under one. The setting `thorns` hides the triangles and leaves the rings. The speed is green and the engine orange, because red and blue are the Doppler shift's. With the engine on all the way there are two flips, half way there and half way back. At the star there is none: the speed changes sign, and the pull doesn't.
A turn at once has no finite pull, so it has no triangles and no row for the engine. `labs/parts/engine.js` draws all this for any lab with a ship on a line.

The diagram can be drawn on the scales of SR Navigator, from `labs/parts/scales.js`. Each is about whoever is at rest in the frame that is drawn, home or the ship, who is at $X=0$ in it, and about the time $T_0$ that the frame gives the ship now. With $\Delta T=T-T_0$ and a distance s, a function is one of $f(z)=s\,\mathrm{arsinh}(z/s)$, $s\arctan(z/s)$ and $s\tanh(z/s)$, each of them z itself for $|z|\ll s$:

| `scale` | What is drawn | Light |
|---|---|---|
| `log` | $f(\Delta T)$ and $f(X)$, with arsinh | bends |
| `log45` | $f(\Delta T-X)$ and $f(\Delta T+X)$, with arsinh | at 45° |
| `penrose`, `tanh` | the same with arctan or tanh | at 45° |
| `mixed` | one function for the time, `upwards`, and one for the distance, `across` | bends, unless both are linear |

On the second kind a ray of light keeps one of the two numbers, so it is a line at 45° still wherever the frame has it at 45°, and the level line of now stays level, because f is odd. For the same reason $X=0$ stays a straight upright line: home's in home's frame, the ship's by its nows and its radar. By its rest frame the ship's line is upright only where it is now, and what it has not seen yet is put by that frame too. arctan and tanh end at $\pm\pi s/2$ and $\pm s$, so all of spacetime is in a diamond round that place. A longer stretch of home's line and the star's is drawn there, and for the time before and after the trip the ship is at rest at home.
The zoom multiplies distances in the picture from the ship, which goes towards the middle with it. On a scale of its own or enlarged the picture goes along with the ship.

The ship can be dragged along its line in either frame, which sets the time aboard. In `rest` and `seen`, and on any scale but the linear one or enlarged, the line itself changes with the time, so there the hand counts by its height alone. The star can be dragged in home's frame only. In the ship's it is where the ship is at the turn, wherever that is. The key F goes from one frame to the other.

`labs/parts/frames.js` has the four maps and the way between them for any lab with somebody who travels along a line. Its `along` puts points on a drawn curve until it is within about a fifth of a point of the true one. Enlarged 50 times on a log scale it can be 0.4 of a point off.

SRKit: `plan.line` for each leg, `Worldline.atTau`, `recv` and `send` for the light, `optics.boost` for the line of now, `optics.aberrate` for D, `Worldline.radar` for the radar's now.
Oracle: SR-76 and SR-77 (Proxima at 1 g), SR-153 to SR-155 (both clocks of a trip with the engine, and the years that now sweeps over). The maps are closed forms of the lab's own. The tests hold them to SRKit's boost, radar and light, at thousands of events.

Settings: `way` (`always`, the engine on all the way, `burn`, with coasting between, `sharp`), `distance` in light-years, `speed`, `pull` in g, `frame` (`home`, `ship`), `chart` (`nows`, `rest`, `radar`, `seen`), `show` (`both`, `now`, `seen`, `none`), `flashes` (`both`, `home`, `ship`, `none`), `thorns` (`on`, `off`: the triangles for the engine), `zoom` (1 to 50), `scale` (`lin`, `log`, `log45`, `penrose`, `tanh`, `mixed`, with `across` and `upwards` for the last: `lin`, `log`, `atan`, `tanh`), `core` in light-years. An address with something after the `?` but no `way`, and a slide without one, are taken to be from before the lab opened on the engine, and keep their turn at once, home's flashes alone and, without a `chart`, the line of the ship's now. With `way=burn` and no `pull` they keep their 2 g.

<a id="flyby"></a>

## A die at nearly the speed of light

At one instant of the camera's frame a die that goes past at v is $\sqrt{1-v^2}$ as long as at rest. That is what a row of helpers with synchronised clocks would find.
A camera is not such a row. It takes in light that *arrives* together, and light from a point at X that arrives at T left at the t that solves

```math
T-t=\lvert X(t)\rvert
```


When the die is squarely beside a distant camera, light from the far edge of its back left earlier by the edge's length ℓ, when the die was further back by $v\ell$. So the back
shows, $v\ell$ wide, beside the near side, which is $\ell\sqrt{1-v^2}$ wide. Those are the sine and the cosine of one angle: the die looks like a whole one that is turned by $\arcsin v$.

That is no accident of this place. The rays that reach the camera are, in the die's own frame, just rays that left it in another direction. For a die that is small or far away, the camera sees the
picture that a camera at rest with the die would see from there (Terrell and Penrose, 1959). In the die's frame a ray at angle θ to its way leaves at

```math
\cos\theta'=\frac{\cos\theta-v}{1-v\cos\theta}
```


and $\theta'-\theta$ is the turn that the lab shows. A map of directions like this takes circles to circles, which is why a ball keeps a round outline at any speed.

The picture moves along the track at $\frac{v}{1+v\cos\alpha}$, with α the angle between its way and the line from the camera to it. Coming nearly head-on that is close to $\frac{v}{1-v}$, far above 1, and nothing goes faster than light:
the die only follows close behind its own picture.

### How the picture is made

Each pixel is one ray. In the camera's frame it goes back along the light that comes in there, so it is $`K=(-1,\mathbf n)`$ for the direction $\mathbf n$ of the pixel, from the event at which the camera takes its picture.
One boost takes the event and K into the rest frame of what goes past, another into that of the street. There each is an ordinary solid at rest, and the first thing on the line is what the pixel shows.
The time of that event in the thing's frame is the reading of a clock that goes with it, so a clock's hand and a wheel's spokes are drawn where they were when the light left. With $K^0$ for the time of the ray in the rest frame of a surface, the light's Doppler factor is $D=1/\lvert K^0\rvert$.

Put $K=(0,\mathbf n)$ and the same ray finds what is there at one instant of the camera's frame. That is the picture of what is **measured**, and the only difference between the two halves. The measured half is for the instant at which the light from the middle of the thing left, so that it stands in the same place in both.

`labs/parts/trace.js` has these sums in double precision, and `labs/parts/trace.glsl.js` has them for a graphics card in single precision. The first draws stills, and the live picture where a browser has no WebGL 2. The tests send the rays of the first to the places that `body.seenBatch` gives for the corners of every thing, and ask for that corner back, with its Doppler factor.

**Shadows and shading** come from one lamp, far away and at rest in the street. From a surface a second ray goes back to it, $(-1,\mathbf s)$ for the street, and is boosted as the first. What it meets on the way throws a shadow there. In the frame of a surface that moves the lamp stands in another direction, and its light is higher or lower in pitch by $`D_{\mathrm{in}}`$.
Besides that there is a little even light that goes with each thing. It is an invention, so that no side is black. Light is not thrown back a second time.

**True light** takes the lamp for a black body of 5,772 K. A black body stays one for whoever moves, at D times the temperature. A surface with the share $R(\lambda)$ of the light that it throws back, lit by $`D_{\mathrm{in}}`$ and seen by D, then sends to the camera

```math
L_\nu\propto R(D\lambda)\,\frac{\cos\vartheta'}{D_{\mathrm{in}}^{2}}\,B_\nu(D\,D_{\mathrm{in}}\,T)
```


where $\vartheta'$ is the angle at which the light comes in for the surface. Over all wavelengths that is $`D_{\mathrm{in}}^2D^4`$, as it has to be. Each paint is a mixture of three, which throw back what is longer than about 585 nm, shorter than 495 nm, and between. Beyond what an eye sees they go on as at that end, which is an assumption: real paints have bands there that would come into sight.
The eye is the CIE's observer of 1931 by the fit of Wyman, Sloan and Shirley (2013), and the numbers are in `labs/parts/spectrum.js`. “Evened out” divides each light by how bright it would make white paint look, so that white paint is as bright everywhere as at rest and only its colour changes.

### Why it looks turned

This view is for the instant t of the street's time, and light is drawn in it where it is then. Nobody sees it: the light that shows where light is would itself be late. The rays start at the corners at the times that `seenBatch` gives, and all end at the camera at T.
The wire figure joins the places that they left from. It leans, by $v$ times how much earlier the far corners had to start, and the camera's picture is an ordinary perspective of that figure.

### Aboard

The camera is at rest in the thing's frame, at a place beside or behind it, and its event goes with it. The rays are boosted into the street's frame by −v, which is the aberration: what is straight beside the camera is seen at $\arccos v$ from dead ahead, 26° at 0.9 c.
The ground's straight joints become hyperbolas, and the houses show the sides that they turn away. What is measured from aboard is the street at one instant of this frame, and is shorter along its way, by $\sqrt{1-v^2}$. By that now its clocks don't agree: the post that is 4 edges further ahead is $4v$ seconds further on. The [sky lab](#sky) has the same law for stars.

### What goes past

- **The wheel** rolls without slipping. In the frame of its axle it is round with straight spokes, and its rim goes at v, so a point of it at angle φ is at $\varphi-vt'/R$ at the time t′ of that frame. Such a wheel can't be made from one at rest without stretching its rim (Ehrenfest, 1909), so it has to be taken as built on the move. For the street the rim is at rest where it touches the rail and goes at $\frac{2v}{1+v^2}$ on top, and the spokes bend.
- **The clock** and those in the street go round once in 12 seconds and show 0 as the middle of the thing passes $x=0$. As measured, the hand of the one that moves is where $t'=\gamma(t-vx)$ puts each of its points.
- **The train** is 7.8 edges long at rest, and **the lattice** 4.2, with its rods 0.7 apart.

SRKit: `body.seenBatch` for where each corner's light left it and its Doppler factor, `body.pointAt` for one instant, `optics.boost` for every ray, `optics.aberrate` for the turn and for aboard, `optics.searchlight` for the brightness.
Oracle: SR-127 (brightness squarely beside, $1/\gamma^4$ at 0.9 c), SR-128 (a ball's round image), SR-136 and SR-137 (a rod that comes and goes). The tests also compare every corner with the formula above.

**The small map** can be drawn for the die as well (`frame=own`). There the die stands square and still, and the camera flies past at −v. The light that the camera takes in now left the die at $\theta'$, and squarely beside that is $\arcsin v$ behind straight across, 64.2° at 0.9 c: the angle by which the die looks turned. The camera gets that light $\gamma v$ times the distance of the track further on, 8.3 edges in the example, and can be outside the map.
The way from one map to the other goes by rapidity, so the maps between are somebody's too. The big picture is what one camera takes in at one event, and a change of frame does nothing to that.

Settings: `seat` of the camera (`street`, `aboard`, `light`), `show` (`pair`, `wipe`, `seen`, `measured`), `split` from 0 to 1 for where the divider stands, `speed`, `what` (`die`, `ball`, `row`, `train`, `wheel`, `clock`, `lattice`), `turn` and `height` of the camera in degrees, `zoom`, `far` in edges, `follow` (`yes`, `no`), `shot`, where the thing is seen in the picture whose light is watched, in distances of the track, `street` (`yes`, `no`) for houses and trees, `paint` (`plain`, `shift`, `beam`, `true`, `hue`), `ghost` (`flat`, `turned`, `none`), `frame` of the map (`camera`, `own`), `names` (`yes`, `no`). An address that names a setting, a time or a seed but no `seat` is from before January 2027, when the lab had one place for its camera: it opens on what is seen alone, from straight across, with the Doppler colours and the dashed outline that it had then.

<a id="barn"></a>

## The pole in the barn

A barn is $`L=15\,\mathrm m`$ long at rest, with a door at either end. A pole of 25 m comes through at $v=0.8c$. By the barn's now it is $`25\sqrt{1-v^2}=15\,\mathrm m`$ long, so there is an
instant at which all of it is inside, and at that instant both doors shut and open again. By the pole's now it is the barn that is short, 9 m. How can both doors have been shut with 25 m of pole in 9 m of barn?

They were not shut *together*. The two shuttings are events, at $t=0$ and $x=\mp L/2$ by the barn. A frame that goes at u gives an event the time and the place

```math
t'=\gamma(t-ux),\qquad x'=\gamma(x-ut)
```


so in it the far door shuts sooner than the near one by $\gamma uL$, which is 20 m of light time for $u=v=0.8c$. By the pole's now the far door opens again before the front of the pole is there, and the near door waits until its end is in.
"All of it inside at once" is about two places at one time, and depends on the frame. "The door hits the pole" is about one place and one time, and does not: a pole that is too long for the barn by the barn's now is hit in every frame.

The handle takes you from one frame to the other, by rapidity. The strip on top shows what you measure at your now, and is nothing but the cut through the diagram under it. A time and a distance have one scale there, so light would go at 45°.

SRKit: `optics.boost` for the events, `Worldline.at` for the doors and the pole's ends, met with your now.
Oracle: SR-152 (the 20 m).

Settings: `ride` from 0, with the barn, to 1, with the pole, `speed`, `pole` in metres at rest, `show` (`all`, `doors`).

<a id="train"></a>

## Lightning and the train

Einstein's own example. Lightning strikes both ends of a train, and marks the platform. The one who stands halfway between the marks sees both flashes at one time. The marks are equally far and light has one speed, so for the platform the strikes were simultaneous.
The one in the middle of the train meets the front flash first, as anybody can see. For the train, too, the marks on its ends are equally far and light has the same speed c. So the front was struck first.

By how much? The strikes are 0 apart in time and $L/\gamma$ apart in distance for the platform, with L the length of the train at rest. In the train's frame that makes

```math
\gamma\cdot v\cdot\frac{L}{\gamma}=vL
```


sooner at the front: 24 m of light time for 40 m at 0.6 c. That is just what the platform finds wrong with the clocks at the ends of the train, which the train has set by a lamp in its middle: the rear one is ahead by $vL$.
The other choice, the lamp, shows them being set. Aboard its light gets to both ends at once. For the platform the rear comes to meet the light, and it is there sooner by $\gamma v L$.

Light in the picture has its colour from its pitch in your frame against that at its source: the platform for the lightning, whose marks are there, and the train for the lamp.

SRKit: as for the barn, with `Worldline.tau` for the clocks aboard.
Oracle: SR-157 (the lamp).

Settings: `ride` from 0, on the platform, to 1, on the train, `what` (`strikes`, `lamp`), `speed`, `long` in metres at rest, `clocks` (`yes`, `no`).

<a id="clock"></a>

## The light clock

Light goes to and fro between two mirrors $`\ell=6\,\mathrm m`$ apart, and each return is a tick: $`2\ell=12\,\mathrm m`$ of light time. Let the clock move at v across the line between its mirrors. In a tick of length T the light has to cover 2ℓ across and vT along, at the speed $c=1$. So

```math
T^2=(2\ell)^2+v^2T^2,\qquad T=\frac{2\ell}{\sqrt{1-v^2}}
```


which is 15 m at 0.6 c. Nothing went into that but one speed of light for all, and that lengths across the way do not change. (If they did, two rings of one size that pass through each other could tell which of them moves.)

Now lay a clock along its way, and let its length be s. The light needs $s/(1-v)$ to catch the front mirror and $s/(1+v)$ to come back to the rear one, together $2s/(1-v^2)$. A rider with both clocks must find them in step, or they could tell that they move. So $\frac{2s}{1-v^2}=\frac{2\ell}{\sqrt{1-v^2}}$, and

```math
s=\ell\sqrt{1-v^2}
```


The lab can also show a lying clock that does not get shorter. It then falls behind, which is what Michelson and Morley looked for and did not find.

**For somebody who rides along** (`frame=riders`) the two stand still and tick every 12 m, and the first clock goes past at −v. Its light is the one with the slanting way, so it is late by the same γ: 15 m a tick at 0.6 c. The lying clock is 6 m long for its riders. One that kept 6 m for the clock at rest would be 7.5 m long for them, and late as well.
The way from one frame to the other goes by rapidity, so each picture on it is somebody's. The tests hold every turn of the light to SRKit's boost.

SRKit: `shoot.lightDirection` for the slant of the light, `shoot.lightIntercept` for where it meets a moving mirror.
Oracle: SR-158 (the tick at 0.6 c).

Settings: `speed`, `which` (`both`, `up`, `lying`), `shrink` (`yes`, `no`), `frame` (`still`, `riders`).

<a id="bell"></a>

## Bell's spaceships

Two ships at rest, L apart, start at one time with engines that pull alike. Each does the same as the other at every instant, so for those left behind they stay L apart for good. A string joins them. Does it break?

It does (Dewan and Beran, 1959; Bell, 1976). A string on the move at v spans only $\sqrt{1-v^2}$ of its length at rest, and here it has to span L still. In the ships' own frame, once both coast, the distance is

```math
\gamma L
```


and 2.29 L at 0.9 c. By the riders' own now the front ship started first and stopped first, by $\gamma v L$, and drew ahead in between.

To keep the string whole the ships must keep their distance by their own now. Ships at $1/a$ and $1/a+L$ from one event of flat space, on hyperbolas about it, do that: a line of now through that event cuts both at right angles. The front one then pulls with

```math
\frac{a}{1+aL}
```


and its clock gains $(1+aL)$ for each unit of the rear one's. That is the choice "The front one pulls less".

How long the string has to be is taken as the distance to the front ship by the rear one's now, and it breaks when that has grown by more than it gives. A real string has its own say on where and when, as strain runs along it more slowly than light.

**Aboard the rear ship.** A steady rider has one frame, and the handle has all of those from the start's to the end's. The rear ship has a new one at every moment, and `chart` makes one picture of them, [as for the twins](#frames):

- By its radar, which comes first, the front ship is half way between a ping and its echo. Light goes at 45° and no line has a corner. A distance that is kept at L by the nows of a ship that has pulled for long is then

```math
\frac{\ln(1+aL)}{a}
```

and L only while nobody pulls. So by radar even a kept distance changes as the engines go on and off, and the string doesn't ask for radar: what it has to span is its length at rest, by the nows of who is beside it.

- By its nows, one on another, it stands still and the front ship is as far away as the string has to reach: 1 light-year, then more, and γL in the end. The front ship stops its engine first. With the front one pulling less the two lines stay side by side. These nows cross at $1/a$ behind the ship, and nothing here is there. A line away from the ship has a true corner where the rear engine goes on or off, as there the nows start or stop turning.

On the way from one picture to another each thing goes straight from its one place to its other, which is nobody's frame. To take the handle is to keep to one speed again.

SRKit: a `Worldline` of rest, `seg.mk.hyp` and coasting for each ship, `optics.boost` for the nows. The maps for the rear ship are those of `labs/parts/frames.js`.
Oracle: SR-156 (how far apart they end), SR-138 (the front clock when the distance is kept), both by the steady frames and aboard. The tests also hold the rear ship's nows and radar to SRKit's boost and radar all along the way.

Settings: `chart` (`steady`, `radar`, `nows`), `ride` from 0, the frame where they started, to 1, the one where they end, `engines` (`alike`, `rigid`), `speed` at which they stop their engines, `gap` in light-years, `pull` in g, `give` as a share.

<a id="diagram"></a>

## Whose now is it?

Two events, Δt apart in time and Δx in space. A frame that goes at u has $\Delta t'=\gamma(\Delta t-u\Delta x)$ and $\Delta x'=\gamma(\Delta x-u\Delta t)$. Neither stays, but

```math
(\Delta t')^2-(\Delta x')^2=(\Delta t)^2-(\Delta x)^2
```


does, as the terms with u cancel and $\gamma^2(1-u^2)=1$. So as you change your speed an event slides along a hyperbola.

If $\lvert\Delta x\rvert>\lvert\Delta t\rvert$ the frame at $u=\Delta t/\Delta x$ has the two at one time, and faster ones have them the other way round. Light has no time to get from the one to the other, so nothing is upset by that.
If $\lvert\Delta t\rvert>\lvert\Delta x\rvert$ no u below 1 gets Δt′ to zero. The order is the same for everybody, and a clock that goes at $\Delta x/\Delta t$ is at both and reads $\sqrt{(\Delta t)^2-(\Delta x)^2}$ between them, less than any other finds.

SRKit: `optics.boost` for the events and the grid.
The tests check the interval, the order and both of those speeds. No oracle row is about this one.

Settings: `speed` of your own, `swing` (`yes`, `no`) for a speed that goes to and fro, `curves` (`both`, `grid`, `none`), and the events: `at`, `ax` for time and place of A, `bt`, `bx` for B, in seconds and light-seconds.

<a id="speeds"></a>

## Adding speeds

A ship goes at v along x and throws a ball at (a, b) by its own clocks and rulers. In a time t′ of the ship the ball gets to (a t′, b t′). Taken to the world by a boost, that event is at $t=\gamma t'(1+va)$, $x=\gamma t'(a+v)$, $y=bt'$. So the world has the ball go at

```math
\frac{x}{t}=\frac{v+a}{1+va},\qquad \frac{y}{t}=\frac{b\sqrt{1-v^2}}{1+va}
```


0.6 c forwards from 0.8 c is $1.4/1.48=0.946c$. Sideways it is 0.36 c across and 0.8 c along, together 0.877 c.

The disc has a point for every velocity, with c for its rim. All throws at one speed make a circle round the ship for the ship itself, and for the world an ellipse, flatter the nearer it is to the rim. The dashed circle is what plain addition gives.
Along one line rapidities, artanh v, just add. The thin circles are half a unit of rapidity apart, and there are endlessly many of them inside the rim.

Swap the two, so that a ship goes as the ball did and throws as the ship went. The speed comes out the same, as $1-V^2=\frac{(1-v^2)(1-w^2)}{(1+v\cdot w)^2}$ has both alike. The direction does not, and the angle between the two is the Wigner rotation: 24.1° for two pushes of rapidity 1 at right angles.

SRKit: `optics.compose`.
Oracle: SR-143 and SR-144 (forwards and sideways), SR-131 and SR-132 (the angle between the two orders).

**With the ship in the middle** (`frame=ship`) −v is put before every velocity. The throws are a circle of radius w, the world is at −v, and the rim stays where it is. The formula above is a ratio of two sums with one denominator for both parts, so straight lines on the disc stay straight. The ellipse and the circle are one thing, had by two observers, and each picture on the way is that of a third.
The dashed circle fades on the way, as it can go past c and there is no such velocity to take over.

Settings: `frame` (`world`, `ship`), `speed` of the ship, `thrown`, `order` (`no`, `yes`), `plain` (`yes`, `no`). The time is the angle of the throw, in degrees.

<a id="turn"></a>

## Turned without turning

Two boosts one after the other, the second along the axes that the first left, are one boost and a rotation:

```math
B(w_1)B(w_2)=B(w)R
```


R is none for two along one line, and otherwise a turn in their plane. A ship that is pushed forwards, left, backwards and right by its own axes, a rapidity of 1 each time, has therefore not undone anything. It is left at 0.70 c, and pointing 78° to the right of where it did. Its gyroscopes never felt a turn.

Pushed towards the middle all the time a ship goes round a circle. Then the small turns add up to $(\gamma-1)\cdot360^\circ$ in each round, against the way it goes: a quarter turn at 0.6 c. That is Thomas precession.

The path in the picture comes from the same pushes, each taken as a step of the ship's own time at the velocity in its middle. The arrow is drawn after the ship's velocity is taken off by a plain boost, which is what the angle means.

SRKit: `lorentz.thrust` for each push, `lorentz.toWorld` for the way gone and for the ship's axes, `orbit.ofSpeed` for the circle.
Oracle: SR-133 and SR-134 (angle and speed after the four pushes), SR-135 (once round at 0.6 c).

Settings: `way` (`square`, `circle`), `push` as a rapidity, `speed` on the circle.

<a id="horizon"></a>

## Out of light's reach

A ship leaves home at $t=0$ and pulls at a for good. Its way is a hyperbola, with τ for its own time:

```math
t=\frac{\sinh(a\tau)}{a},\qquad x=\frac{\cosh(a\tau)-1}{a}
```


Light that leaves home at s is at $x=t-s$. It meets the ship where $t-x=s$, that is $(1-e^{-a\tau})/a=s$. The left side never gets to $1/a$. So a flash sent at $s<1/a$ comes at $\tau=-\ln(1-as)/a$, with its pitch at $1-as$ of what it was, and one sent at $1/a$ or later never comes.
At one g, $1/a$ is 0.97 years. The ship sees home's clock slow down and stop there.

Home sees the ship for good, however late: at t it sees the ship's clock at $\ln(1+at)/a$, which has no end.

Once the engine stops the ship coasts below the speed of light, every flash catches up, and there is no horizon. Whether there was one depends on what the ship would go on to do. The picture goes to $a\tau=3.2$, and a strong pull can get there before the engine is to stop. The lab says so then.

**In the ship's frame.** The setting `frame` goes over to it, and `chart` says what it is made of, [as for the twins](#frames). The ship can be dragged along its line to any moment. The line of the ship's now has slope tanh aτ, and meets home at

```math
t_{\mathrm{now}}=\frac{\tanh a\tau}{a},\qquad X=\frac{1-1/\cosh a\tau}{a}
```

- By its radar, the one it opens on, home's clock nears $1/a$ and never gets there, as a ping that leaves at $\ln(1+as)/a$ is back at $-\ln(1-as)/a$ from home's event at s, and the middle of the two is artanh(as)/a. But the distance is $\ln(\cosh a\tau)/a$. That has no end, and grows at a rate that nears c. An event from $1/a$ on has no echo.
- By its nows, one on another, home has that same clock at every moment, and never gets as far as $1/a$ behind. All the nows go through one event at that distance, where the horizon's line of light starts. What home does later is on none of them. For the ship, home has yet to send the flashes that will never come.
- Its rest frame now is the one frame that has all of it. The horizon is light that runs after the ship, and is always $1/a$ behind by the ship's now.
- In what it sees, home's light took $x e^{-a\tau}$ for the ship, which ends at $1/2a$: home never looks further off than 0.48 light-years at one g.

Each of these is a good way to say how far away home is, and they disagree for good, as there is no one frame for a ship that never stops pulling.
On the way from home's frame what has no place in the ship's fades. Once the engine is off every event has a place again. The ship is taken to be at rest at home before the start.

SRKit: `Worldline.recv` for when a flash gets there, `send` for what is seen, `seg.mk.hyp` for the ship. The maps are those of `labs/parts/frames.js`.
Oracle: SR-139 (the ship's clock as home sees it), SR-97 (how far home looks). The tests compare every flash with the formula above, and home by the ship's nows and radar with SRKit's boost and radar.

Settings: `engine` (`on`, `off`), `stop` in years aboard, `pull` in g, `frame` (`home`, `ship`), `chart` (`radar`, `nows`, `rest`, `seen`).

<a id="sky"></a>

## The sky at nearly the speed of light

A ship at v sees a star that stands at the angle θ from its way, for somebody at rest there, at

```math
\cos\theta'=\frac{\cos\theta+v}{1+v\cos\theta}
```


with the pitch of its light up by $D=\gamma(1+v\cos\theta)$. What is beside the ship, $\theta=90^\circ$, is seen at $\arccos v$ from dead ahead: 26° at 0.9 c. Of an even sky $(1+v)/2$ is in the front half.

A star is a point. The ship gets $D^2$ times the light from it: D for the energy of each photon and D for how fast they come. (Something that covers a patch of sky gets another $D^2$ for the patch, which shrinks.) So stars ahead are up to $\frac{1+v}{1-v}$ times as bright, 19 at 0.9 c, and a star like the Sun looks D times as hot.

The ship speeds up at a steady pull, so its rapidity goes evenly with its own time. The dots' sizes go by the star's own light times $D^2$, with an exposure for the whole picture that goes down as $D^{3/2}$ of the light ahead, as those stars would run together otherwise.

SRKit: `optics.aberrateMany` for the stars, `optics.searchlight` for the brightness.
Oracle: SR-123 (where a star is seen), SR-125 ($D^2$ ahead), SR-129 (how hot it looks).

Settings: `top` speed, `pull` in g, `count` (`all`, `place`, `light`), `rings` (`yes`, `no`).

<a id="jets"></a>

## Faster than light, to look at

A cloud leaves a galaxy at v, at an angle θ from the way to us. What it sends at the time t starts out nearer to us by $vt\cos\theta$. It gets here at $t(1-v\cos\theta)$, counted from the first light. In that time the cloud is seen to have gone $vt\sin\theta$ across the sky. So it seems to go at

```math
\frac{v\sin\theta}{1-v\cos\theta}
```


which is 4.9 c for 0.98 c at 12°. For a given v it is most at $\cos\theta=v$, and is then $\gamma v$, which has no limit. Nothing in it goes faster than light: the cloud follows close behind its own pictures.

SRKit: `Worldline.at` for the cloud, `optics.playback` for the pitch of its light.
The tests compare the lab, which has us ten million light-years away, with the formula, which has us infinitely far. No oracle row is about this one.

Settings: `speed`, `angle` in degrees.

<a id="muons"></a>

## Muons that reach the ground

A muon at rest lives 2.197 µs on average (2.1969811(22) µs, Particle Data Group), in which light goes 659 m. Made 15 km up at 0.998 c it needs 50 µs to the ground, 23 mean lives: one in ten thousand million would get there if its clock kept time with ours.
Its clock goes slow by $\gamma=15.8$, and has 3.2 µs for the fall. So $`\exp(-3.2/2.197)=24\%`$ get through. For the muon its own life is as ever, and the air is $`15/\gamma=0.95\,\mathrm{km}`$ thick.

Each of the 400 muons has a life drawn from the exponential law, by its own clock.

**In the muons' own frame** (`frame=muon`) each stands where it was made, when the top of the air went by. The air is $h/\gamma$ thick and goes by at v, so the ground is there after $h/(\gamma v)$, which is the 3.2 µs from before. Nothing about the muon's life has to be changed, and the same ones of the 400 are met by the ground.
The shower is another one, though. For the ground all are made at one height, over 27 µs. For the muons that would be 130 km of them, one above the other, with hardly three in the air at a time. So their picture has a bunch, made while a fifth of the air goes by. It is enlarged to fit, and the way from one picture to the other is a drawing and nobody's frame. A world in which clocks on the move kept time has no such frame, so the choice goes away there.

SRKit: `Worldline.tau` for the fall by the muon's clock.
The tests compare that with the formula, and the count in 25 runs with what is to be expected. No oracle row is about this one.

Settings: `speed`, `height` in kilometres, `clocks` (`slow`, `same`), `frame` (`ground`, `muon`).

<a id="ring"></a>

## Light round a spinning ring

A ring of radius r turns with its rim at v. A lamp on it flashes, and mirrors lead the light round the rim both ways, at c for whoever stands in the middle. The pulse that goes with the ring has the lamp running away from it, and the other has it coming:

```math
t_+=\frac{2\pi r}{1-v},\qquad t_-=\frac{2\pi r}{1+v},\qquad t_+-t_-=4\pi rv\gamma^2
```


That is Sagnac's delay. The lamp's own clock has it at $4\pi rv\gamma$.

Now set clocks round the rim, each from its neighbour with light. Neighbours are at rest with each other, nearly, and agree on a now that is tilted against the middle's: over a piece dl of the rim, γ dl by its own rulers, it is off by v γ dl on the clocks. Once round, the last clock is behind the first by

```math
2\pi rv\gamma
```


half of what the lamp finds between the pulses. Neither can be mended by more care, as there is no one now for all of a thing that turns.

Rulers along the rim are shorter by γ, and rulers across are not. So $2\pi r\gamma$ of them fit, and the rim is more than π times as long as it is wide (Ehrenfest, 1909).

SRKit: `orbit.ofSpeed` for γ and for the clocks, and the boost for the colours, which are those of the light for the middle. The lamp gets both pulses back at the pitch that it sent.
Oracle: SR-159 and SR-160 (the delay on both clocks), SR-161 and SR-162 (the clocks once round), SR-164 (the rim by its own rulers).

**Turning with the ring** (`frame=ring`) the lamp stands still, and the pulses go round at $1-v$ and $1+v$ by the clock in the middle, whose time the picture keeps. Each has 2π to go, which gives the times above at once. A turning frame is no frame of somebody who keeps one velocity, and light need not go at one speed in it. Beside every point of the rim it still goes at c for whoever stands there.
The angle is $\varphi'=\varphi-vt/r$, and the pictures on the way turn at a part of that rate.

Settings: `frame` (`middle`, `ring`), `look` (`light`, `clocks`, `rulers`), `speed` of the rim. The radius is one light-second.

<a id="billiards"></a>

## Billiards near the speed of light

A ball hits an equal one at rest. Newton has $p=p_1+p_2$ and $p^2=p_1^2+p_2^2$ for momentum and energy, which is Pythagoras: they part at 90°, unless one stops.
At high speed the energies $\sqrt{m^2+p^2}$ add up instead. Take the hit that shares the speed evenly. In the frame where the momenta cancel both balls go at w before and after, and here straight across. Back in the first frame each then goes at an angle α from the first ball's way, with

```math
\tan\alpha=\frac{1}{\gamma_w},\qquad \gamma_w^2=\frac{\gamma+1}{2}
```


so $2\alpha=81.8^\circ$ for 0.8 c, and it closes as the speed goes up. Uneven hits part at an angle between that and 90°.

The lab opens in that frame (`frame=centre`) and `frame=table` has the first. Its speed is $`V=\frac{m\gamma v}{m\gamma+1}`$ for a first ball of m times the other's mass. There the two part back to back at the speeds that they came with, and the middles of both are stopped at one time, while for the table the other ball's is 0.21 s later at 0.8 c. Newton has 180° there as well. All of the difference is in how to get back: he adds V to both velocities, and SRKit boosts them.
In the first ball's frame (`frame=first`) the other one comes. Equal balls part at the same angle as for the table, as nothing tells which of them was hit. The way from one frame to another goes by rapidity, so each picture on it is somebody's. The tests let SRKit work out the hit anew in each frame.

Where do they touch? In the frame where the momenta cancel both are flat along x, $`g=\sqrt{1-w^2}`$ as thick as they are wide, each by its own speed w. Where two outlines touch they have one normal n, and on an ellipse that is g as thick as wide the point with that normal is at

```math
\frac{R}{h}\left(g^2n_x,\;n_y\right),\qquad h^2=g^2n_x^2+n_y^2
```

from its middle. Their middles pass each other at the distance $`R\,n_y(1/h_1+1/h_2)`$, which has to be `off` times 2R, and that gives n. Smooth balls push each other along n. So both momenta are mirrored there, and nothing else can keep energy and momentum. What touches first is a question of whose now it is, as with any two outlines that close on each other along a line. The lab takes the centre of momentum, as SRKit does for a touch of its own, and there is a line between the balls that neither of them gets past, for anybody. Slow balls have $g=1$ and $`n_y`$ is `off` itself. At 0.8 c and 60% off it is 0.545, and the two part at 82.5°.
Until 2 January 2027 the lab took $`n_y`$ as `off` at any speed, which is `collide.contact`'s definition of a touch, middles two radii apart. That has 82.1° there, and flat balls that turn before they meet. Newton's dashed ways are for the same n.

The ways afterwards follow from energy and momentum alone. What the balls do in between depends on their stuff. Nothing in a ball can know of the hit before the push gets there at the speed of sound s (`push`), and until then it goes on as it was. `labs/parts/press.js` works that out with a flat wall between the two, which stands still in the centre of momentum and in which lies the touch. Go along the wall with a ball, and it comes straight on. For the ball itself the wall comes at $`\beta=w_n/\sqrt{1-w_l^2}`$, with $`w_n`$ its speed towards the wall and $`w_l`$ along it. The wall is at the point of the face at the angle a at $`R(1-\cos a)/\beta`$, and a part of the ball at p stops with the first push that gets there:

```math
\tau(p)=\min_a\left[\frac{R(1-\cos a)}{\beta}+\frac{|p-q(a)|}{s}\right]
```

From when the far side has stopped everything runs backwards, since a bounce that loses nothing looks the same either way in time. So the ball ends as the sphere that it was. Straight on with s = c the push is at the far side when the ball is pressed to $`\sqrt{(1-\beta)/(1+\beta)}`$ of its width at rest, which is the Doppler factor.

Two balls of unlike mass meet the wall at different β, so the lighter one can go flat while the heavier one is only squeezed. Then neither bounces here. If s is below β no push outruns the wall. All of the ball is pressed flat against it, and there is no bounce. At 0.8 c and 60% off that is so below 0.44 c. Sound goes at 5.9 km/s in steel, 0.00002 c, and at 18 km/s in diamond. So no real ball could bounce like this, and the lab shows the opening hit for the stiffest stuff there can be, with s = c. `push=0` is steel. How hard the parts press on each other is not worked out, so no equation of state and no shock. Between balls of unlike mass the wall wouldn't quite stand still, and as smooth balls slide along each other, part of each face ends up with nothing in front of it.

The colours say how dense a part is while it is held, against the ball before the hit and for who is held with it, so they are the same in every frame. The first news comes to it along a straight way, at an angle θ from the wall's own, so $`\partial\tau/\partial n=-\cos\theta/s`$, and parts that were dn apart end up closer by

```math
\frac{\rho_0}{\rho}=\frac{1-(\beta/s)\cos\theta}{\sqrt{1-\beta^2}}
```

Straight on with s = c the density goes up by $`\sqrt{(1+\beta)/(1-\beta)}`$. At 0.8 c and 60% off it is 1.28 to 1.60. The colour goes by the logarithm, from 1 to the most that there is in the hit.

Each part is carried over to the other frames on its own, by the two events in which it stops and leaves. For the table the middle of the first ball stops before the other's.

The handle under the picture goes through the time, and so does "Time" beside it. Its ticks are at equal steps, and the two ways have one at each of those times (`labs/parts/sequence.js`). `ticks` sets how many there are: every 1, 0.2 or 0.1 s at 0.8 c. The marked stretch starts when the first part of a ball is stopped, which for the table is 0.01 s before the touch at 0.8 c.
The line of each ball follows the mean of its parts, by their mass at rest. Outside the hit that is the ball's middle. In the hit the parts stop and leave one after another, so it turns in a curve, and its ticks draw together where the ball is slowed down. It is a way to draw the ball and not its centre of energy, as nothing here says how much energy the squeeze holds.

`hit=close` slows the playing down near the hit and brings the picture closer, which a wish for less motion leaves out. The ring is light from the touch.

SRKit: `collide.elastic` for what comes of the touch, and `optics.boost` for the rest.
Oracle: SR-141 (the angle at 0.8 c), SR-142 (straight on, one mass against two). The tests also add up energy and momentum before and after.

Settings: `speed`, `off` the middle as a share of a graze, `heavy` for the first ball's mass against the other's, `frame` (`centre`, `table`, `first`), `push`, the speed of sound in the balls against c, `hit` (`plain`, `close`), `ticks` (`few`, `some`, `many`) for the marks of the time, `old` (`yes`, `no`) for the Newtonian paths.

<a id="gravity"></a>

## Gravity, added on

The next six labs have gravity in them, and special relativity has none. What SRKit has is **a correction on top of special relativity, and not general relativity**. Space and time stay flat. A mass pulls at
what goes by with Newton's force and the first terms after it in $1/c^2$ (the first post-Newtonian order, from the equations of Einstein, Infeld and Hoffmann). There is no metric and no horizon. With
$\Phi=GM/(rc^2)$ and $c=1$, a light body near a mass at rest goes by

```math
\frac{dv}{dt}=\nabla\Phi(1-4\Phi+v^2)-4(v\cdot\nabla\Phi)v
```

That is made for slow bodies, and most of it is small for them. But drop $-4\Phi$ and it is what general relativity gives for *any* speed at first order in Φ, in harmonic coordinates. So a body of no mass that is sent off
at c is a ray of light, as long as Φ is small, and that is how the labs get light: `gravity.Nbody` with `order: 1`, a mass, and a second body of mass 0 at the speed of light.

What does the pull do to its speed? Multiply by v, and the angle drops out: $d(v^2)/d\Phi=2(1-4\Phi-3v^2)$. For light that goes at 1 far away, that is

```math
v^2=\frac59-\frac{4\Phi}{3}+\frac49e^{-6\Phi}=1-4\Phi+8\Phi^2-\ldots
```

so light slows down to about $1-2\Phi$ near a mass, whichever way it goes. The labs start their rays at that speed. (What `Nbody.seen` says is another matter: light goes straight past the bodies there.)

**How far it goes.** What is left out is of order Φ against what is there. The labs have general relativity's own answer beside the correction, for the same star at the same harmonic distances. It is that of Schwarzschild's
metric, by quadrature, in `labs/parts/exact.js`. That file is there to compare with and nothing in SRKit uses it. The tests hold it to numbers from [GRKit](https://github.com/TonyXTYan/GRKit), stored in `labs/tests/grkit.json` with the commit
that they are from.

| | off by 1% | off by 5% | off by more |
|---|---|---|---|
| light that aims at b | $`b=14\,GM/c^2`$ | 10 $GM/c^2$ | 25% at 7. None gets away below 5.2, which the correction doesn't know |
| light at the edge of a star | $GM/(Rc^2)=0.085$ | 0.13 | 11% at 0.17, about a neutron star |
| the ring round a star | only from within 5 radii of the heaviest | | 0.2% at most from 12 radii on, as its light keeps well away from the star. 1.6% at the worst setting |
| light's delay | never here | | 0.1% at 10 $GM/c^2$ |
| the turn of an orbit | $`a(1-e^2)=240\,GM/c^2`$ | 55 $GM/c^2$ | 11% at 30 |

Each lab says in its panel how far it is off at its settings, and writes it across the picture from 5% on. A dashed line is general relativity in all of them.

<a id="bend"></a>

### Starlight past a star

Along a straight line at distance b the pull across it is $\Phi/r\cdot b/r=GMb/r^3$ ($c=1$), and for light $1+v^2=2$ times that. Added up along the line it gives the angle

```math
\alpha=2\int\frac{GMb\,dx}{(b^2+x^2)^{3/2}}=\frac{4GM}{b}
```

Newton's pull alone has the 1 and not the $v^2$, and so half of it: Soldner had that in 1801, and Einstein in 1911. At the edge of the Sun it is 1.75 seconds of arc, against 0.87. The line is a bit bent already where the pull is strongest, and that and the terms in $\Phi^2$ give more:

```math
\alpha=4\left(\frac{GM}{b}\right)+4\pi\left(\frac{GM}{b}\right)^2+\ldots
```

where general relativity has $15\pi/4$ in place of $4\pi$

The lab doesn't use these. It sends the ray and measures its angle.

The nearest ray to pick just clears the star both ways. Outside a star of radius R in harmonic distance, general relativity's has $b=(R+1)/\sqrt{1-2/(R+1)}$ in units of $GM/c^2$, up to 1.6% wider than the correction's at the heaviest star here. With the smaller of the two the dashed line would go through the star.

Sirius B is taken as 1.018 of the Sun's mass in 0.0081 of its radius, and the neutron star as 1.4 of the Sun's mass in 12 km. Turns that are too small to see are drawn larger, and the picture says by how much.

SRKit: `gravity.Nbody` with `order` 1 for the correction and 0 for Newton's pull alone, `advance`.
Checked by: `gr.deflectionAngle` for the Sun to one part in 100,000, and GRKit's angles from b = 5.3 to 471,144 $GM/c^2$ for the dashed line.

Settings: `star` (`sun`, `dwarf`, `neutron`, `own`), `weight` as $GM/(Rc^2)$, `pass` in times the distance at which it just touches, `also` (`all`, `exact`, `newton`, `none`).

<a id="lens"></a>

### A star that bends light

You are at a distance D from a star, and look at an angle θ from its middle. The ray that gets to you there came in at $b=D\theta$ and has been turned by $4GM/b$ on its way. So it comes from the angle

```math
\beta=\theta-\frac{4GM}{D\theta}
```

from the star, on a sky that is very far behind it. Every place β is seen at two angles θ, one on each side of the star. The place right behind it, $\beta=0$, is seen all round at once, on a ring of radius $\theta=\sqrt{4GM/D}$. It shows if that is more
than the star's own R/D, so from $D=R^2/(4GM)$ on.

The lab doesn't use this formula either, which is for small angles. It sends 50 rays past the star, finds where and at which angle each gets to you, and looks up each point of the picture between them. Stars are points, and
each of their two pictures is as much brighter as the sky is larger there.

If you fly towards the star at v you are at the same place as somebody at rest there, and get the same light. It comes from other angles for you, $\tan(\theta'/2)=\sqrt{\frac{1-v}{1+v}}\tan(\theta/2)$, and with its pitch and brightness changed: that is
all special relativity, as in [the sky at nearly the speed of light](#sky). At 0.6 c the ring looks half as large.

With **Half and half** the left of the picture is SRKit's correction and the right general relativity. The ring meets at the seam at any weight. For a heavy star the lines next to its edge don't.

SRKit: `gravity.Nbody` for the rays, `optics.aberrate` for the flight.
Checked by: GRKit's rays for the right half, at 19 angles from three distances. From 12 radii on the ring is within 0.2% of it, and within 2% everywhere in the lab.

Settings: `show` (`patch`, `split`, `exact`, `none`), `weight` as $GM/(Rc^2)$, `far` in radii of the star, `speed`, `off` as how far from the middle the galaxy goes by, `behind` (`galaxy`, `net`).

<a id="radar"></a>

### The late radar echo

Light near the Sun goes at $1-2\Phi$, so over a way from r₁ on one side to r₂ on the other that passes at b it is late by

```math
\int 2\Phi\,dx=2GM\ln\left(\frac{4r_1r_2}{b^2}\right)
```

and an echo by twice that: 214 µs for Venus when the beam goes by at 1.6 of the Sun's radii. That is 64 km there and back. The beam is also bent, but that makes its way longer only at the next order. Special relativity alone has no delay.

The lab aims a ray so that it gets from the Earth to the planet and takes the time from it. What is measured in the end is how the delay changes from day to day. By itself it depends on what is called a distance near the Sun: counted by Schwarzschild's radius
in place of the harmonic one it would be 20 µs less, 4GM/c³, on every day.

SRKit: `gravity.Nbody`, `advance`, `gr.shapiroDelay` for the formula.
Checked by: the formula, to 2 parts in 10,000, and general relativity's own time between the same two places, to a billionth of a second. That in turn is GRKit's at five pairs of places.

Settings: `planet` (`mercury`, `venus`, `mars`, `saturn`), `miss` in radii of the Sun, `law` (`both`, `none`).

<a id="orbiter"></a>

### The clock in orbit

A clock that moves at v runs at $1/\gamma$, which is about $1-v^2/2$: special relativity. Gravity adds that one at rest at r runs at $1-\Phi(r)$. On a circle $v^2=GM/r$. So against a clock on the ground at R the one in orbit gains, of each unit of time,

```math
\frac{GM}{R}-\frac{GM}{r}-\frac{GM}{2r}=\frac{GM}{R}-\frac32\frac{GM}{r}
```

Low down that is a loss and high up a gain, and it is zero at $r=1.5R$, whatever the body. A satellite for navigation, 26,560 km from the middle of the Earth, loses 7.2 µs a day by its speed and gains 45.7 by its height.
Light goes 11.5 km in the 38.5 µs that are left.

General relativity has $\frac{\sqrt{1-3GM/r}}{\sqrt{1-2GM/R}}$ for the ratio of the two clocks, which is 1 at exactly $r=1.5R$. The lab multiplies the two factors, $\frac{1-\Phi(r)}{1-\Phi(R)}$ and $1/\gamma$, so its sum has terms of second order left there: 0.001 s a day for the white dwarf, and 527 s for the neutron star, whose zero is at 1.45 R.

SRKit: `orbit.ofSpeed` for γ, `gravity.kepler` for the orbit, `gr.staticDtauDt` and `gr.circularOrbitDtDtau` for the dashed line. The factor $1-\Phi$ is written in the lab.
Checked by: the usual numbers for navigation satellites, and the two roots written out.

Settings: `world` (`earth`, `dwarf`, `neutron`), `out` in radii from the middle, `count` (`both`, `speed`, `height`).

<a id="orbit"></a>

### The orbit that never closes

An ellipse closes because, for a pull that goes exactly as $1/r^2$, the distance swings in and out once in exactly one turn. The correction spoils that a little, and the closest place moves on each lap by

```math
\Delta\phi=\frac{6\pi GM}{a(1-e^2)}
```

to first order. For Mercury that is 0.1035″ a lap, and 42.98″ over the 415 laps of a century. The lab measures the angle on the run: from the closest place, at the speed that takes it out to $a(1+e)$, to where the distance stops growing, twice.

The two neutron stars are both heavy, so both move, and each is under the other's correction. The formula holds with M for the mass of both. With the masses 1.438 and 1.390 of the Sun's and the lap of 0.323 days that are known for them, the closest place moves on
by 4.226° a year, as it is seen to (Weisberg and Huang, 2016). These masses were found from this very turn and one more effect, so it shows that the numbers fit together and is not a test by itself. For S2 the GRAVITY collaboration (2020) found 1.10 ± 0.19 times
the 12.1′ a lap that is expected.

SRKit: `gravity.Nbody` with `order: 1`, `advance`; `kepler` for the times at which places on the lap are kept.
Oracle: SR-166 (Mercury). The dashed line is checked against GRKit at six orbits.

Settings: `which` (`mercury`, `s2`, `pulsar`, `own`), `size` as $a(1-e^2)$ in $GM/c^2$, `ecc`, `law` (`patch`, `newton`), `also` (`yes`, `no`).

<a id="laplace"></a>

### Pulled to where it was

Two equal stars go round each other at v each, a distance 2r apart. Let the pull travel at c and point to where the other star was when it left. It was on its way for $2r/c$, and in that time the other went on by $2rv/c$. So the pull points behind it by the angle $v/c$, and has that share of itself along the way that the pulled star goes.
Over a lap that does the work $2\pi r\cdot(v/c)F$ on each star. The energy that holds the two together is F r, so they gain $4\pi v/c$ of it, and part. Laplace turned that round in 1805: as nothing of the kind is seen, gravity would have to be millions of times faster than light.

The step that he couldn't know is that a pull may go at c and still not point there. In general relativity it points to where the other star has got to, going by its speed and acceleration when the pull set out (Carlip, 2000), and nearly nothing is left. In SRKit that is a rule put in by hand,
and only Newton's force is delayed.

What a real pair does lose, by gravitational waves, is (Peters and Mathews, 1963) $32\pi/5\cdot(2v/c)^5=643(v/c)^5$ of that energy a lap for equal masses on a circle. SRKit's correction has no waves. The lab gives the number, and says so on the picture from 5% on.

SRKit: `gravity.Nbody` with `propagation` as `retarded`, `extrapolated` or `instant`, `step`, `invariants` for the energy.
Oracle: SR-167 (what is gained in one lap at $v/c=0.0005$).

Settings: `pull` (`retarded`, `extrapolated`, `instant`), `speed`, `arrows` (`yes`, `no`).

<a id="hail"></a>

## Hail a ship with light

You see a ship at distance r as it was r ago. Light that you send now needs about as long to get out to it. So between the picture and the meeting the ship moves on for both, and aiming at the picture, or at where the ship is by now, misses.

The meeting is an event on the ship's worldline and on the cone of light that leaves you now. As the ship is slower than light, and none of these ships speeds up for ever, there is exactly one. (One that did would have a Rindler horizon: light sent late enough would never catch it. The ship that comes in and goes back out coasts once it has its speed again.) For a ship seen squarely at distance 1 that goes across at v, it is at the time s after you send with

    s² = 1 + v² (1 + s)²


which for 0.6 c gives s = 2.125 and a lead of 61.9° from the picture. The game judges a pulse at that event: it is a hit if the beam passes within 0.45 light-seconds of the ship there. The answer is back after 2s. A pulse that has to chase a ship off the map is not waited for.

On a keyboard the left and right arrows turn the aim by 2°, from the ship as it is seen, and the space bar sends. So some aim is never more than 1° off, which is less than the beam's 0.45 light-seconds out to $0.45/\sin 1°=26$ of them.

SRKit: `Worldline.send` for the picture, `Worldline.recv` for the meeting, `optics.playback` for the Doppler factor. The ships are `lin`, `circ` and `hyp` segments.
Oracle: SR-169 (the lead) and SR-170 (the time to the meeting).

Settings: `speed`, `way` (`straight`, `round`, `back`), `help` (`no`, `yes`).

## Without a network

A lab that you opened once on the site works again without a network, on a train or in a lecture hall. A button at the bottom of the front page keeps all of them on your device, in about 5 MB. With a network you always get the labs as they are now.

The pictures, clips and scripts that your browser has fetched stay on your device too, up to 64 MB for this site, so a later visit downloads only what has changed.

<a id="use-one"></a>

## Put a lab in your own page or slides

Paste this where the lab should be, in any page that takes HTML:

```html
<iframe src="https://tonyxtyan.github.io/SRKit/embed/twins/?way=always&distance=6&caption=on" title="The twin paradox"
  style="width: 100%; height: 480px; border: 0" loading="lazy"></iframe>
```

`embed/` in the address gives the lab by itself, where `lab/` gives its whole page. What follows the `?` sets it up, with `&` between:

| | |
|---|---|
| a setting of the lab | by the names above, such as `speed=0.9` |
| `theme=light` | for a light page. Labs are dark otherwise. `device` goes by what the reader's device asks for |
| `time=2` | stand still at this time, in the lab's own unit |
| `play=off` | wait for the reader to press Play |
| `units=si` | the lab's numbers in SI units, in a lab with a choice of units. Settings in the address stay in the lab's own |
| `controls=on` | the lab's sliders and choices, under the picture |
| `caption=on` | a sentence under the picture that says what is going on |
| `buttons=off`, `link=off` | no buttons on the picture, no link to the lab's page and no circle beside it |
| `switches=off` | no circle. `switches=on` keeps it where `link=off` |
| `seed=1` | the same ships every time, in a game |

The circle under the picture opens what a reader can switch: light or dark, more contrast, animation, and units and the like where the lab has them. Each starts as the address says, and a choice lasts for the visit.
A frame is silent until its reader presses the loudspeaker. It loads from `tonyxtyan.github.io` alone, sets no cookies and stops working while it is off the screen.
It is drawn on automatic, which begins on medium and follows how fast the pictures come. The graphics level that a reader chose on the site is not used in a frame, and there is no word for it in the address.
On a lab's own page **Advanced** has a button that copies a frame as the lab stands there, and **Share and save** copies the link, saves the picture or the whole setup as a file and opens it again. Its **Films, sizes and numbers** makes a film or a table of numbers in the browser.

From code, as modules:

```html
<div id="lab" style="height: 400px"></div>
<script type="module">
  import { mount } from "https://tonyxtyan.github.io/SRKit/lab/index.js";
  const view = mount(document.getElementById("lab"), "flyby", { params: { speed: 0.95 }, theme: "light", buttons: true });
  view.on("frame", () => console.log(view.readings.turned));
</script>
```

### On a TeXCast slide

[TeXCast](https://github.com/TonyXTYan/TeXCast) turns LaTeX into slides, as a PDF and as a page that is alive in a browser. Every lab is a component for it, called `srkit-` and its name. Save
[`srkit-labs.js`](https://tonyxtyan.github.io/SRKit/lab/srkit-labs.js) beside your deck. It has all the labs and SRKit itself, and asks for nothing else, so the deck works without a network:

```latex
\Component[in=figure,align=center,script=srkit-labs.js,width=88,height=56,
  params={way=sharp,distance=4,speed=0.8,time=0},
  at={2}{time=3,duration=4},
  at={3}{time=6,duration=4}]{srkit-twins}
```

`params` has the settings to start from, and `at={2}{…}` what is different from step 2 on. `time` makes the lab stand at a time. Without one it plays by itself, and the PDF shows a typical moment.
**Advanced** on a lab's page has a button that copies these lines as the lab stands there. [QMKit's guide](https://github.com/TonyXTYan/QMKit/blob/main/docs/demos.md#on-a-texcast-slide) has the settings that every slide takes, and a whole deck to start from.

The pole in the barn and Whose now is it? come with a slide of their own, as [part of the slide](https://github.com/TonyXTYan/QMKit/blob/main/docs/demos.md#as-part-of-the-slide): LaTeX sets the words, the deck has the slider, and A and B can be dragged.
**Advanced** on their pages copies it. This writes the same as a deck of one slide, with a script that holds that lab alone, after `tools/build_js.py`:

```sh
node labs/tools/slides.mjs --slide barn talk/        # talk/barn.tex and talk/srkit-barn.js
```

<a id="make-one"></a>

## How a lab is made

The labs are laid out as [QMKit's](https://github.com/TonyXTYan/QMKit), whose kit runs them: [its guide](https://github.com/TonyXTYan/QMKit/blob/main/docs/demos.md) says what a lab's file holds.
`labs/tools/from_qmkit.mjs` says which version of QMKit that is and what was changed. A lab is one file in `labs/`, with a line in `labs/all.js`, a part on this page, and tests of its numbers in `labs/tests/`.
Its title, area, level, tags and related labs go under `labs` in `kit.json`, at the top of the repository. The [page of all kits](https://tonyxtyan.github.io/PhysicsKits/) takes them from there too, once a night, or at once with **Run workflow** under Actions, Pages, in [PhysicsKits](https://github.com/TonyXTYan/PhysicsKits).
Its picture for that page is in `thumbs/` on the branch `assets-only`: `LAB-dark.webp` and `LAB-light.webp`, 8 by 5, and a clip of the same names in `.mp4` if there is one ([the steps](https://github.com/TonyXTYan/SRKit/blob/main/site/README.md#to-change-one)). Without one, the lab stands there with no picture.
Labs with `about: "gravity"` have a part of the grid of their own, `labs/parts/gravity.js` for their rays and `labs/parts/trust.js` to say how far they go.
A lab that is to be seen from somebody else's frame takes `labs/parts/slice.js` if they keep one velocity, and `labs/parts/frames.js` if they don't.
Three layers stay apart: the physics is SRKit's and comes from `labs/srkit.js`, the simulation gives plain data for a time, and the pictures know only that data.

```sh
tools/build_labs.sh --serve           # builds and shows them at http://localhost:8000
node --test labs/tests/*.test.mjs     # their numbers and promises, after tools/build_js.py
```
