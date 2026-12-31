# The front page and its films

[`index.html`](index.html) is the front page without its labs: the build puts the grid, the film and the row of kits where it has a mark for them. `labs/tools/pages.mjs` does that.

The film at the top follows a ship to SGR 1806−20 with light clocks aboard, and **Play with it** opens the same scene, live, at the moment that the film has reached. Every scene draws one map of the Milky Way: measured stars where Earth can see them, and a model of the Galaxy for the rest. [`labs/tools/film.js`](../labs/tools/film.js) runs that scene live, small, in the film's place. The recording takes over in a browser that is too slow for it, and serves whoever asked for less motion or has scripts off. It ends with the ship parked beside the neutron star, while the star turns once. The live scene goes on into an elliptical orbit. The scene and its checks are in the
[TeXCast source](https://github.com/TonyXTYan/demo_TeXCast_SRKit/tree/65554ffa34e03d5b2d61aeb8f06afa93239b8857/intro), with [how the map is built, its data and their licences](https://github.com/TonyXTYan/demo_TeXCast_SRKit/blob/65554ffa34e03d5b2d61aeb8f06afa93239b8857/intro/GALAXY.md).
The card of the [Relativistic Navigator](https://github.com/TonyXTYan/demo_SRKit_Navigator), which has a site of its own, shows its map halfway through the ride to the far side of the Galaxy at 1 g.
The three clips further down come from [`tools/clips`](../tools/clips/README.md).

## Where the films are

They are in `media/` on the branch [`assets-only`](https://github.com/TonyXTYan/SRKit/tree/assets-only), which has a root of its own. Only ever add commits to it. Never merge it or rewrite it, because older builds still need theirs.
[`assets-only.lock`](../assets-only.lock) holds one whole commit id, and the build reads the files of that commit, whatever else is there. It fetches the commit from origin where the clone hasn't it. `FILMS` in `labs/tools/pages.mjs` lists what the page takes. Large downloads and screenshots stay on that branch.

`thumbs/` there has the pictures of the labs for the [page of all kits](https://tonyxtyan.github.io/PhysicsKits/), which takes them at the commit in the lock on `main`. This site doesn't use them.

## To change one

Work in a separate worktree, and check the picture and its licences first.

```sh
git fetch origin assets-only:refs/remotes/origin/assets-only
git worktree add -b assets-only --track ../srkit-assets origin/assets-only  # the first time
git -C ../srkit-assets pull --ff-only
# copy the finished files into ../srkit-assets/media/ and update the credits, or a lab's picture into ../srkit-assets/thumbs/
(cd ../srkit-assets && sha256sum downloads/* media/* > SHA256SUMS)
git -C ../srkit-assets add media thumbs SHA256SUMS
git -C ../srkit-assets commit -m "Update the films of the front page"
git -C ../srkit-assets push origin assets-only
git -C ../srkit-assets rev-parse HEAD > assets-only.lock
tools/build_site.sh
```

The page changes once the new lock is on `main`.
