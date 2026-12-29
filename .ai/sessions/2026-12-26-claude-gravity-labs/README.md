# Six labs with gravity added on

26 December 2026. [Pull request 11](https://github.com/TonyXTYan/SRKit/pull/11) into `claude/dev`; [14](https://github.com/TonyXTYan/SRKit/pull/14) to `main`, which publishes the page.

- **Built:** a star as a lens, starlight past a star, the late radar echo, a clock in orbit, an orbit that never closes, and gravity that would pull to where a star was. Light is a body of mass 0 sent at c through `gravity.Nbody` with `order: 1`; no library code changed.
- **Checked:** against GRKit's rays, angles and times, `srkit-gr`'s exact rates, and oracle rows SR-166 and SR-167. The table of where each gives out is in the pull request and in [`docs/labs.md`](../../../docs/labs.md).
- **Found in review and mended:** general relativity's ray was drawn through a heavy star, because both models used the correction's grazing distance and general relativity's is wider; and "clocks agree at 1.5 radii" is general relativity's statement, not the correction's.
- **Lesson.** When two models share a picture, each needs its own limits.
