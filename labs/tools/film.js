// The film beside the name on the front page, drawn live: the scene itself runs in a frame, media/intro.html?bare, and goes on from the film into the orbit.
// The recording stays in the page under it, for a browser that is too slow for the scene, for someone who asked for less motion, and for a page without
// scripts. Nothing is fetched before the figure is on screen. Like the labs in the cards below, the scene goes on for as long as it shows,
// until someone pauses it.
{
  const box = document.querySelector("#intro");
  const film = box?.querySelector("video");
  if (film) {
    const SLOW = 12; // frames a second: below this the recording is the better picture
    const button = box.querySelector(".over button");
    const there = box.querySelector(".over a[data-at]"); // the page with the controls, which goes on from the same moment
    const less = () => document.documentElement.dataset.motion === "less"; // as the device says, or as the visitor chose in the menu
    film.controls = false; // they are for a page without scripts
    let wanted = !less(), seen = false, over = false;
    let frame = null, scene = null, recorded = less(), watch = 0, waiting = 0, reached = () => {};
    const at = () => (scene ? scene.time : film.currentTime);
    const show = () => { button.textContent = wanted ? "Pause" : over ? "Play again" : "Play"; };
    const rest = () => { wanted = false; over = true; follow(); };

    /** The recording takes over at the moment that the scene has reached. */
    function record() {
      const time = scene ? scene.time : 0;
      clearInterval(watch); clearTimeout(waiting);
      recorded = true; scene = null;
      frame?.remove(); frame = null;
      film.removeAttribute("aria-hidden");
      // It plays at once, since some browsers fetch nothing before that, and goes to the moment as soon as it can. One that ignores the
      // first try gets it again when it plays, and at worst the recording starts from the beginning.
      const signs = ["loadedmetadata", "playing", "seeked"];
      let tries = 3;
      const reach = () => {
        const to = Math.min(time, film.duration || time);
        if (Math.abs(film.currentTime - to) < 1 || tries === 0) reached();
        else { tries -= 1; film.currentTime = to; }
      };
      reached = () => { for (const sign of signs) film.removeEventListener(sign, reach); };
      if (time > 0) {
        for (const sign of signs) film.addEventListener(sign, reach);
        if (film.readyState > 0) reach();
      }
      follow();
    }
    /** Two slow stretches of two seconds in a row, on screen and playing, and the scene gives way. In the orbit it stays, since the recording has none. */
    function measure() {
      let was = null, slow = 0;
      watch = setInterval(() => {
        const now = scene && scene.playing && !document.hidden ? { frames: scene.frames, at: performance.now() } : null;
        if (now && was) {
          slow = (now.frames - was.frames) * 1000 / (now.at - was.at) < SLOW ? slow + 1 : 0;
          if (slow >= 2 && scene.time < scene.end) { record(); return; }
        } else slow = 0;
        was = now;
      }, 2000);
    }
    function load() {
      frame = document.createElement("iframe");
      frame.src = `${box.dataset.live}?bare`;
      frame.title = film.getAttribute("aria-label");
      frame.tabIndex = -1;
      frame.addEventListener("load", () => {
        if (!frame) return;
        try { scene = frame.contentWindow.LiveScene ?? null; } catch { scene = null; } // a frame that this page may not look into
        clearTimeout(waiting);
        if (!scene) { record(); return; }
        frame.classList.add("on");
        film.setAttribute("aria-hidden", "true");
        measure();
        follow();
      });
      waiting = setTimeout(() => { if (!scene) record(); }, 20000);
      film.after(frame);
    }
    function follow() {
      const go = wanted && seen && !document.hidden;
      if (recorded) {
        if (go) film.play().catch((e) => { if (e.name === "NotAllowedError") { wanted = false; show(); } });
        else film.pause();
      } else if (scene) {
        if (go && !scene.playing) scene.play();
        else if (!go && scene.playing) scene.pause();
      } else if (go && !frame) load();
      show();
    }
    function turn() {
      reached(); // from here on the person says where it is
      wanted = !wanted;
      if (wanted && over) { over = false; film.currentTime = 0; }
      follow();
    }
    film.addEventListener("ended", rest);
    // Where the page has a button for all its pictures beside the name, that one holds for the film too, and there is no second one while it shows.
    const all = box.parentElement.querySelector(":scope > .motion");
    const moving = () => all.textContent.startsWith("Pause");
    // A press on the film is a press on that button, unless the film alone rests: then it plays once more.
    film.addEventListener("click", () => { if (all && !all.hidden && !(moving() && !wanted)) all.click(); else turn(); });
    button.addEventListener("click", turn);
    there?.addEventListener("click", () => {
      const to = new URL(there.href);
      to.searchParams.set("t", at().toFixed(2));
      there.href = to.href;
    });
    addEventListener("physics-kits-motion", () => { if (less()) { wanted = false; follow(); } });
    document.addEventListener("visibilitychange", follow);
    new IntersectionObserver(([it]) => { seen = it.isIntersecting; follow(); }, { threshold: 0.25 }).observe(film);
    show();
    all?.addEventListener("click", () => setTimeout(() => { reached(); wanted = moving(); if (wanted && over) { wanted = false; turn(); } else follow(); }));
    const own = () => { button.hidden = Boolean(all && !all.hidden); };
    if (all && document.readyState !== "complete") addEventListener("load", own); // by then the page's own script has shown its button, or not
    else own();
  }
}
