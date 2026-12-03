import { RerunHistory } from "./RerunEvidence";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  ClipboardCheck,
  CheckCircle2,
  AlertCircle,
  Download,
  Plus,
  Play,
  RotateCcw,
  Search,
  Square,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { get, post, http, errorText, download, downloadJSON } from "../api";
import { DOMAINS, DEVICES } from "../../../dist/mission-engine.js";
import { analyzeRun, compareRuns } from "../../../dist/experiment-analysis.js";
import { comparisonLimit, orderingLabel } from "../../../dist/strategy-comparison.js";
import { OPERATION_PROFILES } from "../../../dist/industrial-operations.js";
import "../experiment-quality.css";
import { PaceComparison } from "./PaceStudy";
import HandoverRecord from "./HandoverRecord";
import StationAccuracy from "./StationAccuracy";
import RunDiagnostics from "./RunDiagnostics";
type Any = any;
const n = (v: Any, digits = 2) =>
  typeof v === "number" && Number.isFinite(v) ? v.toFixed(digits) : "未记录";
const time = (value: string) =>
  new Date(value).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const active = (r: Any) => ["running", "queued"].includes(r?.status);
export function RunStatus({ run }: { run: Any }) {
  const info = analyzeRun(run);
  const state = run?.status;
  const text =
    state === "completed"
      ? info.label
      : (
          {
            queued: "等待计算",
            running: "正在计算",
            cancelled: "已取消",
            interrupted: "计算中断",
            failed: "计算失败",
          } as Any
        )[state] || "等待结果";
  const tone =
    state === "completed"
      ? info.tone === "success"
        ? "completed"
        : info.tone === "danger"
          ? "failed"
          : info.tone === "warning"
            ? "paused"
            : "ready"
      : state;
  return (
    <span className={"badge " + tone}>
      <i />
      {text}
    </span>
  );
}
function Message({ children, error = false }: Any) {
  return (
    <div
      className={error ? "error-line" : "result-message"}
      role={error ? "alert" : "status"}
    >
      <AlertCircle size={18} />
      <span>{children}</span>
    </div>
  );
}
export default function ExperimentWorkspace({
  projectId,
  projects,
  revision,
  notify,
  refresh,
  TelemetryPlot,
}: Any) {
  const [params, setParams] = useSearchParams();
  const rid = params.get("run");
  const [scope, setScope] = useState("project"),
    [query, setQuery] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1);
  const [list, setList] = useState<Any>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const [detail, setRun] = useState<Any>(null),
    [detailError, setDetailError] = useState(""),
    [busy, setBusy] = useState(false);
  const run = detail?.id === rid ? detail : null;
  const compareParam = params.get("compare") || "";
  const ids = useMemo(() => [...new Set(compareParam.split(",").filter(Boolean))].slice(0, comparisonLimit), [compareParam]);
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<Any[]>([]),
    [selectionError, setSelectionError] = useState(""),
    [baseline, setBaseline] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    setPage(1);
  }, [scope, projectId]);
  const noProject = scope === "project" && !projectId;
  const queryPath = noProject ? null :
    "/runs?" +
    new URLSearchParams({
      page: String(page),
      limit: "25",
      ...(scope === "project" && projectId ? { projectId } : {}),
      ...(search ? { q: search } : {}),
    });
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setList(null);
    setError("");
    setLoading(Boolean(queryPath));
    if (!queryPath) return;
    const load = async () => {
      try {
        const r = await http.get(queryPath, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setList({ path: queryPath, items: r.data.data, ...r.data.meta });
        setError("");
        if (r.data.data.some(active)) timer = setTimeout(load, 1800);
      } catch (e) {
        if (!controller.signal.aborted) {
          setList(null);
          setError(errorText(e));
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [queryPath, revision]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setRun(null);
    setDetailError("");
    if (!rid) return;
    const load = async () => {
      try {
        const r = await http.get("/runs/" + rid, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setDetailError("");
        setRun(r.data.data);
        if (active(r.data.data)) timer = setTimeout(load, 1500);
      } catch (e) {
        if (!controller.signal.aborted) {
          setRun(null);
          setDetailError(errorText(e));
        }
      }
    };
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [rid, revision]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setSelected([]);
    setSelectionError("");
    if (!ids.length) return;
    const finished = new Map<string, Any>();
    const load = async () => {
      try {
        const rows = await Promise.all(
          ids.map(async (id) => {
            if (finished.has(id)) return finished.get(id);
            const response = await http.get("/runs/" + encodeURIComponent(id), {
              params: { view: "comparison" }, signal: controller.signal,
            });
            const row = response.data.data;
            if (!active(row)) finished.set(id, row);
            return row;
          }),
        );
        if (controller.signal.aborted) return;
        setSelectionError("");
        setSelected(rows);
        if (rows.some(active)) timer = setTimeout(load, 1800);
      } catch (e) {
        if (!controller.signal.aborted) {
          finished.clear(); setSelected([]);
          setSelectionError(errorText(e));
        }
      }
    };
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [ids, revision]);
  const ordered = useMemo(
    () =>
      baseline && selected.some((r) => r.id === baseline)
        ? [
            selected.find((r) => r.id === baseline),
            ...selected.filter((r) => r.id !== baseline),
          ]
        : selected,
    [selected, baseline],
  );
  const comparison: Any = useMemo(() => compareRuns(ordered), [ordered]);
  function updateSelection(next: string[]) {
    const p = new URLSearchParams(params);
    if (next.length) p.set("compare", next.join(","));
    else p.delete("compare");
    setParams(p);
  }
  const toggle = (id: string) => updateSelection(ids.includes(id)
    ? ids.filter((value) => value !== id)
    : ids.length < comparisonLimit ? [...ids, id] : ids);
  const closeSelection = () => {
    setBaseline("");
    updateSelection([]);
  };
  const selectionReady = selected.length === ids.length && selected.every((r, i) => r.id === ids[i]);
  async function exportComparison() {
    setExporting(true);
    try {
      const runs = await Promise.all(ordered.map((r) => get("/runs/" + encodeURIComponent(r.id))));
      downloadJSON({
        schema: "relverify3d.comparison.v1",
        exportedAt: new Date().toISOString(),
        analysis: compareRuns(runs),
        runs,
      }, "RelVerify3D-策略对照与依据.json");
    } catch (e) {
      notify(errorText(e));
    } finally {
      setExporting(false);
    }
  }
  const visibleList = list?.path === queryPath ? list : null;
  const info: Any = run ? analyzeRun(run) : null;
  const canEdit =
    projects.some((p: Any) => p.id === run?.projectId && p.canEdit);
  return (
    <div className="page experiment-workspace">
      <div className="page-heading">
        <div>
          <h1>实验与结论</h1>
          <p>先检查任务是否完成，再比较同一条件下的策略表现。</p>
        </div>
        <div className="heading-actions">
          <Link className="button primary" to="/simulate">
            <Plus size={17} />
            配置新实验
          </Link>
        </div>
      </div>
      <div className="list-toolbar">
        <div className="input-search">
          <Search size={17} />
          <input
            aria-label="搜索实验"
            placeholder="按实验名称搜索"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          aria-label="项目筛选"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="project">当前项目</option>
          <option value="all">所有可访问项目</option>
        </select>
        <span>{visibleList ? visibleList.total + " 条记录" : "—"}</span>
        <button className="quiet" onClick={refresh} disabled={loading}>
          <RotateCcw size={15} />
          刷新
        </button>
      </div>
      {error && (
        <Message error>
          {error}{" "}
          <button className="quiet" onClick={refresh}>
            重试
          </button>
        </Message>
      )}
      {noProject ? (
        <div className="empty">
          <h3>尚未选择当前项目</h3>
          <p>选择项目后可查看该项目的实验，也可以查看所有可访问项目的记录。</p>
          <button className="secondary" onClick={() => setScope("all")}>查看所有可访问项目</button>
        </div>
      ) : !visibleList && loading ? (
        <p role="status" className="muted">
          正在读取实验…
        </p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>对照</th>
                <th>实验与策略</th>
                <th>任务结果</th>
                <th>完成任务</th>
                <th>路程</th>
                <th>记录时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {visibleList?.items?.map((r: Any) => {
                const a = analyzeRun(r);
                return (
                  <tr key={r.id} className={r.id === rid ? "selected-row" : ""}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={"对照 " + r.name}
                        checked={ids.includes(r.id)}
                        disabled={ids.length >= comparisonLimit && !ids.includes(r.id)}
                        onChange={() => toggle(r.id)}
                      />
                    </td>
                    <td>
                      <strong>{r.name}</strong>
                      <small>
                        {orderingLabel(r.config.ordering, r.config.device)} ·{" "}
                        {DOMAINS[r.config.domain]?.name} ·{" "}
                        {DEVICES[r.config.device]?.name}
                      </small>
                    </td>
                    <td>
                      <RunStatus run={r} />
                      {active(r) && <small>后台独立计算，可离开本页</small>}
                    </td>
                    <td>
                      {r.result
                        ? `${a.completedGoals} / ${a.totalGoals ?? "未记录"}`
                        : "—"}
                    </td>
                    <td>
                      {r.result ? n(r.result.metrics?.distance) + " m" : "—"}
                    </td>
                    <td>{time(r.createdAt)}</td>
                    <td>
                      <button
                        className="table-link"
                        onClick={() => {
                          const p = new URLSearchParams(params);
                          p.set("run", r.id);
                          setParams(p);
                        }}
                      >
                        查看
                        <ArrowRight size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!visibleList?.items?.length && !error && (
            <div className="empty">
              <h3>{search ? "没有匹配的实验" : "尚未提交实验"}</h3>
              <p>
                {search
                  ? "调整搜索词，或切换项目范围。"
                  : "在三维工作区设置任务，然后提交单次实验或策略对照。"}
              </p>
              <Link className="button secondary" to="/simulate">
                打开三维工作区
              </Link>
            </div>
          )}
        </div>
      )}
      {visibleList?.total > 25 && (
        <nav className="experiment-pagination" aria-label="实验记录分页">
          <button
            className="secondary"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeft size={16} />
            上一页
          </button>
          <span>
            第 {page} / {Math.max(1, visibleList.pages || Math.ceil(visibleList.total / 25))}{" "}
            页
          </span>
          <button
            className="secondary"
            disabled={
              page >= (visibleList.pages || Math.ceil(visibleList.total / 25)) || loading
            }
            onClick={() => setPage((p) => p + 1)}
          >
            下一页
            <ChevronRight size={16} />
          </button>
        </nav>
      )}
      {!!ids.length && (
        <section className="comparison-panel" aria-label="实验对照结论">
          <div className="section-heading">
            <div>
              <h2>策略对照</h2>
              <p>已选择 {ids.length} / {comparisonLimit} 条，可跨页选择。</p>
            </div>
            <div className="heading-actions">
              <button
                className="secondary"
                disabled={!selectionReady || selected.length < 2 || exporting || !!selectionError}
                onClick={exportComparison}
              >
                <Download size={16} />
                {exporting ? "正在导出完整记录…" : "导出对照与依据"}
              </button>
              <button className="quiet" onClick={closeSelection}>
                <X size={16} />
                清空选择
              </button>
            </div>
          </div>
          {selectionError ? (
            <Message error>{selectionError} <button className="quiet" onClick={refresh}>重试</button></Message>
          ) : !selectionReady ? (
            <p role="status">正在读取对照指标与场景条件…</p>
          ) : selected.length < 2 ? (
            <p className="muted">
              再选择一条实验，系统会检查任务条件与结果有效性。
            </p>
          ) : (
            <>
              <div
                className={
                  "comparison-verdict " +
                  (comparison.ranked ? "valid" : "limited")
                }
              >
                <div>
                  {comparison.ranked ? (
                    <CheckCircle2 size={24} />
                  ) : (
                    <AlertCircle size={24} />
                  )}
                  <h3>
                    {comparison.ranked
                      ? "满足同条件策略对照"
                      : "当前仅适合并排查看"}
                  </h3>
                </div>
                <p>{comparison.summary}</p>
                {comparison.reasons?.length > 0 && (
                  <ul>
                    {[...new Set(comparison.reasons)].map((s: Any) => (
                      <li key={String(s)}>{String(s)}</li>
                    ))}
                  </ul>
                )}
              </div>
              <label className="comparison-baseline">
                对照基准
                <select
                  value={ordered[0]?.id || ""}
                  onChange={(e) => setBaseline(e.target.value)}
                >
                  {selected.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              {comparison.differences?.length > 0 && (
                <details className="comparison-differences" open>
                  <summary>
                    影响可比性的条件差异（{comparison.differences.length} 项）
                  </summary>
                  <ul>
                    {comparison.differences.map((d: Any) => (
                      <li key={d.field}>
                        <strong>{d.label}</strong>
                        <span>
                          {d.values
                            ?.map((v: Any) =>
                              typeof v === "string" ? v : JSON.stringify(v),
                            )
                            .join(" / ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>评价项</th>
                      {ordered.map((r) => (
                        <th key={r.id}>
                          {orderingLabel(r.config.ordering, r.config.device)}
                          <small>{r.name}</small>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th>任务结果</th>
                      {ordered.map((r) => (
                        <td key={r.id}>
                          <RunStatus run={r} />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th>完成任务</th>
                      {ordered.map((r) => {
                        const a = analyzeRun(r);
                        return (
                          <td key={r.id}>
                            {a.completedGoals} / {a.totalGoals ?? "未记录"}
                          </td>
                        );
                      })}
                    </tr>
                    {[
                      ["distance", "实际路程 / m"],
                      ["simTime", "模拟时间 / s"],
                      ["planningMS", "累计规划耗时 / ms"],
                      ["expanded", "扩展节点"],
                      ["collisions", "包络碰撞次数"],
                      ["minClearance", "最小包络间距 / m"],
                      ["serviceTime_s", "到站作业 / s"],
                      ["waitTime_s", "停驻等待 / s"],
                      ["zoneViolationCount", "区域超速次数"],
                      ["emergencyStops", "理想停驻次数"],
                    ].map(([key, label]) => (
                      <tr key={key}>
                        <th>{label}</th>
                        {ordered.map((r) => (
                          <td key={r.id}>
                            {n(
                              analyzeRun(r).metrics[key],
                              ["expanded", "collisions", "zoneViolationCount", "emergencyStops"].includes(key) ? 0 : 2,
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {comparison.ranked && (
                      <tr className="comparison-delta">
                        <th>相对基准的路程差</th>
                        {ordered.map((r) => {
                          const rank = comparison.rankings?.find(
                            (x: Any) => x.id === r.id,
                          );
                          return (
                            <td key={r.id}>
                              {rank
                                ? `${n(rank.deltaMeters)} m (${n(rank.deltaPercent)}%)`
                                : "—"}
                            </td>
                          );
                        })}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="muted">
                路程差为“当前策略 −
                基准”，负值表示更短。耗时受运行机器和并发负载影响；路程与规划开销需要共同判断。单组任务不能证明跨场景优势。
              </p>
            </>
          )}
        </section>
      )}
      {rid && (
        <section className="experiment-detail" aria-label="实验详情">
          <div className="section-heading">
            <div>
              <h2>{run?.name || "实验详情"}</h2>
              <p>{run && projects.find((p: Any) => p.id === run.projectId)?.name} {run && "· "}{run?.id || rid}</p>
            </div>
            <button
              className="icon"
              aria-label="关闭详情"
              onClick={() => {
                const p = new URLSearchParams(params);
                p.delete("run");
                setParams(p);
              }}
            >
              <X size={20} />
            </button>
          </div>
          {detailError ? (
            <Message error>{detailError} <button className="quiet" onClick={refresh}>重试</button></Message>
          ) : !run ? (
            <p role="status">正在读取实验…</p>
          ) : (
            <>
              <div className="detail-actions">
                <RunStatus run={run} />
                {run.result && (
                  <Link
                    className="button primary"
                    to={"/simulate?replay=" + run.id}
                  >
                    <Play size={16} />
                    三维回放
                  </Link>
                )}
                {canEdit && run.status === "completed" && ["robot", "car", "drone"].includes(run.config?.device) && (
                  <Link className="button secondary" to={"/field-pilot?" + new URLSearchParams({project: run.projectId, run: run.id})}>
                    <ClipboardCheck size={16}/>评估本次工单的班次产能
                  </Link>
                )}
                <Link
                  className="button secondary"
                  to={"/simulate?copyRun=" + run.id}
                >
                  <RotateCcw size={16} />
                  {canEdit ? "复制配置再运行" : "查看复跑配置"}
                </Link>
                <button
                  className="secondary"
                  onClick={() =>
                    download(
                      "/runs/" + run.id + "/export",
                      "RelVerify3D-" + run.id + ".json",
                    ).catch((e) => notify(errorText(e)))
                  }
                >
                  <Download size={16} />
                  导出复现记录
                </button>
                {active(run) && canEdit && (
                  <button
                    className="secondary danger-text"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await post("/runs/" + run.id + "/cancel");
                        refresh();
                        notify("已取消后台任务");
                      } catch (e) {
                        notify(errorText(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Square size={15} />
                    {busy ? "正在取消…" : "取消计算"}
                  </button>
                )}
              </div>
              {run.error && <Message error>{run.error}</Message>}
              {run.sourceRunId && <RerunHistory key={run.id} run={run}/>}
              {run.result && (
                <div className="result-explanation">
                  <h3>本次结果说明</h3>
                  <p>
                    完成 {info.completedGoals} / {info.totalGoals ?? "未记录"}{" "}
                    个任务；
                    {info.label}。
                  </p>
                  {info.reasons?.length > 0 && (
                    <ul>
                      {info.reasons.map((s: string) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  )}
                  {!info.eligible && (
                    <p>
                      可复制配置，调整任务点、间距或观察条件后重新运行；原始记录保留。
                    </p>
                  )}
                </div>
              )}
              <div className="detail-grid">
                <div>
                  <h3>执行条件</h3>
                  <dl>
                    {[
                      ["场景", DOMAINS[run.config.domain]?.name],
                      ["设备", DEVICES[run.config.device]?.name],
                      ["策略", orderingLabel(run.config.ordering, run.config.device)],
                      ["间距", n(run.config.margin) + " m"],
                      ["速度倍率", n(run.config.speed)],
                      ["移动障碍", run.config.dynamic ? "启用" : "关闭"],
                      ["工业工况", OPERATION_PROFILES[run.config.operationProfile || "baseline"]?.name || "未知"],
                      [
                        "场景来源",
                        run.scenarioId ? "已保存配置快照" : "独立配置快照",
                      ],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <div>
                  <h3>模拟结果</h3>
                  {run.result ? (
                    <dl>
                      {[
                        ["路程", n(info.metrics.distance) + " m"],
                        ["模拟时间", n(info.metrics.simTime) + " s"],
                        ["规划耗时", n(info.metrics.planningMS) + " ms"],
                        ["最小包络间距", n(info.metrics.minClearance) + " m"],
                        ["包络碰撞", n(info.metrics.collisions, 0)],
                        ...(run.result.world?.operations ? [
                          ["到站作业", n(info.metrics.serviceTime_s) + " s"],
                          ["停驻等待", n(info.metrics.waitTime_s) + " s"],
                          ["区域超速", n(info.metrics.zoneViolationCount, 0) + " 次"],
                          ["监控紧急拦截", n(info.metrics.emergencyStops, 0) + " 次（非物理制动）"],
                        ] : []),
                        ["计量版本", info.metricVersion],
                        ...(run.config.domain === "barn" && run.config.ordering === "learned" ? [
                          ["成本模型指纹", run.result.costModelHash?.slice(0, 12) || "未记录"],
                        ] : []),
                      ].map(([label, value]) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p>
                      后台计算结束后显示指标。可以离开此页面，稍后回来查看。
                    </p>
                  )}
                </div>
              </div>
              {run.result && (
                <>
                  <TelemetryPlot rows={run.result.telemetry} />
                  <HandoverRecord key={"handover-"+run.id} run={run}/>
                  <PaceComparison key={"pace-"+run.id} run={run}/>
                  <StationAccuracy key={"accuracy-"+run.id} run={run}/>
                  <RunDiagnostics key={run.id} run={run} />
                  <div className="boundary-note">
                    <AlertCircle size={20} />
                    <p>
                      结果来自已知几何上的运动学仿真。包络检查不等同真实碰撞验证，机械臂接触、自碰撞和无人机气动尚未建模。
                    </p>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
