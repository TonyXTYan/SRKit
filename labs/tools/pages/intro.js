// The short film beside a kit's name: parts.mjs has its markup. It plays by itself, twice, while it is on screen, and rests on its last picture. Someone who
// asked their system for less motion gets the still alone, and can play it. So can anyone whose browser won't start it. Nothing is fetched until it is on screen.
{
  const box = document.querySelector("#intro");
  const film = box?.querySelector("video");
  if (film) {
    const button = box.querySelector(".over button");
    const there = box.querySelector(".over a[data-at]"); // a page that goes on from the moment that the film is at
    const less = matchMedia("(prefers-reduced-motion: reduce)");
    let wanted = !less.matches, seen = false, rounds = 0;
    const show = () => { button.textContent = wanted ? "Pause" : film.ended ? "Play again" : "Play"; };
    const follow = () => {
      if (wanted && seen) film.play().catch((e) => { if (e.name === "NotAllowedError") { wanted = false; show(); } });
      else film.pause();
      show();
    };
    const turn = () => { wanted = !wanted; if (wanted) rounds = film.ended ? 1 : 0; follow(); };
    film.addEventListener("ended", () => { wanted = ++rounds < 2; follow(); });
    film.addEventListener("click", turn);
    button.addEventListener("click", turn);
    there?.addEventListener("click", () => {
      const to = new URL(there.href);
      to.searchParams.set("t", Math.min(film.currentTime, Math.max(0, (film.duration || 0) - 0.1)).toFixed(2));
      there.href = to.href;
    });
    less.addEventListener("change", () => { if (less.matches) { wanted = false; follow(); } });
    new IntersectionObserver(([it]) => { seen = it.isIntersecting; follow(); }, { threshold: 0.25 }).observe(film);
    show();
    // Where the page has a button for all its pictures beside the name, that one holds for the film too, and there is no second one.
    const all = box.parentElement.querySelector(":scope > .motion");
    if (all) all.addEventListener("click", () => setTimeout(() => { wanted = all.textContent.startsWith("Pause"); rounds = 0; follow(); }));
    else button.hidden = false;
  }
}
