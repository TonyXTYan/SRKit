---
date: 2026-12-28
status: settled
---
Use the same independent media branch and commit pin as GRKit.

The source tree holds the page and `assets-only.lock`. Append rendered files to `assets-only` so a new render leaves existing releases reproducible and avoids adding large files to source history. See [the site guide](../../../site/README.md).
