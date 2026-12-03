import { createHash } from 'node:crypto';
import { z } from 'zod';
import { assessShiftCapacity, assessFieldSamples } from '../dist/shift-capacity.js';

const shiftInputs = z.object({
  mode: z.enum(['single', 'repeat']),
  shiftMinutes: z.number(),
  reserveMinutes: z.number(),
  unitsPerOrder: z.number(),
  targetUnits: z.number(),
  resetSeconds: z.number().nullable().optional(),
  delayPercent: z.number(),
}).strict();
const timeSample = z.object({
  orderSeconds: z.number().positive(),
  resetSeconds: z.number().nonnegative().nullable().optional(),
}).strict();
const assessment = z.object({
  name: z.string().trim().min(1).max(100),
  runId: z.string().min(1).max(80),
  inputs: shiftInputs,
  samples: z.array(timeSample).max(50).default([]),
  sourceNote: z.string().trim().max(240).default(''),
  requestKey: z.string().uuid().optional(),
}).strict();
const pagination = z.object({ page: z.coerce.number().int().min(1).max(1e6).default(1) });
const runLookup = pagination.extend({ runId: z.string().min(1).max(80).optional() });
const problem = (status, message) => Object.assign(new Error(message), { status });

export function mountFieldPilots(app, { db, route, project, parse, id, now, ok, audit }) {
  const base = '/api/v1/projects/:id/field-pilots';
  const runs = " FROM runs WHERE projectId=? AND status='completed' AND json_extract(config,'$.device') IN ('robot','car','drone')";
  const history = ' FROM field_pilots WHERE projectId=?';
  function list(res, from, args, columns, limit, page) {
    const total = db.prepare('SELECT count(*) n' + from).get(...args).n;
    const rows = db.prepare('SELECT ' + columns + from + ' ORDER BY createdAt DESC,id DESC LIMIT ? OFFSET ?')
      .all(...args, limit, (page - 1) * limit);
    ok(res, rows, { page, limit, total, pages: Math.ceil(total / limit) });
  }
  app.get('/api/v1/projects/:id/pilot-runs', route((req, res) => {
    const p = project(req, req.params.id);
    const { page, runId } = runLookup.parse(req.query);
    list(res, runs + (runId ? ' AND id=?' : ''), runId ? [p.id, runId] : [p.id],
      "id,name,status,finishedAt,json_extract(config,'$.device') device", 25, page);
  }));
  app.get(base, route((req, res) => {
    const p = project(req, req.params.id);
    list(res, history, [p.id], 'id,name,runId,createdAt', 12, pagination.parse(req.query).page);
  }));
  app.get(base + '/:pilotId', route((req, res) => {
    const p = project(req, req.params.id);
    const saved = db.prepare('SELECT report' + history + ' AND id=?').get(p.id, req.params.pilotId);
    if (!saved) throw problem(404, '本项目没有这份评估。');
    ok(res, JSON.parse(saved.report));
  }));

  // Keep execution configuration, station observations and handover evidence. Large
  // replay/telemetry streams are not used to compute the capacity of a completed job.
  const source = db.prepare(`SELECT id,name,status,config,finishedAt,
    json_remove(result,'$.trajectory','$.telemetry','$.events') AS result FROM runs WHERE projectId=? AND id=?`);
  const previous = db.prepare('SELECT fingerprint,report' + history + ' AND actor=? AND requestKey=?');
  const insert = db.prepare(`INSERT INTO field_pilots(id,projectId,runId,name,actor,requestKey,fingerprint,createdAt,report)
    VALUES(?,?,?,?,?,?,?,?,?)`);
  function evaluate(save) {
    return route((req, res) => {
      const p = project(req, req.params.id);
      const { requestKey, ...data } = assessment.parse(req.body);
      if (data.samples.length && !data.sourceNote) throw problem(422, '请注明现场计时的工位、日期或记录编号。');
      if (save && !requestKey) throw problem(422, '归档请求缺少请求编号。');
      const fingerprint = createHash('sha256').update(JSON.stringify(data)).digest('hex');
      // Lock before checking the receipt so two server processes sharing one DB also
      // agree on retries. The temporary preview only needs a snapshot of one run.
      if (save) db.exec('BEGIN IMMEDIATE');
      let report;
      let created = false;
      try {
        const old = save && previous.get(p.id, req.user.id, requestKey);
        if (old) {
          if (old.fingerprint !== fingerprint) throw problem(409, '该请求编号已用于另一份评估。');
          report = JSON.parse(old.report);
        } else {
          const run = parse(source.get(p.id, data.runId));
          if (!run) throw problem(404, '所选实验不属于当前项目或已删除。');
          if (save && ['queued', 'running'].includes(run.status)) throw problem(409, '实验仍在运行，待结束后再归档。');
          const capacity = assessShiftCapacity(run, data.inputs);
          report = {
            schema: 'relverify3d.field-pilot.v1', id: save ? id() : null,
            createdAt: now(), name: data.name, project: { id: p.id, name: p.name },
            run: { id: run.id, name: run.name, config: run.config, finishedAt: run.finishedAt,
              engineVersion: run.result?.engineVersion ?? null, geometryHash: run.result?.world?.geometryHash ?? null },
            capacity, field: assessFieldSamples(capacity, data.samples),
            samples: data.samples, sourceNote: data.sourceNote,
          };
          if (save) {
            insert.run(report.id, p.id, run.id, data.name, req.user.id, requestKey, fingerprint, report.createdAt, JSON.stringify(report));
            audit(req.user.id, 'field-pilot.create', data.name, p.id);
            created = true;
          }
        }
        if (save) db.exec('COMMIT');
      } catch (error) {
        if (save) db.exec('ROLLBACK');
        throw error;
      }
      if (created) res.status(201);
      ok(res, report);
    });
  }
  app.post(base + '/preview', evaluate(false));
  app.post(base, evaluate(true));
}
