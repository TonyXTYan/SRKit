// The short film beside a kit's name: parts.mjs has its markup. It plays by itself, twice, while it is on screen, and rests on its last picture. Someone who
// asked their system for less motion gets the still alone, and can play it, and so it is in Academic, where it is a figure on the page. So can anyone whose browser won't start it. Nothing is fetched until it is on screen.
{
  const box = document.querySelector("#intro");
  const film = box?.querySelector("video");
  if (film) {
    const button = box.querySelector(".over button");
    const there = box.querySelector(".over a[data-at]"); // a page that goes on from the moment that the film is at
    const less = matchMedia("(prefers-reduced-motion: reduce)");
    const plain = () => document.documentElement.dataset.look === "academic";
    // `wish` is what the visitor wants, and `wanted` is that with Academic, where the film rests until it is asked to play.
    let wish = !less.matches, wanted = wish && !plain(), seen = false, rounds = 0;
    const show = () => { button.textContent = wanted ? "Pause" : film.ended ? "Play again" : "Play"; };
    const follow = () => {
      if (wanted && seen) film.play().catch((e) => { if (e.name === "NotAllowedError") { wanted = false; show(); } });
      else film.pause();
      show();
    };
    const turn = () => { wish = wanted = !wanted; if (wanted) rounds = film.ended ? 1 : 0; follow(); };
    film.addEventListener("ended", () => { wish = wanted = ++rounds < 2; follow(); });
    // Where the page has a button for all its pictures beside the name, that one holds for the film too, and there is no second one while it shows.
    const all = box.parentElement.querySelector(":scope > .motion");
    const moving = () => all.textContent.startsWith("Pause");
    // A press on the film is a press on that button, unless the film alone rests: then it plays once more.
    film.addEventListener("click", () => { if (all && !all.hidden && !plain() && !(moving() && !wanted)) all.click(); else turn(); });
    button.addEventListener("click", turn);
    there?.addEventListener("click", () => {
      const to = new URL(there.href);
      to.searchParams.set("t", Math.min(film.currentTime, Math.max(0, (film.duration || 0) - 0.1)).toFixed(2));
      there.href = to.href;
    });
    less.addEventListener("change", () => { if (less.matches) { wish = wanted = false; follow(); } });
    addEventListener("physics-kits-look", () => { own(); wanted = wish && !plain(); follow(); });
    new IntersectionObserver(([it]) => { seen = it.isIntersecting; follow(); }, { threshold: 0.25 }).observe(film);
    show();
    all?.addEventListener("click", () => setTimeout(() => { wish = moving(); if (plain()) return; wanted = wish; rounds = 0; follow(); }));
    const own = () => { button.hidden = Boolean(all && !all.hidden) && !plain(); };
    if (all && document.readyState !== "complete") addEventListener("load", own); // by then the page's own script has shown its button, or not
    else own();
  }
}
