// The way from a page to a demo's run: messages go in and frames come back, as engine() in run.js has them. It makes no difference to
// the page whether the run is on its own thread or in a worker.

import { engine } from "./run.js";
import { worker } from "./thread.js";

const LONG = 40; // milliseconds in one go after which the page gets a turn
/** Answers at once. An answer can bring the next message, as on the way to a far time, and those are taken in turn and not one inside the other. */
function atOnce(give) {
  let [next, busy] = [null, false];
  const go = () => {
    busy = true;
    const from = performance.now();
    try {
      while (next) {
        if (performance.now() - from > LONG) return void setTimeout(go);
        const message = next;
        next = null;
        give(message);
      }
    } finally {
      busy = false;
    }
  };
  return (message) => {
    next = message;
    if (!busy) go();
  };
}
/** The run at the other end, `apart()` from the page's thread or not: in a worker for a demo that says it is heavy, where workers can be had, and otherwise right here. */
export function connect(demo, receive, allowed) {
  const here = engine(() => demo, receive);
  let closed = false;
  if (!demo.heavy) return Object.assign(atOnce((message) => closed || here(message)), { close: () => (closed = true, here.close()) });
  const later = Object.assign((message) => setTimeout(() => closed || here(message)), { close: () => (closed = true, here.close()) });
  const thread = allowed && worker(demo);
  if (!thread) return later;
  let first = null; // the message that starts the run, until something answers
  let to = (message) => thread.postMessage(message);
  thread.onmessage = (e) => {
    first = null;
    receive(e.data);
  };
  thread.onerror = (e) => {
    e.preventDefault?.();
    if (!first) return receive({ failed: e.message });
    to = later; // workers do not start here, on a page opened from a folder for one
    later(first);
    first = null;
  };
  return Object.assign((message) => {
    if (message.open) first = message;
    to(message);
  }, { close: () => (thread.terminate(), later.close()), apart: () => to !== later });
}
