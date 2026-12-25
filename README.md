# The relativity page

A front door to [SRKit](https://github.com/TonyXTYan/SRKit) and [GRKit](https://github.com/TonyXTYan/GRKit), for
`https://tonyxtyan.github.io/relativity/`. It is a path from moving clocks to black holes, with each lab of the two kits
where its idea comes up.

This branch, `data/relativity-page`, shares no history with SRKit's others. It is never merged into them, and a push to it
starts no Actions, because it holds no workflows. The site takes a copy of the folder `relativity/`.

| | |
|---|---|
| `relativity/index.html` | the page: all its words, and a line for each lab |
| `relativity/style.css` | the kits' colours, type and spacing (SRKit's `labs/kit/style.js` and `labs/style.css`) |
| `relativity/page.js` | the pictures of the labs, how many there are, and the light at the top |
| `relativity/light.js` | the physics of that light: exact null geodesics of Schwarzschild's spacetime |
| `relativity/fonts/` | STIX Two Text, under the SIL Open Font License |
| `tests/`, `tools/` | the checks below. They are not part of the site |

There is nothing to build. The page asks other addresses only for pictures, and those come from the kits' own live pages.

## Add a lab

One line in `relativity/index.html`, under the idea that it belongs to, once the lab is live:

```html
<li><a href="https://tonyxtyan.github.io/GRKit/lab/NAME/"><b>Its title</b> Its line on the kit's front page.</a></li>
```

The picture follows from the address (`SRKit/lab/stills/NAME-dark.svg` and `-light.svg`, or `GRKit/media/labs/NAME.webp`), and so do the
counts of each part, "16 labs from SRKit". If there is no picture there, the words stand alone. For anything that is not a lab, name the picture:
`data-picture="https://tonyxtyan.github.io/…"`.

## Try it

```sh
python3 -m http.server -d .                 # then http://localhost:8000/relativity/
node --test tests/*.test.mjs                # the light, against GRKit's oracle and its published table
node tools/check.mjs                        # against the live kits: every lab is here, in the kit's own words, and every link goes somewhere
```

`node tools/check.mjs --at FOLDER` does the last against sites built at home, in `FOLDER/SRKit/`, `FOLDER/GRKit/` and so on.

## Put it on the site

The page's own files are all in `relativity/` and it links to everything else by its whole address, so the folder works wherever it is put.

1. Copy `relativity/` into the root of `TonyXTYan.github.io`.
2. Add `<url><loc>https://tonyxtyan.github.io/relativity/</loc></url>` to its `sitemap.xml`.
3. Add `"relativity"` to the list `sites` in its `404.html`, so that `/Relativity/` gets there too, and a row to the table in its README.
4. `python3 -m pytest tests`, then push to `main`, which publishes it.

## The light at the top

With G = c = 1, u = 1/r and the light aimed b off centre, (du/dφ)² = 1/b² − u² + 2m u³. `turn(b, m)` is the whole angle, by quadrature with the
square root at the closest point taken out, and agrees with GRKit's 40-digit reference to 1e-8 or better down to one part in a million from where light is caught, b = √27 m.
The paths that are drawn are the same equation in steps, with the time of a faraway clock along them, so that a front is a set of simultaneous points
for that clock. The drawing uses Schwarzschild's r. Where the label changes is a choice: "weak field" as long as 4m/b is within 10% of the whole turn.
