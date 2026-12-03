/** Replay immutable persisted observations; never interpolate task evidence. */
const indexes = new WeakMap();
const finiteTime = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;

// First item strictly after time. Selecting the preceding item preserves the
// original last-record-at-a-duplicate-timestamp behavior.
function upperBound(rows, time) {
  let low = 0, high = rows.length;
  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if (rows[middle].t <= time) low = middle + 1;
    else high = middle;
  }
  return low;
}

function chronological(rows) {
  const copy = Array.isArray(rows) ? rows.filter((row) => finiteTime(row?.t)) : [];
  if (copy.some((row, i) => i > 0 && row.t < copy[i - 1].t))
    copy.sort((a, b) => a.t - b.t);
  return copy;
}

/** Actual recorded duration, not an inferred engine limit. */
export function replayDuration(resultOrFrames) {
  const rows = Array.isArray(resultOrFrames) ? resultOrFrames : resultOrFrames?.trajectory;
  if (!Array.isArray(rows)) return 0;
  return rows.reduce((maximum, row) => finiteTime(row?.t) ? Math.max(maximum, row.t) : maximum, 0);
}

export function clampReplayTime(time, duration) {
  const end = finiteTime(duration) ? duration : 0;
  if (time === Infinity) return end;
  return typeof time === "number" && Number.isFinite(time) ? Math.max(0, Math.min(end, time)) : 0;
}

function createIndex(result, frames) {
  const index = {
    result,
    frames: chronological(frames),
    events: chronological(result.events),
    telemetry: chronological(result.telemetry),
    goals: new Map((result.world?.goals || []).map((goal) => [goal.id, goal])),
    eventEnd: -1,
    log: [],
  };
  indexes.set(frames, index);
  return index;
}

export function prepareReplay(result) {
  let distance = 0,
    previous = result.world?.start;
  const frames = chronological(result.trajectory).map((p) => {
    if (previous && p.pos) distance += Math.hypot(...p.pos.map((v, i) => v - previous[i]));
    previous = p.pos;
    return {
      ...p,
      distance: Number.isFinite(p.distance) ? p.distance : distance,
      distanceSource: Number.isFinite(p.distance) ? "recorded" : "sampled",
    };
  });
  createIndex(result, frames);
  return frames;
}
export function replayStateAt(result, frames, time, playing = false) {
  if (!Array.isArray(frames) || !frames.length) return null;
  const cached = indexes.get(frames);
  const index = cached?.result === result ? cached : createIndex(result, frames);
  const rows = index.frames;
  if (!rows.length) return null;
  const seek = clampReplayTime(time, rows.at(-1).t);
  const p = rows[Math.max(0, upperBound(rows, seek) - 1)];
  if (!p) return null;
  const ended = seek >= rows.at(-1).t;
  const eventEnd = upperBound(index.events, p.t);
  if (eventEnd !== index.eventEnd) {
    index.log = index.events.slice(0, eventEnd);
    index.eventEnd = eventEnd;
  }
  const observation = index.telemetry[upperBound(index.telemetry, p.t) - 1];
  return {
    ...p,
    target: p.targetId ? index.goals.get(p.targetId) || null : null,
    status: ended ? result.metrics?.status : playing ? "running" : "paused",
    log: index.log,
    minClearance:
      p.minClearance ??
      observation?.clearance ??
      Infinity,
    ended,
  };
}
