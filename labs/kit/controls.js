// A demo's settings as a form, and the small things that it shares with the rest of a panel.

import { CONVENTIONS, conventionsOf, first, labelled } from "./conventions.js";
import { chosen } from "./define.js";
import { plain, write } from "./tex.js";

export const make = (tag, name, parent, text) => {
  const e = document.createElement(tag);
  if (name) e.className = name;
  if (text !== undefined && tag === "option") e.textContent = plain(text); // a list that opens can only have letters
  else if (text !== undefined) put(e, text);
  parent?.append(e);
  return e;
};
/** Sets a text where it changed, with its numbers and formulas as tex.js sets them. */
export const put = write;
/** A unit that stands without its number, set as one. */
const alone = (unit) => (/^[\p{L}µ]{1,3}$/u.test(unit) ? `$\\text{${unit}}$` : unit);
/** Whether somebody is typing in a field, which then keeps what they have so far. It may have been moved to another window. */
export const typing = (field) => (field.ownerDocument ?? document).activeElement === field;

/** A number as a field shows it. A long one goes by powers of ten, 1e8 for 100000000, or its box would cut it off. */
const tidy = (v) => {
  const kept = +v.toPrecision(5);
  const [plain, short] = [String(kept), kept.toExponential().replace("e+", "e")];
  return plain.length > 7 && short.length < plain.length ? short : plain;
};
/** A field for a number, with its unit after it. */
function box(parent, p) {
  const wrap = make("span", "exact", parent);
  const field = make("input", "", wrap);
  Object.assign(field, { type: "number", min: p.min, max: p.max, step: "any", inputMode: p.min < 0 ? "text" : "decimal" });
  if (p.unit) field.unit = make("span", "", wrap, alone(p.unit));
  return field;
}
/** How large the small picture of a choice is, in points of a page. */
const SMALL = [56, 34];
function preview(canvas, { preview: draw }, value, theme) {
  const ratio = Math.max(globalThis.devicePixelRatio || 1, 2);
  Object.assign(canvas, { width: SMALL[0] * ratio, height: SMALL[1] * ratio });
  const c = canvas.getContext("2d");
  if (!c || !theme) return;
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  draw(c, ...SMALL, value, theme);
}
/** Puts [[value, words, name of the option], …] in a list that opens. `chapters` is { heading: [value, …] } for those that stand together under a heading, after all others. */
function listed(pick, all, chapters = {}) {
  const put = (parent, [, words, name]) => (make("option", "", parent, words).value = name);
  const own = new Set(Object.values(chapters).flat());
  all.filter(([value]) => !own.has(value)).forEach((it) => put(pick, it));
  for (const [heading, values] of Object.entries(chapters)) {
    const group = make("optgroup", "", pick);
    group.label = plain(heading);
    all.filter(([value]) => values.includes(value)).forEach((it) => put(group, it));
  }
}
/** From how many letters on the words of a choice are a list that opens, and no row of buttons, in a panel that has little room. */
const LONG = 45;
let forms = 0;
/**
 * A form with a control for each setting. It follows the settings when something else changes them. The advanced ones are left out, or
 * with `advanced: true` they are the only ones. Where a demo has `groups`, each is a page of the form with a tab for it, and has all of its settings,
 * advanced or not. The choice that already stands on the picture as `modes` is left out, unless it has a note. Where a demo is `compact`, long choices and the presets are lists that open.
 * In place of a view it takes anything with `demo.params`, `params`, `set` and `on`.
 */
export function controls(view, parent, { advanced = false } = {}) {
  const { demo } = view;
  const form = make("form", "controls", parent);
  const id = `qmkit${++forms}`;
  form.addEventListener("submit", (e) => e.preventDefault());
  const pages = demo.groups && !advanced ? tabs(demo, form, id) : null;
  const close = Boolean(pages) || Boolean(demo.compact);
  const rows = Object.entries(demo.params).filter(([name, p]) => !(name === demo.modes && view.main?.bar && !p.note) && (p.group ? Boolean(pages) : Boolean(p.advanced) === advanced)).map(([name, p]) => {
    const place = p.group ? pages[p.group] : form;
    const label = () => labelled(typeof p.label === "function" ? p.label(view.params) : p.label, p, view.units?.as);
    const gone = () => Boolean((p.when && !p.when(view.params)) || p.off?.(view.params)); // what doesn't count just now has no control
    const note = (parent) => p.note && make("small", "", parent, p.note);
    if (p.kind === "several") {
      const set = make("fieldset", "choice several", place);
      const legend = make("legend", "", set, label());
      const inputs = p.options.map(([value, text]) => {
        const l = make("label", "", set);
        const input = Object.assign(make("input", "", l), { type: "checkbox", name: `${id}-${name}`, value });
        input.dataset.param = name;
        make("span", "", l, text);
        input.addEventListener("input", () => {
          const others = chosen(view.params[name]).filter((v) => v !== value);
          change({ [name]: [...others, ...(input.checked ? [value] : [])].join("+") || "none" });
        });
        return [input, value];
      });
      note(set);
      return () => {
        put(legend, label());
        set.hidden = gone();
        const now = chosen(view.params[name]);
        for (const [input, value] of inputs) input.checked = now.includes(value);
      };
    }
    if (p.kind === "letters") {
      const set = make("fieldset", "choice each", place);
      const top = make("legend", "", set);
      const legend = make("span", "", top, label());
      const auto = Object.assign(make("button", "", top, p.auto), { type: "button" });
      auto.addEventListener("click", () => change({ [name]: "auto" }));
      const list = make("div", "each-of", set);
      note(set);
      let [made, inputs, now] = ["", [], []];
      return () => {
        put(legend, label());
        const places = p.places(view.params, view.shown?.frame) ?? [];
        set.hidden = gone() || !places.some(([, options]) => options.length > 1);
        auto.setAttribute("aria-pressed", String(view.params[name] === "auto"));
        now = places.map(([, , letter]) => letter);
        const shape = JSON.stringify(places.map(([words, options]) => [words, options]));
        if (shape !== made) {
          made = shape;
          list.replaceChildren();
          inputs = places.flatMap(([words, options], i) => {
            if (options.length < 2) return [];
            const row = make("div", "", list);
            row.setAttribute("role", "radiogroup");
            row.setAttribute("aria-label", plain(words));
            make("b", "", row, words);
            return options.map(([value, text]) => {
              const l = make("label", "", row);
              const input = Object.assign(make("input", "", l), { type: "radio", name: `${id}-${name}-${i}`, value });
              input.dataset.param = name;
              make("span", "", l, text);
              // The others stay as they are now, also where the lab picked them.
              input.addEventListener("input", () => change({ [name]: now.map((letter, k) => (k === i ? value : letter)).join("") }));
              return [input, i, value];
            });
          });
        }
        for (const [input, i, value] of inputs) input.checked = now[i] === value;
      };
    }
    if (p.kind === "choice" && close && !p.preview && p.options.length > 3 && p.options.reduce((n, [, text]) => n + text.length, 0) > LONG) {
      const row = make("label", "field pick", place);
      const words = make("span", "", row);
      const pick = make("select", "", row);
      pick.dataset.param = name;
      listed(pick, p.options.map(([value, text], i) => [value, text, String(i)]), p.chapters);
      note(row);
      pick.addEventListener("change", () => change({ [name]: p.options[pick.value][0] }));
      return () => {
        put(words, label());
        row.hidden = gone();
        const now = String(p.options.findIndex(([value]) => value === view.params[name]));
        if (pick.value !== now) pick.value = now;
      };
    }
    if (p.kind === "choice") {
      const set = make("fieldset", p.preview ? "choice looks" : "choice", place);
      const legend = make("legend", "", set, label());
      const previews = [];
      const inputs = p.options.map(([value, text]) => {
        const l = make("label", "", set);
        const input = Object.assign(make("input", "", l), { type: "radio", name: `${id}-${name}`, value: String(value) });
        input.dataset.param = name;
        const words = make("span", "", l, p.preview ? undefined : text);
        if (p.preview) {
          previews.push([make("canvas", "", words), value]);
          previews.at(-1)[0].setAttribute("aria-hidden", "true");
          make("i", "", words, text);
        }
        input.addEventListener("input", () => change({ [name]: value }));
        return [input, value];
      });
      const paint = () => previews.forEach(([canvas, value]) => preview(canvas, p, value, view.theme));
      if (previews.length) {
        paint();
        view.on("theme", paint);
      }
      note(set);
      return () => {
        put(legend, label());
        set.hidden = gone();
        set.disabled = Boolean(p.waits?.(view.params));
        for (const [input, value] of inputs) input.checked = view.params[name] === value;
      };
    }
    const row = make("label", "slide", place);
    const words = make("span", "", row);
    const field = p.exact ? box(row, p) : null;
    const output = field && (!p.of || !p.is) ? null : make("output", "", row); // a number is typed in the unit that shows, but for a slider that stands for something else than it says
    const by = counting(p);
    const line = by ? make("span", "steps", row) : row;
    const less = by && stepper(line, "−");
    const input = make("input", "", line);
    const more = by && stepper(line, "+");
    const scale = p.log ? { min: 0, max: 1000, step: 1 } : p;
    Object.assign(input, { type: "range", min: scale.min, max: scale.max, step: scale.step });
    input.dataset.param = name;
    note(row);
    // On a slider that goes by ratios, three digits are as fine as a hand is. It runs over what the setting can be now.
    const span = () => p.limits?.(view.params) ?? [p.min, p.max];
    const from = (s) => {
      if (!p.log) return s;
      const [min, max] = span();
      return s <= 0 ? min : s >= 1000 ? max : Math.min(Math.max(+(min * (max / min) ** (s / 1000)).toPrecision(3), min), max);
    };
    const to = (v) => {
      const [min, max] = span();
      return p.log ? Math.round((1000 * Math.log(v / min)) / Math.log(max / min)) : v;
    };
    input.addEventListener("input", () => change({ [name]: from(+input.value) }));
    for (const [b, way] of by ? [[less, -1], [more, 1]] : []) {
      b.addEventListener("click", (e) => {
        e.preventDefault(); // or the row, which is a label, would give the press to what it names
        const [min, max] = span();
        change({ [name]: Math.min(Math.max(view.params[name] + way * by, min), max) });
      });
    }
    /** What goes into 1 of the lab's own, where the number to type is in another unit. */
    const typed = () => (field && !output ? view.units?.of(p.of, view.params[name]) : null);
    if (field) {
      field.dataset.exact = name;
      field.addEventListener("change", () => {
        const v = Number(field.value) / (typed()?.by ?? 1);
        if (field.value !== "" && Number.isFinite(v)) change({ [name]: v });
        field.value = tidy(view.params[name] * (typed()?.by ?? 1));
      });
    }
    return () => {
      const v = view.params[name];
      put(words, label());
      // The label around them names the first of the two, which is what shows the value, so the slider has to be told its own name.
      input.setAttribute("aria-label", plain(label()));
      const text = view.units?.text(p, v, view.params) ?? p.text(v, view.params);
      input.setAttribute("aria-valuetext", plain(text));
      const [min, max] = p.limits?.(view.params) ?? [p.min, p.max];
      if (scale === p && (Number(input.max) !== max || Number(input.min) !== min)) Object.assign(input, { min, max });
      const other = Boolean(field && output && view.units?.of(p.of, v));
      if (field && output) [field.parentElement.hidden, output.hidden] = [other, !other];
      if (output && !output.hidden) put(output, text);
      const unit = typed();
      if (field && !typing(field)) field.value = tidy(unit ? +(v * unit.by).toPrecision(6) : v);
      if (field && p.of && !output) {
        field.unit ??= make("span", "", field.parentElement);
        put(field.unit, unit ? alone(unit.unit) : p.unit ? alone(p.unit) : "");
        [min, max].forEach((it, i) => (field[["min", "max"][i]] = String(it * (unit?.by ?? 1))));
      }
      if (+input.value !== to(v)) input.value = to(v);
      row.hidden = gone();
      const fixed = Boolean(p.fixed?.(view.params)); // it counts, and there is nothing to choose: its value stands by itself
      input.hidden = fixed;
      if (field) field.disabled = fixed;
      if (!by) return;
      line.hidden = fixed;
      [less.disabled, more.disabled] = [v <= min, v >= max];
      for (const [b, words] of [[less, "One down"], [more, "One up"]]) b.setAttribute("aria-label", `${words}: ${plain(label())}`);
    };
  });
  const show = () => rows.forEach((f) => f());
  const change = (params) => {
    view.set(params);
    show();
  };
  // The same preset once more is a wish to see it once more, and so starts it again.
  const play = (params) => {
    if (Object.entries(params).every(([k, v]) => view.params[k] === v)) again();
    else change(params);
  };
  const again = () => {
    view.reset();
    view.play();
  };
  const presets = advanced ? [] : Object.entries(demo.presets ?? {});
  if (presets.length && close) {
    const line = make("div", "try");
    const pick = make("select", "presets", line);
    pick.setAttribute("aria-label", "Something to try");
    make("option", "", pick, "Something to try…").value = "";
    listed(pick, presets.map(([text]) => [text, text, text]), demo.chapters);
    pick.addEventListener("change", () => demo.presets[pick.value] && change(demo.presets[pick.value]));
    const once = make("button", "", line, "Once more"); // a list doesn't say that what is picked was picked again
    once.type = "button";
    once.addEventListener("click", again);
    form.prepend(line);
    rows.push(() => { // it goes on naming a preset for as long as everything is as that has it
      const now = presets.find(([, params]) => Object.entries(params).every(([k, v]) => view.params[k] === v))?.[0] ?? "";
      if (pick.value !== now) pick.value = now;
      once.hidden = !now;
    });
  } else if (presets.length) {
    const row = make("div", "buttons inline", form);
    for (const [text, params] of presets) {
      const b = make("button", "", row, text);
      b.type = "button";
      b.addEventListener("click", () => play(params));
    }
  }
  if (demo.calculation && !advanced) rows.push(calculation(view, form, `${id}-calculation`, change));
  if (demo.units && !advanced && view.units) rows.push(measured(view, form, `${id}-units`));
  if (!advanced && view.units) rows.push(...conventionsOf(demo).map((name) => convention(view, form, name)));
  if (!advanced && view.restore) { // not where something else than a demo has settings
    const back = make("button", "restore", form, "Start over");
    Object.assign(back, { type: "button", title: "Every setting and the picture as the lab opens" });
    back.addEventListener("click", () => {
      view.restore();
      show();
    });
    const offer = () => (back.hidden = !view.moved);
    rows.push(offer);
    for (const type of ["look", "speed"]) view.on(type, offer); // both can change while nothing plays
  }
  show();
  view.on("frame", show);
  if (demo.units || conventionsOf(demo).length) view.on("units", show);
  return form;
}

/**
 * How exactly a demo is worked out, as a row of buttons that each stand for a few of its advanced settings, `demo.calculation`, with what the one that holds costs and how far off it is.
 * It has no value of its own: the settings are what a link and a slide carry. Where they are none of these, no button is down.
 */
function calculation(view, form, name, change) {
  const set = make("fieldset", "choice", form);
  make("legend", "", set, "Calculation");
  const all = view.demo.calculation.map(([words, settings, says]) => {
    const l = make("label", "", set);
    const input = Object.assign(make("input", "", l), { type: "radio", name });
    make("span", "", l, words);
    input.addEventListener("input", () => change(settings));
    return { input, settings, says };
  });
  const note = make("small", "", set);
  return () => {
    const now = all.find(({ settings }) => Object.entries(settings).every(([k, v]) => view.params[k] === v));
    for (const it of all) it.input.checked = it === now;
    put(note, now ? (typeof now.says === "function" ? now.says(view.using, view.params) : now.says) : "As set under Advanced.");
  };
}

/** Whether numbers in the lab's own units are written into one of its pictures, where no choice of units changes them. */
export const keeps = ({ pictures }) => Object.values(pictures).some((it) => it.numbers);
/** The units that a demo's numbers are shown in, as a row of buttons, and what a 1 of the demo stands for in them. */
export function measured(view, form, name) {
  const { units } = view.demo;
  const set = make("fieldset", "choice", form);
  make("legend", "", set, "Units");
  const all = view.units.systems.map((system) => {
    const l = make("label", "", set);
    const input = Object.assign(make("input", "", l), { type: "radio", name });
    const words = make("span", "", l);
    input.addEventListener("input", () => (view.units = { ...view.units.asked, system }));
    return { system, input, words };
  });
  const note = make("small", "", set);
  const row = make("label", "field pick", form); // not among the buttons, whose styles are for theirs
  make("span", "", row, units.label ?? "Shown for");
  const pick = make("select", "", row);
  listed(pick, units.scales.map(({ id, words }) => [id, words.says, id]));
  pick.addEventListener("change", () => (view.units = { ...view.units.asked, scale: pick.value }));
  return () => {
    const now = view.units;
    for (const { system, input, words } of all) {
      input.checked = system === now.system;
      put(words, now.name(system));
    }
    // In its own units: what they are, and how large that would be. In others: that a picture with numbers in it keeps its own.
    put(note, now.own ? [units.own.says, now.worth].filter(Boolean).join(" ") : keeps(view.demo) ? `The numbers in the ${Object.keys(view.demo.pictures).length > 1 ? "pictures" : "picture"} stay in the lab's own units.` : "");
    note.hidden = !note.textContent;
    row.hidden = now.own || units.scales.length < 2;
    if (pick.value !== now.scale.id) pick.value = now.scale.id;
  };
}

/** One convention that numbers of a demo are in, as a list: conventions.js. */
export function convention(view, form, name) {
  const { words, options } = CONVENTIONS[name];
  const row = make("label", "field pick", form);
  make("span", "", row, words);
  const pick = make("select", "", row);
  pick.dataset.convention = name;
  listed(pick, Object.entries(options).map(([id, it]) => [id, it.words, id]));
  pick.addEventListener("change", () => (view.units = { ...view.units.asked, as: { ...view.units.as, [name]: pick.value } }));
  return () => {
    const id = view.units.as[name] ?? first(name);
    if (pick.value !== id) pick.value = id;
  };
}

/** A row of tabs and a page for each of a demo's groups, of which one shows. The arrow keys go from tab to tab. */
function tabs({ groups }, form, id) {
  const row = make("div", "groups", form);
  row.setAttribute("role", "tablist");
  const all = groups.map(([group, words]) => {
    const tab = make("button", "", row, words);
    Object.assign(tab, { type: "button", id: `${id}-tab-${group}` });
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `${id}-${group}`);
    const page = make("div", "group", form);
    page.id = `${id}-${group}`;
    page.setAttribute("role", "tabpanel");
    page.setAttribute("aria-labelledby", tab.id);
    return { group, tab, page };
  });
  const open = (it) => {
    for (const { tab, page } of all) {
      const on = page === it.page;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      page.hidden = !on;
    }
  };
  all.forEach((it, i) => {
    it.tab.addEventListener("click", () => open(it));
    it.tab.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by) return;
      e.preventDefault();
      const next = all[(i + by + all.length) % all.length];
      open(next);
      next.tab.focus();
    });
  });
  open(all[0]);
  return Object.fromEntries(all.map(({ group, page }) => [group, page]));
}

/** What one press of a slider's small buttons changes it by, where it counts whole numbers. 0 for any other, which has none. */
const counting = (p) => (p.whole || (!p.log && Number.isInteger(p.step) && Number.isInteger(p.min)) ? Math.max(1, Math.round(p.step)) : 0);
function stepper(parent, sign) {
  const b = make("button", "step", parent, sign);
  return Object.assign(b, { type: "button", tabIndex: -1 }); // the arrow keys do the same on the slider itself
}

/** Whether the picture stays at one time whatever is set, and at which. */
export function staying(view, form) {
  const { clock } = view.demo;
  const row = make("div", "stay", form);
  const label = make("label", "", row);
  const on = Object.assign(make("input", "", label), { type: "checkbox" });
  make("span", "", label, "Stay at $t =$");
  const field = box(row, { min: 0, unit: clock.real?.unit ?? clock.unit });
  field.setAttribute("aria-label", "The time to stay at");
  const note = make("small", "", row);
  note.setAttribute("role", "status");
  const now = () => view.probing ?? view.t * (clock.real ? view.real : 1);
  /** The unit that times are shown in, where that is not the clock's: one that suits ten of the clock's, so that it stays the same whatever the time. */
  const unit = () => view.units?.of(clock.real?.of, 10);
  const by = () => unit()?.by ?? 1;
  on.addEventListener("input", () => (view.probe(on.checked ? undefined : null), show()));
  field.addEventListener("change", () => {
    if (field.value !== "" && Number(field.value) >= 0) view.probe(Number(field.value) / by(), { real: true });
    show();
  });
  const show = () => {
    const held = view.probing !== null;
    if (on.checked !== held) on.checked = held;
    if (!typing(field)) field.value = tidy(held ? by() * now() : Number((by() * now()).toPrecision(3)));
    if (field.unit) put(field.unit, alone(unit()?.unit ?? clock.real?.unit ?? clock.unit));
    const short = held && now() > view.end * view.real * (1 + 1e-9);
    put(note, !held ? "" : view.progress < 1 ? `Working it out: ${Math.floor(100 * view.progress)}%`
      : short ? `With these settings the run ends at ${tidy(by() * view.end * view.real)}, so this is its end.` : "Change any setting, and the picture still shows this moment.");
  };
  for (const type of ["frame", "way", "play", "units"]) view.on(type, show);
  show();
}

