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
| `docs.mjs` | The documentation of a kit in the same look: a kit makes the text of its pages, and this puts the bar, the list of pages and the row of kits round it. `docs.css` and `docs.js` are its style and its script |
| `dates.mjs` | When each lab was last changed, from the history of its own files in git, for the order "Last updated". It has no dates without the whole history, so the Pages workflow fetches it, without the files: `fetch-depth: 0` and `filter: blob:none` |
| `academic.css` | What Academic changes, on every page |
| `view.js` | The menu behind the circle: colours and style |
| `front.js` | Search, filters, order and size of the pictures, all of it in the address |
| `lab.js` | The buttons of the bar: a link to the lab as it stands, hiding the settings, full screen |
| `kits.json` | The kits: what each can do, how to get at it, and in `checks` the numbers of what Lean, SymPy and the Wolfram Language check, each with the page that shows it. A number is only what has run or is committed. `take.mjs` refuses more theorems than the kit's `lean/` has |
| `labs.json` | Area, level, tags and related labs for every lab, from [LABS.md](https://github.com/TonyXTYan/TonyXTYan.github.io/blob/labs-shared/LABS.md), and for EMKit and ThermoKit as proposed on 29 December 2026 |
| `take.mjs` | Takes these files into a kit at one commit, and checks them there |

## In a kit

```sh
node take.mjs CHECKOUT COMMIT   # in the kit's copy of this folder: writes the files, and pin.json
node take.mjs --check           # in the kit's own checks
```

A page has `data-kit="QMKit"` on `<html>`, and `pages.css` after the kit's sheet. Its lab sends `lab-ready` to the window once it is there, with `link()` in `detail`, which
gives the lab's settings as they stand in an address. A lab that `labs.json` doesn't have still gets its page and its card, under "More labs".

## Dark or light

`dressed()` goes in the head of every page: a page is dark or light as the visitor's device says, until the visitor presses the button, and that choice holds on every page of every kit. A lab in a frame on
another page goes by its address alone: dark, unless that has `?theme=light`.

## Modern or Academic

The circle, `look`, opens the same small menu on every page of every kit: colours, as the device has them or light or dark, and the style. `view.js` has the menu, and `dressed()` has it with it.

Academic is the plain page of a physicist who writes software, laid out as one ruled table across the window: each part of the labs is a row, with its name and what it is about at the
left and its labs at the right, in cells that share their lines. Arial, black on white, underlined blue links, light grey buttons, and the browser's own boxes and sliders. No bands, shadows or
tints. It has to differ from Modern in its layout and not in polish: its sizes, its steps of space and what a link looks like are at the top of `academic.css`. The film beside a kit's name and the pictures of the labs move as they do in Modern. In a lab nothing
moves, and the picture keeps its colours. Every rule in `academic.css` waits for `data-look="academic"` on `<html>`. EMKit's and ThermoKit's workbenches take part by `share()`, `viewScript()` and
`window.viewChoices`. `?look=academic` in an address holds for that page alone.

## The address of a front page

`?filter=` takes areas, levels and tags with commas between them, as in `?filter=game,first-course`. Two of the same row, two tags say, mean either, and a lab has to fit every row that is asked. `?q=` searches, `?group=` is
`level`, `kind`, `name` or `updated`, and by area without it. `?show=` is `list`, `small` or `large`, and medium without it. A tag that no menu offers works in an address all the same: a kit gives `list` the labels of its own courses in `labels`. The page then says that the link shows a chosen set, with a button for all labs, and the search doesn't find a label.

## Checks

`node --test pages/pages.test.mjs`, which the check of this branch runs too.

Drafted by Claude Duet for Tony
