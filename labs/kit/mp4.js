// The file round a film: what a browser's encoder gives, H.264 or VP9, written as an MP4 file with one track (ISO 14496-12, -14 and -15).

const TICKS = 90000; // to a second
const u8 = (...v) => Uint8Array.from(v);
const u16 = (...v) => u8(...v.flatMap((x) => [x >> 8, x]));
const u32 = (...v) => u8(...v.flatMap((x) => [x >>> 24, x >>> 16, x >>> 8, x]));
const text = (s) => u8(...[...s].map((c) => c.charCodeAt(0)));
const join = (parts) => {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
};
const box = (name, ...parts) => {
  const body = join(parts);
  return join([u32(body.length + 8), text(name), body]);
};
const full = (name, version, flags, ...parts) => box(name, u32(version * 2 ** 24 + flags), ...parts);
/** A list of numbers as pairs of how often each comes in a row, and what it is. */
const runs = (list) => {
  const out = [];
  for (const v of list) {
    if (out.at(-1)?.[1] === v) out.at(-1)[0]++;
    else out.push([1, v]);
  }
  return join([u32(out.length), ...out.map((pair) => u32(...pair))]);
};
const table = (list) => join([u32(list.length), ...list.map((v) => u32(v))]);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

const PRIMARIES = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const TRANSFER = { bt709: 1, smpte170m: 6, linear: 8, "iec61966-2-1": 13, pq: 16, hlg: 18 };
const COEFFICIENTS = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, "bt2020-ncl": 9 };

/**
 * `chunks` as the encoder gave them, in its order: { data, key, at }, with `at` in seconds. `until` is when the last one ends, and
 * `config` the encoder's own `decoderConfig`. Gives a Blob.
 */
export function mp4({ chunks, until, width, height, config }) {
  const at = chunks.map((it) => Math.round(it.at * TICKS));
  const end = Math.round(until * TICKS);
  // A decoder gets them one after the other, at the times there are in order. An encoder may put a later picture first.
  const order = [...at].sort((a, b) => a - b);
  const long = order.map((t, i) => Math.max((order[i + 1] ?? end) - t, 1));
  const late = at.map((t, i) => t - order[i]);
  const whole = order[0] + long.reduce((s, v) => s + v, 0);

  const { primaries, transfer, matrix, fullRange } = config.colorSpace ?? {};
  const colour = [PRIMARIES[primaries], TRANSFER[transfer], COEFFICIENTS[matrix]];
  const known = colour.every((v) => v !== undefined);
  const [kind, profile, level, depth] = config.codec.split(".");
  const vp9 = kind === "vp09";
  if (!vp9 && !config.description) throw new Error("This browser's encoder does not say how to read its film.");
  const said = config.description && (ArrayBuffer.isView(config.description)
    ? new Uint8Array(config.description.buffer, config.description.byteOffset, config.description.byteLength) : new Uint8Array(config.description));
  const entry = box(vp9 ? "vp09" : "avc1",
    u8(0, 0, 0, 0, 0, 0), u16(1), new Uint8Array(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff),
    vp9
      ? full("vpcC", 1, 0, u8(+profile, +level, (+depth << 4) | (1 << 1) | (fullRange ? 1 : 0), ...(known ? colour : [2, 2, 2])), u16(0))
      : box("avcC", said),
    ...(known ? [box("colr", text("nclx"), u16(...colour), u8(fullRange ? 0x80 : 0))] : []));
  const keys = chunks.flatMap((it, i) => (it.key ? [i + 1] : []));
  const size = chunks.reduce((s, it) => s + it.data.length, 0);
  if (size > 0xfffffff0) throw new RangeError("That film is too large for one file. Make it shorter or smaller.");

  const moov = (start) => box("moov",
    full("mvhd", 0, 0, u32(0, 0, TICKS, whole), u32(0x10000), u16(0x100, 0), u32(0, 0), MATRIX, new Uint8Array(24), u32(2)),
    box("trak",
      full("tkhd", 0, 3, u32(0, 0, 1, 0, whole, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(width * 65536, height * 65536)),
      box("mdia",
        full("mdhd", 0, 0, u32(0, 0, TICKS, whole), u16(0x55c4, 0)), // no language
        full("hdlr", 0, 0, u32(0), text("vide"), u32(0, 0, 0), text("QMKit\0")),
        box("minf",
          full("vmhd", 0, 1, u16(0, 0, 0, 0)),
          box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))),
          box("stbl",
            full("stsd", 0, 0, u32(1), entry),
            full("stts", 0, 0, runs(long)),
            ...(late.some(Boolean) ? [full("ctts", 1, 0, runs(late))] : []),
            full("stss", 0, 0, table(keys)),
            full("stsc", 0, 0, u32(1, 1, chunks.length, 1)), // all in one piece
            full("stsz", 0, 0, u32(0), table(chunks.map((it) => it.data.length))),
            full("stco", 0, 0, u32(1, start)))))));
  const ftyp = box("ftyp", text("isom"), u32(0x200), text("isom"), text("iso2"), text(vp9 ? "iso6" : "avc1"), text("mp41"));
  // The list of pieces comes before the pieces, so that a page can play it while it loads.
  const start = ftyp.length + moov(0).length + 8;
  return new Blob([ftyp, moov(start), u32(size + 8), text("mdat"), ...chunks.map((it) => it.data)], { type: "video/mp4" });
}
