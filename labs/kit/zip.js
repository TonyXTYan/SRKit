// Several files in one: a ZIP archive that keeps them as they are. PNG pictures are compressed already.

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
/** Whole numbers, little end first: `[value, bytes], …`. */
const pack = (...parts) => {
  const out = new DataView(new ArrayBuffer(parts.reduce((s, [, size]) => s + size, 0)));
  let at = 0;
  for (const [value, size] of parts) {
    if (size === 2) out.setUint16(at, value, true);
    else out.setUint32(at, value, true);
    at += size;
  }
  return out.buffer;
};

/** An archive to put files in one by one: `await add(name, content)` with text or a Blob, then `end()`, which gives a Blob. */
export class Zip {
  #parts = [];
  #list = [];
  #size = 0;
  async add(name, content) {
    const blob = new Blob([content]);
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const path = new TextEncoder().encode(name);
    // Version 2.0, names in UTF-8, stored, and the first day that the format knows: the time of saving is nobody's business.
    const about = [[20, 2], [0x800, 2], [0, 2], [0, 2], [0x21, 2], [crc, 4], [blob.size, 4], [blob.size, 4], [path.length, 2], [0, 2]];
    const at = this.#size;
    this.#list.push(pack([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), path);
    this.#parts.push(pack([0x04034b50, 4], ...about), path, blob);
    this.#size += 30 + path.length + blob.size;
    if (this.#size > 0xf0000000 || this.#list.length > 2 * 65000) throw new RangeError("That is more than one ZIP file holds. Make it shorter, smaller, or with fewer frames a second.");
  }
  end() {
    const size = this.#list.reduce((s, it) => s + it.byteLength, 0);
    const n = this.#list.length / 2;
    return new Blob([...this.#parts, ...this.#list, pack([0x06054b50, 4], [0, 2], [0, 2], [n, 2], [n, 2], [size, 4], [this.#size, 4], [0, 2])], { type: "application/zip" });
  }
}
