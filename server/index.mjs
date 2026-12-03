import express from "express";
import { mountShiftTrialReview } from "./shift-trial-review.mjs";
import { mountShiftTrials } from "./shift-trials.mjs";
import {mountFieldPilots} from "./field-pilots.mjs";
import { RELATION_SCENE_NAMES, RELATION_TASKS } from "../dist/relation-catalog.js";
import { projectOverview, shiftPage } from "./project-brief.mjs";
import { comparisonLimit } from "../dist/strategy-comparison.js";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync, writeFileSync, unlinkSync, existsSync } from "node:fs";
import { resolve, extname } from "node:path";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { auth, port, origin } from "./auth.mjs";
import { db, root, store, now, id, audit, parse, authSecret } from "./db.mjs";
import { identifySubmission, findReceipt, commitRuns } from "./run-receipts.mjs";
import { enqueue, cancel, cancelMany, jobStatus } from "./jobs.mjs";
import { sceneResources } from "./scene-resources.mjs";
import { FACILITIES, configuredWorld } from "../dist/scenario-config.js";
import { runPreflight } from "./preflight.mjs";
import { validateUploadedAsset } from "./asset-admission.mjs";
import {
  createScene,
  mutateScenario,
  parseQuery,
  runEpisode,
} from "../dist/engine.js";
import {
  DOMAINS,
  DEVICES,
  clearance,
  armIK,
} from "../dist/mission-engine.js";
import {
  testMode,
  testUser,
  returnUrl,
  localTestAllowed,
  openTestWorkspace,
  stopTestWorkspace,
  initializeTestUser,
} from "./test-workspace.mjs";
initializeTestUser();
const app = express();
if (testMode)
  app.use((req, res, next) => {
    if (!localTestAllowed(req))
      return fail(res, 403, "LOCAL_ONLY", "测试空间仅允许本机直接访问");
    next();
  });
app.disable("x-powered-by");
app.use((req, res, next) => {
  req.requestId = randomUUID();
  res.setHeader("X-Request-ID", req.requestId);
  next();
});
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'", "blob:"],
        workerSrc: ["'self'", "blob:"],
        fontSrc: ["'self'", "data:"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(
  "/api",
  rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);
app.use("/api", (req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const o = req.headers.origin;
    if (o && ![origin, `http://127.0.0.1:${port}`].includes(o))
      return fail(res, 403, "ORIGIN_REJECTED", "请求来源不被允许");
    if (!req.path.startsWith("/auth/") && req.headers["x-rv-client"] !== "web")
      return fail(res, 403, "CSRF_REJECTED", "缺少请求验证标识");
  }
  next();
});
// Accounts can only be created by bootstrap or an authenticated administrator.
app.use("/api/auth/sign-up", (req, res) =>
  fail(res, 403, "REGISTRATION_CLOSED", "请由管理员创建账号"),
);
app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json({ limit: "1mb" }));
const ok = (res, data, meta = {}) =>
  res.json({ data, meta, requestId: res.req.requestId });
function fail(res, status, code, message, details) {
  return res
    .status(status)
    .json({ error: { code, message, details }, requestId: res.req.requestId });
}
const route = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
    if (res.locals.continue) {
      res.locals.continue = false;
      next();
    }
  } catch (e) {
    next(e);
  }
};
const account = z.object({
  name: z.string().trim().min(1).max(60),
  email: z.email(),
  password: z.string().min(12).max(128),
});
let setupBusy = false;
app.get(
  "/api/v1/setup",
  route((req, res) =>
    ok(res, {
      required:
        !testMode && db.prepare("SELECT COUNT(*) n FROM user").get().n === 0,
      testEntry: !testMode && localTestAllowed(req),
    }),
  ),
);
app.post(
  "/api/v1/setup",
  rateLimit({ windowMs: 60_000, limit: 5 }),
  route(async (req, res) => {
    if (setupBusy || db.prepare("SELECT COUNT(*) n FROM user").get().n)
      return fail(res, 409, "ALREADY_CONFIGURED", "管理员已创建，请登录");
    setupBusy = true;
    try {
      const body = account.parse(req.body);
      const r = await auth.api.signUpEmail({ body });
      db.prepare("UPDATE user SET role=? WHERE id=?").run("admin", r.user.id);
      audit(r.user.id, "account.bootstrap", body.email);
      ok(res, { created: true });
    } finally {
      setupBusy = false;
    }
  }),
);
app.post(
  "/api/v1/test/enter",
  route(async (req, res) => {
    if (testMode || !localTestAllowed(req))
      return fail(res, 403, "LOCAL_ONLY", "测试入口仅允许本机直接访问");
    try {
      ok(res, { url: await openTestWorkspace(port, origin) });
    } catch (e) {
      fail(res, 503, "TEST_UNAVAILABLE", e.message);
    }
  }),
);
app.get("/api/v1/health", (req, res) =>
  ok(res, { status: "online", version: "4.15.0" }),
);
app.use("/api/v1", async (req, res, next) => {
  try {
    if (testMode) {
      req.user = testUser;
      req.session = { id: "local-test", expiresAt: null };
      return next();
    }
    const s = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    if (!s) return fail(res, 401, "UNAUTHENTICATED", "会话已过期，请重新登录");
    req.user = s.user;
    req.session = s.session;
    next();
  } catch (e) {
    next(e);
  }
});
app.use("/api/v1", (req, res, next) => {
  if (req.user.role === "viewer" && !["GET", "HEAD"].includes(req.method))
    return fail(res, 403, "READ_ONLY", "只读账号不能修改数据");
  next();
});
function admin(req) {
  if (req.user.role !== "admin")
    throw Object.assign(new Error("此操作需要管理员权限"), {
      status: 403,
      code: "FORBIDDEN",
    });
}
function projectPermissions(req, p, permission) {
  const canManage =
    req.user.role !== "viewer" &&
    (req.user.role === "admin" || p.owner === req.user.id);
  if (permission === undefined)
    permission = db
      .prepare(
        "SELECT permission FROM project_members WHERE projectId=? AND userId=?",
      )
      .get(p.id, req.user.id)?.permission;
  return {
    canManage,
    canEdit:
      req.user.role !== "viewer" && (canManage || permission === "editor"),
  };
}
function project(req, projectId) {
  const p = db.prepare("SELECT * FROM projects WHERE id=?").get(projectId);
  if (!p) throw Object.assign(new Error("项目不存在"), { status: 404 });
  const member = db
    .prepare(
      "SELECT permission FROM project_members WHERE projectId=? AND userId=?",
    )
    .get(p.id, req.user.id);
  if (p.owner !== req.user.id && req.user.role !== "admin" && !member)
    throw Object.assign(new Error("无权访问此项目"), { status: 403 });
  if (
    !["GET", "HEAD"].includes(req.method) &&
    p.owner !== req.user.id &&
    req.user.role !== "admin" &&
    member?.permission !== "editor"
  )
    throw Object.assign(new Error("此项目只有只读访问权限"), { status: 403 });
  return { ...p, ...projectPermissions(req, p, member?.permission ?? null) };
}
function ownedRow(req, table, rowId, columns = "*") {
  const row = db.prepare(`SELECT ${columns} FROM ${table} WHERE id=?`).get(rowId);
  if (!row) throw Object.assign(new Error("记录不存在"), { status: 404 });
  project(req, row.projectId);
  return row;
}
app.post(
  "/api/v1/examples",
  route((req, res) => {
    const key = "examples." + req.user.id;
    const previous = db
      .prepare("SELECT value FROM settings WHERE key=?")
      .get(key);
    if (previous) {
      let projectIds;
      try {
        projectIds = JSON.parse(previous.value).projectIds;
      } catch {}
      const stillExists = Array.isArray(projectIds)
        ? projectIds.some((pid) =>
            db
              .prepare("SELECT id FROM projects WHERE id=? AND owner=?")
              .get(pid, req.user.id),
          )
        : db
            .prepare(
              "SELECT id FROM projects WHERE owner=? AND name IN (?,?,?)",
            )
            .get(
              req.user.id,
              "仓储任务顺序研究",
              "能源设施空中巡检",
              "精密工位取放验证",
            );
      if (stillExists)
        return fail(
          res,
          409,
          "EXAMPLES_IMPORTED",
          "已有示例项目；可在项目空间继续使用",
        );
    }
    if (jobStatus().queued + 5 > 50)
      return fail(
        res,
        429,
        "QUEUE_FULL",
        "队列剩余容量不足，示例尚未创建，请稍后重试",
      );
    const created = [];
    db.exec("BEGIN");
    try {
      for (const [name, domain, description] of [
        [
          "仓储任务顺序研究",
          "warehouse",
          "比较直线贪心、逐点规划成本与整体任务顺序；结果由实际服务端计算。",
        ],
        ["能源设施空中巡检", "solar", "三维路径与尺度检查，飞行动力学未建模。"],
        [
          "精密工位取放验证",
          "workcell",
          "关节运动学和理想夹持阶段；不等同真实接触实验。",
        ],
      ]) {
        const pid = id();
        db.prepare("INSERT INTO projects VALUES(?,?,?,?,?,?,?)").run(
          pid,
          req.user.id,
          name,
          description,
          domain,
          now(),
          now(),
        );
        for (const ordering of domain === "warehouse"
          ? ["euclidean", "exact", "optimal"]
          : ["exact"]) {
          const c = {
              domain,
              device:
                domain === "solar"
                  ? "drone"
                  : domain === "workcell"
                    ? "arm"
                    : "robot",
              speed: 1,
              margin: 0.12,
              ordering,
              dynamic: false,
              mapId: 0,
            },
            sid = id(),
            rid = id();
          db.prepare("INSERT INTO scenarios VALUES(?,?,?,?,?,?)").run(
            sid,
            pid,
            name + " · " + ordering,
            JSON.stringify(c),
            now(),
            now(),
          );
          db.prepare(
            "INSERT INTO runs(id,projectId,scenarioId,name,status,config,createdAt) VALUES(?,?,?,?,?,?,?)",
          ).run(
            rid,
            pid,
            sid,
            name + " · " + ordering,
            "queued",
            JSON.stringify(c),
            now(),
          );
          created.push({ projectId: pid, runId: rid, config: c });
        }
      }
      db.prepare(
        "INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      ).run(
        key,
        JSON.stringify({
          createdAt: now(),
          projectIds: [...new Set(created.map((c) => c.projectId))],
        }),
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    for (const c of created) enqueue(c.runId, c.config);
    audit(req.user.id, "examples.import", "3 项目 / 5 次实际仿真实验");
    res.status(201);
    ok(res, { created });
  }),
);
app.get("/api/v1/me", (req, res) =>
  ok(res, {
    user: req.user,
    testMode,
    returnUrl: testMode ? returnUrl : undefined,
    session: { id: req.session.id, expiresAt: req.session.expiresAt },
  }),
);
const projectBody = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(1200).default(""),
  domain: z.enum(Object.keys(DOMAINS)),
});
app.get("/api/v1/projects", (req, res) => {
  const rows = db.prepare(`SELECT p.*, m.permission,
    (SELECT count(*) FROM runs WHERE projectId=p.id) runCount,
    (SELECT count(*) FROM assets WHERE projectId=p.id) assetCount
    FROM projects p LEFT JOIN project_members m ON m.projectId=p.id AND m.userId=?
    WHERE ? OR p.owner=? OR m.projectId IS NOT NULL ORDER BY p.updatedAt DESC,p.id DESC`)
    .all(req.user.id, Number(req.user.role === "admin"), req.user.id);
  ok(res, rows.map(({permission,...p}) => ({...p,...projectPermissions(req,p,permission)})));
});
app.post(
  "/api/v1/projects",
  route((req, res) => {
    const b = projectBody.parse(req.body),
      pid = id();
    db.prepare("INSERT INTO projects VALUES(?,?,?,?,?,?,?)").run(
      pid,
      req.user.id,
      b.name,
      b.description,
      b.domain,
      now(),
      now(),
    );
    audit(req.user.id, "project.create", b.name, pid);
    res.status(201);
    ok(res, project(req, pid));
  }),
);
const resultSummarySQL = (
  column = "result",
) => `CASE WHEN ${column} IS NULL THEN NULL ELSE json_object(
  'metrics',json_extract(${column},'$.metrics'), 'world',json_extract(${column},'$.world'),
  'engine',json_extract(${column},'$.engine'), 'engineVersion',json_extract(${column},'$.engineVersion'), 'step_s',json_extract(${column},'$.step_s'),
  'costModelHash',json_extract(${column},'$.costModelHash'), 'source',json_extract(${column},'$.source'), 'schemaVersion',json_extract(${column},'$.schemaVersion')) END`;
app.get(
  "/api/v1/projects/:id",
  route((req, res) => {
    const p = project(req, req.params.id);
    ok(res, {
      ...p,
      scenarios: db
        .prepare(
          "SELECT * FROM scenarios WHERE projectId=? ORDER BY updatedAt DESC",
        )
        .all(p.id)
        .map(parse),
      assets: db
        .prepare(
          "SELECT id,name,type,size,hash,createdAt,projectId FROM assets WHERE projectId=?",
        )
        .all(p.id),
      runs: db
        .prepare(
          `SELECT id,projectId,scenarioId,sourceRunId,name,status,progress,config,createdAt,finishedAt,error,
           ${resultSummarySQL()} AS result FROM runs WHERE projectId=? ORDER BY createdAt DESC,id DESC`,
        )
        .all(p.id)
        .map(parse),
    });
  }),
);
app.get("/api/v1/projects/:id/overview", route((req, res) => {
  const p = project(req, req.params.id);
  ok(res, projectOverview(db, p));
}));
app.get("/api/v1/projects/:id/handoff", route((req, res) => {
  const p = project(req, req.params.id);
  const {hours, cursor} = z.object({
    hours: z.enum(["8", "24", "72"]).default("8"),
    cursor: z.string().min(1).max(800).optional(),
  }).parse(req.query);
  ok(res, shiftPage(db, p, Number(hours), cursor));
}));
app.patch(
  "/api/v1/projects/:id",
  route((req, res) => {
    const p = project(req, req.params.id),
      b = projectBody.parse({ ...p, ...req.body });
    db.prepare(
      "UPDATE projects SET name=?,description=?,domain=?,updatedAt=? WHERE id=?",
    ).run(b.name, b.description, b.domain, now(), p.id);
    audit(req.user.id, "project.update", b.name, p.id);
    ok(res, project(req, p.id));
  }),
);
app.delete(
  "/api/v1/projects/:id",
  route(async (req, res) => {
    const p = project(req, req.params.id);
    projectOwner(req, p);
    await cancelMany(
      db
        .prepare("SELECT id FROM runs WHERE projectId=?")
        .all(p.id)
        .map((r) => r.id),
    );
    for (const a of db
      .prepare("SELECT file FROM assets WHERE projectId=?")
      .all(p.id))
      if (existsSync(resolve(store, "uploads", a.file)))
        unlinkSync(resolve(store, "uploads", a.file));
    db.prepare("DELETE FROM projects WHERE id=?").run(p.id);
    audit(req.user.id, "project.delete", p.name);
    ok(res, { deleted: true });
  }),
);
function projectOwner(req, p) {
  if (req.user.role !== "admin" && p.owner !== req.user.id)
    throw Object.assign(new Error("只有项目所有者或管理员可以管理成员"), {
      status: 403,
    });
}
app.get("/api/v1/directory", (req, res) =>
  ok(res, db.prepare("SELECT id,name,email,role FROM user").all()),
);
app.get(
  "/api/v1/projects/:id/members",
  route((req, res) => {
    const p = project(req, req.params.id);
    ok(
      res,
      db
        .prepare(
          "SELECT m.userId,m.permission,u.name,u.email FROM project_members m JOIN user u ON u.id=m.userId WHERE m.projectId=?",
        )
        .all(p.id),
    );
  }),
);
app.put(
  "/api/v1/projects/:id/members",
  route((req, res) => {
    const p = project(req, req.params.id);
    projectOwner(req, p);
    const b = z
      .object({ userId: z.string(), permission: z.enum(["viewer", "editor"]) })
      .parse(req.body);
    if (!db.prepare("SELECT id FROM user WHERE id=?").get(b.userId))
      return fail(res, 404, "NOT_FOUND", "成员不存在");
    db.prepare(
      "INSERT INTO project_members VALUES(?,?,?) ON CONFLICT(projectId,userId) DO UPDATE SET permission=excluded.permission",
    ).run(p.id, b.userId, b.permission);
    audit(req.user.id, "project.member", b.userId + " " + b.permission, p.id);
    ok(res, { updated: true });
  }),
);
app.delete(
  "/api/v1/projects/:id/members/:userId",
  route((req, res) => {
    const p = project(req, req.params.id);
    projectOwner(req, p);
    db.prepare(
      "DELETE FROM project_members WHERE projectId=? AND userId=?",
    ).run(p.id, req.params.userId);
    audit(req.user.id, "project.member.remove", req.params.userId, p.id);
    ok(res, { deleted: true });
  }),
);
app.get(
  "/api/v1/projects/:id/relation-checks",
  route((req, res) => {
    const p = project(req, req.params.id);
    const view = z.enum(["full", "summary"]).default("full").parse(req.query.view);
    if (view === "summary") {
      const page = z.coerce.number().int().min(1).max(1000000).default(1).parse(req.query.page);
      const limit = 12;
      const total = db.prepare("SELECT COUNT(*) AS n FROM relation_checks WHERE projectId=?").get(p.id).n;
      const rows = db.prepare(`SELECT id,projectId,name,config,createdAt,
        json_extract(result,'$.outcome') AS outcome,json_extract(result,'$.steps') AS steps
        FROM relation_checks WHERE projectId=? ORDER BY createdAt DESC,id DESC LIMIT ? OFFSET ?`)
        .all(p.id, limit, (page - 1) * limit);
      return ok(res, rows.map(parse), {page, limit, total});
    }
    ok(
      res,
      db
        .prepare(
          "SELECT * FROM relation_checks WHERE projectId=? ORDER BY createdAt DESC LIMIT 100",
        )
        .all(p.id)
        .map(parse),
    );
  }),
);
app.get("/api/v1/relation-checks/:id", route((req, res) => {
  ok(res, parse(ownedRow(req, "relation_checks", req.params.id)));
}));
app.post(
  "/api/v1/projects/:id/relation-checks",
  route((req, res) => {
    const p = project(req, req.params.id);
    const c = z
      .object({
        scene: z.enum(Object.keys(RELATION_SCENE_NAMES)),
        templateId: z.string().max(100).optional(),
        observationViews: z.array(z.string().regex(/^V(0[1-9]|1[0-2])$/)).min(1).max(12).optional(),
        sourceCheckId: z.string().min(1).max(100).optional(),
        change: z.enum([
          "none",
          "handover",
          "target-turned",
          "target-moved",
          "anchor-moved",
          "both-moved",
          "occluded",
          "removed",
          "random",
        ]),
        query: z.string().min(1).max(200),
        strategy: z.enum(["joint", "target", "coverage", "random", "stale"]),
        budget: z.number().int().min(1).max(12),
        seed: z.number().int().min(0).max(2147483647),
      })
      .parse(req.body);
    if (c.sourceCheckId && !db.prepare("SELECT 1 FROM relation_checks WHERE id=? AND projectId=?").get(c.sourceCheckId,p.id))
      return fail(res,422,"SOURCE_CHECK_MISMATCH","当前项目中没有该来源复核记录。");
    if (c.templateId && !RELATION_TASKS.some(t => t.id === c.templateId && t.config.scene === c.scene))
      return fail(res, 422, "RELATION_TEMPLATE_MISMATCH", "复核任务来源与所选场景不一致。");
    const q = parseQuery(c.query);
    if (q.error) return fail(res, 422, "QUERY_INVALID", q.error);
    const memory = createScene(c.scene),
      world =
        c.change === "none" ? memory : mutateScenario(memory, c.change, c.seed, q),
      rid = id();
    let result;
    try { result = runEpisode(memory, world, q, c.strategy, c.budget, c.seed, c.observationViews); }
    catch(e) {
      if (c.observationViews && e instanceof RangeError) return fail(res,422,"INVALID_OBSERVATION_VIEWS",e.message);
      throw e;
    }
    db.prepare("INSERT INTO relation_checks VALUES(?,?,?,?,?,?)").run(
      rid,
      p.id,
      c.query,
      JSON.stringify(c),
      JSON.stringify(result),
      now(),
    );
    audit(req.user.id, "relation.check", c.query, p.id);
    res.status(201);
    ok(
      res,
      parse(db.prepare("SELECT * FROM relation_checks WHERE id=?").get(rid)),
    );
  }),
);
const goal = z.object({
  service_s: z.number().min(0).max(120).optional(),
  after: z.array(z.string().min(1).max(10)).max(7).optional(),
  action: z.enum(["pick","place","inspect"]).optional(),
  id: z.string().trim().min(1).max(10),
  name: z.string().trim().min(1).max(60),
  pos: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
});
const configuration = z.object({
  arrivalTolerance_m: z.number().min(.005).max(.1).optional(),
  facility: z.enum(Object.keys(FACILITIES)).optional(),
  templateId: z.string().regex(/^[a-z0-9-]{1,64}$/).optional(),
  domain: z.enum(Object.keys(DOMAINS)),
  device: z.enum(Object.keys(DEVICES)),
  layout: z.enum(["legacy", "industrial-v1"]).default("legacy"),
  operationProfile: z.enum(["baseline", "shift", "maintenance"]).default("baseline"),
  speed: z.number().min(0.25).max(1.5).default(1),
  margin: z.number().min(0.02).max(0.6).default(0.12),
  ordering: z
    .enum(["exact", "euclidean", "learned", "optimal", "listed"])
    .default("optimal"),
  dynamic: z.boolean().default(false),
  mapId: z.number().int().min(0).max(299).default(0),
  goals: z.array(goal).min(1).max(8).optional(),
});
async function validateConfig(raw, {inspectGeometry=false} = {}) {
  const c = configuration.parse(raw);
  if (c.layout === "industrial-v1" && !["warehouse", "factory"].includes(c.domain))
    throw Object.assign(new Error("工业作业布局仅适用于仓储物流和工业生产"), {
      status: 422, code: "UNSUPPORTED_LAYOUT",
    });
  if (c.operationProfile !== "baseline" && c.layout !== "industrial-v1")
    throw Object.assign(new Error("作业工况需要工业作业布局；历史基础布局请选择几何基线。"), {
      status: 422, code: "UNSUPPORTED_OPERATION_PROFILE",
    });
  if (!DOMAINS[c.domain].devices.includes(c.device))
    throw Object.assign(new Error("此场景不支持所选设备"), { status: 422 });
  if (c.arrivalTolerance_m !== undefined && !["robot","drone"].includes(c.device))
    throw Object.assign(new Error("到站判定半径仅适用于移动机器人和无人机"),{status:422,code:"UNSUPPORTED_ARRIVAL_TOLERANCE"});
  if (c.device === "arm" && c.ordering !== "exact")
    throw Object.assign(
      new Error("机械臂按取放阶段固定执行顺序，仅支持固定顺序策略"),
      { status: 422, code: "UNSUPPORTED_ORDERING" },
    );
  if (c.device === "car" && !["exact", "euclidean", "listed"].includes(c.ordering))
    throw Object.assign(
      new Error(
        "无人车支持工单顺序、逐点或直线距离策略",
      ),
      { status: 422, code: "UNSUPPORTED_ORDERING" },
    );
  if (c.ordering === "learned" && c.domain !== "barn")
    throw Object.assign(new Error("学习模型仅支持 BARN 地图"), { status: 422 });
  const { map } = await sceneResources.load(c, { geometryOnly: true });
  const w = configuredWorld(c, map);
  if (["barn", "workcell"].includes(c.domain)) c.dynamic = false;
  if (c.domain !== "barn") c.mapId = 0;
  if (!inspectGeometry && c.ordering==='listed') {
    const finished=new Set();
    for (const g of w.goals) {
      const pending=(g.after ?? []).filter(id=>!finished.has(id));
      if (pending.length) throw Object.assign(Error(g.id+' 的前置站点 '+pending.join('、')+' 必须排在它之前。'),{status:422,code:'LISTED_ORDER_CONFLICT'});
      finished.add(g.id);
    }
  }
  if (c.goals) {
    if (["robot", "car"].includes(c.device)) {
      for (const g of c.goals) {
        if (Math.abs(g.pos[1] - w.start[1]) > 0.001)
          throw Object.assign(
            new Error(`${g.name} 的 Y 坐标须为地面运动平面 ${w.start[1]} m`),
            {
              status: 422,
              code: "GROUND_HEIGHT_MISMATCH",
            },
          );
        g.pos[1] = w.start[1];
      }
    }
    if (new Set(c.goals.map((g) => g.id)).size !== c.goals.length)
      throw Object.assign(new Error("任务点 ID 重复"), { status: 422 });
    // Preflight reports validly formed but obstructed stations individually.
    // Persistent configurations and submitted runs still reject those stations.
    if (!inspectGeometry) for (const g of c.goals)
      if (
        c.device === "arm"
          ? !armIK(g.pos)
          : clearance(w, g.pos, c.device, 0, false) < c.margin
      )
        throw Object.assign(new Error(g.name + " 不可达或间距不足"), {
          status: 422,
        });
  }
  return c;
}
app.post("/api/v1/simulation/preflight", route(async (req, res) => {
  const mode=z.enum(['stations','itinerary','pace']).default('stations').parse(req.body.mode);
  const config = await validateConfig(req.body.config,{inspectGeometry:mode!=='pace'});
  const extraRadius_mm = z.number().min(0).max(1000).default(0).parse(req.body.extraRadius_mm);
  if (extraRadius_mm > 0 && config.device === "arm")
    throw Object.assign(Error("机械臂预检只覆盖运动学工位，额外移动包络校核不可用。"), {status:422});
  if (mode==='pace' && (config.device==='arm' || extraRadius_mm!==0))
    throw Object.assign(Error('速度试跑仅适用于移动设备，使用已应用的工作净距。'),{status:422,code:'UNSUPPORTED_PACE_STUDY'});
  const report = await runPreflight(config, res, extraRadius_mm, mode);
  ok(res, { ...report, config, checkedAt: now(), source: "server-preflight-worker" });
}));
app.post(
  "/api/v1/projects/:id/scenarios",
  route(async (req, res) => {
    const p = project(req, req.params.id),
      name = z.string().trim().min(1).max(80).parse(req.body.name),
      c = await validateConfig(req.body.config),
      sid = id();
    // A first BARN read can await cloud-backed storage while membership changes.
    if (c.domain === "barn") project(req, p.id);
    db.prepare("INSERT INTO scenarios VALUES(?,?,?,?,?,?)").run(
      sid,
      p.id,
      name,
      JSON.stringify(c),
      now(),
      now(),
    );
    audit(req.user.id, "scenario.create", name, p.id);
    res.status(201);
    ok(res, parse(db.prepare("SELECT * FROM scenarios WHERE id=?").get(sid)));
  }),
);
app.get(
  "/api/v1/scenarios/:id",
  route((req, res) => {
    ok(res, parse(ownedRow(req, "scenarios", req.params.id)));
  }),
);
app.patch(
  "/api/v1/scenarios/:id",
  route(async (req, res) => {
    const s = ownedRow(req, "scenarios", req.params.id),
      c = await validateConfig(req.body.config),
      name = z.string().min(1).max(80).parse(req.body.name);
    if (c.domain === "barn") ownedRow(req, "scenarios", s.id);
    db.prepare(
      "UPDATE scenarios SET name=?,config=?,updatedAt=? WHERE id=?",
    ).run(name, JSON.stringify(c), now(), s.id);
    audit(req.user.id, "scenario.update", name, s.projectId);
    ok(res, { updated: true, config: c });
  }),
);
app.delete(
  "/api/v1/scenarios/:id",
  route((req, res) => {
    const s = ownedRow(req, "scenarios", req.params.id);
    db.prepare("DELETE FROM scenarios WHERE id=?").run(s.id);
    audit(req.user.id, "scenario.delete", s.name, s.projectId);
    ok(res, { deleted: true });
  }),
);
async function runInput(req, p) {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body))
    throw Object.assign(new Error("请提供实验配置对象"), {
      status: 422, code: "CONFIG_REQUIRED",
    });
  let scenarioId = null,
    saved;
  if (req.body.scenarioId !== undefined && req.body.scenarioId !== null) {
    scenarioId = z.string().min(1).max(80).parse(req.body.scenarioId);
    saved = ownedRow(req, "scenarios", scenarioId);
    if (saved.projectId !== p.id)
      throw Object.assign(new Error("场景属于其他项目"), {
        status: 422,
        code: "PROJECT_MISMATCH",
      });
  }
  if (!saved && !req.body.config)
    throw Object.assign(new Error("请选择场景或提供实验配置"), {
      status: 422,
      code: "CONFIG_REQUIRED",
    });
  // An explicit submitted snapshot wins; scenarioId records its authorized source.
  const config = await validateConfig(req.body.config ?? JSON.parse(saved.config));
  const name = z
    .string()
    .trim()
    .min(1)
    .max(80)
    .parse(
      req.body.name || saved?.name || DOMAINS[config.domain].name + " 仿真实验",
    );
  const sourceRunId = z.string().min(1).max(80).nullish().parse(req.body.sourceRunId) ?? null;
  return { config, scenarioId, name, sourceRunId };
}
function insertRun(p, { config, scenarioId, name, sourceRunId }) {
  const rid = id();
  db.prepare(
    "INSERT INTO runs(id,projectId,scenarioId,name,status,config,createdAt,sourceRunId) VALUES(?,?,?,?,?,?,?,?)",
  ).run(rid, p.id, scenarioId, name, "queued", JSON.stringify(config), now(), sourceRunId);
  return parse(db.prepare("SELECT * FROM runs WHERE id=?").get(rid));
}
async function prepareBatch(req, input) {
  const orderings = z.array(z.enum(["euclidean", "exact", "optimal", "learned", "listed"]))
    .min(2).max(comparisonLimit).parse(req.body.orderings);
  if (new Set(orderings).size !== orderings.length)
    throw Object.assign(new Error("对照策略不能重复"), { status: 422, code: "DUPLICATE_ORDERING" });
  if (input.config.device === "arm")
    throw Object.assign(new Error("机械臂按工序执行，没有可比较的排序策略。"), {
      status: 422, code: "UNSUPPORTED_COMPARISON",
    });
  if (input.config.device === "car" && orderings.includes("exact") && orderings.includes("euclidean"))
    throw Object.assign(new Error("无人车的逐点与直线策略采用相同的排序和转向规划。请选择其中一种与工单方案对照。"),
      { status: 422, code: "DUPLICATE_VEHICLE_STRATEGY" });
  return Promise.all(orderings.map(async ordering => ({
    ...input,
    name: `${input.name.slice(0, 65)} · ${ordering}`,
    config: await validateConfig({ ...input.config, ordering }),
  })));
}

function runSubmission(operation) {
  return route(async (req, res) => {
    const authorize = () => {
      const current = db.prepare("SELECT role FROM user WHERE id=?").get(req.user.id);
      if (!current || current.role === "viewer")
        throw Object.assign(new Error("当前账号无权提交实验"), { status: 403, code: "READ_ONLY" });
      return project({ method: req.method, user: { id: req.user.id, role: current.role } }, req.params.id);
    };
    const p = authorize();
    const key = req.get("Idempotency-Key");
    const identity = identifySubmission(p.id, req.user.id, operation, key, req.body);
    const previous = findReceipt(identity);
    if (previous) return ok(res.status(202).set("Idempotency-Replayed", "true"), previous);

    const input = await runInput(req, p);
    const batch = operation === "batch";
    const inputs = batch ? await prepareBatch(req, input) : [input];
    const { data, replayed } = commitRuns(identity, authorize, project => {
      if (input.sourceRunId && !db.prepare("SELECT 1 FROM runs WHERE projectId=? AND id=?").get(project.id, input.sourceRunId))
        throw Object.assign(new Error("此项目中没有可用的来源实验"), {status:422, code:"RUN_SOURCE_UNAVAILABLE"});
      if (input.scenarioId && !db.prepare("SELECT id FROM scenarios WHERE id=? AND projectId=?").get(input.scenarioId, project.id))
        throw Object.assign(new Error("来源场景已被删除，请重新选择场景"), { status: 404 });
      if (jobStatus().queued + inputs.length > 50)
        throw Object.assign(new Error("队列剩余容量不足，请稍后重试"), { status: 429, code: "QUEUE_FULL" });
      const runs = inputs.map(value => insertRun(project, value));
      if (batch) {
        audit(req.user.id, "run.batch", `${input.name} · ${inputs.map(v => v.config.ordering).join(" / ")}`, project.id);
        return { runIds: runs.map(run => run.id), runs };
      }
      audit(req.user.id, "run.submit", input.name, project.id);
      return runs[0];
    });
    if (replayed) res.set("Idempotency-Replayed", "true");
    else for (const run of data.runs ?? [data]) enqueue(run.id, run.config);
    res.status(202);
    // Legacy single submissions include the state after dispatch. Keyed calls
    // return the immutable acceptance snapshot; GET /runs/:id reports progress.
    if (key === undefined && operation === "single")
      return ok(res, parse(db.prepare("SELECT * FROM runs WHERE id=?").get(data.id)));
    ok(res, data);
  });
}
mountShiftTrialReview(app,{db,store,route,project,now,ok,anchorKey:authSecret});
mountFieldPilots(app,{db,route,project,parse,id,now,ok,audit});
mountShiftTrials(app, { db, route, project, id, now, ok, audit });
app.post("/api/v1/projects/:id/runs", runSubmission("single"));
app.post("/api/v1/projects/:id/runs/batch", runSubmission("batch"));
app.get(
  "/api/v1/runs",
  route((req, res) => {
    const query = z
      .object({
        projectId: z.string().min(1).max(80).optional(),
        q: z.string().trim().max(120).default(""),
        page: z.coerce.number().int().min(1).max(1000000).default(1),
        limit: z.coerce.number().int().min(1).max(200).default(200),
      })
      .parse(req.query);
    const clauses = [],
      args = [];
    if (query.projectId) {
      project(req, query.projectId);
      clauses.push("r.projectId=?");
      args.push(query.projectId);
    }
    if (req.user.role !== "admin") {
      clauses.push(
        "(p.owner=? OR r.projectId IN (SELECT projectId FROM project_members WHERE userId=?))",
      );
      args.push(req.user.id, req.user.id);
    }
    if (query.q) {
      clauses.push("instr(lower(r.name),lower(?)) > 0");
      args.push(query.q);
    }
    const where = clauses.length ? " WHERE " + clauses.join(" AND ") : "";
    const from = " FROM runs r JOIN projects p ON p.id=r.projectId";
    const total = db.prepare("SELECT COUNT(*) n" + from + where).get(...args).n;
    const rows = db
      .prepare(
        `SELECT r.id,r.projectId,r.scenarioId,r.sourceRunId,r.name,r.status,r.progress,r.config,
    r.error,r.createdAt,r.finishedAt,p.name projectName,${resultSummarySQL("r.result")} AS result` +
          from +
          where +
          " ORDER BY r.createdAt DESC,r.id DESC LIMIT ? OFFSET ?",
      )
      .all(...args, query.limit, (query.page - 1) * query.limit);
    ok(res, rows.map(parse), {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    });
  }),
);
app.get(
  "/api/v1/runs/:id",
  route((req, res) => {
    const view = z.enum(["full", "comparison"]).default("full").parse(req.query.view);
    const columns = view === "comparison"
      ? `id,projectId,scenarioId,sourceRunId,name,status,progress,config,error,createdAt,finishedAt,${resultSummarySQL()} AS result`
      : "*";
    ok(res, parse(ownedRow(req, "runs", req.params.id, columns)));
  }),
);
app.post(
  "/api/v1/runs/:id/cancel",
  route(async (req, res) => {
    const r = ownedRow(req, "runs", req.params.id);
    const result = await cancel(r.id);
    if (result.cancelled) audit(req.user.id, "run.cancel", r.name, r.projectId);
    ok(res, result);
  }),
);
app.get(
  "/api/v1/runs/:id/export",
  route((req, res) => {
    const r = ownedRow(req, "runs", req.params.id);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="RelVerify3D-${r.id}.json"`,
    );
    ok(res, { ...parse(r), exportedAt: now() });
  }),
);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024, files: 1 },
});
app.post(
  "/api/v1/projects/:id/assets",
  route((req, res) => {
    project(req, req.params.id);
    res.locals.continue = true;
  }),
  upload.single("file"),
  route(async (req, res) => {
    const p = project(req, req.params.id),
      f = req.file;
    if (!f) return fail(res, 422, "FILE_REQUIRED", "请选择文件");
    const ext = extname(f.originalname).toLowerCase(),
      b = f.buffer;
    const controller = new AbortController(), abort = () => controller.abort();
    res.once("close", abort);
    try { await validateUploadedAsset(ext, b, { signal: controller.signal }); }
    finally { res.off("close", abort); }
    if (res.destroyed) return;
    // Validation is asynchronous: access/project existence may change while it runs.
    project(req, p.id);
    const aid = id(),
      file = aid + ext,
      hash = createHash("sha256").update(b).digest("hex");
    writeFileSync(resolve(store, "uploads", file), b, { flag: "wx" });
    try {
      db.exec("BEGIN");
      db.prepare("INSERT INTO assets VALUES(?,?,?,?,?,?,?,?)").run(
      aid,
      p.id,
      f.originalname.slice(0, 120),
      ext.slice(1),
      f.size,
      hash,
      file,
      now(),
    );
      audit(req.user.id, "asset.upload", f.originalname, p.id);
      db.exec("COMMIT");
    } catch (error) {
      if (db.isTransaction) db.exec("ROLLBACK");
      try { unlinkSync(resolve(store, "uploads", file)); } catch {}
      throw error;
    }
    res.status(201);
    ok(res, {
      id: aid,
      name: f.originalname,
      type: ext.slice(1),
      size: f.size,
      hash,
    });
  }),
);
app.get(
  "/api/v1/assets/:id/file",
  route((req, res) => {
    const a = ownedRow(req, "assets", req.params.id);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="asset-${a.id}.${a.type}"`,
    );
    res.sendFile(resolve(store, "uploads", a.file));
  }),
);
app.delete(
  "/api/v1/assets/:id",
  route((req, res) => {
    const a = ownedRow(req, "assets", req.params.id);
    if (existsSync(resolve(store, "uploads", a.file)))
      unlinkSync(resolve(store, "uploads", a.file));
    db.prepare("DELETE FROM assets WHERE id=?").run(a.id);
    audit(req.user.id, "asset.delete", a.name, a.projectId);
    ok(res, { deleted: true });
  }),
);
app.get("/api/v1/catalog", async (req, res) =>
  ok(res, {
    domains: DOMAINS,
    devices: DEVICES,
    datasets: JSON.parse(readFileSync(resolve(root, "docs/datasets.json"))),
    mapIds: (await sceneResources.maps()).map((m) => m.id),
  }),
);
app.get("/api/v1/benchmarks/ordering", (req, res) =>
  ok(
    res,
    JSON.parse(
      readFileSync(resolve(root, "reports/v4-ordering-benchmark.json")),
    ),
  ),
);
app.get("/api/v1/training", (req, res) =>
  ok(
    res,
    JSON.parse(readFileSync(resolve(root, "dist/data/training-report.json"))),
  ),
);
app.get("/api/v1/activity", (req, res) =>
  ok(
    res,
    req.user.role === "admin"
      ? db
          .prepare(
            "SELECT a.*,u.name actorName FROM audit a LEFT JOIN user u ON u.id=a.actor ORDER BY a.createdAt DESC LIMIT 80",
          )
          .all()
      : db
          .prepare(
            "SELECT * FROM audit WHERE actor=? ORDER BY createdAt DESC LIMIT 80",
          )
          .all(req.user.id),
  ),
);
app.get(
  "/api/v1/admin/users",
  route((req, res) => {
    admin(req);
    ok(
      res,
      db
        .prepare(
          "SELECT id,name,email,role,createdAt FROM user ORDER BY createdAt DESC",
        )
        .all(),
    );
  }),
);
app.post(
  "/api/v1/admin/users",
  route(async (req, res) => {
    admin(req);
    const b = account.parse(req.body);
    const r = await auth.api.signUpEmail({ body: b });
    audit(req.user.id, "account.create", b.email);
    res.status(201);
    ok(res, { id: r.user.id, name: b.name, email: b.email });
  }),
);
app.patch(
  "/api/v1/admin/users/:id",
  route((req, res) => {
    admin(req);
    const role = z.enum(["admin", "researcher", "viewer"]).parse(req.body.role);
    const u = db
      .prepare("SELECT id,role FROM user WHERE id=?")
      .get(req.params.id);
    if (!u) return fail(res, 404, "NOT_FOUND", "用户不存在");
    if (u.id === req.user.id && role !== "admin")
      return fail(res, 422, "SELF_DEMOTION", "不能移除自己的管理员身份");
    db.prepare("UPDATE user SET role=? WHERE id=?").run(role, u.id);
    db.prepare("DELETE FROM session WHERE userId=?").run(u.id);
    audit(req.user.id, "account.role", u.id + " → " + role);
    ok(res, { updated: true });
  }),
);
app.get(
  "/api/v1/admin/system",
  route((req, res) => {
    admin(req);
    ok(res, {
      jobs: jobStatus(),
      counts: {
        users: db.prepare("SELECT COUNT(*) n FROM user").get().n,
        projects: db.prepare("SELECT COUNT(*) n FROM projects").get().n,
        assets: db.prepare("SELECT COUNT(*) n FROM assets").get().n,
        runs: db.prepare("SELECT COUNT(*) n FROM runs").get().n,
      },
      settings: db.prepare("SELECT * FROM settings").all(),
      database: "SQLite / WAL",
      uptime_s: process.uptime(),
      node: process.version,
    });
  }),
);
app.put(
  "/api/v1/admin/settings",
  route((req, res) => {
    admin(req);
    const b = z
      .object({ workspaceName: z.string().trim().min(1).max(60) })
      .parse(req.body);
    db.prepare(
      "INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    ).run("workspaceName", b.workspaceName);
    audit(req.user.id, "settings.update", b.workspaceName);
    ok(res, b);
  }),
);
app.get("/api/v1/workspace", (req, res) =>
  ok(res, {
    name:
      db.prepare("SELECT value FROM settings WHERE key='workspaceName'").get()
        ?.value || "空间智能研究室",
  }),
);
app.get("/api/v1/openapi", (req, res) =>
  res.sendFile(resolve(root, "docs/openapi.json")),
);
// Viewer accounts have read access only; all mutating v1 resources enforce this before routes.
app.use("/api", (req, res) => fail(res, 404, "NOT_FOUND", "接口不存在"));
app.use("/legacy", express.static(resolve(root, "dist")));
app.use("/vendor", express.static(resolve(root, "dist/vendor")));
app.use("/assets", express.static(resolve(root, "dist/assets")));
app.use("/data", express.static(resolve(root, "dist/data")));
if (process.argv.includes("--dev")) {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: resolve(root, "vite.config.ts"),
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
} else {
  app.use(express.static(resolve(root, "platform-dist")));
  app.get("/{*splat}", (req, res) =>
    res.sendFile(resolve(root, "platform-dist/index.html")),
  );
}
app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  if (e instanceof z.ZodError)
    return fail(
      res,
      422,
      "VALIDATION_FAILED",
      "输入参数不符合要求",
      e.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    );
  if (e instanceof multer.MulterError)
    return fail(
      res,
      422,
      "UPLOAD_REJECTED",
      e.code === "LIMIT_FILE_SIZE" ? "文件超过 40 MB" : "上传被拒绝",
    );
  if (e.status)
    return fail(res, e.status, e.code || "REQUEST_FAILED", e.message);
  console.error(req.requestId, e.message);
  fail(
    res,
    500,
    "INTERNAL_ERROR",
    "服务暂时无法完成操作，请使用请求编号联系管理员",
  );
});
const server = app.listen(
  port,
  testMode ? "127.0.0.1" : process.env.RV_HOST || "127.0.0.1",
  () => {
    console.log(`RelVerify3D v4: ${origin}`);
    if (testMode) process.send?.({ type: "test-ready" });
  },
);
if (testMode && process.send)
  process.on("disconnect", () => process.kill(process.pid, "SIGTERM"));
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stopTestWorkspace();
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });
