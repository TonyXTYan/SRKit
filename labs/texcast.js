// The labs as TeXCast components, by the name of the kit and the lab. In a slide, as QMKit has it:
//
//   \Component[in=figure,align=center,script=qmkit-demos.js,width=100,height=56,
//     params={energy=4.5,height=6,time=0.2},at={2}{time=0.6,duration=5}]{qmkit-tunnelling}
//
// The params are the demo's own settings and a few that every demo has (OWN in kit/given.js). TeXCast moves them between steps, draws the demo
// live in the player, and asks for the same picture as SVG for the PDF, which needs no browser.

import { demos } from "./all.js";
import { NAME } from "./kit/brand.js";
import { settle } from "./kit/define.js";
import { split, yes } from "./kit/given.js";
import { mount } from "./kit/mount.js";
import { still } from "./kit/still.js";
import { calm } from "./kit/style.js";

const POINTS = 4.4; // points to the slide's millimetre: with 13-point words in a picture, about 8.5 pt on the slide

/** What a slide gives, sorted into the demo's settings and the rest. It has every setting, so that one which a later step brought is as it was again on the way back. */
function sort(demo, values) {
  const { params: given, own, number, angles } = split(demo, values);
  const params = settle(demo, demo.older?.(given, { time: 0 }) ?? given);
  if (!(demo.sound?.setting in given)) delete params[demo.sound?.setting]; // that is for `sound`
  return {
    params, own, time: number("time") ?? null, seed: number("seed") ?? 1, theme: own.theme ?? "light", picture: own.picture ?? "stage",
    points: number("points") ?? POINTS, angles,
  };
}

export const component = (demo) => ({
  svg(values, box) {
    const { params, time, seed, theme, picture, points, angles } = sort(demo, values);
    return still(demo, { params, seed, theme, picture, ...angles, time: time ?? undefined, width: box.width * points, height: box.height * points })
      .replace(/ width="[^"]*" height="[^"]*"/, ` width="${box.width}mm" height="${box.height}mm"`);
  },
  mount(element, values, box) {
    let was = sort(demo, values);
    // On one level everywhere, since a deck may be filmed frame by frame, and then slow frames say nothing.
    const start = (it) => mount(element, demo, {
      params: it.params, time: it.time, seed: it.seed, theme: it.theme, picture: it.picture, units: box.width * it.points,
      play: it.own.play === undefined ? undefined : yes(it.own.play), hands: false, notices: false, quality: "medium", sound: it.own.sound !== undefined && yes(it.own.sound), ...it.angles,
    });
    let view = start(was);
    return {
      update(values) {
        const now = sort(demo, values);
        // Another seed or picture is another view, and so is an angle that is no longer given.
        if (["seed", "picture", "points"].some((k) => now[k] !== was[k]) || Object.keys(was.angles).some((k) => !(k in now.angles))) {
          view.destroy();
          view = start(now);
        } else {
          if (now.own.sound !== was.own.sound) view.sound = now.own.sound !== undefined && yes(now.own.sound);
          if (now.theme !== was.theme) view.theme = now.theme;
          if (JSON.stringify(now.angles) !== JSON.stringify(was.angles)) view.look(now.angles);
          const moved = now.time !== was.time;
          if (moved && now.time !== null) view.pause();
          if (moved || JSON.stringify(now.params) !== JSON.stringify(was.params)) view.set(now.params, { time: moved ? now.time : null });
          if (now.time === null && (moved || now.own.play !== was.own.play)) (now.own.play === undefined ? !calm() : yes(now.own.play)) ? view.play() : view.pause();
        }
        was = now;
      },
      destroy: () => view.destroy(),
      // The player sends a drag on the figure here, as shares of its size, and does not step the deck.
      ...(demo.pictures[was.picture]?.home && {
        drag: ({ phase, dx, dy }) => phase === "move" && view.turn(-dx * element.clientWidth * 0.006, dy * element.clientHeight * 0.005),
      }),
      get view() { return view; }, // for tests, and for a deck's own scripts
    };
  },
});

/** Registers every demo with a TeXCast, the one on the page unless another is given. */
export function register(texcast = globalThis.TeXCast) {
  for (const demo of demos) texcast.component(`${NAME}-${demo.name}`, component(demo));
}

