// Deterministic seeded RNG (mulberry32). The same seed always produces the
// same hit rolls, so screenshot scenes and replays are reproducible; a normal
// game seeds itself from the clock at launch.

export function makeRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    /** Integer in [0, n). */
    int(n) {
      return Math.floor(this.next() * n);
    },
    /** A d100 roll: true when it lands at or under `chance` percent. */
    roll(chance) {
      return this.next() * 100 < chance;
    },
  };
}
