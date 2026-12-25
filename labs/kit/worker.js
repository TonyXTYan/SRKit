// Runs one demo's simulation off the page's own thread: messages in, frames out, as engine() in run.js has them.

import { open } from "../open.js";
import { engine } from "./run.js";

const buffers = (it, found = new Set()) => {
  if (ArrayBuffer.isView(it)) found.add(it.buffer);
  else if (it && typeof it === "object") for (const v of Object.values(it)) buffers(v, found);
  return found;
};
/** The demo it is asked for, and no other. If its file does not come, this fails as a worker that does not start, and the page goes on by itself. */
const find = (name) => open(name).catch((e) => new Promise(() => setTimeout(() => {
  throw e;
})));
export function serve(scope) {
  // Whatever a heavy demo's frame() lists under `spare` was made for this frame alone, so it is handed over instead of copied.
  const receive = engine(find, (message) => {
    if (message.failed) return scope.postMessage(message);
    const { spare = [], ...frame } = message.frame;
    scope.postMessage({ ...message, frame }, [...buffers(spare)]);
  });
  scope.onmessage = (e) => receive(e.data);
}
if (typeof WorkerGlobalScope !== "undefined" && globalThis instanceof WorkerGlobalScope) serve(globalThis);
