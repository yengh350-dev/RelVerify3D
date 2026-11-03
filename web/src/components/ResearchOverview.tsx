import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Plus,
  Play,
  RotateCcw,
  FolderKanban,
  Scan,
  FileJson,
  AlertCircle,
} from "lucide-react";
import { http, post, errorText } from "../api";
import { DOMAINS, DEVICES } from "../../../dist/mission-engine.js";
import { RunStatus } from "./ExperimentWorkspace";
import "../overview-quality.css";
type Any = any;
export default function ResearchOverview({
  user,
  projects,
  projectId,
  revision,
  refresh,
  notify,
  testMode,
}: Any) {
  const [project, setProject] = useState<Any>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setProject(null);
    setError("");
    const load = async () => {
      try {
        const r = await http.get("/projects/" + projectId, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setProject(r.data.data);
        setError("");
        if (
          r.data.data.runs.some((run: Any) =>
            ["queued", "running"].includes(run.status),
          )
        )
          timer = setTimeout(load, 1800);
      } catch (e) {
        if (!controller.signal.aborted) setError(errorText(e));
      }
    };
    if (projectId) load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [projectId, revision]);
  const current = project || projects.find((p: Any) => p.id === projectId),
    scenarios = project?.scenarios || [],
    runs = project?.runs || [],
    latest = runs[0];
  const activeRuns = runs.filter((r: Any) =>
    ["queued", "running"].includes(r.status),
  );
  const next = !projects.length
    ? {
        title: "建立一个研究项目",
        text: "把场景、配置和实验放在同一个项目中，后续修改与对照才有清晰依据。",
        to: "/projects?new=1",
        action: "创建第一个项目",
      }
    : !scenarios.length
      ? {
          title: "保存你的第一份任务配置",
          text: "选择设备与任务点，在三维工作区检查尺寸、目标和间距，再保存配置。",
          to: "/simulate",
          action: "配置任务",
        }
      : !runs.length
        ? {
            title: "提交一次可复现的实验",
            text: "使用已保存配置提交到后台。轨迹、条件和结果会一并留存。",
            to: "/simulate?scenario=" + scenarios[0].id,
            action: "打开配置并运行",
          }
        : activeRuns.length
          ? {
              title: "后台任务正在计算",
              text: "可继续处理其他项目。结果完成后，在实验页查看任务是否成功与失败原因。",
              to: "/experiments?run=" + activeRuns[0].id,
              action: "查看运行进度",
            }
          : {
              title: "检查结果，再开始策略对照",
              text: "完成状态、任务数量和约束检查会先于性能排名显示，避免把失败的短路径当成优势。",
              to: "/experiments?run=" + latest?.id,
              action: "解释最近结果",
            };
  return (
    <div className="page research-overview">
      <div className="page-heading">
        <div>
          <h1>{testMode ? "本地测试工作空间" : "研究工作空间"}</h1>
          <p>配置一个问题，运行一组实验，得到可以核查的结论。</p>
        </div>
        <div className="heading-actions">
          <Link className="button secondary" to="/projects">
            <FolderKanban size={17} />
            管理项目
          </Link>
          {user.role !== "viewer" && (
            <Link className="button primary" to="/projects?new=1">
              <Plus size={17} />
              创建项目
            </Link>
          )}
        </div>
      </div>
      {error && (
        <div className="error-line" role="alert">
          <AlertCircle size={18} />
          {error}
          <button className="quiet" onClick={refresh}>
            重试
          </button>
        </div>
      )}
      <section className="research-next">
        <div className="research-next-copy">
          <div className="research-project-name">
            {current?.name || "开始你的第一项研究"}
            {current && <span>{DOMAINS[current.domain]?.name}</span>}
          </div>
          <h2>{next.title}</h2>
          <p>{next.text}</p>
          <div className="research-next-actions">
            <Link className="button primary" to={next.to}>
              {next.action}
              <ArrowRight size={17} />
            </Link>
            {!projects.length && user.role !== "viewer" && (
              <button
                className="secondary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await post("/examples");
                    refresh();
                    notify("示例项目已创建，五次实验已提交后台。");
                  } catch (e) {
                    notify(errorText(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? "正在创建示例…" : "导入示例研究"}
              </button>
            )}
            {scenarios.length > 0 && (
              <Link
                className="button quiet"
                to={"/simulate?scenario=" + scenarios[0].id}
              >
                继续最近配置
              </Link>
            )}
          </div>
        </div>
        <div className="research-next-image">
          <img
            src="/assets/engineering/research-hangar-v4.png"
            alt="机器人研究空间概念图"
          />
          <span>概念场景 · 结果以实验记录为准</span>
        </div>
      </section>
      <ol className="research-steps" aria-label="研究工作流程">
        {[
          {
            name: "项目",
            detail: current?.name || "组织研究问题",
            to: current ? "/projects/" + current.id : "/projects",
            done: !!current,
          },
          {
            name: "配置",
            detail: scenarios.length
              ? `${scenarios.length} 份已保存配置`
              : "设备、任务点与约束",
            to: scenarios.length
              ? "/simulate?scenario=" + scenarios[0].id
              : "/simulate",
            done: scenarios.length > 0,
          },
          {
            name: "执行",
            detail: activeRuns.length
              ? `${activeRuns.length} 次正在计算`
              : "独立计算并保存轨迹",
            to: "/simulate",
            done: runs.length > 0,
          },
          {
            name: "结论",
            detail: "检查完成度与可比性",
            to: "/experiments",
            done: runs.some((r: Any) => r.result),
          },
        ].map((s, i) => (
          <li key={s.name} className={s.done ? "has-evidence" : ""}>
            <Link to={s.to}>
              <span>{i + 1}</span>
              <div>
                <strong>{s.name}</strong>
                <small>{s.detail}</small>
              </div>
              <ArrowRight size={16} />
            </Link>
          </li>
        ))}
      </ol>
      <div className="research-ledgers">
        <section>
          <div className="section-heading">
            <div>
              <h2>当前项目的最近实验</h2>
              <p>后台计算结束与任务成功分别判断。</p>
            </div>
            <Link className="table-link" to="/experiments">
              全部记录
              <ArrowRight size={15} />
            </Link>
          </div>
          {runs.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>实验</th>
                    <th>任务结果</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.slice(0, 5).map((r: Any) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.name}</strong>
                        <small>{DEVICES[r.config.device]?.name}</small>
                      </td>
                      <td>
                        <RunStatus run={r} />
                      </td>
                      <td>
                        <Link
                          className="table-link"
                          to={"/experiments?run=" + r.id}
                        >
                          查看
                          <ArrowRight size={15} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="research-empty">
              <Play size={26} />
              <h3>用一次真实计算开始</h3>
              <p>配置任务后提交实验，结果会显示在这里。</p>
              <Link className="table-link" to="/simulate">
                打开三维工作区
                <ArrowRight size={16} />
              </Link>
            </div>
          )}
        </section>
        <section>
          <div className="section-heading">
            <h2>可继续的配置</h2>
            <Link className="table-link" to="/simulate">
              新建
              <Plus size={15} />
            </Link>
          </div>
          {scenarios.length ? (
            <div className="research-configs">
              {scenarios.slice(0, 5).map((s: Any) => (
                <Link key={s.id} to={"/simulate?scenario=" + s.id}>
                  <div>
                    <strong>{s.name}</strong>
                    <small>
                      {DOMAINS[s.config.domain]?.name} ·{" "}
                      {DEVICES[s.config.device]?.name}
                    </small>
                  </div>
                  <ArrowRight size={17} />
                </Link>
              ))}
            </div>
          ) : (
            <div className="research-empty">
              <p>保存配置后，可以继续编辑或复制为新的对照实验。</p>
            </div>
          )}
        </section>
      </div>
      <section className="research-capabilities">
        <div className="section-heading">
          <h2>这个工作空间能验证什么</h2>
        </div>
        <Link to="/simulate">
          <Play size={20} />
          <div>
            <h3>几何与任务规划</h3>
            <p>检查可达性、任务顺序和已建模的间距约束；运动学结果可回放。</p>
          </div>
          <ArrowRight size={18} />
        </Link>
        <Link to="/verification">
          <Scan size={20} />
          <div>
            <h3>地图变化后的关系复核</h3>
            <p>
              比较有限观察预算下的目标与参照物证据，区分支持、歧义和证据不足。
            </p>
          </div>
          <ArrowRight size={18} />
        </Link>
        <Link to="/data">
          <FileJson size={20} />
          <div>
            <h3>数据与实验依据</h3>
            <p>
              查看实际训练记录、数据来源与适用范围；资源目录单独标明接入状态。
            </p>
          </div>
          <ArrowRight size={18} />
        </Link>
      </section>
    </div>
  );
}
