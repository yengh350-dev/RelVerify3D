// UTF-8 version header, then one JSON tuple and newline for each saved frame.
// New or unrelated object keys do not change the v1 comparison contract.
export const REPLAY_SCHEMA = 'relverify3d.replay-samples.v1';
export const REPLAY_HEADER = REPLAY_SCHEMA + '\n';
const fields = ['t','pos','heading','speed','distance','minClearance','joints','carrying','gripperClosed',
  'armPhaseName','payloadPosition','completed','targetId','operationPhase','serviceRemaining_s','serviceTime_s',
  'waitTime_s','zoneViolationTime_s','zoneViolationCount','speedLimit_mps','safetyStops','emergencyStops','replans'];

export function replayFrameLine(frame) {
  if (!Number.isFinite(frame?.t) || frame.t < 0 || !Array.isArray(frame.pos) || frame.pos.length !== 3 ||
      !frame.pos.every(Number.isFinite)) throw TypeError('轨迹帧缺少有效时刻或三维坐标。');
  return JSON.stringify(fields.map(k => frame[k] ?? null)) + '\n';
}
export function replaySignature(frameCount, sha256) {
  return {schema:REPLAY_SCHEMA,frameCount,sha256};
}
export function validReplaySignature(value) {
  return value?.schema === REPLAY_SCHEMA && Number.isSafeInteger(value.frameCount) && value.frameCount > 0 &&
    typeof value.sha256 === 'string' && /^[0-9a-f]{64}$/.test(value.sha256);
}
export async function measureReplay(frames) {
  if (!Array.isArray(frames) || !frames.length) throw TypeError('没有轨迹帧。');
  const bytes = new TextEncoder().encode(REPLAY_HEADER + frames.map(replayFrameLine).join(''));
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes));
  return replaySignature(frames.length,[...digest].map(byte=>byte.toString(16).padStart(2,'0')).join(''));
}
