# Native shared interface

The native integration migrates **all 22 SRKit labs** to the shared Physics Kits
interface, generated directly from SRKit's native lab declarations and
engine. Every native simulator, original-layout fallback and existing embed
route remains available. The catalogue retains the native live previews,
Doppler strip, calculator, documentation and clips. Deployment is separate from the native source and requires release review.

The public [cross-kit plan](https://github.com/TonyXTYan/tonyxtyan.github.io/blob/labs-shared/PLAN.md)
sets the design boundaries; [graphics](https://github.com/TonyXTYan/tonyxtyan.github.io/blob/labs-shared/GRAPHICS.md)
and [claims](https://github.com/TonyXTYan/tonyxtyan.github.io/blob/labs-shared/CLAIMS.md)
set scientific and documentation boundaries. The pilot adapts the original
simulation mount, model controls, native event handlers, readings and export
handlers rather than replacing their physics. No Rust, Lean, oracle, lab
declarations, renderer, QMKit-imported files, embed page or existing guide has
been altered.

## Review and local build

```sh
tools/build_labs.sh --serve
# http://localhost:8000/
# /lab/<name>/ for every one of the 22 native labs
node --test labs/tests/shared_ui.test.mjs
node --test labs/tests/*.test.mjs
node labs/tools/from_qmkit.mjs --sums
```

- The native build produces standard routes; the shared page generator wraps
  all the registered native lab pages after native cache-version generation.
  The original layout is available at each pilot's `original.html` during
  review. No path assumes it is hosted at the domain root.
- Both Modern and Academic support system/light/dark/high-contrast appearance,
  independently of the SR diagram palette. The lens's default image remains
  dark; schematic diagrams follow the page. View houses presentation controls,
  with one native model parameter surface, independent desktop panel scrolling,
  docking, larger text and pop-out. Debug diagnostics require `?debug=1`.
- Export relays the original exporter and adds a settings link, SVG and
  default-based text import. It preserves model parameters and selected view
  preferences, not private/debug parameters, playback time or random-run state.
  Advanced parameters retain numerical/physical fields and reset behaviour.
- Typography uses device Optima when installed, self-hosted CMU Sans Serif
  fallback and Latin Modern Math, with system-native interactive chrome and
  monospaced tabular numerical readings. The open font licences are vendored;
  no proprietary Optima files are bundled.

## Updating the pilot

The shared source modules and their licences are in `labs/shared-ui/vendor/`;
`vendor-sha256.json` records the reviewed source hash. Common helpers are
intended to remain byte-identical across participating kits; the local
catalogue and registry are kit-specific. The native generator copies this
source into a content-addressed build directory, never into a checked-in site.
Maintain the complete inventory in `labs/shared-ui/registry.mjs` and register each new lab only after checking its
declaration, applicable controls, reading roles, export/reset and documentation.
Do not move physics parameters into appearance options merely because a
renderer can update them cheaply.

Follow the full plan before broader adoption: real-device browser checks,
performance budgets, further graphics and claims contracts,
semantic colours and docs/Lean companion migration remain separate work. The
existing documentation and proof coverage are unchanged and keep their
original scope. No hosted checks are required to inspect this review branch.

## Compact SRKit introduction

Unlike the other kits, SRKit's catalogue does not need a separate hero image.
The description and native Doppler strip stay inline beside the title on wide
screens; the controls and status stay below. At widths below 700px they stack
in document order without an empty art slot or fixed hero height. This is an
intentional text-led, static variant, not a missing animation. The live native
lab-card previews remain separate and unchanged. The source test checks
the semantic structure and breakpoint; physical Safari, 390px layout and
large-text appearance are still review gates.

## All-lab control review

The registry declares the reading guide and presentation-only controls for
each lab. For example, the flyby camera, comparison outline and colour are
under View; the native orbital comparison visibility is also under View
and keeps its conditional availability. Changes to physical assumptions,
frames, the orbital/propagation model, measured clock-rate contributions,
or game difficulty remain in their native model controls even when a
native `look` flag means the model does not rebuild. The diagram's event
coordinates remain Advanced parameters. No lab declares a duplicate primary
stage-mode selector in this version.

Local tests cover all native definitions and each parameter's endpoint/choice,
presets, conditional model selections, default-based settings text/URL round
trips, theme/canvas policy, narrow and expanded native vector renders,
and unchanged native page/embed template functions. The inherited test-page
fixture also invokes the actual shared relocation adapter on all 22 native
control panels, verifies input object identity and count, invokes relocated
input handlers, and checks conditional comparison visibility. These are
source/model/DOM-fixture tests, not claims of physical browser layout or
actual native-device rendering performance.

## Catalogue browsing

The shared catalogue adapts native cards rather than recreating their
simulations. The compact toolbar displays search, a single View button with
active filter count, and the result count. Theme and appearance radio groups,
topic and saved-only filters, and the remaining display options live in the
same anchored View dialog. Search, subject filter, saved-only view, sort/group, grid/list,
density and description visibility are independently adjustable and stored.
Native topic anchors (including the legacy 15-lab Special Relativity section) are maintained, and the lab navigation returns to the full catalogue. A gravity correction caveat is shown even when grouping is disabled; motion is paused when a card is offscreen,
the document is hidden or the View options dialog covers previews. A card's
description remains available through its keyboard/touch-accessible info
control. The library, calculator, clips and source documentation remain in
the page.
