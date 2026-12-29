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

## The address of a front page

`?filter=` takes areas, levels and tags with commas between them, as in `?filter=game,first-course`. Two areas or two levels mean either, and two tags mean both. `?q=` searches, `?group=` is
`level`, `kind` or `name`, and by area without it. `?show=` is `list`, `small` or `large`, and medium without it. A tag that no menu offers works in an address all the same: a kit gives `list` the labels of its own courses in `labels`. The page then says that the link shows a chosen set, with a button for all labs, and the search doesn't find a label.

## Checks

`node --test pages/pages.test.mjs`, which the check of this branch runs too.

Drafted by Claude Duet for Tony
