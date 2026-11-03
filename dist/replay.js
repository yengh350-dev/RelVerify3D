/** Replay only persisted observations; legacy frames expose sampled distance. */
export function prepareReplay(result) {
  let distance = 0,
    previous = result.world.start;
  const frames = result.trajectory.map((p) => {
    distance += Math.hypot(...p.pos.map((v, i) => v - previous[i]));
    previous = p.pos;
    return {
      ...p,
      distance: Number.isFinite(p.distance) ? p.distance : distance,
      distanceSource: Number.isFinite(p.distance) ? "recorded" : "sampled",
    };
  });
  return frames;
}
export function replayStateAt(result, frames, time, playing = false) {
  let i = 0;
  while (i < frames.length - 1 && frames[i + 1].t <= time) i++;
  const p = frames[i];
  if (!p) return null;
  const ended = time >= frames.at(-1).t;
  return {
    ...p,
    status: ended ? result.metrics.status : playing ? "running" : "paused",
    log: result.events.filter((e) => e.t <= p.t),
    minClearance:
      p.minClearance ??
      result.telemetry.filter((v) => v.t <= p.t).at(-1)?.clearance ??
      Infinity,
    ended,
  };
}
