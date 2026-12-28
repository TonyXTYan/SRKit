# Canonical Markdown → documentation and agent index (public pilot)

One authored source, two deterministic projections: human-readable HTML and a machine-readable `docs/agent-index.json`. The raw Markdown is copied byte-for-byte into `docs/source/<repository-path>`, and each rendered page links to that exact copy and its immutable GitHub source. The agent index links source, heading and asset identities; it is not a new proof engine or a second set of documentation.

This is an isolated, **public-only** SRKit/GRKit pilot. It neither modifies the kit repositories nor their CI, native documentation builders, API generators, proofs, or solver code. No production deployment or workflow is part of this package. The GRKit guide routes are proposed projections (GRKit's pinned dev site does not currently generate a complete guide HTML tree); SRKit retains its existing native guide routes, including worked examples and the generated Python reference. Any route migration or overlay requires the owner's separate review.

## Inputs and setup

- Python 3.12.16, Pandoc 3.1.11.1, lxml 6.1.1 are the exact versions used in the repeatability tests. `requirements.txt` pins the Python package; use the stated Pandoc binary. The build records Python, lxml and Pandoc versions, so a new toolchain cannot masquerade as the tested one.
- Supply existing local, public source clones. The profile pins SRKit main `5b8fd46f7cbd969f249ffbae3d9d833846ec00d2` and GRKit active development `75f95845911541f842e4c1d40bfc173be0191c45`. The commit is read through Git objects, not a potentially dirty checkout. No lazy-fetch, Git replacement objects, or credential prompting is permitted at build time; ensure required tracked Markdown, figures, generator and stubs are present before starting.
- Explicit profiles map canonical source paths to output routes. Only the two known public repo identities are allowed. Unknown/private profiles, mutable revision names, source paths escaping their root, reserved native routes and duplicate routes are rejected. Expanding the public allowlist is a reviewed policy change, not a command-line toggle; private sources are **not supported** by this public pilot.

```sh
python3 -m pip install -r requirements.txt
python3 -B pipeline.py --kit SRKit --repo /path/to/SRKit --out staging/SRKit
python3 -B pipeline.py --kit GRKit --repo /path/to/GRKit --out staging/GRKit
python3 -B validate.py --kit SRKit --repo /path/to/SRKit --out staging/SRKit
python3 -B validate.py --kit GRKit --repo /path/to/GRKit --out staging/GRKit
KITDOCS_SOURCE_ROOT=/path/containing/both/clones python3 -B test_pipeline.py
```

The output must be a fresh or empty directory outside the source clone. A staged build is atomically renamed only after generation succeeds, so a refusal never leaves a purportedly complete build. The validator must also pass before any preview is shared. It rebuilds the entire artifact from the immutable pin in a fresh temporary directory and compares every file and hash (including the manifest) before trusting any manifest-supplied paths. It then separately resolves the rendered DOM links/anchors and typed graph edges, so a hand-edited manifest or unlisted artifact cannot pass simply by changing its claimed hashes. This is exact reproduction with the same compiler and tools, not an independent Markdown implementation or proof of scientific claims.

## Exact routes and native APIs

Default outputs are relative to `/SRKit/` and `/GRKit/`; all document navigation and copied assets use relative links. Native SRKit `/SRKit/docs/index.html`, `conventions.html`, `labs.html`, `performance.html`, the seven existing `examples/*.html` and `python.html` are preserved. The Python API is generated using SRKit's original `tools/pyi_to_md.py` in a temporary copy of exact pinned type stubs. Generator and every stub's Git blob plus SHA-256 are recorded. Native Rust and JavaScript API outputs are *not* replaced or simulated. In the manifest these three linked paths are delegated to the existing site/API builders:

- `/SRKit/index.html` (native lab site)
- `/SRKit/docs/rust/srkit_core/index.html` (rustdoc)
- `/SRKit/docs/js/index.html` (TypeDoc)

The package never writes these paths, any native `lab/` or `embed/`, or GRKit workflows. Existing production/native artifacts must supply delegated targets in a true overlay. This standalone pipeline does not assert fresh rustdoc/TypeDoc builds.

For an owner-private **standalone** documentation preview where those native artifacts are absent, request explicit delegated live links instead of inventing HTML stubs. The native public live API may be a different version; the tooltip and manifest record that distinction. The source remains pinned:

```sh
python3 -B pipeline.py --kit SRKit --repo /path/to/SRKit \
  --out preview/SRKit --mount-prefix /docs-pipeline/SRKit/ --preview-native-links
python3 -B pipeline.py --kit GRKit --repo /path/to/GRKit \
  --out preview/GRKit --mount-prefix /docs-pipeline/GRKit/ --preview-native-links
# Mount the preview directory under /docs-pipeline/.
```

For an existing private Site that already serves `/SRKit/` and `/GRKit/`, omit `--mount-prefix`. Use `--preview-native-links` when the native Rust/JS trees are absent. Default production-style overlay preserves native relative paths instead. The validator distinguishes explicitly delegated native paths from missing local targets.

## Source and agent contract

- Each page identity is `owner/repo@full-commit:canonical-path`. A section adds `#actual-rendered-anchor`; percent encoding preserves delimiter safety. Same headings across different files, kits and revisions **never** imply an identity. Raw source bytes, Git blob and SHA-256 are recorded; generated Markdown has its generator/input identity instead of pretending it is a committed blob. Rendered HTML and the editable stylesheet also have content hashes.
- `agent-index.json` has exact human and raw routes, title, source revision and digest, all rendered IDs, explicit legacy IDs, heading levels, typed links and scoped native-builder dependencies. A local document/anchor edge references a complete target identity that the validator resolves. External theorem/source references retain their exact pinned paths without inferring declaration matches, theorem equality, proof coverage, semantic graph relationships or software verification. External links are listed but not fetched in this offline pipeline. Same-repository explicit GitHub blob/main or tree/main links are rewritten to the full pinned commit when the target path/type is present; an absent pinned target remains a deliberately live link with a visible tooltip and indexed unverified status. Source, figure and delegated-link query strings and fragments are retained. Every footer exposes the exact source and Agent index.
- GFM is rendered to native MathML where TeX is authored. Pandoc GFM parses math fences and inline dollar/backtick math syntax natively, so nested list/blockquote math stays in its container and literal inline, indented or fenced code is not rewritten. Raw Markdown stays exact. The actual SRKit/GRKit guides predominantly use Unicode formulas and code blocks, not TeX math fences; the MathML negative/positive fixture verifies the rendering path. All original explicit anchors are required to remain. The SRKit guide has 26 linked-anchor occurrences (25 unique), 25 real explicit anchors, and one further textual `id="lab"` in a fenced example. The code example is preserved as literal code, not mistakenly activated as a DOM anchor.
- Figures from pinned tracked source are copied with their bytes intact; textual code stays literal; wide tables, equations and code scroll locally. External runtime image fetches and executable authored raw markup are refused or stripped. In-page links and selected-document links with missing fragments fail instead of silently falling back to an unverified name-based match. Relative source links to files outside the projected documents become exact pinned GitHub source links after checking the tree. No private graph or repository payloads are collected.
- `pipeline.css` is separately editable and reproduces SRKit's original 820 px single-column reading layout, palette, system sans and monospace, automatic dark/light, focus and responsive overflow. It is a replaceable style layer; the canonical source and structural index are not rewritten to fit presentation.
- Authored API/model/units/claim changes go in canonical Markdown and corresponding native tests or proof coverage through the owning project; HTML and agent index are generated, not edited by hand. Maintain one concise agent routing line (see `AGENTS.line.md`); keep details here.

## Tested and not tested

The local suite runs two clean builds of each kit and checks byte-identical output, exact source bytes, all generated local routes, all target fragments and section identities, asset hashes, original SRKit lab anchors and the generated Python input manifest. A loopback-only HTTP server requests both native-prefixed documentation entry points, lab guide and agent manifest. Separate tests reject private/unknown kits, mutable pins, and unsafe path/route conditions, broken links and active references, and verify the private subprefix's delegated native link mode.

Native Rust/JS API generator builds, physical-browser presentation, external source availability, formal proof compilation and numeric solver verification are outside this docs pipeline. It provides no scientific certification.

### Authored resource policy and regression fixtures

The compiler permits a finite set of passive HTML and MathML tags/attributes. Known active containers are stripped; unsupported elements and alternate URL attributes (e.g. srcset and media poster) fail closed. Linked SVG chart bytes are verified as passive XML with an explicit SVG element/attribute allowlist, no external resource references/entities or processing instructions, and only simple local chart CSS; unsafe/unsupported charts are rejected rather than silently rewritten. Raw Markdown and accepted SVG assets remain byte-for-byte canonical. This intentionally conservative pilot is not a general HTML/SVG sanitizer for arbitrary web content. Native trusted generator execution is part of the pinned source contract; the validator reruns it. It is not an execution sandbox for arbitrary unreviewed generator code.

Regression fixtures additionally exercise literal HTML IDs inside code spans, indented and quote-fenced blocks, collisions between a raw explicit heading ID and generated heading, nested math, unsupported remote resource attributes/SVG files, query retention, immutable same-repository link rewriting, Agent index footer navigation, manifest identity/blob/heading-route/file-inventory/edge tampering, and unexpected output files. All fixture Git repositories are disposable and do not alter source checkouts.

### Documentation navigation shell

Every generated article includes the full grouped documentation index (with current page marked), a search field over generated page titles, heading anchors and rendered text, and a compact on-page contents list at wide widths. On phones the index and contents are native collapsible disclosures; the article does not scroll inside the sidebar. The footer includes kit home, GitHub repository, issues, pinned revision/source, raw Markdown, and Agent index; SRKit also retains direct Python, Rust, and JavaScript API access in the index. All destinations are generated relative to the same kit prefix except intentionally delegated native routes in private preview mode.

`pipeline.js` is a single compiler-owned, local deferred navigation script, not executable Markdown. The generated `search-index.json` is derived from sanitized rendered articles. The validator checks exact artifact bytes, each search section anchor, current-page navigation, the footer origin, and the one allowed script; authored active content is still refused. Search uses text-only DOM insertion with same-origin kit-local links, an explicit status, Escape clearing, and keyboard entry into results. No external search service or telemetry.

### Shared reading appearance

The generated View dialog uses the same reading preference key and validated URL values as the documentation review: Modern, Academic or the retained Classic reading palette; Follow system, Light, Dark or High contrast; font size (90%, 100%, 120%, 140%, 160%), and Motion (Follow system, Reduce motion, Full motion). The compiler-owned script applies preferences before the stylesheet and initial paint, tracks system appearance changes, preserves choices through generated document/section links (including search), and uses local browser storage only. Reset restores Modern/System/100%/system motion. The View dialog is keyboard dismissible and returns focus to its opener. Header and footer link to the named kit showcase; native external links remain delegated in the private preview.

### Anchored View and theme differentiation (V37)

View is a non-modal, button-anchored top-layer popover, with a fixed-position fallback for older browsers. It clamps width and position to the viewport, flips above the trigger when needed, scrolls locally, repositions on resize/scroll and closes immediately via Done, Escape, repeat activation or outside focus/click. Opening and closing do not alter the article or search. Academic deliberately uses plain HTML-like underlined links, flat square controls, compact serif reading and simple separators; Modern uses restrained scientific-reference rails, an active-page accent, clean hierarchy and modest rounded controls. Both retain all navigation and appearance settings.

### Mathematical source contract

Write mathematical prose as LaTeX inline `$...$` and displayed `$$...$$` (or a fenced ```math block); keep actual code, command names and API identifiers in code spans/fences. Do not convert a runnable example into math. The compiler parses Pandoc's GFM math AST and emits native MathML with a TeX annotation, requiring every parsed expression to produce MathML and refusing rendering warnings. The visible search/index text does not duplicate the TeX annotation. Displayed equations have a local horizontal scroll area for narrow screens. The unmodified Latin Modern Math font and accompanying distribution license/readme/manifest are bundled locally, so neither a remote font service nor client-side MathJax is required. The generated manifest records the rendered MathML count per page and the five font-asset hashes; validation checks exact bytes and counts. This typesets the source equations, not a derivation or proof of them.

### Chapter structure and one documentation index

The shared shell has a single responsive left index (Overview, Concepts & conventions, Worked examples, Labs, API reference, Verification & evidence, Developer; empty groups are omitted). The current page's section links appear beneath its entry. The labs branch is expandable; actual native lab launch links are delegated to the pinned kit's generated native routes, or explicitly live in standalone preview mode.

Both canonical lab guides are partitioned at their existing top-level lab headings, preserving each original section's text, math, code and stable IDs. The legacy `docs/labs.html` becomes an introduction and linked chapter index: all previous heading/explicit fragments remain as alias targets with a chapter link, including no-JavaScript browsing. Native source Markdown is retained byte-for-byte once. Chapter records reuse the same canonical source hash but have exact anchor-qualified keys and source paths; `source_anchor`, `source_level` and `anchor_aliases` make projection explicit. Typed local links resolve to their actual chapter. Search returns individual chapter content, not a duplicate copy of the entire guide. Tests assert complete equation/code conservation, unique chapter keys, alias reachability, native lab links and HTTP routes.

### Reading accessibility preferences (V41)

The existing local storage key `physics-doc-reading-v1` adds validated string preferences `size` (90, 100, 120, 140, 160) and `motion` (system, reduce, full). The corresponding URL query values override storage; valid legacy `large=true/1` maps to size 120 and `large=false/0` to 100 only when no valid explicit size is supplied. Generated documentation links preserve the new preferences and drop the obsolete large query. Layout, appearance, unrelated parameters and anchors survive. The live root attributes are `data-font-size` and `data-motion` (resolved reduce/full), updated immediately on explicit changes or system motion changes. No animation is required by the static documentation. A future trusted TeXCast or Kit embed adapter can read these initial attributes and subscribe to the compiler-owned `physics-doc-reading-change` event, whose detail includes both the validated preferences and resolved theme/motion. The adapter must translate them into the actual documented capabilities of the specific embed; current native lab links and routes receive no speculative parameters.
