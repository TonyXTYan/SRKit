// The part of a panel that saves: a picture, a film, its frames or its numbers, all made in this page by film.js.

import { SPEEDS, form, part } from "./advanced.js";
import { NAME } from "./brand.js";
import { controls, make, put } from "./controls.js";
import { choice, range } from "./define.js";
import { within } from "./pictures.js";
import { DEFAULT, themes } from "./style.js";
import { letters } from "./tex.js";

const SIZES = [["here", "As it shows"], ["1280x720", "1280 × 720"], ["1920x1080", "1920 × 1080"], ["3840x2160", "3840 × 2160"], ["1080x1080", "Square"], ["1080x1920", "Upright"]];
const WORDS = { film: "Make the film", frames: "Save the frames", picture: "Save the picture", numbers: "Save the numbers" };
const moving = (p) => p.what !== "picture";
const drawn = (p) => p.what !== "numbers";
const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const megabytes = (blob) => (blob.size < 1e6 ? `${Math.max(1, Math.round(blob.size / 1e3))} KB` : `${(blob.size / 1e6).toFixed(1)} MB`);

export function saving(view, parent, title = "Save a picture or a film") {
  const { demo } = view;
  const it = part(parent, "saving", title, (box) => {
    const here = () => (Object.hasOwn(themes, view.theme.name) ? view.theme.name : DEFAULT);
    const given = { what: "film", size: "1920x1080", theme: here(), fps: 30, speed: 1, from: 0, seconds: null };
    /** From `from` to the end of the run, or ten seconds of one that has none. */
    const whole = () => {
      const left = (view.end - given.from) / (view.pace * given.speed);
      return left > 0 && left < Infinity ? Math.min(Math.max(+left.toFixed(1), 0.5), 60) : 10;
    };
    const settings = {
      what: choice("What to save", [["film", "Film"], ["frames", "Frames"], ["picture", "Picture"], ["numbers", "Numbers"]], "film"),
      size: choice("Size", SIZES, "1920x1080", { when: drawn }),
      theme: choice("Background", Object.values(themes).map((it) => [it.name, it.called]), DEFAULT, { when: drawn }),
      from: range("Starts at", [0, 1, 1e-3], 0, { exact: true, unit: demo.clock.unit, when: moving }),
      seconds: range("Lasts", [0.5, 60, 0.5], 10, { exact: true, unit: "s", when: moving }),
      speed: choice("Speed", SPEEDS, 1, { when: moving }),
      fps: choice("Frames a second", [[24, "24"], [30, "30"], [60, "60"]], 30, { when: moving }),
    };
    const left = make("div", "", box);
    const values = () => ({ ...given, seconds: given.seconds ?? (given.what === "frames" ? Math.min(whole(), 10) : whole()) }); // each frame is a file
    const change = (more) => {
      Object.assign(given, more);
      if (more.what && !cancel && !tape && !starting) (put(said, ""), (link.hidden = true));
      show();
    };
    controls(form(settings, values, change, (type, f) => view.on(type, f)), left);

    const right = make("div", "", box);
    const about = make("p", "", right);
    const row = make("div", "buttons inline", right);
    const add = (text, press) => {
      const b = make("button", "", row, text);
      b.type = "button";
      b.addEventListener("click", press);
      return b;
    };
    const go = add(WORDS.film, () => work((signal) => save(signal)));
    const vector = add("Save it as SVG", () => {
      const { width, height } = size();
      const k = 540 / Math.min(width, height); // the same points that a film is laid out in
      done({ blob: new Blob([view.still({ theme: given.theme, width: width * k, height: height * k })], { type: "image/svg+xml" }), name: `${NAME}-${demo.name}.svg` });
    });
    const live = add("Record what I do", () => (tape ? finish() : record()));
    const stop = add("Cancel", () => cancel?.abort());
    const bar = Object.assign(make("progress", "", right), { max: 1 });
    const said = make("p", "", right);
    said.setAttribute("role", "status");
    const link = make("a", "", right);
    link.hidden = true;
    view.on("gone", () => link.href && URL.revokeObjectURL(link.href)); // which lets go of the file
    let [cancel, tape, starting] = [null, null, false];
    let doing = null; // what is being made, whatever is picked meanwhile

    const size = () => {
      const { canvas, usual } = view.main;
      if (given.size === "here") return { ...within(...usual), points: canvas.clientWidth };
      const [width, height] = given.size.split("x").map(Number);
      return { width, height };
    };
    const save = async (signal) => {
      const look = { theme: given.theme, ...size() };
      if (given.what === "picture") {
        const { width, height } = look;
        return { blob: await view.picture(look), name: `${NAME}-${demo.name}-${width}x${height}.png` };
      }
      const { from, speed, fps, seconds } = values();
      return view.film({ ...look, as: given.what, from, speed, fps, seconds, signal, progress: (v) => (bar.value = v) });
    };
    const done = ({ blob, name, codec = "" }) => {
      if (link.href) URL.revokeObjectURL(link.href);
      link.href = URL.createObjectURL(blob);
      link.download = name;
      put(link, `${name}, ${megabytes(blob)}`);
      link.hidden = false;
      link.click();
      put(said, codec.startsWith("vp09") || name.endsWith("webm")
        ? "Saved. This browser makes no H.264, so this film plays in browsers and in VLC, but perhaps not in QuickTime or PowerPoint."
        : "Saved. If nothing arrived, use this link:");
    };
    /** One thing at a time, and the way out of it. */
    const work = async (what) => {
      cancel = new AbortController();
      doing = given.what;
      link.hidden = true;
      bar.value = 0;
      put(said, given.what === "picture" ? "" : "Working it out, frame by frame. The page may move slowly meanwhile.");
      show();
      try {
        done(await what(cancel.signal));
      } catch (e) {
        letters(said, cancel.signal.aborted ? "Cancelled." : `It did not work: ${e.message}`);
      }
      cancel = doing = null;
      show();
    };
    const record = async () => {
      if (starting) return;
      starting = true; // it asks the browser what it can do first, and another press meanwhile would start another
      link.hidden = true;
      show();
      try {
        const now = (tape = await view.record());
        const clock = setInterval(() => put(said, `Recording, ${minutes(now.seconds)}. Play with the picture, and stop when you have it.`), 250);
        now.stopped.then(() => (clearInterval(clock), tape === now && !view.gone && finish()));
        // One that stays at a time goes on doing so: then the film is of what the settings change.
        if (!demo.pictures.stage.hand && !view.playing && view.probing === null) view.play();
      } catch (e) {
        letters(said, `It did not work: ${e.message}`);
      }
      starting = false;
      show();
    };
    const finish = async () => {
      const it = tape;
      tape = null;
      show();
      try {
        done(await it.stop());
      } catch (e) {
        letters(said, `It did not work: ${e.message}`);
      }
    };

    const show = () => {
      settings.from.max = Number.isFinite(view.end) ? view.end : Math.max(+(60 * view.pace).toPrecision(2), 1);
      const { what, seconds, fps } = values();
      const count = Math.round(seconds * fps);
      const { width, height } = size();
      const at = doing ?? (tape || starting ? "film" : what);
      const free = !cancel && !tape && !starting;
      live.disabled = starting;
      put(go, WORDS[at]);
      go.disabled = vector.disabled = !free;
      go.hidden = Boolean(cancel);
      vector.hidden = at !== "picture" || Boolean(cancel);
      live.hidden = at !== "film" || Boolean(cancel);
      put(live, tape ? "Stop and save" : "Record what I do");
      stop.hidden = bar.hidden = !cancel || at === "picture";
      put(about, {
        film: `An MP4 film of ${count} frames, worked out one by one from these settings, so none is dropped.`,
        frames: `A ZIP file with ${count} PNG pictures of ${width} × ${height}, a table of the numbers in each, and the settings.`,
        picture: "What shows now, as PNG at this size, or as SVG, which stays sharp at any size where the picture is made of lines.",
        numbers: `A CSV table of the readings at ${count} times, with nothing drawn.`,
      }[at] + (view.worked && moving(given) ? " It leaves out what you did by hand: for that, record it live." : ""));
    };
    view.on("theme", () => change({ theme: here() }));
    return show;
  });
  view.on("frame", it.follow);
  return it;
}
