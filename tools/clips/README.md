# The clips on the landing page

`media/` on the branch [`assets-only`](https://github.com/TonyXTYan/SRKit/tree/assets-only) holds three short clips of special relativity, made here ([how they get on the page](../../site/README.md)). `srkit-clips` (Rust, `src/main.rs`)
computes every number and every position the clips show with `srkit-core`; `render.py` only draws them and writes
the frames to ffmpeg. This crate is kept out of the workspace, so CI does not build it.

| Clip | What SRKit computes |
| --- | --- |
| `sr-sky-one-gravity` | the ride (`Segment::hyperbolic`, `at_tau`), each star's seen direction and Doppler factor (`optics::Aberration`), where the rest-frame rings at 30° to 150° are seen (`kinematics::aberrate_angle`) |
| `sr-twins-simultaneity` | the trip to Proxima Centauri and back (`plan::line`), both clocks, the light from Earth that reaches the ship (`Worldline::send`) |
| `sr-cube-terrell` | each point of the cube where the camera sees it (`Worldline::seen_from`, a past light-cone query), the Doppler factor of its centre (`kinematics::doppler_factor`) |

`render.py` turns a star's B-V colour into a temperature (Ballesteros 2012) and a temperature into a colour and a
visible-light luminance with the CIE 1931 observer (the fit of Wyman, Sloan and Shirley 2013). A star seen with
Doppler factor D is a black body at D·T whose solid angle is smaller by D², so its visible flux is
`Y(D·T) / Y(T) / D²` times its flux at rest; its bolometric flux is D² times.

## Checks

`cargo run --release -- check` holds SRKit against the closed forms the clips quote, over β from 0.1 to 0.99999
and every whole degree from 0° to 180°: the seen angle towards a source, cos θ′ = (cos θ + β)/(1 + β cos θ), and
for the photon's direction of travel, cos θ′ = (cos θ − β)/(1 − β cos θ), agree to 1.4e-13; the Doppler factor,
D = γ(1 + β cos θ) = 1/(γ(1 − β cos θ′)), to 2e-11 relative (the textbook forms lose digits near β = 1; SRKit's do
not); oracle row SR-123 (43.34°) comes out at 43.3418°; the one-gravity ride matches φ = gτ, t = sinh(gτ)/g,
x = (cosh(gτ) − 1)/g to 12 digits. `render.py` also checks what it prints against closed forms of its own
(β = tanh φ, the head-on Doppler factor, the line of simultaneity, the light-travel time to the camera).

## Making them

```sh
cargo build --release
B=target/release/srkit-clips
$B sky stars.csv 390 > data/sky.bin     # columns l_deg,b_deg,d_ly,V,BV; the clip used the Navigator's 9,715 stars
$B twins 420 > data/twins.json
$B cube 0.9 2.5 300 > data/cube.json
python3 -I render.py sky data out && python3 -I render.py twins data out && python3 -I render.py cube data out
```

The star table is not in this repository: it is `src/stars.json` in
[demo_SRKit_Navigator](https://github.com/TonyXTYan/demo_SRKit_Navigator), from SIMBAD under the ODbL.
