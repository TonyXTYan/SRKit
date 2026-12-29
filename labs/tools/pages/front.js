// The list of labs on a front page: search, filters, how it is arranged and how large the pictures are. All of it stands in the address, as in
// ?filter=game,first-course&group=level&show=list, so that a view can be sent to somebody. Without this script the list is there all the same.
{
  const list = document.querySelector("#labs");
  const form = document.querySelector(".find");
  const words = window.labWords;
  const given = new URLSearchParams(location.search);
  if (list && form) {
    const all = [...list.querySelectorAll("[data-name]")];
    const home = new Map([...list.querySelectorAll("[data-group]")].map((it) => [it, [...it.querySelectorAll("[data-name]")]]));
    const found = list.querySelector(".found");
    const { q, area, level, tag, group } = form.elements;
    const menus = [area, level, tag];
    const KEEP = "labs-list";
    const sent = ["q", "filter", "group", "show"].some((it) => given.has(it)); // a view that somebody sent looks as it did for them
    const kept = sent ? {} : (() => { try { return JSON.parse(localStorage.getItem(KEEP)) ?? {}; } catch { return {}; } })();
    const has = (menu, value) => [...menu.options].some((it) => it.value === value);
    const searched = new Map(all.map((it) => [it, `${it.textContent} ${it.dataset.name} ${it.dataset.area} ${it.dataset.level} ${it.dataset.tags}`.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")]));

    let more = []; // what an address asks for that no menu has
    const ask = (terms) => {
      more = [];
      for (const term of terms) {
        const menu = menus.find((it) => has(it, term) && !it.value);
        if (menu) menu.value = term;
        else more.push(term);
      }
    };
    // Links from before had the kinds as parts of the page: #games, #educational.
    const OLD = { games: "game", educational: "educational", research: "research", utilities: "utility", webxr: "webxr" };
    const part = location.hash.slice(1);
    const terms = (given.get("filter") ?? "").toLowerCase().split(/[\s,+]+/).filter(Boolean);
    ask(terms.length || document.getElementById(part) || !OLD[part] ? terms : [OLD[part]]);
    q.value = given.get("q") ?? "";
    const pick = (value, menu, usual) => (value && has(menu, value) ? value : usual);
    group.value = pick(given.get("group"), group, pick(kept.group, group, "area"));
    const sizes = [...form.querySelectorAll(".sizes button")];
    const size = (value) => sizes.some((it) => it.value === value) && value;
    let show = size(given.get("show")) || size(kept.show) || "medium";

    // Two areas or two levels mean either, and two tags mean both. A word that no menu has may be a tag that only a link has, or a lab's name.
    const either = (menu, value) => {
      const asked = [menu.value, ...more.filter((term) => has(menu, term))].filter(Boolean);
      return !asked.length || asked.includes(value);
    };
    const fits = (it) => {
      const { area: a, level: l, tags, name } = it.dataset;
      const its = tags.split(" ");
      return either(area, a) && either(level, l) && (!tag.value || its.includes(tag.value))
        && more.every((term) => has(area, term) || has(level, term) || its.includes(term) || name === term)
        && q.value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/\s+/).every((word) => searched.get(it).includes(word));
    };
    const parts = document.createElement("div");
    list.append(parts);
    /** Another order than the page's own: a part for each level or kind, or one for all. A few that were found stand together, with no headings. */
    const arranged = () => {
      if (stands === "few") return [["", all]];
      const rest = (its) => [...its, ["More labs", all.filter((it) => !its.some(([, some]) => some.includes(it)))]]; // what has no level or kind yet
      if (group.value === "level") return rest(Object.entries(words.levels).map(([value, title]) => [title, all.filter((it) => it.dataset.level === value)]));
      const first = ["webxr", "game", "sandbox", "research", "utility", "educational"]; // a lab with several stands under what sets it apart
      if (group.value === "kind") return rest(Object.entries(words.tags).map(([value, title]) => [title, all.filter((it) => first.find((t) => it.dataset.tags.split(" ").includes(t)) === value)]));
      return [["All labs", [...all].sort((a, b) => a.querySelector("h3").textContent.localeCompare(b.querySelector("h3").textContent))]];
    };
    let stands = "area";
    const arrange = (few) => {
      const next = few ? "few" : group.value;
      if (next === stands) return;
      stands = next;
      parts.replaceChildren();
      for (const [section, its] of home) {
        section.hidden = stands !== "area";
        if (stands === "area") section.querySelector(".grid").append(...its);
      }
      if (stands === "area") return;
      for (const [title, its] of arranged()) {
        if (!its.length) continue;
        const section = document.createElement("section");
        const heading = document.createElement("h2");
        heading.textContent = title;
        heading.hidden = !title;
        const grid = Object.assign(document.createElement("ul"), { className: "grid" });
        grid.append(...its);
        section.append(heading, grid);
        parts.append(section);
      }
    };
    const draw = () => {
      const narrowed = q.value.trim() || menus.some((it) => it.value) || more.length;
      let n = 0;
      for (const it of all) n += !(it.hidden = !fits(it));
      arrange(narrowed && n < 13);
      list.dataset.show = show;
      for (const it of sizes) it.setAttribute("aria-pressed", String(it.value === show));
      for (const section of stands === "area" ? home.keys() : parts.children) section.hidden = !section.querySelector("[data-name]:not([hidden])");
      found.hidden = !narrowed;
      if (narrowed) {
        const again = Object.assign(document.createElement("button"), { type: "button", textContent: "Show all" });
        again.addEventListener("click", () => { const was = group.value; form.reset(); more = []; group.value = was; changed(); q.focus(); });
        found.replaceChildren(n ? `${n} ${n === 1 ? "lab" : "labs"} ` : "No lab fits. ", again);
      }
      form.querySelector(".open").classList.toggle("on", menus.some((it) => it.value) || more.length > 0);
    };
    const changed = () => {
      draw();
      const url = new URL(location.href);
      const filter = [...menus.map((it) => it.value), ...more].filter(Boolean).join(",");
      for (const [name, value] of [["q", q.value.trim()], ["filter", filter], ["group", group.value === "area" ? "" : group.value], ["show", show === "medium" ? "" : show]]) {
        if (value) url.searchParams.set(name, value);
        else url.searchParams.delete(name);
      }
      if (OLD[url.hash.slice(1)]) url.hash = "";
      history.replaceState(history.state, "", url.href.replaceAll("%2C", ","));
      try { localStorage.setItem(KEEP, JSON.stringify({ group: group.value, show })); } catch { /* no storage here, so it lasts for this page */ }
    };
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("input", changed);
    for (const it of sizes) it.addEventListener("click", () => { show = it.value; changed(); });
    const open = form.querySelector(".open");
    open.addEventListener("click", () => open.setAttribute("aria-expanded", String(open.getAttribute("aria-expanded") !== "true")));
    form.hidden = false;
    draw();
  }
}
