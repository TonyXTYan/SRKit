// The grid on the front page. Over the still of each card runs the lab itself, small, for as long as it is on the screen, so there are no films
// to record or to fetch. Someone who asked their system for less motion keeps the stills. The button is for everyone else, or to change that.

import { mount } from "./kit/mount.js";
import { open } from "./open.js";

const button = document.querySelector(".motion");
const cards = [...document.querySelectorAll("[data-lab]")];
const views = new Map();
const seen = new Set();
let moving = document.documentElement.dataset.catalogueMotion !== undefined ? document.documentElement.dataset.catalogueMotion === 'true' : !matchMedia("(prefers-reduced-motion: reduce)").matches;
const shouldPlay = card => moving && seen.has(card) && !document.hidden;
function follow(card){const view=views.get(card);if(view){view.element.hidden=false;shouldPlay(card)?view.play():view.pause()}}

const start = async (card) => {
  if (views.has(card)) return;
  views.set(card, null); // on its way
  try {
    const demo = await open(card.dataset.lab);
    const box = Object.assign(document.createElement("span"), { className: "live" });
    box.setAttribute("aria-hidden", "true");
    card.append(box);
    const { params, speed = 1, units = 440 } = demo.thumb;
    const view = mount(box, demo, { params, speed, units, theme: card.dataset.previewTheme === "dark" ? "dark" : document.documentElement.dataset.theme, hands: false, sound: false, play: shouldPlay(card), time: null });
    views.set(card, view);
    follow(card);
  } catch (e) {
    console.warn(`SRKit: ${card.dataset.lab} keeps its still. ${e.message}`);
  }
};
const watch = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) { seen[isIntersecting ? "add" : "delete"](target); if (shouldPlay(target)) start(target); follow(target); }
}, { rootMargin: "80px" });
for (const card of cards) watch.observe(card);

const show = () => { button.textContent = moving ? "Pause the pictures" : "Play the pictures"; };
function setMotion(value){
  moving=Boolean(value);
  for(const card of cards){if(shouldPlay(card))start(card);follow(card)}
  show();
}
button.addEventListener("click",()=>setMotion(!moving));
addEventListener('physics-catalogue-motion',e=>{if(e.detail!==moving)setMotion(e.detail)});
addEventListener('visibilitychange',()=>setMotion(moving));
addEventListener("qmkit-theme", ({ detail }) => { // from the button for the style: tools/look.mjs
  for (const [card,view] of views) if (view) view.theme = card.dataset.previewTheme === "dark" ? "dark" : detail;
});
show();
button.hidden = false;
