// Light that is brighter than white, on a screen that has room for that. A picture that is drawn with a 2D context can only go as far as white. So over it lies a second canvas, on WebGPU, which shows
// the finished picture once more where something glows, and more brightly there. Everywhere else it is clear, so that words and controls stay as they are.
//
// A lab whose picture has `glow: true` draws what glows a second time on `state.glow`, a context of the same size that starts out empty: how opaque that is says how much brighter the picture gets there.
// `state.glow` is null where nothing would come of it: without WebGPU, on a screen without that room, on a light page, for a still, and where somebody has switched it off in the menu.
//
// Whether it works is found by asking for it and reading back what the canvas was given, not by the browser's name. A browser that takes the setting and shows nothing of it shows the usual picture.

/** How much further than the picture itself the light goes, in the numbers of sRGB: at 1, twice as far, which is about four and a half times the light. */
export const MORE = 1;
const SHADER = `
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var glow: texture_2d<f32>;
@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn light(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let g = textureLoad(glow, vec2i(at.xy), 0).a;
  if (g < 0.004) { return vec4f(0.0); }
  return vec4f(textureLoad(picture, vec2i(at.xy), 0).rgb * (1.0 + ${MORE.toFixed(2)} * g), 1.0);
}`;

/** Why there is no such light, in the words of the menu. */
export const WHY = {
  gpu: "this browser has no WebGPU, which it needs",
  screen: "this screen, as it is set now, shows nothing brighter than white",
  card: "the graphics card did not start",
  tones: "this browser shows nothing brighter than white",
};
/** A new canvas with a device that draws on it past white, `{ device, canvas, context, format }`, or `{ why }` by a name in WHY. `over` says whether it is clear where nothing is drawn. */
export async function brighter(gpu, { over = false } = {}) {
  const device = await (await gpu?.requestAdapter())?.requestDevice();
  if (!device) return { why: gpu ? "card" : "gpu" };
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgpu");
  const format = "rgba16float";
  context?.configure({ device, format, alphaMode: over ? "premultiplied" : "opaque", toneMapping: { mode: "extended" } });
  // A browser that does not know the setting leaves it out of what it gives back, or cannot give it back at all.
  if (context?.getConfiguration?.()?.toneMapping?.mode === "extended") return { device, canvas, context, format };
  device.destroy();
  return { why: "tones" };
}

/**
 * The layer over `element`, a canvas with its place in the page. Until it is ready, and where it can't be, `begin()` gives null and nothing is there. `redraw` is called once it is ready.
 *   begin(state)   the context to draw what glows on, empty, or null
 *   show()         puts the picture as it is now on the layer
 */
export function glowing(element, redraw = () => {}, { gpu = globalThis.navigator?.gpu, media = globalThis.matchMedia, root = globalThis.document?.documentElement } = {}) {
  let layer = null, gone = false, drawn = false, asked = false, had = false, why = null;
  const wide = gpu && media?.("(dynamic-range: high)"); // a window can move to another screen, and a screen can be switched over
  /** Tells the menu, tools/pages/view.js, whether there is anything to switch, and has the picture drawn once more if that has changed, also one that stands still. */
  const tell = () => {
    const now = Boolean(layer && wide.matches);
    globalThis.labHdrWhy = now || gone ? "" : WHY[!gpu ? "gpu" : !wide?.matches ? "screen" : why] ?? ""; // and why there is not, which is not known while it starts
    if (had === now) return;
    had = globalThis.labHdr = now;
    if (!gone) redraw();
  };
  const clear = () => {
    if (layer && drawn) layer.canvas.style.visibility = "hidden";
    drawn = false;
  };
  const start = async () => {
    const made = await brighter(gpu, { over: true }).catch(() => ({ why: "card" }));
    if (gone) return made.device?.destroy();
    if (made.why) return (why = made.why), tell();
    const { device, canvas, context, format } = made;
    const module = device.createShaderModule({ code: SHADER });
    const pipeline = device.createRenderPipeline({
      layout: "auto", vertex: { module, entryPoint: "corner" }, fragment: { module, entryPoint: "light", targets: [{ format }] }, primitive: { topology: "triangle-list" },
    });
    canvas.className = "qmkit-glow";
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none", visibility: "hidden" });
    element.after(canvas);
    const mask = document.createElement("canvas");
    layer = { device, canvas, context, pipeline, mask, on: mask.getContext("2d"), textures: null };
    device.lost.then(() => { // the picture under it is still there
      if (gone) return;
      canvas.remove();
      layer = null;
      why = "card";
      tell();
    });
    tell();
  };
  /** Asks for the layer the first time that there is a screen for it. */
  const see = () => {
    if (!asked && !gone && wide.matches && element.parentElement) {
      asked = true;
      start().catch(() => {
        why = "card";
        tell();
      });
    }
    tell();
  };
  if (wide) {
    see();
    wide.addEventListener?.("change", see);
  } else tell();
  return {
    begin({ theme, still, w, h }) {
      if (!layer || still || theme.light || root?.dataset.hdr === "off" || !wide.matches) return clear(), null;
      const { mask, on } = layer;
      if (mask.width !== element.width || mask.height !== element.height) Object.assign(mask, { width: element.width, height: element.height });
      on.setTransform(1, 0, 0, 1, 0, 0);
      on.clearRect(0, 0, mask.width, mask.height);
      on.setTransform(mask.width / w, 0, 0, mask.height / h, 0, 0);
      drawn = true;
      return on;
    },
    show() {
      if (!layer || !drawn) return;
      const { device, canvas, context, pipeline, mask } = layer;
      const { width, height } = mask;
      if (canvas.width !== width || canvas.height !== height || !layer.textures) {
        Object.assign(canvas, { width, height });
        layer.textures?.forEach((it) => it.destroy());
        const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT;
        layer.textures = [0, 1].map(() => device.createTexture({ size: [width, height], format: "rgba8unorm", usage }));
        layer.group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: layer.textures.map((it, binding) => ({ binding, resource: it.createView() })) });
      }
      [element, mask].forEach((source, i) => device.queue.copyExternalImageToTexture({ source }, { texture: layer.textures[i], premultipliedAlpha: true }, [width, height]));
      const commands = device.createCommandEncoder();
      const pass = commands.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }] });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, layer.group);
      pass.draw(3);
      pass.end();
      device.queue.submit([commands.finish()]);
      canvas.style.visibility = "";
    },
    destroy() {
      gone = true;
      wide?.removeEventListener?.("change", see);
      layer?.canvas.remove();
      layer?.device.destroy();
      layer = null;
      tell();
    },
  };
}
