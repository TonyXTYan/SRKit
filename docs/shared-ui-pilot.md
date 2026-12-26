# Shared UI pilot (review only)

This branch pilots the shared Physics Kits interface on **Twin paradox** and
**A star that bends light**, generated directly from SRKit's native lab
declarations and engine. The other twenty labs and all existing embed routes
retain their original simulator and layout. The catalogue identifies the two
pilots and retains its live native previews, Doppler strip, calculator,
documentation and clips. There is no production deployment in this review.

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
# /lab/twins/ and /lab/lens/
node --test labs/tests/shared_ui.test.mjs
node --test labs/tests/*.test.mjs
node labs/tools/from_qmkit.mjs --sums
```

- The native build produces standard routes; the shared page generator wraps
  only the registered pilot pages after native cache-version generation.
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
Register a lab in `labs/shared-ui/registry.mjs` only after checking its
declaration, applicable controls, reading roles, export/reset and documentation.
Do not move physics parameters into appearance options merely because a
renderer can update them cheaply.

Follow the full plan before broader adoption: real-device browser checks,
performance budgets, all-lab inventory, schema/graphics and claims contracts,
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
