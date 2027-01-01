// The grid on the front page. Over the still of each card runs the lab itself, small, for as long as it is on the screen, so there are no films
// to record or to fetch. Someone who asked for less motion, on their system or in the menu, keeps the stills. The button is for everyone else, or to change that.

import { style } from "./apart.js";
import { mount } from "./kit/mount.js";
import { open } from "./open.js";

const button = document.querySelector(".motion");
const cards = [...document.querySelectorAll("[data-lab]")];
const views = new Map();
const less = () => document.documentElement.dataset.motion === "less"; // as the device says, or as the visitor chose in the menu
let moving = !less();

const start = async (card) => {
  if (views.has(card)) return;
  views.set(card, null); // on its way
  try {
    const demo = await open(card.dataset.lab);
    const box = Object.assign(document.createElement("span"), { className: "live" });
    box.setAttribute("aria-hidden", "true");
    card.append(box);
    const { params, speed = 1, units = 440 } = demo.thumb;
    const view = mount(box, demo, { params, speed, units, theme: style(), hands: false, sound: false, play: moving, time: null });
    if (!moving) box.hidden = true;
    views.set(card, view);
  } catch (e) {
    console.warn(`SRKit: ${card.dataset.lab} keeps its still. ${e.message}`);
  }
};
const watch = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) if (isIntersecting && moving) start(target);
}, { rootMargin: "80px" });
for (const card of cards) watch.observe(card);

const show = () => { button.textContent = moving ? "Pause the pictures" : "Play the pictures"; };
const turn = () => {
  moving = !moving;
  for (const view of views.values()) {
    if (!view) continue;
    view.element.hidden = false;
    if (moving) view.play();
    else view.pause();
  }
  if (moving) for (const card of cards) { // those that show come to the observer once more
    watch.unobserve(card);
    watch.observe(card);
  }
  show();
};
button.addEventListener("click", turn);
addEventListener("physics-kits-motion", () => { if (less() && moving) turn(); });
for (const its of ["qmkit-theme", "physics-kits-contrast"]) addEventListener(its, () => { // from the menu for the style: tools/look.mjs
  for (const view of views.values()) if (view) view.theme = style();
});
show();
button.hidden = false;
