// The grid on the front page. Its live previews are ephemeral: only a small
// number of visible cards mount at once. Stills remain underneath and a hidden
// or paused catalogue owns no live simulation views.

import { mount } from "./kit/mount.js";
import { open } from "./open.js";

const button = document.querySelector(".motion");
const cards = [...document.querySelectorAll("[data-lab]")];
const records = new Map(cards.map(card => [card,{card,generation:0,running:false,failed:false,view:null,box:null}]));
const seen = new Set();
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const mobile = matchMedia("(max-width:850px), (pointer:coarse)");
let moving = document.documentElement.dataset.catalogueMotion !== undefined ? document.documentElement.dataset.catalogueMotion === "true" : !reduced.matches;
let suspended = false;
const visible = card => seen.has(card) && card.isConnected && card.getClientRects().length > 0;
const shouldPlay = card => moving && !suspended && !document.hidden && visible(card);
function stop(record) {
  record.generation++;
  record.running = false;
  if (record.view) { try { record.view.destroy(); } catch {} record.view = null; }
  record.box?.remove();
  record.box = null;
}
const start = async record => {
  if (record.running || record.failed) return;
  record.running = true;
  const id = ++record.generation, card = record.card;
  try {
    const demo = await open(card.dataset.lab);
    if (id !== record.generation) return;
    if (!shouldPlay(card)) { stop(record); return; }
    const box = Object.assign(document.createElement("span"), {className:"live"});
    box.setAttribute("aria-hidden","true");
    box.inert = true;
    box.style.visibility = "hidden";
    card.append(box);
    record.box = box;
    const {params,speed=1,units=440} = demo.thumb;
    const view = mount(box,demo,{params,speed,units,theme:card.dataset.previewTheme === "dark" ? "dark" : document.documentElement.dataset.theme,hands:false,sound:false,play:true,time:null});
    record.view = view;
    const ready = () => {
      if (id === record.generation && view.shown) box.style.visibility = "visible";
    };
    view.on("frame",ready);
    ready();
  } catch (e) {
    if (id !== record.generation) return;
    stop(record);
    record.failed = true;
    console.warn(`SRKit: ${card.dataset.lab} keeps its still. ${e.message}`);
  }
};
function reconcile() {
  const cap = mobile.matches ? 1 : 3;
  let count = 0;
  for (const record of records.values()) {
    const on = visible(record.card);
    if (!on) record.failed = false;
    const want = shouldPlay(record.card) && !record.failed && count++ < cap;
    if (!want && record.running) stop(record);
    else if (want && !record.running) start(record);
  }
  if (button) button.textContent = moving ? "Pause the pictures" : "Play the pictures";
}
const watch = new IntersectionObserver(entries => {
  for (const entry of entries) {
    const on = entry.isIntersecting && entry.intersectionRatio > .08;
    seen[on ? "add" : "delete"](entry.target);
  }
  reconcile();
},{threshold:[0,.1]});
for (const card of cards) watch.observe(card);
function setMotion(value) {
  const next = Boolean(value);
  if (next !== moving) for (const record of records.values()) record.failed = false;
  moving = next;
  reconcile();
}
button?.addEventListener("click",()=>setMotion(!moving));
addEventListener("physics-catalogue-motion",e=>setMotion(e.detail));
document.addEventListener("visibilitychange",reconcile);
mobile.addEventListener("change",reconcile);
addEventListener("pagehide",()=>{suspended=true;reconcile()});
addEventListener("pageshow",()=>{suspended=false;reconcile()});
addEventListener("qmkit-theme",({detail})=>{
  for (const record of records.values()) if (record.view) record.view.theme = record.card.dataset.previewTheme === "dark" ? "dark" : detail;
});
reconcile();
if(button)button.hidden=false;
