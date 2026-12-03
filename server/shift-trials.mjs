import { z } from 'zod';
import { commitRuns, identifySubmission } from './run-receipts.mjs';

const text = length => z.string().trim().min(1).max(length);
const units = z.number().int().nonnegative();
const instant = z.iso.datetime({ offset: true }).refine(s => {
  const ms = Date.parse(s);
  return Number.isFinite(ms) && new Date(ms).getUTCFullYear() >= 1 && new Date(ms).getUTCFullYear() <= 9999;
}, '计划时间超出可记录范围。').transform(s => new Date(s).toISOString());
const shiftReference = z.string().max(200).transform(s => s.normalize('NFKC').trim()).pipe(text(100));
const createBody = z.object({
  pilotId: text(80),
  shiftRef: shiftReference,
  plannedStart: instant,
  basis: z.enum(['nominal', 'conservative']),
  baselineUnits: units,
  baselineSource: text(240),
  requestKey: z.string().uuid(),
}).strict();
const actualBody = z.object({
  actualUnits: units,
  availableUnits: units,
  sourceNote: text(240),
  conditions: z.enum(['matched', 'changed']),
  deviationNote: z.string().trim().max(240).default(''),
  requestKey: z.string().uuid(),
}).strict().refine(s => s.actualUnits <= s.availableUnits, {
  path: ['availableUnits'], message: '该班可供交付件数必须大于或等于实际完成件数。',
}).refine(s => s.conditions !== 'changed' || s.deviationNote.length > 0, {
  path: ['deviationNote'], message: '请说明发生变化的线路、设备、作业时间或现场条件。',
});
const listQuery = z.object({ page: z.coerce.number().int().min(1).max(1e6).default(1), pilotId: text(80).optional(), shiftRef: shiftReference.optional() });
const historyQuery = listQuery.pick({ page: true }).extend({
  throughVersion: z.string().regex(/^\d+$/).pipe(z.coerce.number().int().nonnegative()).optional(),
}).strict();
const correctionBody = actualBody.safeExtend({ expectedVersion: z.number().int().positive(), reason: text(240) });
const reject = (status, code, message) => Object.assign(new Error(message), { status, code });

function readTrial(row) {
  const trial = JSON.parse(row.record);
  trial.actualVersion ??= trial.status === 'closed' ? 1 : 0;
  return trial;
}

function compare(trial, actual) {
  const modelErrorUnits = trial.predictedUnits - actual.actualUnits;
  const baselineErrorUnits = trial.baselineUnits - actual.actualUnits;
  const actualMetTarget = actual.actualUnits >= trial.targetUnits;
  return {
    modelErrorUnits, baselineErrorUnits,
    modelAbsErrorUnits: Math.abs(modelErrorUnits),
    baselineAbsErrorUnits: Math.abs(baselineErrorUnits),
    modelFalsePass: !actualMetTarget && trial.predictedUnits >= trial.targetUnits,
    baselineFalsePass: !actualMetTarget && trial.baselineUnits >= trial.targetUnits,
    actualMetTarget,
    demandLimited: actual.actualUnits === actual.availableUnits || actual.availableUnits < trial.targetUnits,
  };
}

export function mountShiftTrials(app, { db, route, project, id, now, ok, audit }) {
  const base = '/api/v1/projects/:id/shift-trials';
  app.use(base, (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  const findPilot = db.prepare('SELECT report FROM field_pilots WHERE projectId=? AND id=?');
  const findTrial = db.prepare('SELECT record FROM shift_trials WHERE projectId=? AND id=?');
  const existingRef = db.prepare('SELECT 1 FROM shift_trials WHERE projectId=? AND shiftRef=?');
  const insert = db.prepare('INSERT INTO shift_trials(id,projectId,pilotId,shiftRef,createdAt,status,record) VALUES(?,?,?,?,?,?,?)');
  const close = db.prepare("UPDATE shift_trials SET status='closed',record=? WHERE projectId=? AND id=? AND status='frozen'");
  const revise = db.prepare("UPDATE shift_trials SET record=? WHERE projectId=? AND id=? AND status='closed' AND COALESCE(json_extract(record,'$.actualVersion'),1)=?");
  const addCorrection = db.prepare('INSERT INTO shift_trial_corrections(id,projectId,trialId,version,createdAt,record) VALUES(?,?,?,?,?,?)');
  const correctionPage = db.prepare('SELECT record FROM shift_trial_corrections WHERE projectId=? AND trialId=? AND version<=? ORDER BY version DESC LIMIT ? OFFSET ?');

  function load(projectId, trialId) {
    const row = findTrial.get(projectId, trialId);
    if (!row) throw reject(404, 'TRIAL_NOT_FOUND', '当前项目中没有这份班次验证记录。');
    return readTrial(row);
  }
  app.get(base, route((req, res) => {
    const p = project(req, req.params.id);
    const { page, pilotId, shiftRef } = listQuery.parse(req.query);
    const where = ' FROM shift_trials WHERE projectId=?' + (pilotId ? ' AND pilotId=?' : '') + (shiftRef ? ' AND shiftRef=?' : '');
    const params = [p.id];
    if (pilotId) params.push(pilotId);
    if (shiftRef) params.push(shiftRef);
    const total = db.prepare('SELECT count(*) n' + where).get(...params).n;
    const limit = 12;
    const rows = db.prepare('SELECT record' + where + ' ORDER BY createdAt DESC,id DESC LIMIT ? OFFSET ?')
      .all(...params, limit, (page - 1) * limit);
    ok(res, rows.map(readTrial), { page, limit, total, pages: Math.ceil(total / limit), serverNow: now() });
  }));
  app.get(base + '/:trialId', route((req, res) => {
    const p = project(req, req.params.id);
    ok(res, load(p.id, req.params.trialId), { serverNow: now() });
  }));
  const corrections = base + '/:trialId/corrections';
  app.get(corrections, route((req, res) => {
    const { page, throughVersion } = historyQuery.parse(req.query);
    const limit = 12;
    db.exec('BEGIN');
    let version, rows;
    try {
      const p = project(req, req.params.id);
      const trial = load(p.id, req.params.trialId);
      version = Math.min(throughVersion ?? trial.actualVersion, trial.actualVersion);
      rows = correctionPage.all(p.id, trial.id, version, limit, (page - 1) * limit);
    } finally { db.exec('ROLLBACK'); }
    // Version 1 is the original observation. Every later version commits exactly one entry.
    const total = Math.max(version - 1, 0);
    ok(res, rows.map(row => JSON.parse(row.record)), { page, limit, total, pages: Math.ceil(total / limit), throughVersion:version, serverNow:now() });
  }));

  function write(req, res, operation, schema, action) {
    // Check access inside the write transaction on every attempt, including receipt replays.
    const { requestKey, ...body } = schema.parse(req.body);
    const receipt = identifySubmission(req.params.id, req.user.id, operation, requestKey, body);
    const result = commitRuns(receipt, () => project(req, req.params.id), p => action(p, body));
    ok(res.status(result.replayed ? 200 : 201), result.data, { serverNow: now() });
  }
  app.post(base, route((req, res) => write(req, res, 'shift-trial.freeze', createBody, (p, body) => {
    const row = findPilot.get(p.id, body.pilotId);
    if (!row) throw reject(404, 'PILOT_NOT_FOUND', '请从当前项目的已归档评估中选择来源。');
    const pilot = JSON.parse(row.report);
    const cap = pilot.capacity;
    const predictedUnits = cap?.[body.basis]?.units;
    const targetUnits = cap?.inputs?.targetUnits;
    const shiftMinutes = cap?.inputs?.shiftMinutes;
    if (!['meets', 'sensitive', 'shortfall'].includes(cap?.status) ||
        !Number.isSafeInteger(predictedUnits) || predictedUnits < 0 ||
        !Number.isSafeInteger(targetUnits) || targetUnits <= 0 || !Number.isFinite(shiftMinutes) || shiftMinutes <= 0 || shiftMinutes > 1440)
      throw reject(422, 'PILOT_NOT_QUALIFIED', '这份归档缺少完整产能预测，请先补齐工单依据和周转条件。');
    if (existingRef.get(p.id, body.shiftRef))
      throw reject(409, 'SHIFT_REF_EXISTS', '本项目已登记相同的班次编号，请打开原记录。');
    const createdAt = now();
    const startMs = Date.parse(body.plannedStart);
    if (startMs <= Date.parse(createdAt))
      throw reject(422, 'SHIFT_ALREADY_STARTED', '班次已开始，请选择尚未开班的班次并提前冻结预测。');
    const plannedEnd = new Date(startMs + Math.ceil(shiftMinutes * 60000));
    if (plannedEnd.getUTCFullYear() > 9999) throw reject(422, 'SHIFT_TIME_RANGE', '班次结束时间超出可记录范围。');
    const record = {
      schema: 'relverify3d.shift-trial.v1', id: id(), projectId: p.id,
      pilotId: pilot.id, pilotName: pilot.name, runId: pilot.run.id,
      pilotCreatedAt: pilot.createdAt, engineVersion: pilot.run.engineVersion, geometryHash: pilot.run.geometryHash,
      createdAt, frozenBy: req.user.id, status: 'frozen', shiftRef: body.shiftRef,
      plannedStart: body.plannedStart, plannedEnd: plannedEnd.toISOString(),
      basis: body.basis, predictedUnits, targetUnits, shiftMinutes,
      baselineUnits: body.baselineUnits, baselineSource: body.baselineSource,
      actualVersion: 0, actual: null, comparison: null,
    };
    insert.run(record.id, p.id, pilot.id, body.shiftRef, createdAt, record.status, JSON.stringify(record));
    audit(req.user.id, 'shift-trial.freeze', record.id, p.id);
    return record;
  })));
  app.post(base + '/:trialId/actual', route((req, res) => {
    const trialId = req.params.trialId;
    return write(req, res, 'shift-trial.actual.' + trialId, actualBody, (p, body) => {
      const trial = load(p.id, trialId);
      if (trial.status !== 'frozen')
        throw reject(409, 'TRIAL_CLOSED', '此班次已登记实绩并封存。');
      const recordedAt = now();
      if (Date.parse(recordedAt) < Date.parse(trial.plannedEnd))
        throw reject(409, 'SHIFT_NOT_ENDED', '请在计划班次结束后登记整班实际交付量。');
      const actual = { ...body, recordedAt, recordedBy: req.user.id };
      const record = { ...trial, status: 'closed', actualVersion: 1, actual, comparison: compare(trial, actual) };
      close.run(JSON.stringify(record), p.id, trialId);
      audit(req.user.id, 'shift-trial.close', record.id, p.id);
      return record;
    });
  }));
  app.post(corrections, route((req, res) => {
    const { trialId } = req.params;
    return write(req, res, 'shift-trial.correct.' + trialId, correctionBody, (p, { expectedVersion, reason, ...values }) => {
      const trial = load(p.id, trialId);
      if (trial.status !== 'closed')
        throw reject(409, 'TRIAL_NOT_CLOSED', '请先完成班次实绩登记，再提交更正。');
      if (trial.actualVersion !== expectedVersion)
        throw reject(409, 'TRIAL_VERSION_CONFLICT', '该班次已有新版本，请刷新并核对最新实绩后再提交。');
      if (Object.entries(values).every(([key, value]) => value === (trial.actual[key] ?? '')))
        throw reject(409, 'CORRECTION_UNCHANGED', '更正内容与当前台账一致，请核对需要更正的字段。');
      const recordedAt = now(), recordedBy = req.user.id;
      const actual = { ...values, recordedAt, recordedBy };
      const comparison = compare(trial, actual);
      const version = expectedVersion + 1;
      const entry = {
        id: id(), projectId: p.id, trialId, version, previousVersion: expectedVersion,
        reason, recordedAt, recordedBy,
        before: { actual: trial.actual, comparison: trial.comparison }, after: { actual, comparison },
      };
      const record = { ...trial, actualVersion: version, actual, comparison };
      const updated = revise.run(JSON.stringify(record), p.id, trialId, expectedVersion);
      if (updated.changes !== 1) throw reject(409, 'TRIAL_VERSION_CONFLICT', '该班次版本已变化，请重新核对。');
      addCorrection.run(entry.id, p.id, trialId, version, recordedAt, JSON.stringify(entry));
      audit(recordedBy, 'shift-trial.correct', trialId, p.id);
      return record;
    });
  }));
}
