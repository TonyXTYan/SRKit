# SRKit homepage and films

The [page template](index.html) supplies the front page. The labs build inserts the grid, counts and colours. The [introductory film](https://github.com/TonyXTYan/SRKit/blob/a6d0fc9b3ba741c81870e118298051ca60d71c20/media/intro.mp4) follows the Blue ship to SGR 1806−20. **Explore** opens the live light clocks at the displayed frame. The film stays silent and starts on request. There are stills, a transcript and a full-size link.

[Editable TeXCast scene, build instructions and numerical checks](https://github.com/TonyXTYan/demo_TeXCast_SRKit/tree/f491c276cfb9051e903fa409fbaace440cb7e765/intro) · [Stellar data and licences](https://github.com/TonyXTYan/demo_TeXCast_SRKit/blob/f491c276cfb9051e903fa409fbaace440cb7e765/intro/GALAXY.md) · [Short clip renderer](../tools/clips/README.md)

## Current live introduction

The homepage uses `media/intro-live.html` and `media/intro-live.jpg` from the exact assets lock. The live scene continues a bound orbit after its 42-second timeline; playback pauses when offscreen, hidden or in reduced motion. The earlier film and PDF remain as historical assets and are not synchronized with the current scene. The current source and licenses are pinned in `media/intro-live-source.md`.

## Where the files live

The [assets-only branch](https://github.com/TonyXTYan/SRKit/tree/assets-only) has a separate root. Only append commits there. Never merge it, force-push or rewrite its history. Earlier builds still need their pins. [assets-only.lock](../assets-only.lock) holds one full commit ID. Updating the media branch alone leaves the site unchanged.

- `media/intro.html` uses the adjacent `intro.mp4`. Pause opens the live TeXCast scene. The movie is 30 fps and has one setup frame. The scene time for frame n is (n − 1) / 30 seconds, clamped to 0–34.
- The public folder also holds the posters, PDF, transcript, licences and three shorter clips. The build preserves the six earlier `clips/` addresses as copies.
- `screenshots/` and [standalone HTML downloads](https://github.com/TonyXTYan/SRKit/tree/a6d0fc9b3ba741c81870e118298051ca60d71c20/downloads) are for the repository only.

## Build and verify

Run these commands at the repository root. The first site build fetches the exact pinned commit from origin if it is absent locally. For an offline media build, set `SRKIT_ASSETS` to an absolute path to another checkout that contains this commit. The build reads the committed blobs directly. A newer checkout, dirty files or a later branch tip cannot change the result.

```sh
python3 -I tools/test_site_assets.py
tools/build_site.sh
python3 -m http.server --directory _site 8000
```

The Pages build checks out the locked revision and serves only its plain files in `media/`. A malformed lock, missing commit, link, duplicate media directory or missing film reference stops the build. Only a deployment from main updates the public site. For a faster local preview with the labs and film, use `tools/build_labs.sh --serve`.

## Change a film or picture

Use a separate worktree for the asset branch. Check the rendering and its licences before copying it in. Keep the corresponding source and tests in the source project.

```sh
git fetch origin assets-only:refs/remotes/origin/assets-only
git worktree add -b assets-only --track ../srkit-assets origin/assets-only  # first time
git -C ../srkit-assets pull --ff-only
# Copy the finished files into ../srkit-assets/media/ and update the credits.
(cd ../srkit-assets && sha256sum downloads/* media/* > SHA256SUMS)
git -C ../srkit-assets add media SHA256SUMS
git -C ../srkit-assets commit -m "Update the homepage media"
git -C ../srkit-assets push origin assets-only
git -C ../srkit-assets rev-parse HEAD > assets-only.lock
tools/build_site.sh
```

Review the built site and commit the lock with any page changes on a source topic branch. The lock is the authority for the build. The links above describe the first flight release.
