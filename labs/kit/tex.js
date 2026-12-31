// Numbers, units and formulas in the words of a lab, set the way LaTeX sets them.
//
// Anything a lab says may hold LaTeX between dollar signs: "The fringes are $\\lambda D/d$ apart." What stands between two of them, $$…$$, gets a line of its own. Numbers, with the unit
// after them, and lone symbols such as ψ, |ψ|² or a₀ are found without any mark. A formula becomes MathML, which browsers draw themselves, and a number a <bdi class="tex">, a tag that
// no style sheet has other plans for. demos/style.css gives both their typeface. Only the LaTeX below is known, and anything else is an error, which tests/js/tex.test.mjs finds.
//
//     write(element, text)     sets it as what an element says
//     html(text)               the same as HTML, for a page that is written ahead
//     plain(text)              the same as a line of text, for a label, a title or a list that opens

const GREEK = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ϵ", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ",
  sigma: "σ", tau: "τ", phi: "ϕ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
};
const LETTERS = { ...GREEK, hbar: "ℏ", ell: "ℓ", partial: "∂", nabla: "∇", infty: "∞", dagger: "†", ldots: "…", uparrow: "↑", downarrow: "↓" };
/** Between two things, with room on both sides, and the first ones say how the two compare. */
const RELATIONS = { approx: "≈", le: "≤", ge: "≥", ne: "≠", ll: "≪", gg: "≫", sim: "∼", propto: "∝", to: "→", equiv: "≡", in: "∈" };
const OPERATORS = { times: "×", cdot: "⋅", pm: "±", mp: "∓", otimes: "⊗", oplus: "⊕" };
const LARGE = { sum: "∑", int: "∫", prod: "∏" };
const NAMES = ["sin", "cos", "tan", "sinh", "cosh", "tanh", "exp", "ln", "log", "arg", "max", "min"];
const SPACES = { ",": 0.1667, ":": 0.2222, ";": 0.2778, "!": -0.1667, " ": 0.25, quad: 1, qquad: 2 };
/** Script letters, some of which had a place of their own before the rest got theirs. */
const SCRIPT = { D: "𝒟", J: "𝒥", L: "ℒ", M: "ℳ", N: "𝒩", O: "𝒪" };
const BRACKETS = { "(": "(", ")": ")", "[": "[", "]": "]", "|": "|", "{": "{", "}": "}", ".": "", langle: "⟨", rangle: "⟩" };
const ACCENTS = { hat: "^", bar: "¯", tilde: "~", dot: "˙", ddot: "¨", vec: "→" };
/** The same as signs that stand over the letter before them, in a line of text. */
const OVER = { "^": "\u0302", "¯": "\u0304", "~": "\u0303", "˙": "\u0307", "¨": "\u0308", "→": "\u20d7" };

const UP = Object.fromEntries([..."⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻"].map((c, i) => [c, "0123456789+−"[i]]));
const DOWN = Object.fromEntries([..."₀₁₂₃₄₅₆₇₈₉"].map((c, i) => [c, String(i)]));
const reversed = (it) => Object.fromEntries(Object.entries(it).map(([a, b]) => [b, a]));
const [RAISED, LOWERED] = [{ ...reversed(UP), "†": "†", "*": "*" }, reversed(DOWN)];

// --- a small tree, of elements { tag, own, kids } and words, which can be put on a page or written as HTML
const el = (tag, own, ...kids) => ({ tag, own, kids });
const mi = (text, upright = false) => el("mi", upright ? { mathvariant: "normal" } : {}, text);
const mo = (text, own = {}) => el("mo", own, text);
const row = (kids) => (kids.length === 1 ? kids[0] : el("mrow", {}, ...kids));

/** MathML from LaTeX. */
function formula(tex) {
  const tokens = tex.match(/\\(?:[A-Za-z]+|.)|\d+(?:[.,]\d+)*|\s+|[^\\]/gu) ?? [];
  const wrong = (why) => new RangeError(`${why} in the formula ${tex}`);
  let at = 0;
  const skip = () => { while (/^\s/.test(tokens[at] ?? "")) at++; };
  const peek = () => (skip(), tokens[at]);
  const next = () => (skip(), tokens[at++]);
  /** What follows a command: a group in braces, or the one thing that comes next. */
  const argument = () => {
    if (peek() === undefined) throw wrong("something is missing");
    if (/^\d./.test(peek())) { // \tfrac12 is a half
      const token = tokens[at];
      tokens.splice(at, 1, token[0], token.slice(1));
    }
    if (peek() !== "{") return one([]);
    next();
    return row(many("}"));
  };
  /** The words in the braces of \text and \mathrm, as they are. */
  const words = () => {
    if (next() !== "{") throw wrong("\\text and \\mathrm need braces");
    let said = "";
    for (; tokens[at] !== "}"; at++) {
      if (tokens[at] === undefined) throw wrong("a brace is not closed");
      said += tokens[at];
    }
    at++;
    return said;
  };
  /** One symbol, number, fraction or group. `before` is what the row has so far, by which a minus is a sign or takes away. */
  const one = (before) => {
    const token = next();
    const first = !before.length || (before.at(-1).tag === "mo" && !before.at(-1).own.shut);
    if (/^\d/.test(token)) return el("mn", {}, token);
    if (token === "{") return row(many("}"));
    if (/^[A-Za-z]$/.test(token)) return mi(token);
    if (/^\p{Script=Greek}$|^[ħℏ]$/u.test(token)) return mi(token === "ħ" ? "ℏ" : token, /\p{Lu}/u.test(token));
    if (token === "-" || token === "−" || token === "+") return mo(token === "+" ? "+" : "−", first ? { form: "prefix" } : {});
    if (token === "|" || token === "*") return mi(token, true);
    if ("([".includes(token)) return mo(token, { stretchy: "false" });
    if (")]".includes(token)) return mo(token, { stretchy: "false", shut: true });
    if (token === "/") return mo("/", { lspace: "0", rspace: "0" });
    if ("=<>,".includes(token)) return mo(token);
    if (token === "'") return mo("′");
    if (token === "." || token === ";") return mo(token, { lspace: "0", rspace: "0" }); // the end of the sentence that a formula stands in
    if (token[0] !== "\\") throw wrong(`"${token}" has no meaning`);
    const name = token.slice(1);
    if (Object.hasOwn(LETTERS, name)) return mi(LETTERS[name], /^[A-Z]|nabla|infty|dagger|ldots|arrow/.test(name));
    if (Object.hasOwn(RELATIONS, name)) return mo(RELATIONS[name]);
    if (Object.hasOwn(OPERATORS, name)) return mo(OPERATORS[name], first ? { form: "prefix" } : {});
    if (Object.hasOwn(LARGE, name)) return mo(LARGE[name], { large: true });
    if (Object.hasOwn(SPACES, name)) return el("mspace", { width: `${SPACES[name]}em` });
    if (NAMES.includes(name)) return el("mi", { name: true }, name);
    if (name === "{") return mo("{", { stretchy: "false" });
    if (name === "}") return mo("}", { stretchy: "false", shut: true });
    if (name === "langle") return mo("⟨", { stretchy: "false" });
    if (name === "rangle") return mo("⟩", { stretchy: "false", shut: true });
    if (name === "text") return el("mtext", {}, words().replace(/^\s+|\s+$/g, "\u00a0"));
    if (name === "mathrm") return mi(words(), true);
    // Browsers no longer make a letter bold by itself, but there is a sign for each.
    if (name === "mathbf") return mi([...words()].map((c) => (/[A-Za-z]/.test(c) ? String.fromCodePoint(0x1d400 + c.charCodeAt(0) - (c < "a" ? 65 : 71)) : c)).join(""), true);
    if (name === "mathcal") {
      const script = [...words()].map((c) => SCRIPT[c]);
      if (!script.length || script.includes(undefined)) throw wrong(`\\mathcal has only ${Object.keys(SCRIPT).join(", ")}, which the typeface holds,`);
      return mi(script.join(""), true);
    }
    if (name === "frac") return el("mfrac", {}, argument(), argument());
    if (name === "tfrac") return el("mstyle", { displaystyle: "false", scriptlevel: "0" }, el("mfrac", {}, argument(), argument()));
    if (name === "sqrt") return el("msqrt", {}, argument());
    if (Object.hasOwn(ACCENTS, name)) return el("mover", { accent: "true" }, argument(), mo(ACCENTS[name], { stretchy: "false" }));
    if (name === "left") {
      const open = bracket();
      const inside = many("\\right");
      return el("mrow", { shut: true }, ...open, ...inside, ...bracket());
    }
    throw wrong(`${token} is not known`);
  };
  const bracket = () => {
    const token = next()?.replace(/^\\/, "");
    if (!Object.hasOwn(BRACKETS, token ?? "")) throw wrong("\\left and \\right need a bracket");
    return BRACKETS[token] ? [mo(BRACKETS[token], { stretchy: "true", fence: "true" })] : [];
  };
  /** What stands above and below the one before, if anything. */
  const scripts = (base) => {
    let [above, below] = [null, null];
    for (;;) {
      const token = peek();
      if (token === "^" && !above) (next(), above = argument());
      else if (token === "_" && !below) (next(), below = argument());
      else if (UP[token] && !above) {
        const run = [];
        while (UP[peek()]) run.push(UP[next()]);
        above = /^\d/.test(run[0]) ? el("mn", {}, run.join("")) : row([mo(run[0], { form: "prefix" }), el("mn", {}, run.slice(1).join(""))]);
      } else if (DOWN[token] && !below) {
        let run = "";
        while (DOWN[peek()]) run += DOWN[next()];
        below = el("mn", {}, run);
      } else break;
    }
    const over = base.own.large && base.kids[0] !== "∫" ? ["munderover", "mover", "munder"] : ["msubsup", "msup", "msub"];
    if (above && below) return el(over[0], {}, base, below, above);
    return above ? el(over[1], {}, base, above) : below ? el(over[2], {}, base, below) : base;
  };
  const many = (end) => {
    const out = [];
    for (;;) {
      const token = peek();
      if (token === end) {
        at++;
        return out;
      }
      if (token === undefined || token === "}" || token === "\\right") throw wrong("the brackets do not match");
      const base = one(out);
      const was = out.at(-1);
      if (base.own.name && was && was.tag !== "mspace" && (was.tag !== "mo" || was.own.shut)) out.push(el("mspace", { width: "0.1667em" })); // 2 sin x and (a) sin x, while = and + have room of their own
      out.push(scripts(base));
      if (base.own.name && peek() !== undefined && !/^[)(,}]$|^\\(left|right|[,;:! ])$/.test(peek())) out.push(el("mspace", { width: "0.1667em" })); // sin x, but sin(x)
    }
  };
  return many(undefined);
}

// --- numbers and symbols that stand among words
const NUMBER = "[−+±-]?(?:\\d+\\/\\d+|\\d+(?:,\\d{3})*(?:\\.\\d+)?)(?: ?[×·] ?10[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+|[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)?";
const PER = "[²³]|⁻[¹²³]";
const MEASURE = `(?:[zafpnµmcdkMGT]?(?:eV|Hz|Wb|Pa|bar|m|s|J|K|T|W|g|V|A|C|N|F|G|Ω)|dB|rad|mrad|min|px)(?:${PER})?`;
const UNIT = `°C?|%|π| ${MEASURE}(?:[/·]${MEASURE})*(?:/c²?)?`;
const SYMBOL = "[ħℏ]ω|\\|[ψφϕΨΦ]\\|²?|[ψφϕχΨΦαβγδεθκλμνπρστωΔΩΓΛħℏ][₀₁₂₃₄₅₆₇₈₉]*[²³]?|[A-Za-z][₀₁₂₃₄₅₆₇₈₉]+|[A-Za-z]_[A-Za-z]";
const WORDS = /^ (as|am|A|G|C|min)$/; // words too, so they count as units only where no other word follows
const found = () => new RegExp(`(${NUMBER})(${UNIT})?|${SYMBOL}`, "gu");
const math = (tex, own = {}) => el("math", own, ...formula(tex));
const number = (text) => {
  const parts = /^(.*?)([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)(.*)$/su.exec(text);
  return el("bdi", { class: "tex" }, ...(parts ? [parts[1], el("sup", {}, [...parts[2]].map((c) => UP[c]).join("")), ...number(parts[3]).kids] : text ? [text] : []));
};
/** Whether a text ends within brackets that belong to what is before them, as in f(x, y). */
function called(text) {
  for (let i = text.length - 1, deep = 0; i >= 0; i--) {
    if (/[)\]]/.test(text[i])) deep++;
    else if (/[([]/.test(text[i]) && deep-- === 0) return i > 0 && !/[\s"“‘–—]/.test(text[i - 1]);
  }
  return false;
}
/** Whether something stands among words by itself, and is no part of a name, such as helium-4, or of a formula that somebody typed without dollar signs, which would otherwise be half set. */
const alone = (before, after, digits) => (/(?:^|[\s"“‘–—]|(?:^|\s)[([])$/.test(before) || (digits && /\d[-/]$/.test(before))) && /^(?:$|[\s"”’–—)\]]|[,.;:?!](?!\p{L})|-(?!\p{L}))/u.test(after)
  && !/(?:[=+−·<>≤≥≈∝→]|WebGL) $/.test(before) && !/^ [=+−·<>≤≥≈∝→]/.test(after) && !called(before);

/** Words between formulas, with the numbers and symbols in them picked out. */
function among(text) {
  const out = [];
  let from = 0;
  const all = found();
  for (let m = all.exec(text); m; m = all.exec(text)) {
    const [, digits, unit] = m;
    let whole = m[0];
    const after = () => text.slice(m.index + whole.length);
    if (unit && (/^[\p{L}\d]/u.test(after()) || (WORDS.test(unit) && /^ \p{L}/u.test(after())))) whole = digits;
    if (!alone(text.slice(0, m.index), after(), digits)) {
      all.lastIndex = m.index + (/^[−+±-]\d/.test(whole) ? 1 : whole.length); // in 1-3 the hyphen is no sign
      continue;
    }
    if (m.index > from) out.push(text.slice(from, m.index));
    out.push(digits ? number(whole) : math(whole.replace(/_([A-Za-z])$/, "_\\mathrm{$1}")));
    from = all.lastIndex = m.index + whole.length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

const COMPARES = new Set([...Object.values(RELATIONS), "=", "<", ">"]);
const ADDS = new Set(["+", "−", "±", "∓"]);
/** A long formula in parts, for a line can only end between two of them: after a sign that compares or adds, as LaTeX does it, and within brackets where there is no other place. */
function parted(it) {
  if (it.kids.length <= 16) return [it];
  const parts = [];
  let part = [];
  let deep = 0;
  it.kids.forEach((kid, i) => {
    part.push(kid);
    const sign = kid.tag === "mo" ? kid : kid.kids[0]?.tag === "mo" ? kid.kids[0] : null; // a bracket can carry a power
    const text = sign?.kids[0];
    if ("([{⟨".includes(text ?? " ")) deep++;
    else if (")]}⟩".includes(text ?? " ")) deep--;
    const between = kid.tag === "mo" && ((part.length > 1 && COMPARES.has(text)) || (part.length > 1 && ADDS.has(text) && !kid.own.form) || (text === "," && deep > 0));
    if (!between || it.kids.length - i < 4 || (deep > 0 && part.length < (text === "," ? 14 : 10))) return;
    if (text !== ",") kid.own = { ...kid.own, form: "infix" }; // it keeps its room on both sides at the end of a part
    parts.push(part);
    part = [];
  });
  return [...parts, part].flatMap((kids, i) => [...(i ? ["\u200b"] : []), el("math", it.own, ...kids)]);
}
/** The same with what belongs to a formula held to it: the bracket that opens before it, and the stop or the comma after it, which no line starts with. */
function held(parts) {
  for (let i = 1; i < parts.length; i++) {
    const [math, after] = [parts[i - 1], parts[i]];
    if (math.tag !== "math" || math.own.display || typeof after !== "string") continue;
    const end = /^[.,;:?!)\]”]+/.exec(after)?.[0];
    if (!end) continue;
    parts[i - 1] = el("bdi", { class: "held" }, math, end);
    parts[i] = after.slice(end.length);
  }
  return parts.filter((it) => it !== "");
}

const PAIR = /(\$\$[^$]+\$\$|\$[^\s$](?:[^$]*[^\s$])?\$(?!\d))/; // no space inside it at either end, so $5 and $6 are dollars
/** What a text is made of: words, and elements of the tree above. */
function pieces(text) {
  if (!/[$\d₀-₉ħℏ_\u0370-\u03ff]/.test(text)) return [text];
  // Every second part is a formula, whose dollar signs come in pairs. One that stands by itself is a dollar.
  return held(text.split(PAIR).flatMap((part, i) => (i % 2 ? (part.startsWith("$$") ? [math(part.slice(2, -2), { display: "block" })] : parted(math(part.slice(1, -1)))) : part ? among(part) : [])));
}

const escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** What only this file goes by, and is no attribute. */
const INNER = ["shut", "large", "name"];
const attributes = (own) => Object.entries(own).filter(([name]) => !INNER.includes(name));
const written = (it) => (typeof it === "string" ? escape(it) : `<${it.tag}${attributes(it.own).map(([name, value]) => ` ${name}="${value}"`).join("")}>${it.kids.map(written).join("")}</${it.tag}>`);
/** A text as HTML. */
export const html = (text) => pieces(String(text)).map(written).join("");

const MATHML = "http://www.w3.org/1998/Math/MathML";
function node(it, within = null) {
  if (typeof it === "string") return document.createTextNode(it);
  const space = it.tag === "math" ? MATHML : within;
  const e = space ? document.createElementNS(space, it.tag) : document.createElement(it.tag);
  for (const [name, value] of attributes(it.own)) (name === "class" ? (e.className = value) : e.setAttribute(name, value));
  e.append(...it.kids.map((kid) => node(kid, space)));
  return e;
}
const said = new WeakMap();
/** Sets what an element says, and only where that changed, so that a selection in it survives. */
export function write(e, text) {
  if (said.get(e) === text) return;
  said.set(e, text);
  const all = pieces(String(text));
  if (all.length === 1 && typeof all[0] === "string") e.textContent = all[0];
  else if (!all.length) e.textContent = "";
  else if (all.length === 1) e.replaceChildren(node(all[0]));
  else { // held together, for the words of a button are laid out as one thing
    const whole = document.createElement("bdi");
    whole.append(...all.map((it) => node(it)));
    e.replaceChildren(whole);
  }
}

/** The same for words that are not a lab's own, such as those of an error or of a file: letters, in which nothing is looked for. */
export function letters(e, text) {
  said.delete(e);
  e.textContent = String(text);
}

/** A formula in one line of text. */
function line(it) {
  if (typeof it === "string") return it;
  const [a, b, c] = it.kids;
  const inside = () => it.kids.map(line).join("");
  const held = (e) => (/^[\p{L}\d.,]*$/u.test(line(e)) ? line(e) : `(${line(e)})`);
  const turned = (e, all, mark) => {
    const text = line(e);
    return [...text].every((ch) => Object.hasOwn(all, ch)) ? [...text].map((ch) => all[ch]).join("") : `${mark}${held(e)}`;
  };
  switch (it.tag) {
    case "mspace": return parseFloat(it.own.width) > 0 ? " " : "";
    case "mfrac": return `${held(a)}/${held(b)}`;
    case "msqrt": return it.kids.length === 1 && /^[\p{L}\d.]$/u.test(line(a)) ? `√${line(a)}` : `√(${inside()})`;
    case "msup": case "mover": return it.own.accent ? `${line(a)}${OVER[b.kids[0]]}` : `${line(a)}${turned(b, RAISED, "^")}`;
    case "msub": case "munder": return `${line(a)}${turned(b, LOWERED, "_")}`;
    case "msubsup": case "munderover": return `${line(a)}${turned(b, LOWERED, "_")}${turned(c, RAISED, "^")}`;
    case "mi": return a === "ℏ" ? "ħ" : [...a].map((ch) => (ch >= "𝐀" && ch <= "𝐳" ? String.fromCharCode(ch.codePointAt(0) - 0x1d400 + (ch < "𝐚" ? 65 : 71)) : ch)).join("");
    case "mo": return it.own.form === "prefix" || it.own.lspace || it.own.stretchy || it.own.large || a === "′" ? a : a === "," ? ", " : a === "⋅" ? "·" : ` ${a} `;
    default: return inside();
  }
}
/** A text without any LaTeX, for where only letters can stand. */
export const plain = (text) => String(text).split(PAIR).map((part, i) => (i % 2 ? formula(part.replaceAll("$", "")).map(line).join("").replace(/ {2,}/g, " ").trim() : part)).join("");
