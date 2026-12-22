// @ts-check
/** @typedef {{elapsed:number, traffic:number, loopT:number}} FrameTime */
/** @param {number} period */
export function createFrameClock(period) {
  if (!Number.isFinite(period) || period <= 0) throw RangeError('period');
  let elapsed = 0, traffic = 0;
  /** @param {number} [time] @returns {FrameTime} */
  function sample(time = elapsed) {
    return { elapsed:time, traffic, loopT:time % period };
  }
  /** @param {number} dt */
  function advance(dt) {
    elapsed += dt;
    traffic += dt;
    return sample();
  }
  return {
    advance, sample,
    get elapsed() { return elapsed; },
    /** @param {number} t */
    seek(t) { elapsed = t; }
  };
}

/** @param {number} elevation */
export function lanternDusk(elevation) {
  return Math.max(0, 1 - Math.abs(elevation - 1) / 6);
}
