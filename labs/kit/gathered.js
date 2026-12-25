// Dots that gather on a screen, as x, y, z triples: which of them are on it already.

export class Gathered {
  #sent = new Float32Array(0);
  /**
   * How many of the first `count` dots the last call had too, in the same places: only the rest have to be drawn. It is 0 where they are
   * another run's, even if that has as many.
   */
  known(xyz, count) {
    const [had, now] = [this.#sent, 3 * count];
    this.#sent = now > had.length ? new Float32Array(2 * now) : had;
    let same = this.had > now ? 0 : this.had;
    for (let i = 0; i < same; i++) if (had[i] !== xyz[i]) same = 0;
    if (this.#sent !== had) this.#sent.set(had.subarray(0, same));
    this.#sent.set(xyz.subarray(same, now), same);
    this.had = now;
    return same / 3;
  }
  had = 0;
}
