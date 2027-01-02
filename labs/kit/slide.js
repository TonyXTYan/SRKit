// A lab as a TeXCast component: TeXCast moves its settings between steps, draws it live in the player, and asks for the same picture as SVG for the PDF.
// With look=deck it is part of the slide: LaTeX sets its words, it has the deck's colours, also in dark mode, and what can be dragged on its page can be dragged here.
// What that takes is in deck.js. This is all that a kit's texcast.js needs.

import { BACK, Places, inverted, style, tellDeck } from "./deck.js";
import { settle } from "./define.js";
import { split, yes } from "./given.js";
import { mount } from "./mount.js";
import { still } from "./still.js";
import { calm } from "./style.js";

const POINTS = 4.4; // points to the slide's millimetre: with 13-point words in a picture, about 8.5 pt on the slide

/** What a slide gives, sorted into the demo's settings and the rest. It has every setting, so that one which a later step brought is as it was again on the way back. */
function sort(demo, values) {
  const { params: given, own, number, angles } = split(demo, values);
  const params = settle(demo, demo.older?.(given, { time: 0 }) ?? given);
  if (!(demo.sound?.setting in given)) delete params[demo.sound?.setting]; // that is for `sound`
  if (own.look !== undefined && !["deck", "own"].includes(own.look)) throw new RangeError(`lab ${demo.name}: look can be deck or own, not "${own.look}"`);
  return {
    params, own, time: number("time") ?? null, seed: number("seed") ?? 1, theme: own.theme ?? "light", picture: own.picture ?? "stage",
    points: number("points") ?? POINTS, angles, deck: own.look === "deck",
  };
}
/** What takes the words of a picture to the slide, if the slide asks for that. */
const placesOf = (demo, { deck, points }) => (deck ? new Places(Object.keys(demo.slide?.words ?? {}), points) : null);

/** A still, and where its words are. */
function drawn(demo, values, box) {
  const it = sort(demo, values);
  const { params, time, seed, picture, points, angles } = it;
  const slide = placesOf(demo, it);
  const size = { width: box.width * points, height: box.height * points };
  slide?.begin({ w: size.width, h: size.height });
  const svg = still(demo, { params, seed, theme: it.deck ? style(it.own) : it.theme, picture, ...angles, time: time ?? undefined, ...size, slide })
    .replace(/ width="[^"]*" height="[^"]*"/, ` width="${box.width}mm" height="${box.height}mm"`);
  return { svg, slide };
}
/** Where the words of a still are and how they stand there, by name: for the slide that comes with a lab. */
export const placed = (demo) => (values, box) => drawn(demo, values, box).slide.now;

export const component = (demo) => ({
  svg: (values, box) => drawn(demo, values, box).svg,
  anchors: (values, box) => drawn(demo, values, box).slide?.within(box) ?? {},
  mount(element, values, box) {
    let was = sort(demo, values);
    let slide;
    const filter = element.style.filter ?? ""; // the slide's own, which stays under the turning back and is all that is left after it
    const dress = (it) => {
      const dark = it.deck && inverted(element);
      element.style.filter = dark ? `${filter} ${BACK}`.trim() : filter;
      return it.deck ? style(it.own, dark) : it.theme;
    };
    // On one level everywhere, since a deck may be filmed frame by frame, and then slow frames say nothing.
    const start = (it) => {
      slide = placesOf(demo, it);
      const view = mount(element, demo, {
        params: it.params, time: it.time, seed: it.seed, theme: dress(it), picture: it.picture, units: box.width * it.points, slide,
        play: it.own.play === undefined ? undefined : yes(it.own.play), hands: it.deck && "things", notices: false, quality: "medium", sound: it.own.sound !== undefined && yes(it.own.sound), ...it.angles,
      });
      if (it.deck) listen(view);
      return view;
    };
    // What a hand does on the picture goes to the deck, as one of the deck's own controls would say it, and comes back with the next update. Whatever a hand does
    // it ends by setting something or going to a time, and so does a deck's own script. So that is where it is heard, and not in the events, of which there are many kinds.
    // It is `held` until the view has settled. Another view or a step of the deck ends it, and then nothing more is said for it.
    let held = null, deck = false; // deck: what is set now is set for the deck
    const forDeck = (f) => {
      deck = true;
      try {
        f();
      } finally {
        deck = false;
      }
    };
    const listen = (view) => {
      for (const way of ["set", "seek"]) {
        const go = view[way];
        view[way] = (...it) => {
          if (deck) return go.apply(view, it);
          held ??= {};
          held[way] = true;
          if ((it[1]?.time ?? null) !== null) held.seek = true; // a set that says where to be with it
          const turn = (held.turn = {}), out = go.apply(view, it);
          view.settled().then(() => held?.turn === turn && (tell(true), (held = null)));
          return out;
        };
      }
      view.on("frame", () => tell());
    };
    const tell = (settled = false) => {
      if (!held) return;
      const names = Object.keys(was.params);
      const changed = Object.fromEntries(names.filter((name) => view.params[name] !== was.params[name]).map((name) => [name, view.params[name]]));
      // Only a time that it went to. A run that begins again because of a setting is on its way through other times too.
      if (held.seek && (settled || !held.set) && !view.playing && view.t !== was.time) changed.time = view.t;
      if (!Object.keys(changed).length) return;
      const { time = was.time, ...params } = changed;
      was = { ...was, time, params: { ...was.params, ...params } };
      tellDeck(element, changed);
    };
    let view = start(was);
    const turnOver = () => was.deck && (view.theme = dress(was));
    globalThis.addEventListener?.("texcast:dark", turnOver);
    return {
      update(values) {
        const now = sort(demo, values);
        const same = (k) => JSON.stringify(now[k]) === JSON.stringify(was[k]);
        if (now.time !== was.time || !same("params")) held = null; // the deck has moved on, so what a hand has set is over
        // Another seed or picture is another view, and so is an angle that is no longer given.
        if (["seed", "picture", "points", "deck"].some((k) => now[k] !== was[k]) || Object.keys(was.angles).some((k) => !(k in now.angles))) {
          held = null;
          view.destroy();
          view = start(now);
        } else {
          if (now.own.sound !== was.own.sound) forDeck(() => (view.sound = now.own.sound !== undefined && yes(now.own.sound)));
          if (now.theme !== was.theme || now.own.paper !== was.own.paper || now.own.ink !== was.own.ink) view.theme = dress(now);
          if (!same("angles")) view.look(now.angles);
          const moved = now.time !== was.time;
          if (moved && now.time !== null) view.pause();
          if (moved || !same("params")) forDeck(() => view.set(now.params, { time: moved ? now.time : null }));
          if (now.time === null && (moved || now.own.play !== was.own.play)) (now.own.play === undefined ? !calm() : yes(now.own.play)) ? view.play() : view.pause();
        }
        was = now;
      },
      destroy() {
        globalThis.removeEventListener?.("texcast:dark", turnOver);
        held = null;
        view.destroy();
        element.style.filter = filter;
      },
      anchors: () => slide?.within(box) ?? {},
      // The player sends a drag on the figure here, as shares of its size, and does not step the deck.
      ...((demo.pictures[was.picture]?.home || (was.deck && demo.pictures[was.picture]?.hand)) && {
        drag: ({ phase, dx, dy }) => phase === "move" && !view.main.busy && view.turn(-dx * element.clientWidth * 0.006, dy * element.clientHeight * 0.005),
      }),
      get view() { return view; }, // for tests, and for a deck's own scripts
    };
  },
});

