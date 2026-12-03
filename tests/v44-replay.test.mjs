import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareReplay, replayStateAt, replayDuration, clampReplayTime } from '../dist/replay.js';

const fixture = () => ({
  world: { start: [0, 0, 0], goals: [{ id: 'T1', pos: [2, 0, 0] }] },
  metrics: { status: 'timeout' },
  trajectory: [
    { t: 0, pos: [0, 0, 0], targetId: 'T1', completed: [] },
    { t: 1, pos: [1, 0, 0], targetId: 'T1', completed: [], operationPhase: 'service', serviceRemaining_s: 2 },
    { t: 2, pos: [2, 0, 0], completed: ['T1'], operationPhase: 'complete', distance: 2.3 },
  ],
  events: [{ t: 0, text: 'start' }, { t: 1.5, text: 'observed event' }],
  telemetry: [{ t: 0, clearance: 0.8 }, { t: 1, clearance: 0.4 }, { t: 2, clearance: 0.6 }],
});

function reference(result, frames, time, playing) {
  let i = 0;
  while (i < frames.length - 1 && frames[i + 1].t <= time) i++;
  const p = frames[i];
  return { ...p,
    target: p.targetId ? result.world.goals.find(g => g.id === p.targetId) || null : null,
    status: time >= frames.at(-1).t ? result.metrics.status : playing ? 'running' : 'paused',
    log: result.events.filter(e => e.t <= p.t),
    minClearance: p.minClearance ?? result.telemetry.filter(v => v.t <= p.t).at(-1)?.clearance ?? Infinity,
    ended: time >= frames.at(-1).t,
  };
}

test('random forward and backward seeks match persisted-observation reference', () => {
  const result = fixture();
  result.trajectory = Array.from({ length: 1200 }, (_, i) => ({ t: i / 5, pos: [i / 20, 0, 0], distance: i / 20, targetId: i % 7 ? 'T1' : undefined, completed: [] }));
  result.events = Array.from({ length: 25 }, (_, i) => ({ t: i * 9, text: String(i) }));
  result.telemetry = Array.from({ length: 600 }, (_, i) => ({ t: i * 0.4, clearance: 0.12 + i / 1000 }));
  const frames = prepareReplay(result);
  let seed = 137;
  for (let i = 0; i < 200; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const t = seed / 2 ** 32 * 250;
    assert.deepEqual(replayStateAt(result, frames, t, !!(i % 2)), reference(result, frames, t, !!(i % 2)));
  }
});

test('seeking does not interpolate task completion, service state or clearance', () => {
  const result = fixture(), frames = prepareReplay(result);
  const state = replayStateAt(result, frames, 1.8, false);
  assert.equal(state.t, 1);
  assert.equal(state.operationPhase, 'service');
  assert.equal(state.serviceRemaining_s, 2);
  assert.deepEqual(state.completed, []);
  assert.equal(state.log.length, 1);
  assert.equal(state.minClearance, 0.4);
  assert.equal(state.target.id, 'T1');
});

test('duplicate timestamps select the last frame and include all equal-time events', () => {
  const result = fixture();
  result.trajectory.splice(2, 0, { t: 1, pos: [1.1, 0, 0], marker: 'last duplicate' });
  result.events = [{ t: 1, text: 'a' }, { t: 1, text: 'b' }];
  result.telemetry = [{ t: 1, clearance: 0.5 }, { t: 1, clearance: 0.3 }];
  const state = replayStateAt(result, prepareReplay(result), 1);
  assert.equal(state.marker, 'last duplicate');
  assert.equal(state.log.length, 2);
  assert.equal(state.minClearance, 0.3);
});

test('empty and missing trajectories produce no replay state and zero duration', () => {
  const result = { world: {}, metrics: {} };
  assert.deepEqual(prepareReplay(result), []);
  assert.equal(replayStateAt(result, [], 0), null);
  assert.equal(replayStateAt(result, null, 0), null);
  assert.equal(replayDuration(result), 0);
});

test('seek helpers clamp invalid, negative and beyond-end times', () => {
  assert.equal(clampReplayTime(-3, 2), 0);
  assert.equal(clampReplayTime(NaN, 2), 0);
  assert.equal(clampReplayTime(-Infinity, 2), 0);
  assert.equal(clampReplayTime(Infinity, 2), 2);
  assert.equal(clampReplayTime(9, 2), 2);
  assert.equal(clampReplayTime('1', 2), 0);
  assert.equal(clampReplayTime(1, -1), 0);
  assert.equal(replayDuration([{ t: 3 }, { t: NaN }, { t: 1 }, { t: -5 }]), 3);
  const r = fixture(), f = prepareReplay(r);
  assert.equal(replayStateAt(r, f, NaN).t, 0);
  assert.equal(replayStateAt(r, f, Infinity).status, 'timeout');
  assert.equal(replayStateAt(r, f, 1, true).status, 'running');
});

test('history keeps measured distance, estimates missing distance and does not invent targets', () => {
  const result = fixture();
  delete result.trajectory[1].targetId;
  delete result.events;
  delete result.telemetry;
  const frames = prepareReplay(result);
  assert.equal(frames[1].distance, 1);
  assert.equal(frames[1].distanceSource, 'sampled');
  assert.equal(frames[2].distance, 2.3);
  assert.equal(frames[2].distanceSource, 'recorded');
  const state = replayStateAt(result, frames, 1);
  assert.equal(state.target, null);
  assert.equal(state.minClearance, Infinity);
  assert.deepEqual(state.log, []);
});

test('preparation and random seeks leave deeply frozen source evidence unchanged', () => {
  const result = fixture();
  const before = JSON.stringify(result);
  const freeze = x => { if (x && typeof x === 'object') { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
  freeze(result);
  const frames = prepareReplay(result);
  for (const t of [2, 0, 1.5, 0.5, 3]) replayStateAt(result, frames, t);
  assert.equal(JSON.stringify(result), before);
});

test('out-of-order imported records are indexed chronologically without changing source order', () => {
  const result = fixture();
  result.trajectory.reverse(); result.events.reverse(); result.telemetry.reverse();
  const frames = prepareReplay(result);
  assert.deepEqual(frames.map(p => p.t), [0, 1, 2]);
  assert.deepEqual(result.trajectory.map(p => p.t), [2, 1, 0]);
  assert.equal(replayStateAt(result, frames, 1).minClearance, 0.4);
  assert.equal(replayStateAt(result, frames, 2).log.length, 2);
});

test('repeated rendering within one event interval reuses the immutable event prefix', () => {
  const result = fixture(), frames = prepareReplay(result);
  const a = replayStateAt(result, frames, 0);
  const b = replayStateAt(result, frames, 1.2);
  assert.equal(a.log, b.log);
  const end = replayStateAt(result, frames, 2);
  assert.notEqual(end.log, b.log);
  assert.deepEqual(replayStateAt(result, frames, 0).log, a.log);
});

test('large trajectory selection reads logarithmically many timestamps after indexing', () => {
  const result = fixture();
  result.trajectory = Array.from({ length: 100000 }, (_, i) => ({ t: i / 5, pos: [i, 0, 0] }));
  const frames = prepareReplay(result);
  let reads = 0;
  for (const frame of frames) {
    const t = frame.t;
    Object.defineProperty(frame, 't', { get: () => { reads++; return t; }, enumerable: true });
  }
  const last = replayStateAt(result, frames, 19999.8);
  assert.equal(last.pos[0], 99999);
  assert.ok(reads < 30, `expected fewer than 30 frame timestamp reads, got ${reads}`);
});
