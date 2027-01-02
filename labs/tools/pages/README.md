# The pages that the kits share

What a visitor sees round a lab is the same in every kit, and it comes from here: the bar over a lab, the list of labs with its search, the related labs, and the
row of kits at the bottom. [PLAN.md](https://github.com/TonyXTYan/TonyXTYan.github.io/blob/labs-shared/PLAN.md) says what is wanted (1, 3, 8, 9, 11, 13 and 21). A kit's own builder writes the page and puts these parts in, so there is one
page for each lab, and nothing dresses it up again after it has loaded.

| File | What it has |
| --- | --- |
| `parts.mjs` | The parts as text: `bar`, `related`, `foot`, `finder`, `list`, `below` |
| `pages.css` | Their style, on top of the kit's own sheet and its variables, with one accent for each kit |
| `intro.js` | Plays the short film beside a kit's name: twice, on screen only, and not at all for someone who asked for less motion |
| `assets.mjs` | Takes films and pictures from the commit of the kit's branch assets-only that its assets-only.lock names |
| `below.css` | Related labs and the row of kits under a lab whose page has a style sheet of its own |
| `base.css` | The page itself, for a site that hasn't QMKit's sheet |
| `site.mjs` | Builds the whole site of a kit that has no builder of its own, from its folder `labs/` |
| `explained.mjs` | The page that explains a lab, `<lab>/explained/`, for the kits whose labs are written with `kit/define.js`: what it shows, the physics, how it is worked out, what it leaves out and what can be set, all from what the lab declares. The notes of a lab go to their part by their titles, and `bounded()` tells a kit's tests whether a lab says what it leaves out |
| `docs.mjs` | The documentation of a kit in the same look: a kit makes the text of its pages, and this puts the bar, the list of pages and the row of kits round it. `docs.css` and `docs.js` are its style and its script |
| `dates.mjs` | When each lab was last changed, from the history of its own files in git, for the order "Last updated". It has no dates without the whole history, so the Pages workflow fetches it, without the files: `fetch-depth: 0` and `filter: blob:none`. `version(root)` is the commit that a page is built from, for `cited()` in `parts.mjs`: the line that says how to cite a lab |
| `academic.css` | What Academic changes, on every page |
| `contrast.css` | The colours of a page with more contrast, for either style, dark and light |
| `view.js` | The menu behind the circle: colours, contrast, motion and style, and graphics in a lab that can be set |
| `front.js` | Search, filters, order and size of the pictures, all of it in the address |
| `lab.js` | The buttons of the bar: a link to the lab as it stands, hiding the settings, full screen, or the whole window where the browser has no full screen, as on an iPhone |
| `loading.js` | The bar while a lab is on its way, by the files that have come, with a line from `lines.json`. It comes after half a second and goes with the first picture |
| `lines.json` | Those lines: some for every kit, and some for one |
| `speed.js` | The button "Test all labs on this device" on a front page: opens every lab for a moment and tells its frames a second and its errors. Automatic graphics learns from it. `tools/devices.mjs` on the branch `labs-shared` has it done on a Mac's browsers and on a phone, with one command |
| `worker.js` | The labs without a network: a site's service worker, which a builder writes to the top of the site as `sw.js` with `worker()`. It keeps a page only once all of its styles and scripts have arrived, and brings every kept page to a new version whole or not at all. A lab that fetches much as it runs, films or saved runs, is left out: its card has `data-online` and its page `<meta name="offline" content="none">`. A lab that can't do without a file which no script names whole, a `.wasm` say, names it in `<meta name="offline" content="../a.wasm?v=…">` |
| `fresh.mjs` | Gives every style and script of a built site the mark of its version, `?v=` and ten digits. `worker.js` counts on it, so a kit runs it as the last step of its builder |
| `lasting.mjs` | Gives every picture, film and font of a built site up to 6 MB an address that changes only with what the file holds, `?c=` and ten digits, and writes `files.json`, the sums of the styles, scripts and modules. A kit runs it last, on the whole site. `worker.js` then holds every marked file once it was fetched, so the next visit needs no download for it, and after a build only for what has changed: see [What a second visit downloads](#what-a-second-visit-downloads) |
| `kept.mjs` | For the tests of a kit: runs that worker on a built site. `kept()` says what is kept, how much it is, and what a kept page names that is missing, and `held()` what is wrong with the files that a visitor should fetch only once |
| `pace.mjs` | For the tests of a kit: how much work a frame of each lab takes, against a fixed piece of arithmetic timed in the same run, and which labs take more than they may |
| `reach.mjs` | For the tests that a kit runs in real browsers: what on a page can be pressed and the Tab key never comes to |
| `holds.js` | The page's side of that where a page has no `offline()`: `lasting(out)` puts it there, and `lasting(out, { alone: true })` writes `sw.js` too, for a site whose labs are not kept |
| `offline.js` | The page's side of both: `offline(up)` at the end of a lab's page and of a front page. A lab that is opened is kept, and the button that `foot({ keep: true })` has on a front page keeps them all. |
| `old.js` | What a page says in a browser that is too old for the labs. It stands after the line that says that a lab did not come: `failed()` in `parts.mjs` gives both |
| `kits.json` | The kits: the name of each, its subject, its code, and its `site` once it has one. Until then every page leads to its code |
| `kit.mjs` | Reads what the kit says about itself, its `kit.json`, and says in words what is wrong with one |
| `take.mjs` | Takes these files into a kit at one commit, and checks them there |

## In a kit

```sh
node take.mjs CHECKOUT COMMIT   # in the kit's copy of this folder: writes the files, and pin.json
node take.mjs --check           # in the kit's own checks
```

A copy from before 30 December 2026 still has `labs.json`, and its `take.mjs` can't take a commit without one. Put `take.mjs`, `kit.mjs` and `kits.json` of the new commit there first, and a
`kit.json` at the top of the kit with what `labs.json` and `kits.json` had about it, and then run the new `take.mjs`.

A page has `data-kit="QMKit"` on `<html>`, and `pages.css` after the kit's sheet. Its lab sends `lab-ready` to the window once it is there, with `link()` in `detail`, which
gives the lab's settings as they stand in an address. It may have `drawn()` there too, how many pictures there have been so far, `playing()`, whether it plays and its time goes on (not while it rests before it starts over), which `loading.js` and `speed.js` ask, and `how()`, a word for
what works the lab out. A lab that `kit.json` doesn't have still gets its page and its card, under "More labs", and the kit's tests say that it is missing.

## What a kit says about itself

`kit.json`, at the top of each kit, is the one place where its words, its numbers and its labs are described. Its own pages are made from it, and so is the
[page of all kits](https://tonyxtyan.github.io/PhysicsKits/), which reads the `kit.json` on each kit's `main` whenever it is built. So a lab is added in its kit, and nothing changes
here or in PhysicsKits.

| Key | What it says |
| --- | --- |
| `name`, `line` | The kit, and a line about it for the page of all kits |
| `can`, `use`, `soon` | What `abstract` puts at the top of its front page. `can` also opens its README. `soon` is for a kit with no lab yet |
| `docs` | Its documentation: a page of its site, or of its repository |
| `checks` | The numbers of what Lean, SymPy and the Wolfram Language check, each with the page on `main` that shows it. A number is only what has run or is committed. `take.mjs --check` refuses more theorems than the kit's `lean/` has |
| `featured` | Up to four labs for its row on the page of all kits. Without it, the first four |
| `pictures` | Where the pictures of the labs are, as in `{ "*": "thumbs/*" }`, where `*` is the lab: `thumbs/NAME.webp`, or `NAME-dark.webp` and `NAME-light.webp` for a lab that looks different in the two, and a clip of the same name in `.mp4` where there is one. They are on the kit's branch `assets-only`, at the commit in `assets-only.lock`, or else on its `main`. They are 8 by 5, and the page of all kits makes smaller ones of its own from any that are wider than 640 pixels |
| `areas` | The parts of its list of labs, in their order, each with a line |
| `labs` | Each lab by the name in its address, with its `title`, `area`, `level`, `tags` and `related` labs. The `title` is the one that the lab has in its own code: the kit's tests fail if they differ. A lab of another kit has that in front: `SRKit/twins` |
| `elsewhere` | The titles of the labs of other kits that `related` leads to |

`node take.mjs --check` says what is wrong with it, and so do the kit's own tests.

The bar over a lab is `bar()` on every page: the way back and Documentation, then the tools, which hide the settings, fill the screen and, in a lab whose panel has no `.share` for that, or is hidden, copy a link, then the circle. A lab that is a
workbench, with a page and style sheet of its own, gets the same bar from `over()` in place of its own header, and its style from `belowCss()`. What only that lab has, a guide or scenes say, stands
as words before the tools, and on a narrow screen in a row under the bar. Its script sends `lab-ready` with `url()`, `side()` and `keys`: `lab.js` says what they are.

## Dark or light

`dressed()` goes in the head of every page: a page is dark or light as the visitor's device says, until the visitor presses the button, and that choice holds on every page of every kit. A lab in a frame on
another page goes by its address alone: dark, unless that has `?theme=light`.

## More contrast

`dressed()` also sets `data-contrast` on `<html>`: `"true"` where the visitor's device asks for more contrast, or where the visitor chose so in the menu, on any page of any kit. `contrast.css` then has
other greys for the page: words at 10 to 1 or more against the paper, lines at 3 to 1. A lab's pictures have colours of their own, so its script reads `data-contrast` when it starts and hears of a change by the
event `physics-kits-contrast`, whose `detail` is true or false.

## Phases that the colour-blind can read

A lab whose colours are phases sets `window.labWheel` to true, and the menu then has a row Phase: Usual, or Colour-blind safe. `dressed()` keeps the choice for every page of every kit as `data-wheel` on `<html>`,
"usual" or "safe", and sends `physics-kits-wheel` when it changes. The lab reads the one when it starts, and draws itself again when it hears the other.

A lab whose light is drawn brighter than white sets `window.labHdr` to true while the screen that it is on can show it, and to false when it no longer can. The menu then has a row HDR: On, or Off, kept as `data-hdr`, "on" unless somebody says otherwise, with the event `physics-kits-hdr`.
Where it is not so, `window.labHdrWhy` can have the reason in a few words, as in "this browser has no WebGPU, which it needs". The menu says it in that row's place.

## Modern or Academic

`data-motion` on `<html>` is `"less"` or `"usual"` in the same way, and `physics-kits-motion` tells of a change. Whatever plays by itself asks there, and not the device: a lab, a film, the pictures of a front page.

The circle, `look`, opens the same small menu on every page of every kit: colours, as the device has them or light or dark, the contrast, the motion, and the style. `view.js` has the menu, and `dressed()` has it with it.

Academic is the plain page of a physicist who writes software, laid out as one ruled table across the window: each part of the labs is a row, with its name and what it is about at the
left and its labs at the right, in cells that share their lines. Arial, black on white, underlined blue links, light grey buttons, and the browser's own boxes and sliders. No bands, shadows or
tints. It has to differ from Modern in its layout and not in polish: its sizes, its steps of space and what a link looks like are at the top of `academic.css`. The film beside a kit's name and the pictures of the labs move as they do in Modern. In a lab nothing
moves, and the picture keeps its colours. Every rule in `academic.css` waits for `data-look="academic"` on `<html>`. EMKit's and ThermoKit's workbenches take part by `share()`, `viewScript()` and
`window.viewChoices`. `?look=academic` in an address holds for that page alone.

## Graphics

A lab that can be drawn more finely or more coarsely gives the page `window.labGraphics`, and the menu behind the circle then has a row for it: Automatic, Lowest, Low, Medium and High. The top of `view.js`
says what the object has. A choice holds for every lab of every kit, so it is kept under `physics-kits-graphics` in the browser's storage, by the lab and not by the page: `demos/kit/quality.js` and
`demos/kit/graphics.js` in QMKit are the ones to copy. A lab without that object has no such row. Where no level would help, because
the calculation is what takes the time, a lab says so by `why()`, and the menu, which asks when it opens, has that sentence in place of the levels.

## The address of a front page

`?filter=` takes areas, levels and tags with commas between them, as in `?filter=game,first-course`. Two of the same row, two tags say, mean either, and a lab has to fit every row that is asked. `?q=` searches, `?group=` is
`level`, `kind`, `name` or `updated`, and by area without it. `?show=` is `list`, `small` or `large`, and medium without it. A tag that no menu offers works in an address all the same: a kit gives `list` the labels of its own courses in `labels`. The page then says that the link shows a chosen set, with a button for all labs, and the search doesn't find a label.

## What a second visit downloads

GitHub Pages lets a browser keep a file for ten minutes, and after every build it calls every file of a site new, by its time, whatever is in it. So each build sent every visitor
all pictures and clips again. Now a file with a mark is fetched once:

| Mark | On | Changes with |
| --- | --- | --- |
| `?c=` | pictures, films and fonts that a page or a style names, up to 6 MB | that file |
| `?v=` | styles, scripts and modules | any of them, so that two versions never mix. After a build the worker makes the new file from the one it has, where `files.json` says that nothing but the version in it differs |

- **How much:** up to 64 MB for each kit, or a tenth of what the browser gives this origin if that is less. The oldest go first. This is a store of its own: labs that are kept for a time without a network are never dropped for it.
- **Never a wrong file:** what comes is held only if its sum is the one in its address, or in `files.json`. Pages always come from the network when there is one. A lab is kept for a time without a network only while `files.json` can be had and agrees with every file; a site built without `lasting.mjs` has none (404), and its labs are kept as they come.
- **Films:** the worker answers the ranges that a browser asks for, out of one download of the whole film. A film over 6 MB has no mark and goes past the worker.
- **Someone who saves data** gets nothing beyond what the page asks for, and where a browser has no room or refuses its storage, everything comes from the network as before.
- **What stays:** a page itself, a few files that no page or style names, and on a first visit the clips that play before the worker is there, which are held at the second.

- **When `worker.js` itself changes**, the new one waits until no page of the site is open any more, in any tab, and the one from before goes on until then. It has no `skipWaiting()`: a lab that was just opening as the two changed places stayed blank for half a minute in Chromium. So a mend in `worker.js` reaches somebody at their next visit after closing the site, and a page must do well with the worker from before.

A kit's builder ends with `lasting(out)` or `node tools/pages/lasting.mjs OUT`, which gives `holds.js` to each page that has no `offline()`. On the branch `labs-shared`, `node tools/visits.mjs SITE REBUILT lab/NAME/` counts what three
visits download from two builds of a site.

## Checks

`node --test pages/pages.test.mjs`, which the check of this branch runs too.

Drafted by Claude Duet for Tony
