---
date: 2026-12-15
status: settled
---
The Relativistic Navigator has a repository of its own, and SRKit holds no application.

- **Why.** The engine depends on nothing that uses it. An application pins a commit of SRKit and moves the pin when it is ready.
- **Where.** [`demo_SRKit_Navigator`](https://github.com/TonyXTYan/demo_SRKit_Navigator), with its history. The project page took over the address that it had.
- **What this breaks.** `navigator/`, its star table included, is not here after commit 3c2af2b. A project that reads those files through its SRKit submodule has to take them from the Navigator before it moves its pin past that commit.
- **A fix here reaches an application only when it moves its pin** and, if it carries a built `srkit.js`, builds that again. The version still says 0.3.0; `SRKit.info.sha256` tells two builds apart.
