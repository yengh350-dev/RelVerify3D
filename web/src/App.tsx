import { historicalConfig } from "./rerun-config";
import { RerunDraft } from "./components/RerunEvidence";
import { stableJSON, submitExperiment } from "./run-submission";
import { comparisonOrderings, orderingLabel } from "../../dist/strategy-comparison.js";
import StationSurvey from "./components/StationSurvey";
import {inspectStations, type StationDrafts, type SurveyUnit} from "./station-survey";
import {
  readSimulationDraft,
  writeSimulationDraft,
  simulationDraftKey,
  simulationConfigSnapshot,
} from "./simulation-draft";
import "./simulation-quality.css";
import "./industrial-scene.css";
import {
  useState,
  useEffect,
  useMemo,
  useRef,
  createContext,
  useContext,
  lazy,
  Suspense,
} from "react";
import {
  Routes,
  Route,
  NavLink,
  Link,
  useNavigate,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import {
  LayoutDashboard,
  ClipboardCheck,
  CalendarCheck,
  ListTree,
  FolderKanban,
  Box,
  Orbit,
  FlaskConical,
  Database,
  Settings,
  HelpCircle,
  Search,
  Plus,
  ArrowRight,
  ChevronRight,
  LogOut,
  Menu,
  X,
  Activity,
  Check,
  AlertCircle,
  LoaderCircle,
  Download,
  Upload,
  Trash2,
  Play,
  Pause,
  RotateCcw,
  SkipForward,
  Scan,
  Ruler,
  Camera,
  Maximize2,
  Eye,
  ShieldCheck,
  Users,
  FileJson,
  ExternalLink,
  SlidersHorizontal,
  CheckCircle2,
  Square,
  Waypoints,
  MapPin,
  Command,
  UserRound,
  Save,
  Layers3,
} from "lucide-react";
import {
  get,
  post,
  http,
  authHttp,
  errorText,
  download,
  downloadJSON,
} from "./api";
import {
  DOMAINS,
  DEVICES,
  Mission,
} from "../../dist/mission-engine.js";
import { MISSION_TASKS } from "../../dist/mission-catalog.js";
import { FACILITIES } from "../../dist/scenario-config.js";
import { TaskContext } from "./components/TaskContext";
const ShiftTrials = lazy(() => import("./components/ShiftTrials"));
const FieldPilot = lazy(() => import("./components/FieldPilot"));
const TaskLibrary = lazy(() => import("./components/TaskLibrary"));
const RelationWorkspace = lazy(() => import("./components/RelationWorkspace"));
import { prepareReplay, replayStateAt } from "../../dist/replay.js";
import ScenePlan from "./components/ScenePlan";
import IndustrialOperationsPanel from "./components/IndustrialOperationsPanel";
import { createSceneResources } from "../../dist/scene-resources.js";
import { configuredWorld } from "../../dist/scenario-config.js";
import { OPERATION_PROFILES, speedLimitAt } from "../../dist/industrial-operations.js";
import pkg from "../../package.json";
import ResearchOverview from "./components/ResearchOverview";
import ExperimentWorkspace, {
  RunStatus,
} from "./components/ExperimentWorkspace";
import RouteBoundary from "./components/RouteBoundary";
import AnimatedContent from "./components/AnimatedContent";
const CircularGallery = lazy(() => import("./components/CircularGallery"));
const sceneResources = createSceneResources(async (file: string) => {
  const response = await fetch("/data/" + file);
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return response.json();
});
const missionModulePath = "/legacy/mission-view.js",
  assetModulePath = "/legacy/platform-asset-view.js";
import { animate, createScope } from "animejs";
type Any = any;
const Ctx = createContext<Any>({});
const useApp = () => useContext(Ctx);
const labels: Any = {
  ready: "待执行",
  running: "执行中",
  paused: "已暂停",
  completed: "已完成",
  blocked: "不可达",
  timeout: "超时",
  queued: "排队中",
  failed: "失败",
  cancelled: "已取消",
  interrupted: "已中断",
};
const date = (x: string) =>
  new Date(x).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const number = (v: Any, d = 2) =>
  typeof v === "number" && Number.isFinite(v) ? v.toFixed(d) : "—";
function Badge({ status }: { status: string }) {
  return (
    <span className={"badge " + status}>
      <i />
      {labels[status] || status}
    </span>
  );
}
function Empty({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: Any;
}) {
  return (
    <div className="empty">
      <Layers3 size={34} />
      <h3>{title}</h3>
      <p>{detail}</p>
      {action}
    </div>
  );
}
function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={20} />
      正在读取数据…
    </div>
  );
}
function Field({ label, children, hint }: Any) {
  return (
    <label className="field-label">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function useData(path: string, refresh = 0, interval = 0) {
  const [data, setData] = useState<Any>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setData(null);
    setError("");
    const load = async () => {
      try {
        const r = await http.get(path, { signal: controller.signal });
        if (!controller.signal.aborted) {
          setData(r.data.data);
          setError("");
        }
      } catch (e) {
        if (!controller.signal.aborted) setError(errorText(e));
      } finally {
        if (interval && !controller.signal.aborted)
          timer = setTimeout(load, interval);
      }
    };
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path, refresh, interval]);
  return { data, error };
}
function ErrorLine({ error }: { error: string }) {
  return error ? (
    <div className="error-line" role="alert">
      <AlertCircle size={17} />
      {error}
    </div>
  ) : null;
}
function Heading({ title, description, children }: Any) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
function ConfirmButton({
  onConfirm,
  label = "删除",
  detail = "删除后不能恢复。",
}: Any) {
  const { notify } = useApp();
  const [armed, setArmed] = useState(false);
  return armed ? (
    <span className="confirm-inline">
      <span>{detail}</span>
      <button
        className="danger"
        onClick={() => {
          setArmed(false);
          Promise.resolve()
            .then(onConfirm)
            .catch((e) => notify(errorText(e)));
        }}
      >
        确认删除
      </button>
      <button className="quiet" onClick={() => setArmed(false)}>
        取消
      </button>
    </span>
  ) : (
    <button className="quiet danger-text" onClick={() => setArmed(true)}>
      <Trash2 size={15} />
      {label}
    </button>
  );
}
export default function App() {
  const location = useLocation();
  const [user, setUser] = useState<Any>(null),
    [setup, setSetup] = useState<boolean | null>(null),
    [checking, setChecking] = useState(true),
    [testEntry, setTestEntry] = useState(false),
    [testMode, setTestMode] = useState(false),
    [returnUrl, setReturnUrl] = useState("http://localhost:4390"),
    [projects, setProjects] = useState<Any[]>([]),
    [projectId, setPid] = useState(localStorage.getItem("rv.project") || ""),
    [toast, setToast] = useState(""),
    [revision, setRevision] = useState(0),
    [workspace, setWorkspace] = useState("空间智能研究室");
  const notify = (s: string) => setToast(s);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 6000);
    return () => clearTimeout(t);
  }, [toast]);
  const refresh = () => setRevision((v) => v + 1);
  const setProjectId = (p: string) => {
    setPid(p);
    localStorage.setItem("rv.project", p);
  };
  const check = async () => {
    try {
      const s = await get("/setup");
      setSetup(s.required);
      setTestEntry(!!s.testEntry);
      if (!s.required) {
        const m = await get("/me");
        setUser(m.user);
        setTestMode(!!m.testMode);
        if (m.returnUrl) setReturnUrl(m.returnUrl);
      }
    } catch {
      setUser(null);
    } finally {
      setChecking(false);
    }
  };
  useEffect(() => {
    check();
  }, []);
  useEffect(() => {
    if (!user) return;
    get("/projects")
      .then((p) => {
        setProjects(p);
        if (!p.some((v: Any) => v.id === projectId))
          setProjectId(p[0]?.id || "");
      })
      .catch((e) => notify(errorText(e)));
    get("/workspace")
      .then((w) => setWorkspace(w.name))
      .catch((e) => notify(errorText(e)));
  }, [user, revision]);
  useEffect(() => {
    const id = http.interceptors.response.use(
      (r) => r,
      (e) => {
        if (e.response?.status === 401) {
          setUser(null);
          setSetup(false);
        }
        return Promise.reject(e);
      },
    );
    return () => http.interceptors.response.eject(id);
  }, []);
  const value = {
    user,
    testMode,
    returnUrl,
    projects,
    projectId,
    setProjectId,
    notify,
    refresh,
    revision,
    workspace,
    setWorkspace,
  };
  return (
    <Ctx.Provider value={value}>
      {checking ? (
        <div className="auth-screen">
          <Loading />
        </div>
      ) : !user ? (
        <Auth setup={setup} testEntry={testEntry} onLogin={check} />
      ) : (
        <Shell
          onLogout={async () => {
            if (testMode) {
              window.location.assign(returnUrl);
              return;
            }
            await authHttp.post("/sign-out");
            setUser(null);
          }}
        >
          <RouteBoundary routeKey={location.pathname + location.search}>
            <Routes>
              <Route path="/" element={<Overview />} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/projects/:id" element={<ProjectDetail />} />
              <Route path="/tasks" element={<Suspense fallback={<Loading/>}><TaskLibrary/></Suspense>}/>
              <Route path="/scenes" element={<Scenes />} />
              <Route path="/simulate" element={<Simulation />} />
              <Route path="/verification" element={<Verification />} />
              <Route path="/experiments" element={<Experiments />} />
              <Route path="/shift-trials" element={<Suspense fallback={<Loading/>}><ShiftTrialsRoute/></Suspense>} />
              <Route path="/field-pilot" element={<Suspense fallback={<Loading/>}><FieldPilotRoute/></Suspense>} />
              <Route path="/assets" element={<Assets />} />
              <Route path="/data" element={<DataLab />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/help" element={<Help />} />
              <Route
                path="*"
                element={
                  <Empty
                    title="页面不存在"
                    detail="从导航中选择一个工作区。"
                    action={
                      <Link className="button primary" to="/">
                        返回总览
                      </Link>
                    }
                  />
                }
              />
            </Routes>
          </RouteBoundary>
        </Shell>
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          <span>{toast}</span>
          <button aria-label="关闭提示" onClick={() => setToast("")}>
            <X size={16} />
          </button>
        </div>
      )}
    </Ctx.Provider>
  );
}
function Auth({ setup, testEntry, onLogin }: Any) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function enterTest() {
    setBusy(true);
    setError("");
    try {
      const r = await post("/test/enter");
      window.location.assign(r.url);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  async function submit(e: Any) {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      if (setup) await post("/setup", b);
      await authHttp.post("/sign-in/email", {
        email: b.email,
        password: b.password,
      });
      await onLogin();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-screen">
      <section className="auth-art">
        <img
          src="/assets/engineering/research-hangar-v4.png"
          alt="机器人研究空间概念图"
        />
        <div className="auth-art-copy">
          <div className="brand">
            <Orbit />
            RelVerify3D
          </div>
          <h1>
            从空间理解，
            <br />
            到可复核的行动。
          </h1>
          <p>场景、设备、任务与实验，在一个研究工作空间里连接。</p>
          <span>概念场景 · 实验使用真实引擎与记录</span>
        </div>
      </section>
      <section className="auth-form">
        <div className="mobile-brand">
          <Orbit />
          RelVerify3D
        </div>
        <h2>
          {testEntry
            ? "进入研究工作空间"
            : setup
              ? "建立你的研究空间"
              : "欢迎回来"}
        </h2>
        <p>
          {testEntry
            ? "无需密码即可测试，也可以使用账号继续已有研究。"
            : setup
              ? "先创建管理员账号。后续成员由管理员邀请创建。"
              : "登录后继续你的项目、任务和实验。"}
        </p>
        <span className="auth-secure">
          <ShieldCheck size={18} />
          本地研究工作空间
        </span>
        {testEntry && (
          <div className="auth-test-entry">
            <button
              type="button"
              className="primary auth-submit"
              disabled={busy}
              onClick={enterTest}
            >
              {busy ? (
                <LoaderCircle className="spin" size={18} />
              ) : (
                <ArrowRight size={18} />
              )}
              {busy ? "正在进入…" : "直接进入测试"}
            </button>
            <p>独立测试空间 · 无需账号 · 测试数据自动保存</p>
          </div>
        )}
        <ErrorLine error={error} />
        <details className="auth-account" open={!testEntry}>
          <summary>{setup ? "建立正式研究账号" : "使用账号登录"}</summary>
          <form onSubmit={submit}>
            {setup && (
              <Field label="姓名">
                <input
                  name="name"
                  required
                  maxLength={60}
                  autoComplete="name"
                  placeholder="研究者姓名"
                />
              </Field>
            )}
            <Field label="邮箱">
              <input
                name="email"
                type="email"
                required
                autoComplete="username"
                placeholder="name@lab.edu"
              />
            </Field>
            <Field
              label="密码"
              hint={setup ? "至少 12 个字符，请使用独立密码。" : undefined}
            >
              <input
                name="password"
                type="password"
                required
                minLength={setup ? 12 : 1}
                autoComplete={setup ? "new-password" : "current-password"}
                placeholder="输入密码"
              />
            </Field>
            <button className="primary auth-submit" disabled={busy}>
              {busy ? (
                <LoaderCircle className="spin" size={18} />
              ) : (
                <ArrowRight size={18} />
              )}
              {busy ? "正在连接…" : setup ? "创建空间并进入" : "登录工作空间"}
            </button>
          </form>
        </details>
        <div className="auth-foot">
          <ShieldCheck size={15} />
          {testEntry
            ? "测试数据与原账号分开保存，可随时返回账号登录。"
            : "会话由 Better Auth 管理，研究数据保存在本机。"}
          <br />
          {testEntry
            ? "进入后可导入示例研究，体验三维仿真与实验回放。"
            : "忘记密码时请联系本地管理员；恢复步骤见使用手册。"}
        </div>
      </section>
    </div>
  );
}
const navigation: Any[] = [
  {
    group: "项目与试点",
    items: [
      ["/", "现场作业台", LayoutDashboard],
      ["/field-pilot", "现场评估", ClipboardCheck],
      ["/shift-trials", "班次验收", CalendarCheck],
      ["/projects", "项目空间", FolderKanban],
      ["/tasks", "场景任务库", ListTree],
    ],
  },
  {
    group: "仿真与复核",
    items: [
      ["/scenes", "环境浏览", Box],
      ["/simulate", "三维仿真", Orbit],
      ["/verification", "空间关系复核", Waypoints],
    ],
  },
  {
    group: "数据与证据",
    items: [
      ["/experiments", "实验记录", FlaskConical],
      ["/assets", "资产库", Layers3],
      ["/data", "数据与模型", Database],
    ],
  },
];
function Shell({ children, onLogout }: Any) {
  const { user, projects, projectId, setProjectId, workspace } = useApp();
  const [open, setOpen] = useState(false),
    [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false),
    searchPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!searching) return;
    const previous = document.activeElement as HTMLElement;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const els = Array.from(
        searchPanel.current?.querySelectorAll<HTMLElement>(
          "button:not([disabled]),input,a[href]",
        ) || [],
      );
      const first = els[0],
        last = els.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [searching]);
  const location = useLocation(),
    nav = useNavigate();
  const current = navigation
    .flatMap((g) => g.items)
    .find((i) =>
      i[0] === "/"
        ? location.pathname === "/"
        : location.pathname.startsWith(i[0] as string),
    );
  useEffect(() => setOpen(false), [location]);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearching((v) => !v);
      }
      if (e.key === "Escape") { setSearching(false); setOpen(false); }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  return (
    <div className="app-shell">
      <aside id="platform-navigation" className={"sidebar " + (open ? "open" : "")}>
        <Link to="/" className="brand">
          <Orbit size={27} />
          <span>
            RelVerify3D<small>工业空间仿真与评估</small>
          </span>
        </Link>
        <div className="workspace-name">
          <span className="workspace-avatar">R</span>
          <div>
            <strong>{workspace}</strong>
            <small>
              {user.role === "admin" ? "管理员工作空间" : "研究工作空间"}
            </small>
          </div>
        </div>
        {navigation.map((g) => (
          <nav key={g.group} aria-label={g.group}>
            <p>{g.group}</p>
            {g.items.map(([path, name, Icon]: Any) => (
              <NavLink key={path} to={path} end={path === "/"}>
                <Icon size={19} />
                {name}
              </NavLink>
            ))}
          </nav>
        ))}
        <div className="sidebar-bottom">
          <NavLink to="/settings">
            <Settings size={18} />
            设置与管理
          </NavLink>
          <NavLink to="/help">
            <HelpCircle size={18} />
            方法与帮助
          </NavLink>
          <div className="user-block">
            <span className="user-avatar">{user.name.slice(0, 1)}</span>
            <div>
              <strong>{user.name}</strong>
              <small>
                {user.role === "admin"
                  ? "管理员"
                  : user.role === "viewer"
                    ? "只读成员"
                    : "研究成员"}
              </small>
            </div>
            <button title="退出登录" aria-label="退出登录" onClick={onLogout}>
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      {open && (
        <button
          className="sidebar-scrim"
          aria-label="关闭导航"
          onClick={() => setOpen(false)}
        />
      )}
      <div className="main-shell">
        <header className="topbar">
          <button
            className="mobile-menu icon"
            aria-label="打开导航" aria-controls="platform-navigation" aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Menu />
          </button>
          <div className="breadcrumb">
            <span>作业空间</span>
            <ChevronRight size={14} />
            <strong>{current?.[1] || "设置与帮助"}</strong>
          </div>
          <div className="topbar-actions">
            <button
              className="search-trigger"
              onClick={() => setSearching(true)}
            >
              <Search size={16} />
              <span>搜索项目、任务与页面</span>
              <kbd>⌘ K</kbd>
            </button>
            <span className="connection">
              <i />
              {user.id === "rv-local-test" ? "本地测试空间" : "本地服务"}
            </span>
            <UserRound size={18} />
          </div>
        </header>
        <div className="project-context">
          <div>
            <FolderKanban size={16} />
            <label htmlFor="active-project">当前项目</label>
            <select
              id="active-project"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              {!projects.length && <option value="">尚未创建项目</option>}
              {projects.map((p: Any) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <Link to="/projects">
            管理项目
            <ArrowRight size={14} />
          </Link>
        </div>
        <main id="main-content" key={location.pathname}>
          {children}
        </main>
        <footer className="app-footer">
          <span>RelVerify3D {pkg.version} · 工业仿真工作台</span>
          <span>仿真结果有适用边界，详情见方法说明。</span>
          <Link to="/help">方法与来源</Link>
        </footer>
      </div>
      {searching && (
        <div className="search-overlay" onClick={() => setSearching(false)}>
          <section
            ref={searchPanel}
            className="search-panel"
            role="dialog"
            aria-modal="true"
            aria-label="搜索"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="search-input">
              <Search size={20} />
              <input
                autoFocus
                aria-label="搜索项目、任务与页面" placeholder="搜索项目、任务、页面…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button aria-label="关闭搜索" onClick={() => setSearching(false)}>
                <X />
              </button>
            </div>
            <div className="search-results">
              {search.trim() && <button onClick={()=>{nav("/tasks?"+new URLSearchParams({q:search.trim()}));setSearching(false);setSearch("")}}>
                <ListTree size={18}/>在任务库搜索“{search.trim()}”<ArrowRight size={16}/></button>}
              {[
                ...navigation
                  .flatMap((g) => g.items)
                  .map(([path, name, Icon]: Any) => ({ path, name, Icon })),
                ...projects.map((p: Any) => ({
                  path: "/projects/" + p.id,
                  name: p.name,
                  Icon: FolderKanban,
                })),
              ]
                .filter((i) => i.name.includes(search))
                .map((i) => (
                  <button
                    key={i.path}
                    onClick={() => {
                      nav(i.path);
                      setSearching(false);
                      setSearch("");
                    }}
                  >
                    <i.Icon size={18} />
                    {i.name}
                    <ArrowRight size={16} />
                  </button>
                ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
function Overview() {
  return <ResearchOverview {...useApp()} />;
}
function Projects() {
  const { projects, notify, refresh, setProjectId, user } = useApp(),
    [params] = useSearchParams(),
    nav = useNavigate();
  const [creating, setCreating] = useState(params.has("new")),
    [query, setQuery] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function create(e: Any) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const p = await post(
        "/projects",
        Object.fromEntries(new FormData(e.currentTarget)),
      );
      refresh();
      setProjectId(p.id);
      nav("/projects/" + p.id);
      notify("项目已创建。下一步添加场景或进入仿真。");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <Heading
        title="项目空间"
        description="围绕研究目标，组织场景配置、三维资产和实验记录。"
      >
        {user.role !== "viewer" && (
          <button className="primary" onClick={() => setCreating((v) => !v)}>
            {creating ? <X size={17} /> : <Plus size={17} />}{" "}
            {creating ? "收起新建" : "创建项目"}
          </button>
        )}
      </Heading>
      {creating && (
        <section className="form-section">
          <h2>新建研究项目</h2>
          <form onSubmit={create}>
            <div className="form-grid">
              <Field label="项目名称">
                <input
                  name="name"
                  required
                  maxLength={80}
                  placeholder="例如：仓储移动机器人的任务规划"
                />
              </Field>
              <Field label="主要应用领域">
                <select name="domain">
                  {Object.entries(DOMAINS).map(([id, d]: Any) => (
                    <option key={id} value={id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="研究目标">
              <textarea
                name="description"
                maxLength={1200}
                rows={3}
                placeholder="描述需要验证的问题、基线和评价指标。"
              />
            </Field>
            <ErrorLine error={error} />
            <div className="form-actions">
              <button
                className="secondary"
                type="button"
                onClick={() => setCreating(false)}
              >
                取消
              </button>
              <button className="primary" disabled={busy}>
                {busy ? "正在创建…" : "创建项目"}
              </button>
            </div>
          </form>
        </section>
      )}
      <div className="list-toolbar">
        <div className="input-search">
          <Search size={17} />
          <input
            aria-label="搜索项目"
            placeholder="搜索项目名称或研究目标"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <span>{projects.length} 个项目</span>
      </div>
      <div className="project-grid">
        {projects
          .filter((p: Any) => (p.name + p.description).includes(query))
          .map((p: Any) => (
            <Link className="project-card" key={p.id} to={"/projects/" + p.id}>
              <div className="project-image">
                <img
                  src={"/assets/engineering/scenes/" + p.domain + ".jpg"}
                  alt={DOMAINS[p.domain].name + "引擎场景图"}
                />
              </div>
              <div className="project-card-copy">
                <h2>{p.name}</h2>
                <p>
                  {p.description || "尚未填写研究目标。打开项目可以补充说明。"}
                </p>
                <div>
                  <span>
                    {DOMAINS[p.domain]?.name} · {p.runCount} 次实验 ·{" "}
                    {p.assetCount} 个资产
                  </span>
                  <ChevronRight size={18} />
                </div>
              </div>
            </Link>
          ))}
      </div>
      {!projects.length && (
        <Empty
          title="开始一个研究项目"
          detail="项目是实验的组织单位。为每个研究问题建立独立项目，避免配置和结果混杂。"
        />
      )}
    </div>
  );
}
function ProjectDetail() {
  const { notify, refresh, setProjectId, user, revision } = useApp(),
    loc = useLocation(),
    nav = useNavigate();
  const id = loc.pathname.split("/").at(-1)!;
  const { data: p, error } = useData("/projects/" + id, revision, 5000);
  const [tab, setTab] = useState("scenarios"),
    [edit, setEdit] = useState(false);
  useEffect(() => setProjectId(id), [id]);
  async function save(e: Any) {
    e.preventDefault();
    try {
      await http.patch(
        "/projects/" + id,
        Object.fromEntries(new FormData(e.currentTarget)),
      );
      refresh();
      setEdit(false);
      notify("项目说明已更新");
    } catch (e) {
      notify(errorText(e));
    }
  }
  if (error)
    return (
      <div className="page">
        <ErrorLine error={error} />
      </div>
    );
  if (!p) return <Loading />;
  return (
    <div className="page">
      <Link className="back-link" to="/projects">
        项目空间
        <ChevronRight size={14} />
        {p.name}
      </Link>
      <Heading
        title={p.name}
        description={p.description || "在项目设置中补充研究目标。"}
      >
        <button
          className="secondary"
          disabled={!p.canEdit}
          onClick={() => setEdit((v) => !v)}
        >
          <Settings size={16} />
          项目设置
        </button>
        <Link className="button primary" to={"/simulate?domain=" + p.domain}>
          <Play size={16} />
          创建实验
        </Link>
      </Heading>
      {!p.canEdit && (
        <p className="permission-note">
          当前项目为只读权限，可以查看配置、轨迹和结果。
        </p>
      )}
      {edit && p.canEdit && (
        <section className="form-section">
          <form onSubmit={save}>
            <div className="form-grid">
              <Field label="项目名称">
                <input
                  name="name"
                  defaultValue={p.name}
                  required
                  maxLength={80}
                />
              </Field>
              <Field label="主要领域">
                <select name="domain" defaultValue={p.domain}>
                  {Object.entries(DOMAINS).map(([k, v]: Any) => (
                    <option key={k} value={k}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="研究目标">
              <textarea
                name="description"
                defaultValue={p.description}
                rows={3}
              />
            </Field>
            <div className="form-actions">
              {p.canManage && (
                <ConfirmButton
                  detail="删除项目及其全部实验和资产？"
                  onConfirm={async () => {
                    try {
                      await http.delete("/projects/" + id);
                      refresh();
                      nav("/projects");
                    } catch (e) {
                      notify(errorText(e));
                    }
                  }}
                />
              )}
              <button className="primary" disabled={!p.canEdit}>
                保存说明
              </button>
            </div>
          </form>
        </section>
      )}
      <div className="project-banner">
        <ScenePlan domain={p.domain} />
        <div>
          <h2>{DOMAINS[p.domain].name}研究空间</h2>
          <p>
            {p.scenarios.length} 个保存配置 · {p.runs.length} 次实验 ·{" "}
            {p.assets.length} 个自有资产
          </p>
          <small>
            创建于 {date(p.createdAt)} · 配置、资产与结果通过项目 ID 关联
          </small>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {[
          ["scenarios", "场景配置"],
          ["runs", "实验记录"],
          ["assets", "项目资产"],
          ["members", "项目成员"],
        ].map(([k, n]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
          >
            {n}
            <span>{p[k]?.length}</span>
          </button>
        ))}
      </div>
      {tab === "scenarios" &&
        (p.scenarios.length ? (
          <div className="scenario-list">
            {p.scenarios.map((s: Any) => (
              <div className="scenario-row" key={s.id}>
                <Waypoints size={22} />
                <div>
                  <h3>{s.name}</h3>
                  <p>
                    {DOMAINS[s.config.domain].name} ·{" "}
                    {DEVICES[s.config.device].name} · 间距 {s.config.margin} m
                  </p>
                </div>
                <Link
                  className="button secondary"
                  to={"/simulate?scenario=" + s.id}
                >
                  打开配置
                  <ArrowRight size={15} />
                </Link>
                {p.canEdit && (
                  <ConfirmButton
                    onConfirm={async () => {
                      await http.delete("/scenarios/" + s.id);
                      refresh();
                    }}
                  />
                )}
              </div>
            ))}
          </div>
        ) : (
          <Empty
            title="还没有保存的场景配置"
            detail="在三维仿真中配置设备、任务点和策略，然后保存到此项目。"
            action={
              <Link
                className="button secondary"
                to={"/simulate?domain=" + p.domain}
              >
                配置场景
                <ArrowRight size={15} />
              </Link>
            }
          />
        ))}
      {tab === "runs" && <RunTable runs={p.runs} />}{" "}
      {tab === "assets" && <AssetList assets={p.assets} projectId={p.id} />}{" "}
      {tab === "members" && <ProjectMembers project={p} />}
    </div>
  );
}
function Scenes() {
  const [filter, setFilter] = useState("all"),
    [gallery, setGallery] = useState(false);
  return (
    <div className="page">
      <Heading
        title="环境浏览"
        description="按设备查看基础环境，或从任务库直接载入带有工序和约束的配置。"
      >
        <Link className="button primary" to="/tasks"><ListTree size={16}/>选择场景任务</Link>
        <button className="secondary" onClick={() => setGallery((v) => !v)}>
          <Orbit size={17} />
          {gallery ? "收起空间画廊" : "空间画廊"}
        </button>
      </Heading>
      {gallery && (
        <div className="spatial-gallery">
          <Suspense fallback={<Loading />}>
            <CircularGallery
              items={Object.entries(DOMAINS).map(([k, v]: Any) => ({
                image: "/assets/engineering/scenes/" + (["warehouse", "factory", "workcell"].includes(k) ? "industrial-" + k + ".png" : k + ".jpg"),
                text: v.name + " · " + (k === "warehouse" ? "42 × 30 m" : k === "factory" ? "44 × 32 m" : v.area),
              }))}
              bend={1.5}
              textColor="#ffffff"
              borderRadius={0.025}
            />
          </Suspense>
          <small>实际引擎场景画廊 · 拖动浏览。使用下方入口加载交互场景。</small>
        </div>
      )}
      <div className="tabs">
        {[
          ["all", "全部场景"],
          ["ground", "地面移动"],
          ["air", "空中巡检"],
          ["arm", "操作工位"],
        ].map(([k, n]) => (
          <button
            key={k}
            className={filter === k ? "active" : ""}
            onClick={() => setFilter(k)}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="scene-grid">
        {Object.entries(DOMAINS)
          .filter(
            ([k, v]: Any) =>
              filter === "all" ||
              (filter === "arm" && v.devices.includes("arm")) ||
              (filter === "air" && v.devices.includes("drone")) ||
              (filter === "ground" &&
                (v.devices.includes("robot") || v.devices.includes("car"))),
          )
          .map(([k, d]: Any) => (
            <AnimatedContent
              key={k}
              distance={12}
              duration={0.3}
              animateOpacity={false}
            >
              <article className="scene-card">
                <img
                  className="scene-render"
                  src={"/assets/engineering/scenes/" + (["warehouse", "factory", "workcell"].includes(k) ? "industrial-" + k + ".png" : k + ".jpg")}
                  alt={d.name + "实际引擎场景图"}
                  loading="lazy"
                />
                <div className="scene-card-content">
                  <div className="scene-card-title">
                    <h2>{d.name}</h2>
                    <span>{k === "warehouse" ? "42 × 30 m" : k === "factory" ? "44 × 32 m" : d.area}</span>
                  </div>
                  <p>{d.task}</p>
                  <div className="device-chips">
                    {d.devices.map((t: string) => (
                      <span key={t}>{DEVICES[t].name}</span>
                    ))}
                  </div>
                  <div className="scene-card-foot">
                    <small>
                      {k === "barn" ? "公开 BARN 合成地图" : "参数化几何场景"}
                    </small>
                    <Link
                      className="button secondary"
                      to={"/simulate?domain=" + k}
                    >
                      进入场景
                      <ArrowRight size={15} />
                    </Link>
                  </div>
                </div>
              </article>
            </AnimatedContent>
          ))}
      </div>
      <section className="boundary-note">
        <ShieldCheck size={22} />
        <p>
          场景图来自本软件实际三维引擎，包含米制尺度与实体标注。项目中的平面图依据几何参数绘制；连线仅作示意。进入工作区后，规划器重新计算可行路径。
        </p>
      </section>
    </div>
  );
}
function RunTable({ runs }: Any) {
  return !runs.length ? (
    <Empty
      title="还没有实验记录"
      detail="提交一次服务端实验后，结果和轨迹会永久关联到项目。"
    />
  ) : (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>实验 / 场景</th>
            <th>状态</th>
            <th>路程</th>
            <th>模拟时间</th>
            <th>创建时间</th>
            <th>
              <span className="sr-only">操作</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r: Any) => (
            <tr key={r.id}>
              <td>
                <strong>{r.name}</strong>
                <small>
                  {DOMAINS[r.config.domain]?.name} ·{" "}
                  {DEVICES[r.config.device]?.name}
                </small>
              </td>
              <td>
                <RunStatus run={r} />
              </td>
              <td>{number(r.result?.metrics?.distance)} m</td>
              <td>{number(r.result?.metrics?.simTime, 1)} s</td>
              <td>{date(r.createdAt)}</td>
              <td>
                <Link className="table-link" to={"/experiments?run=" + r.id}>
                  查看
                  <ChevronRight size={14} />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
const baseConfig = (domain = "warehouse"): Any => ({
  domain,
  layout: ["warehouse", "factory"].includes(domain) ? "industrial-v1" : "legacy",
  operationProfile: ["warehouse", "factory"].includes(domain) ? "shift" : "baseline",
  device: DOMAINS[domain]?.device || "robot",
  speed: 1,
  margin: domain === "barn" ? 0.02 : 0.12,
  ordering: ["workcell", "campus"].includes(domain) ? "exact" : "optimal",
  dynamic: false,
  mapId: 0,
});
function Simulation() {
  const { projectId, projects, setProjectId, notify, refresh, user } = useApp(),
    [params] = useSearchParams(),
    nav = useNavigate();
  const [c, setC] = useState<Any>(() =>
      baseConfig(
        Object.hasOwn(DOMAINS, params.get("domain") || "")
          ? params.get("domain")!
          : "warehouse",
      ),
    ),
    [world, setWorld] = useState<Any>(null),
    [state, setState] = useState<Any>({
      status: "ready",
      pos: [0, 0, 0],
      t: 0,
    }),
    [inspection, setInspection] = useState<Any>(null),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [configTab, setConfigTab] = useState("mission"),
    [stationDrafts, setStationDrafts] = useState<StationDrafts>({}),
    [stationUnit, setStationUnit] = useState<SurveyUnit>("m"),
    [layers, setLayers] = useState({
      labels: true,
      grid: false,
      envelope: false,
      operations: true,
    }),
    [measure, setMeasure] = useState(false),
    [follow, setFollow] = useState(false),
    [cutaway, setCutaway] = useState(true),
    [expanded, setExpanded] = useState(false),
    [speed, setSpeed] = useState(1),
    [savedName, setSavedName] = useState(""),
    [sourceScenario, setSourceScenario] = useState<Any>(null),
    [sourceRun, setSourceRun] = useState<Any>(null),
    [routeLoading, setRouteLoading] = useState(true),
    [routeError, setRouteError] = useState(""),
    [operationError, setOperationError] = useState(""),
    [draftNotice, setDraftNotice] = useState(""),
    [retry, setRetry] = useState(0),
    [pendingAction, setPendingAction] = useState<string | null>(null),
    [newProjectName, setNewProjectName] = useState("");
  const canvas = useRef<HTMLDivElement>(null),
    view = useRef<Any>(null),
    mission = useRef<Any>(null),
    speedRef = useRef(1),
    replay = useRef<Any>(null),
    [replayData, setReplayData] = useState<Any>(null),
    [replayCursor, setReplayCursor] = useState(0),
    [mapOptions, setMapOptions] = useState<Any[]>([]),
    [sceneRetry, setSceneRetry] = useState(0),
    hydratedRoute = useRef<string | null>(null),
    operationPending = useRef(false);
  const routeKey = params.toString(),
    rerunId = params.get("copyRun") || (params.has("scenario") ? params.get("fromRun") : null),
    draftKey = simulationDraftKey(user.id) + (rerunId ? ".rerun." + encodeURIComponent(rerunId) + (params.get("scenario") ? ".scenario." + encodeURIComponent(params.get("scenario")!) : "") : ""),
    sourceTask = MISSION_TASKS.find(t => t.id === c.templateId),
    currentProject = projects.find((p: Any) => p.id === projectId),
    wrongRerunProject = !!sourceRun && sourceRun.projectId !== projectId,
    canEdit = user.role !== "viewer" && (!projectId || !!currentProject?.canEdit) && !wrongRerunProject,
    isReplay = !!params.get("replay"),
    canUpdate = !!sourceScenario && sourceScenario.projectId === projectId,
    configChanged =
      !sourceScenario ||
      stableJSON(simulationConfigSnapshot(c)) !== stableJSON(sourceScenario.config),
    dirty =
      !canUpdate || configChanged || savedName.trim() !== sourceScenario.name,
    orderings = comparisonOrderings(c, c.goals ?? world?.goals);
  useEffect(() => {
    const changed = () => setExpanded(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);
  useEffect(() => {
    const controller = new AbortController();
    hydratedRoute.current = null;
    setRouteLoading(true);
    setRouteError("");
    setOperationError("");
    setReplayData(null);
    setSourceScenario(null);
    setSourceRun(null);
    setDraftNotice("");
    setPendingAction(null);
    const request = async (path: string) =>
      (await http.get(path, { signal: controller.signal })).data.data;
    const apply = (config: Any, name = "", source: Any = null) => {
      if (controller.signal.aborted) return;
      setC(structuredClone(config));
      setSavedName(name);
      setSourceScenario(source);
      setMeasure(false);
      setFollow(false);
    };
    const draft = readSimulationDraft(localStorage, draftKey);
    const validDraft =
      draft &&
      Object.hasOwn(DOMAINS, draft.config.domain) &&
      DOMAINS[draft.config.domain]?.devices?.includes(draft.config.device);
    (async () => {
      try {
        const sid = params.get("scenario"),
          rid = params.get("replay"),
          copyId = params.get("copyRun");
        if (rid) {
          const r = await request("/runs/" + encodeURIComponent(rid));
          if (controller.signal.aborted) return;
          if (!r.result?.trajectory?.length)
            throw Error("此实验尚无可回放轨迹，请返回实验记录查看状态。");
          apply(r.config, r.name);
          setProjectId(r.projectId);
          setReplayData(r.result);
        } else if (copyId) {
          const r = await request("/runs/" + encodeURIComponent(copyId) + "?view=comparison");
          if (controller.signal.aborted) return;
          if (!r.config || !DOMAINS[r.config.domain]?.devices.includes(r.config.device))
            throw Error("来源记录的场景或设备在此版本中不可用。可在实验详情导出原记录。");
          const restore = validDraft && draft.projectId === r.projectId;
          apply(restore ? draft.config : historicalConfig(r), restore ? draft.name : (r.name + " · 复跑").slice(0,80));
          setSourceRun(r);
          setProjectId(r.projectId);
          if (restore) setDraftNotice("已恢复此来源实验的独立草稿。");
        } else if (sid) {
          const [source, origin] = await Promise.all([
            request("/scenarios/" + encodeURIComponent(sid)),
            rerunId ? request("/runs/" + encodeURIComponent(rerunId) + "?view=comparison") : null,
          ]);
          if (controller.signal.aborted) return;
          if (origin && origin.projectId !== source.projectId) throw Error("来源实验与保存配置属于不同项目。");
          setSourceRun(origin);
          const restore =
            validDraft &&
            draft.source?.id === sid &&
            draft.source?.name === source.name &&
            stableJSON(draft.source?.config) === stableJSON(source.config);
          apply(
            restore ? draft.config : source.config,
            restore ? draft.name : source.name,
            source,
          );
          setProjectId(source.projectId);
          if (
            restore &&
            (stableJSON(draft.config) !== stableJSON(source.config) ||
              draft.name !== source.name)
          )
            setDraftNotice("已恢复该配置尚未保存的本机修改。");
        } else if (params.has("task")) {
          const task = MISSION_TASKS.find(t => t.id === params.get("task"));
          if (!task) throw Error("这个仿真任务不存在，请返回任务库重新选择。");
          if (validDraft && !draft.source && draft.config.templateId === task.id && draft.projectId === projectId)
            apply(draft.config, draft.name);
          else apply({...task.config, templateId:task.id}, task.title);
        } else if (
          !params.get("domain") &&
          !params.has("fresh") &&
          validDraft
        ) {
          apply(draft.config, draft.name, draft.source || null);
          if (draft.projectId) setProjectId(draft.projectId);
          setDraftNotice("已恢复上次编辑的本机草稿。");
        } else {
          const domain =
            params.get("domain") || currentProject?.domain || "warehouse";
          const initial = baseConfig(
            Object.hasOwn(DOMAINS, domain) ? domain : "warehouse",
          );
          apply(initial);
          if (params.get("domain") || params.has("fresh")) {
            writeSimulationDraft(localStorage, draftKey, {
              config: initial,
              name: "",
              projectId,
              source: null,
            });
            nav("/simulate", { replace: true });
          }
        }
      } catch (e) {
        if (!controller.signal.aborted) setRouteError(errorText(e));
      } finally {
        if (!controller.signal.aborted) {
          hydratedRoute.current = routeKey;
          setRouteLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, [routeKey, user.id, retry]);
  useEffect(() => {
    if (
      routeLoading ||
      routeError ||
      isReplay ||
      wrongRerunProject ||
      hydratedRoute.current !== routeKey
    )
      return;
    if (
      !writeSimulationDraft(localStorage, draftKey, {
        config: simulationConfigSnapshot(c),
        name: savedName,
        projectId,
        source: sourceScenario,
      })
    )
      setDraftNotice("浏览器未能保存草稿，请及时保存配置到项目。");
  }, [
    JSON.stringify(c),
    savedName,
    projectId,
    sourceScenario,
    routeLoading,
    routeError,
    routeKey,
  ]);
  useEffect(() => {
    if (
      routeLoading ||
      routeError ||
      isReplay ||
      sourceRun ||
      !sourceScenario ||
      !projectId ||
      sourceScenario.projectId === projectId ||
      !currentProject
    )
      return;
    writeSimulationDraft(localStorage, draftKey, {
      config: simulationConfigSnapshot(c),
      name: savedName,
      projectId,
      source: null,
    });
    setSourceScenario(null);
    setDraftNotice("目标项目已切换，当前内容将保存为新配置。");
    nav("/simulate", { replace: true });
  }, [projectId, routeLoading]);
  const locked = state.status === "running" || state.status === "paused";
  function locateObstacle(index:number) {
    const obstacle=world?.obstacles[index];
    if (obstacle) {
      view.current?.select({kind:"obstacle",id:obstacle.id,name:obstacle.id || "障碍 "+(index+1),obstacle});
      view.current?.focusSelection();
    }
  }
  const editingLocked = locked || isReplay || routeLoading || !!routeError || busy;
  const stationPending = Object.keys(stationDrafts).length > 0;
  const controlsLocked = editingLocked || stationPending;
  const survey = useMemo(() => world ? inspectStations(world, c.margin, stationDrafts, stationUnit) : null,
    [world, c.margin, stationDrafts, stationUnit]);
  const stationBlocked = !isReplay && (stationPending || (!!c.goals && survey?.valid === false));
  const stationFocus = useRef<{oldWorld:Any;id:string}|null>(null);
  useEffect(()=>{
    if(ready && world && !stationPending && stationFocus.current && world!==stationFocus.current.oldWorld && configTab==="goals"){
      document.getElementById(stationFocus.current.id)?.focus();
      stationFocus.current=null;
    }
  },[ready,world,stationPending,configTab]);
  useEffect(() => { setStationDrafts({}); }, [routeKey, projectId]);
  function editStation(id:string) {
    setConfigTab("goals");
    view.current?.select({kind:"goal",id});
    view.current?.focusSelection();
    requestAnimationFrame(()=>document.getElementById("survey-edit-"+id+"-X")?.focus());
  }
  function applyStations() {
    if (editingLocked || !stationPending || !survey?.valid) return;
    stationFocus.current = {oldWorld:world,id:document.activeElement?.id.startsWith("survey-edit-") ? document.activeElement.id : "survey-edit-"+Object.keys(stationDrafts)[0]+"-X"};
    setStationDrafts({});
    setWorld(null);
    setReady(false);
    setC((previous:Any)=>({...previous,goals:survey.goals}));
    notify("已应用整组站点坐标，配置可保存或提交。");
  }
  const readout = (m: Any) => ({
    status: m.status,
    pos: m.pos.slice(),
    t: m.t,
    speed: m.speed,
    distance: m.distance,
    heading: m.heading,
    completed: m.completed.slice(),
    target: m.target?.name,
    minClearance: m.minClearance,
    replans: m.replans,
    safetyStops: m.safetyStops,
    joints: m.joints?.slice(),
    log: m.log.slice(-12),
    telemetry: m.telemetry.slice(-100),
    operationPhase: m.operationPhase,
    serviceRemaining_s: m.serviceRemaining_s,
    serviceTime_s: m.serviceTime_s,
    waitTime_s: m.waitTime_s,
    zoneViolationCount: m.zoneViolationCount,
    emergencyStops: m.emergencyStops,
  });
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setWorld(null);
    setInspection(null);
    mission.current = null;
    replay.current = null;
    if (routeLoading || routeError) return;

    setError("");
    let v: Any = null;
    if (c.domain === "barn") {
      sceneResources.maps().then((maps) => {
        if (!cancelled) setMapOptions(maps);
      }, () => {}); // The load below reports the map error and enables retry.
    }
    Promise.all([
      import(/* @vite-ignore */ missionModulePath),
      sceneResources.load(c, { geometryOnly: !!replayData }),
    ])
      .then(([mod, { map, model }]) => {
        if (cancelled || !canvas.current) return;
        const w = configuredWorld(c, map, replayData?.world);
        const m = new Mission(w, {
          speed: c.speed,
          margin: c.margin,
          arrivalTolerance_m: c.arrivalTolerance_m,
          ordering: c.ordering,
          model,
        });
        mission.current = m;
        setWorld(w);
        replay.current = replayData
          ? { playing: false, time: 0, frames: prepareReplay(replayData) }
          : null;
        let accumulator = 0,
          lastUi = 0;
        v = new mod.MissionView(
          canvas.current,
          (dt: number) => {
            if (cancelled) return;
            if (replayData && replay.current) {
              const rp = replay.current;
              if (rp.playing) rp.time += dt * speedRef.current;
              const p = replayStateAt(
                replayData,
                rp.frames,
                rp.time,
                rp.playing,
              );
              if (p) {
                Object.assign(m, p);
                if (p.ended) rp.playing = false;
              }
            } else {
              accumulator += Math.min(dt, 0.1) * speedRef.current;
              let n = 0;
              while (accumulator >= 0.05 && n < 20) {
                m.tick(0.05);
                accumulator -= 0.05;
                n++;
              }
            }
            v.update(m);
            lastUi += dt;
            if (lastUi > 0.15) {
              lastUi = 0;
              setState(readout(m));
              if (replay.current) setReplayCursor(Math.min(replay.current.time, replay.current.frames.at(-1)?.t || 0));
              setInspection(v.describeSelection());
            }
          },
          () => {},
          (i: Any) => setInspection(i),
        );
        view.current = v;
        v.setWorld(w);
        setCutaway(true);
        if (replay.current) {
          const requested = Number(params.get("time") || 0);
          replay.current.time = Number.isFinite(requested) ? Math.max(0, Math.min(requested, replay.current.frames.at(-1)?.t || 0)) : 0;
          const initial = replayStateAt(replayData, replay.current.frames, replay.current.time, false);
          if (initial) { Object.assign(m, initial); v.setRecordedTrace(replay.current.frames, initial.t); }
          setReplayCursor(replay.current.time);
        }
        v.update(m);
        for (const [layer, on] of Object.entries(layers)) {
          if (layer === "operations") v.setOperationsVisible?.(on);
          else v.setLayer(layer, on);
        }
        setMeasure(false);
        setFollow(false);
        v.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
        setState(readout(m));
        setReady(true);
      })
      .catch((e) => {
        if (!cancelled)
          setError(
            "三维视图加载失败：" +
              e.message +
              "。仍可提交服务端实验。",
          );
      });
    return () => {
      cancelled = true;
      v?.dispose();
      view.current = null;
    };
  }, [JSON.stringify(c), replayData, routeLoading, routeError, retry, sceneRetry]);
  function configure(k: string, v: Any) {
    if (controlsLocked) return;
    setC((a: Any) => ({ ...a, [k]: v }));
  }
  function seekReplay(time: number) {
    const rp = replay.current, m = mission.current, v = view.current;
    if (!rp || !m || !v || !replayData || !Number.isFinite(time)) return;
    rp.time = Math.max(0, Math.min(time, rp.frames.at(-1)?.t || 0));
    rp.playing = false;
    setReplayCursor(rp.time);
    const frame = replayStateAt(replayData, rp.frames, rp.time, false);
    if (!frame) return;
    Object.assign(m, frame);
    v.setRecordedTrace(rp.frames, frame.t);
    v.update(m);
    setState(readout(m));
    setInspection(v.describeSelection());
  }
  function action(a: string) {
    if (stationBlocked && ["start","step"].includes(a)) return;
    try {
      const m = mission.current;
      if (!m || !view.current) return;
      if (a === "start") {
        if (replay.current) replay.current.playing = true;
        else m.start();
      }
      if (a === "pause") {
        if (replay.current) replay.current.playing = false;
        else m.pause();
      }
      if (a === "step") {
        if (replay.current) {
          replay.current.time += 0.2;
        } else {
          m.start();
          for (let i = 0; i < 4; i++) m.tick(0.05);
          m.pause();
        }
      }
      if (a === "reset") {
        if (replay.current) { seekReplay(0); return; }
        setC((v: Any) => ({ ...v, reset: Date.now() }));
      }
      if (a === "overview") {view.current.overview();setCutaway(true);setFollow(false);}
      if (a === "top") {view.current.top();setCutaway(true);setFollow(false);}
      if (a === "walkthrough") {view.current.walkthrough();setCutaway(false);setFollow(false);}
      if (a === "expand") {
        const target = canvas.current?.closest(".world-pane");
        const pending = document.fullscreenElement ? document.exitFullscreen() : target?.requestFullscreen();
        pending?.catch(() => notify("当前浏览器无法展开全屏，可放大窗口继续查看。"));
      }
      if (a === "focus") view.current.focusSelection();
      if (a === "measure") {
        view.current.measureMode = !measure;
        setMeasure(!measure);
      }
      if (a === "clear") view.current.clearMeasurement();
      if (a === "follow") {
        view.current.setFollow(!follow);
        setFollow(!follow);
      }
      if (a === "snapshot") {
        const link = document.createElement("a");
        link.href = view.current.screenshot();
        link.download = "RelVerify3D-" + c.domain + ".png";
        link.click();
        notify("已导出当前三维画面");
      }
      view.current.update(m);
      setState(readout(m));
    } catch (e) {
      notify(errorText(e));
    }
  }
  function cleanConfig() {
    return simulationConfigSnapshot(c);
  }
  async function executeOperation(action: string, pid: string) {
    const config = cleanConfig(),
      name = savedName.trim() || DOMAINS[c.domain].name + "任务配置",
      linkedScenario =
        sourceScenario?.projectId === pid
          ? sourceScenario.id
          : undefined;
    if (action === "run" || action === "batch") {
      const result = await submitExperiment(
        user.id,
        "/projects/" + pid + (action === "batch" ? "/runs/batch" : "/runs"),
        {
          name,
          config,
          ...(linkedScenario ? { scenarioId: linkedScenario } : {}),
          ...(sourceRun ? { sourceRunId: sourceRun.id } : {}),
          ...(action === "batch" ? { orderings } : {}),
        },
      );
      refresh();
      notify(
        action === "batch"
          ? "同条件策略对照已提交，结果将分别保存。"
          : "实验已提交，服务端正在独立计算。",
      );
      nav(
        action === "batch"
          ? "/experiments?compare=" + result.runIds.join(",")
          : "/experiments?run=" + result.id,
      );
      return;
    }
    const updating = action === "save" && sourceScenario?.projectId === pid;
    const nextName = action === "copy" ? (name + " · 副本").slice(0, 80) : name;
    let saved;
    if (updating) {
      const updated = await http.patch("/scenarios/" + sourceScenario.id, {
        name: nextName,
        config,
      });
      saved = { ...sourceScenario, name: nextName, config: updated.data.data.config };
    } else
      saved = await post("/projects/" + pid + "/scenarios", {
        name: nextName,
        config,
      });
    setC(structuredClone(saved.config));
    setSourceScenario(saved);
    setSavedName(nextName);
    setDraftNotice("配置已保存到项目，本机草稿同步保留。");
    refresh();
    notify(updating ? "已更新原配置" : "已保存新配置");
    nav("/simulate?scenario=" + saved.id + (sourceRun ? "&fromRun=" + encodeURIComponent(sourceRun.id) : ""), { replace: true });
  }
  async function persist(action: string) {
    if (
      stationBlocked || operationPending.current ||
      isReplay ||
      routeLoading ||
      routeError ||
      !canEdit
    )
      return;
    setOperationError("");
    if (!projectId) {
      setPendingAction(action);
      setNewProjectName(DOMAINS[c.domain].name + "研究项目");
      return;
    }
    operationPending.current = true;
    setBusy(true);
    try {
      await executeOperation(action, projectId);
    } catch (e) {
      setOperationError(errorText(e));
    } finally {
      operationPending.current = false;
      setBusy(false);
    }
  }
  async function createProject(e: Any) {
    e.preventDefault();
    if (operationPending.current || stationBlocked) return;
    operationPending.current = true;
    setBusy(true);
    setOperationError("");
    try {
      const project = await post("/projects", {
        name: newProjectName.trim(),
        domain: c.domain,
        description: "在三维工作区中创建的研究项目。",
      });
      setProjectId(project.id);
      refresh();
      const action = pendingAction;
      setPendingAction(null);
      if (action) await executeOperation(action, project.id);
    } catch (e) {
      setOperationError(errorText(e));
    } finally {
      operationPending.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="simulation-page">
      <div className="simulation-heading">
        <div>
          <h1>{isReplay ? "实验轨迹回放" : "三维仿真工作区"}</h1>
          <p>
            {DOMAINS[c.domain].name} · {DEVICES[c.device].name} ·{" "}
            {world?.size.join(" × ")} m
          </p>
        </div>
        <div className="simulation-actions">
          <Badge status={state.status} />
          {!isReplay && (
            <>
              <button
                className="secondary"
                disabled={
                  stationBlocked || busy ||
                  !canEdit ||
                  routeLoading ||
                  !!routeError ||
                  (canUpdate && !dirty)
                }
                onClick={() => persist("save")}
              >
                <Save size={16} />
                {busy ? "正在处理…" : canUpdate ? "保存修改" : "保存配置"}
              </button>
              {canUpdate && (
                <button
                  className="secondary"
                  disabled={stationBlocked || busy || !canEdit || routeLoading || !!routeError}
                  onClick={() => persist("copy")}
                >
                  另存为
                </button>
              )}
              {c.device !== "arm" && (
                <button
                  className="secondary"
                  disabled={orderings.length < 2 || stationBlocked || busy || !canEdit || routeLoading || !!routeError}
                  onClick={() => persist("batch")}
                >
                  <Layers3 size={16} />
                  提交策略对照
                </button>
              )}
              <button
                className="primary"
                disabled={stationBlocked || busy || !canEdit || routeLoading || !!routeError}
                onClick={() => persist("run")}
              >
                <FlaskConical size={16} />
                提交服务端实验
              </button>
            </>
          )}
          {isReplay && (
            <button
              className="primary"
              disabled={routeLoading || !!routeError}
              onClick={() => nav("/simulate?copyRun=" + params.get("replay"))}
            >
              <Plus size={16} />
              复制为新实验
            </button>
          )}
        </div>
      </div>
      {stationPending && <div className="survey-pending" role="status">有 {Object.keys(stationDrafts).length} 个站点尚未应用。应用或撤回后可执行、保存与提交。
        {configTab!=="goals" && <button type="button" className="table-link" onClick={()=>editStation(Object.keys(stationDrafts)[0])}>继续编辑坐标</button>}</div>}
      {!stationPending && stationBlocked && configTab==="mission" && <div className="survey-pending" role="status">当前站点不满足所选约束。
        <button type="button" className="table-link" onClick={()=>editStation(Object.keys(survey!.issues)[0]||world.goals[0].id)}>检查任务点</button></div>}
      {!isReplay && sourceRun && !routeLoading && !routeError &&
        <RerunDraft source={sourceRun} config={c} locked={controlsLocked || !canEdit}
          onToggle={()=>configure("dynamic",!c.dynamic)}
          onRestore={()=>setC(historicalConfig(sourceRun))}/>}
      {!isReplay && !routeError && !routeLoading && <TaskContext kind="mission" task={sourceTask}
        onReset={sourceTask && !controlsLocked ? () => {setC(structuredClone({...sourceTask.config,templateId:sourceTask.id}));setSavedName(sourceTask.title)} : undefined}/>}
      <ErrorLine error={operationError || routeError || error} />
      {error && !routeError && !routeLoading && (
        <div className="simulation-recovery">
          <button className="secondary" onClick={() => setSceneRetry(n => n + 1)}>
            重试三维视图
          </button>
        </div>
      )}
      {routeError && (
        <div className="simulation-recovery">
          <button className="secondary" onClick={() => setRetry((n) => n + 1)}>
            重试加载
          </button>
          {rerunId && <Link className="button secondary" to="/experiments">返回实验记录</Link>}
          <Link className="button secondary" to="/simulate?fresh=1">
            开始新配置
          </Link>
          <Link className="button secondary" to="/tasks?kind=mission">返回仿真任务库</Link>
        </div>
      )}
      {!isReplay && !routeLoading && !routeError && (
        <div className="simulation-save-state" role="status">
          <span>
            <FolderKanban size={15} />
            {currentProject?.name ||
              (projectId
                ? "读取当前项目…"
                : "尚未选择项目，保存或提交时可直接创建")}
          </span>
          <span>
            {canUpdate
              ? dirty
                ? "有未保存修改"
                : "已与保存配置一致"
              : "本机草稿"}
          </span>
          {draftNotice && <span>{draftNotice}</span>}
          {wrongRerunProject && <strong>复跑记录需要保存在来源项目。
            <button className="quiet" onClick={()=>setProjectId(sourceRun.projectId)}>切回来源项目</button></strong>}
          {!canEdit && !wrongRerunProject && (
            <strong>
              当前项目只读，可查看与预览；保存和提交需要编辑权限。
            </strong>
          )}
          {canUpdate && configChanged && (
            <small>
              直接提交将使用当前草稿快照；点击“保存修改”可更新原配置。
            </small>
          )}
        </div>
      )}
      {pendingAction && (
        <form className="simulation-project-create" onSubmit={createProject}>
          <div>
            <h2>为这次实验建立项目</h2>
            <p>当前场景、任务点和策略会保留，创建后继续刚才的操作。</p>
          </div>
          <Field label="项目名称">
            <input
              autoFocus
              required
              maxLength={80}
              value={newProjectName}
              disabled={busy}
              onChange={(e) => setNewProjectName(e.target.value)}
            />
          </Field>
          <div className="form-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setPendingAction(null)}
            >
              稍后创建
            </button>
            <button
              className="primary"
              disabled={busy || stationBlocked || !newProjectName.trim()}
            >
              {busy ? "正在处理…" : "创建并继续"}
            </button>
          </div>
        </form>
      )}
      {routeLoading && <Loading />}
      {replayData && (
        <div className="replay-banner">
          <Activity size={17} />
          正在回放服务端保存的轨迹，配置只读，播放倍率不改变实验结果。
          {replayData.trajectory?.some(
            (p: Any) => !Number.isFinite(p.distance),
          ) && <span>旧格式记录：路程按采样点估算。</span>}
          <Link to={"/experiments?run=" + params.get("replay")}>
            退出回放
            <ArrowRight size={15} />
          </Link>
        </div>
      )}
      <div className="workbench">
        <aside className="sim-controls">
          <div className="sim-controls-heading">
          <div className="sim-pane-title">
            <SlidersHorizontal size={17} />
            <h2>场景与任务</h2>
          </div>
          <div className="config-tabs">
            <button
              className={configTab === "mission" ? "active" : ""}
              onClick={() => setConfigTab("mission")}
            >
              任务配置
            </button>
            <button
              className={configTab === "goals" ? "active" : ""}
              onClick={() => setConfigTab("goals")}
            >
              任务点
            </button>
            <button className={configTab === "operations" ? "active" : ""} onClick={() => setConfigTab("operations")}>
              工况与校核
            </button>
          </div>
          </div>
          {configTab === "mission" ? (
            <>
              <Field label="场景">
                <select
                  value={c.domain}
                  disabled={controlsLocked}
                  onChange={(e) => {
                    setC(baseConfig(e.target.value));
                    if(params.has("task"))nav("/simulate?domain="+e.target.value,{replace:true});
                    setMeasure(false);
                    setFollow(false);
                  }}
                >
                  {Object.entries(DOMAINS).map(([k, d]: Any) => (
                    <option key={k} value={k}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
              {["warehouse", "factory"].includes(c.domain) && (
                <Field label="场景布局">
                  <select aria-label="场景布局" value={c.layout || "legacy"} disabled={controlsLocked}
                    onChange={(e) => setC((value: Any) => ({...value,layout:e.target.value,facility:undefined,operationProfile:e.target.value === "industrial-v1" ? "shift" : "baseline",goals:undefined}))}>
                    <option value="industrial-v1">工业作业场景 · {c.domain === "warehouse" ? "42 × 30" : "44 × 32"} m</option>
                    <option value="legacy">基础布局 · 兼容历史实验</option>
                  </select>
                  <small>布局会随配置保存；旧实验保留原始几何。</small>
                </Field>
              )}
              {Object.values(FACILITIES).some((f:Any)=>f.domain===c.domain && f.layout===c.layout) && <Field label="设施布置">
                <select disabled={controlsLocked} value={c.facility||""} onChange={e=>setC((prev:Any)=>({...prev,facility:e.target.value||undefined,goals:undefined}))}>
                  <option value="">标准布置</option>
                  {Object.entries(FACILITIES).filter(([,f]:Any)=>f.domain===c.domain && f.layout===c.layout).map(([id,f]:Any)=><option key={id} value={id}>{f.name}</option>)}
                </select>
              </Field>}
              <Field label="具身设备">
                <select
                  disabled={controlsLocked}
                  value={c.device}
                  onChange={(e) =>
                    setC((v: Any) => ({
                      ...v,
                      device: e.target.value,
                      arrivalTolerance_m: ["robot","drone"].includes(e.target.value) ? v.arrivalTolerance_m : undefined,
                      goals: undefined,
                      ordering: ["car", "arm"].includes(e.target.value)
                        ? "exact" : e.target.value === "drone" ? "euclidean" : "optimal",
                    }))
                  }
                >
                  {DOMAINS[c.domain].devices.map((d: string) => (
                    <option key={d} value={d}>
                      {DEVICES[d].name}
                    </option>
                  ))}
                </select>
              </Field>
              {c.domain === "barn" && (
                <Field label="BARN 地图">
                  <select
                    disabled={controlsLocked}
                    value={c.mapId}
                    onChange={(e) => configure("mapId", +e.target.value)}
                  >
                    {mapOptions.map(({ id }) => (
                      <option key={id} value={id}>
                        world_{id} · 官方合成地图
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <div className="control-divider" />
              <Field
                label="任务顺序"
                hint={
                  c.ordering === "optimal"
                    ? "静态规划路径成本 + Held–Karp 全局顺序；动态约束逐段复查。"
                    : c.device === "arm"
                      ? "机械臂按工序顺序执行。"
                      : "每段执行前重新检查几何约束。"
                }
              >
                <select
                  disabled={controlsLocked}
                  value={c.ordering}
                  onChange={(e) => configure("ordering", e.target.value)}
                >
                  {c.device!=="arm"&&<option value="listed">按工单顺序执行</option>}
                  <option value="exact">{c.device==="arm"?"按机械臂工序执行":c.device==="car"?"直线成本与转向规划":"逐点精确成本"}</option>
                  {c.device !== "arm" && <option value="euclidean">直线距离贪心</option>}
                  {!["car", "arm"].includes(c.device) && (
                    <option value="optimal">整体任务顺序优化</option>
                  )}
                  {c.domain === "barn" && (
                    <option value="learned">BARN 学习成本</option>
                  )}
                </select>
              </Field>
              <Field
                label="安全间距 / m"
                hint="针对规划包络，不能等同真实接触安全。"
              >
                <input
                  type="number"
                  step=".01"
                  min=".02"
                  max=".6"
                  value={c.margin}
                  disabled={controlsLocked}
                  onChange={(e) =>
                    configure(
                      "margin",
                      Math.max(0.02, Math.min(0.6, Number(e.target.value))),
                    )
                  }
                />
              </Field>
              {["robot","drone"].includes(c.device) && <Field label="到站判定半径 / m"
                hint="每段行程终点的到站控制阈值。中途路径点沿用导航步进规则，实际停靠偏差见实验记录。">
                <select value={c.arrivalTolerance_m ?? 0.1} disabled={controlsLocked}
                  onChange={e=>configure("arrivalTolerance_m", Number(e.target.value))}>
                  {[...new Set([0.1,0.05,0.01,0.005,...(Number.isFinite(c.arrivalTolerance_m)?[c.arrivalTolerance_m]:[])])]
                    .sort((a,b)=>b-a).map(value=><option key={value} value={value}>{value} m · {Number((value*1000).toPrecision(12))} mm{value===0.1?"（默认）":""}</option>)}
                </select>
              </Field>}
              <Field label="设备速度倍率">
                <select
                  disabled={controlsLocked}
                  value={c.speed}
                  onChange={(e) => configure("speed", +e.target.value)}
                >
                  {[...new Set([0.25,0.5,0.75,1,1.25,1.5,...(Number.isFinite(c.speed)?[c.speed]:[])])].sort((a,b)=>a-b).map((v) => (
                    <option key={v} value={v}>
                      {v}×
                    </option>
                  ))}
                </select>
              </Field>
              {!["barn", "workcell"].includes(c.domain) && (
                <label className="toggle-row">
                  <span>移动障碍</span>
                  <input
                    type="checkbox"
                    checked={c.dynamic}
                    disabled={controlsLocked}
                    onChange={(e) => configure("dynamic", e.target.checked)}
                  />
                </label>
              )}
              <div className="control-divider" />
              <Field label="配置 / 实验名称">
                <input
                  value={savedName}
                  disabled={controlsLocked}
                  maxLength={80}
                  onChange={(e) => setSavedName(e.target.value)}
                  placeholder={DOMAINS[c.domain].name + "任务"}
                />
              </Field>
              <small className="control-note">
                实时预览运行于浏览器。提交实验后由服务端独立执行，结果存入数据库。
                {c.device !== "arm" && (orderings.length > 1
                  ? `本次对照包含${orderings.map(s => orderingLabel(s, c.device)).join("、")}。${c.device === "car" ? "车辆工单使用独立的接续控制，两组结果用于比较整套执行方案。" : ""}`
                  : "工单对照需要每个前置站点都排在依赖它的站点之前。")}
              </small>
            </>
          ) : configTab === "operations" ? (
            <IndustrialOperationsPanel config={c} world={world} locked={controlsLocked} canAudit={user.role !== "viewer"}
              stationIssues={stationPending ? {} : survey?.issues} onEditStation={editStation}
              onChange={(value: string) => configure("operationProfile", value)}
              onApplySpeed={(speed:number)=>{configure("speed",speed);notify("工单速度已设为 "+speed+"×，可保存或提交实验。");}}
              onApplyOrder={(goals:Any[],margin:number)=>{if(controlsLocked)return;setC((prev:Any)=>({...prev,goals,margin,ordering:"listed"}));notify("已采用连续工单，可保存配置或提交服务端实验。");}}
              onApplyMargin={(m:number)=>{configure("margin",m);notify("工作净距已设为 "+m+" m，可保存配置或提交实验。");}} onLocateObstacle={locateObstacle}
              onInspect={(id: string) => { view.current?.select({kind:"operation",id});view.current?.focusSelection(); }} />
          ) : (
            world && survey && <StationSurvey world={world} unit={stationUnit} setUnit={setStationUnit}
              drafts={stationDrafts} setDrafts={setStationDrafts} locked={editingLocked} result={survey}
              commit={(goals:Any[])=>configure("goals",goals)} apply={applyStations}
              focus={(id:string)=>{view.current?.select({kind:"goal",id});view.current?.focusSelection();}}
              inspectObstacle={locateObstacle}
              canRestore={!!c.goals} restore={()=>configure("goals",undefined)}/>
          )}
        </aside>
        <section className="world-pane">
          <div className="world-toolbar">
            <span>
              <i />
              实时三维视图
            </span>
            <div>
              {[
                ["overview", Orbit, "总览"],
                ["top", Scan, "俯视"],
                ["follow", Eye, "跟随设备"],
                ["focus", MapPin, "聚焦选中"],
                ["measure", Ruler, "表面测距"],
                ["clear", X, "清除测量"],
                ["snapshot", Camera, "导出画面"],
                ["expand", Maximize2, expanded ? "退出全屏" : "展开全屏"],
              ].map(([a, Icon, label]: Any) => (
                <button
                  key={a}
                  className={
                    (a === "follow" && follow) || (a === "measure" && measure)
                      ? "active"
                      : ""
                  }
                  title={label}
                  aria-label={label}
                  onClick={() => action(a)}
                >
                  <Icon size={17} />
                </button>
              ))}
            </div>
          </div>
          <div className="industrial-view-options">
            <span>{FACILITIES[c.facility]?.name || (world?.layout === "industrial-v1" ? "工业作业场景" : "米制场景")}<small>{world?.obstacles.filter((o: Any) => !o.operationalKeepout).length ?? 0} 处实体障碍 · {world?.goals.length ?? 0} 个任务点 · {OPERATION_PROFILES[c.operationProfile || "baseline"].name}</small></span>
            <div>
              <button type="button" onClick={() => action("walkthrough")} disabled={!ready}><Eye size={15}/>现场视角</button>
              <label><input type="checkbox" checked={cutaway} disabled={!ready} onChange={e=>{setCutaway(e.target.checked);view.current?.setCutaway(e.target.checked);}}/>建筑剖切</label>
            </div>
          </div>
          <div className="world-canvas">
            <div ref={canvas} className="world-render-surface"/>
            {!ready && (
              <div className="canvas-loading">
                <LoaderCircle className="spin" />
                正在建立场景…
              </div>
            )}
          </div>
          <div className="world-legend">
            <span>
              <i className="route-line" />
              计划路径
            </span>
            <span>
              <i className="trace-line" />
              实际轨迹
            </span>
            <span>拖动旋转 · 滚轮缩放 · 现场镜头可用 WASD 平移</span>
          </div>
          <div className="playback-bar">
            <button
              className="primary"
              disabled={
                stationBlocked || !ready ||
                ["completed", "blocked", "timeout"].includes(state.status)
              }
              onClick={() =>
                action(state.status === "running" ? "pause" : "start")
              }
            >
              {state.status === "running" ? (
                <Pause size={17} />
              ) : (
                <Play size={17} />
              )}{" "}
              {state.status === "running"
                ? "暂停"
                : state.status === "paused"
                  ? "继续"
                  : isReplay
                    ? "播放轨迹"
                    : "执行预览"}
            </button>
            <button
              className="secondary"
              aria-label="单步"
              disabled={
                stationBlocked || !ready ||
                ["running", "completed", "blocked", "timeout"].includes(
                  state.status,
                )
              }
              onClick={() => action("step")}
            >
              <SkipForward size={17} />
            </button>
            <button
              className="secondary"
              onClick={() => action("reset")}
              disabled={!ready}
            >
              <RotateCcw size={16} />
              重置
            </button>
            <label>
              播放
              <select
                aria-label="播放倍率"
                value={speed}
                onChange={(e) => setSpeed(+e.target.value)}
              >
                {[1, 2, 4].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              ×
            </label>
            <span className="simulation-clock">
              {number(state.t, 1)} <small>s</small>
            </span>
          </div>
          {isReplay && replayData && <div className="replay-timeline">
            <label htmlFor="replay-position">轨迹时间 <span>{number(replayCursor, 2)} / {number(replayData.trajectory.at(-1)?.t, 1)} s</span></label>
            <input id="replay-position" type="range" min="0" max={replayData.trajectory.at(-1)?.t || 0} step="0.05" value={replayCursor} disabled={!ready} onChange={e => seekReplay(Number(e.target.value))}/>
            <label>事件定位 <select aria-label="回放事件定位" value="" disabled={!ready} onChange={e=>{if(e.target.value!=="")seekReplay(Number(e.target.value));}}>
              <option value="">选择事件跳转…</option>{replayData.events?.filter((e:Any)=>Number.isFinite(e.t)).map((e:Any,i:number)=><option key={i} value={e.t}>{number(e.t,1)} s · {e.text}</option>)}
            </select></label><p>拖动或使用方向键移动游标，显示不晚于游标的最近记录帧。定位后暂停，原始指标不变。</p>
          </div>}
          <div className="telemetry-strip">
            <div>
              <span>路程</span>
              <strong>
                {number(state.distance)}
                <small>m</small>
              </strong>
            </div>
            <div>
              <span>瞬时速度</span>
              <strong>
                {number(state.speed)}
                <small>m/s</small>
              </strong>
            </div>
            <div>
              <span>任务完成</span>
              <strong>
                {state.completed?.length || 0}
                <small>/ {world?.goals.length || 3}</small>
              </strong>
            </div>
            <div>
              <span>规划间距</span>
              <strong>
                {c.device === "arm" ? "未建模" : number(state.minClearance)}
                <small>{c.device !== "arm" ? "m" : ""}</small>
              </strong>
            </div>
          </div>
          {world && (world.operations || state.operationPhase === "dispatch-wait" || state.operationPhase === "service" || world.goals.some((g:Any)=>g.service_s>0)) && <div className="operation-live" aria-label="作业执行状态">
            <strong>{state.operationPhase === "dispatch-wait" ? "等待人员让行" : state.operationPhase === "service" ? `到站作业 · 剩余 ${number(state.serviceRemaining_s, 1)} s` : state.status === "completed" ? "本次任务结束" : world.operations ? "区域规则已启用" : "按工单前往下一站"}</strong>
            <span>当前位置限速 {Number.isFinite(speedLimitAt(world, state.pos)) ? `${number(speedLimitAt(world, state.pos))} m/s` : "设备上限"}</span>
            <span>作业 {number(state.serviceTime_s || 0, 1)} s · 等待 {number(state.waitTime_s || 0, 1)} s</span>
            {!!state.zoneViolationCount && <em>记录到 {state.zoneViolationCount} 次限速违规</em>}
          </div>}
        </section>
        <aside className="sim-inspector">
          <div className="sim-pane-title">
            <Ruler size={18} />
            <h2>空间检查</h2>
          </div>
          <div className="inspection-body">
            <h3>{inspection?.name || DEVICES[c.device].name}</h3>
            <p>{inspection?.reference || "设备导航参考点"}</p>
            <div className="coordinate-readout">
              {["X", "Y", "Z"].map((a, i) => (
                <div key={a}>
                  <span>{a}</span>
                  <strong>
                    {number(inspection?.position?.[i] ?? state.pos[i])}
                  </strong>
                  <small>m</small>
                </div>
              ))}
            </div>
            {inspection?.size && (
              <div className="inspection-row">
                <span>{inspection?.operation ? "规则范围 X/Y/Z" : "渲染尺寸 X/Y/Z"}</span>
                <strong>
                  {inspection.size.map((v: number) => number(v)).join(" / ")} m
                </strong>
              </div>
            )}
            {inspection?.operation && <div className="inspection-row">
              <span>通行规则</span><strong>{inspection.operation.kind === "keepout" ? "全高度禁止进入" : `${number(inspection.operation.speedLimit)} m/s · 全高度`}</strong>
            </div>}
            <div className="inspection-row">
              <span>模型来源</span>
              <strong>{inspection?.source || "读取模型中…"}</strong>
            </div>
            <div className="inspection-row">
              <span>设备航向</span>
              <strong>
                {number(((state.heading || 0) * 180) / Math.PI, 1)}°
              </strong>
            </div>
            <div className="inspection-row">
              <span>距设备参考点</span>
              <strong>{number(inspection?.distanceToDevice)} m</strong>
            </div>
            {inspection?.measurement?.distance !== undefined && (
              <div className="measurement-result">
                <Ruler size={18} />
                <strong>{number(inspection.measurement.distance, 3)} m</strong>
                <span>两点表面测距</span>
              </div>
            )}
            {c.device === "arm" && (
              <div className="joint-readout">
                <h4>关节角度</h4>
                {state.joints?.map((v: number, i: number) => (
                  <div key={i}>
                    <span>J{i + 1}</span>
                    <strong>{number((v * 180) / Math.PI, 1)}°</strong>
                  </div>
                ))}
              </div>
            )}
            <h4>可视图层</h4>
            {[
              ["labels", "坐标与实体标注"],
              ["grid", "米制参考网格"],
              ["envelope", "规划包络与间距"],
              ...(world?.operations ? [["operations", "作业区标线与规则"]] : []),
            ].map(([k, n]) => (
              <label className="toggle-row" key={k}>
                <span>{n}</span>
                <input
                  type="checkbox"
                  checked={(layers as Any)[k]}
                  onChange={(e) => {
                    setLayers((l) => ({ ...l, [k]: e.target.checked }));
                    if (k === "operations") view.current?.setOperationsVisible?.(e.target.checked);
                    else view.current?.setLayer(k, e.target.checked);
                  }}
                />
              </label>
            ))}
            <div className="inspector-boundary">
              <ShieldCheck size={17} />
              <p>
                {c.device === "arm"
                  ? "解析运动学与理想夹持。接触、载荷及自碰撞未建模。"
                  : "包络间距依据已知障碍几何。真实动力学与传感器误差未建模。"}
              </p>
            </div>
          </div>
          <section className="event-log">
            <div className="sim-pane-title">
              <Activity size={16} />
              <h2>执行日志</h2>
            </div>
            {state.log?.length ? (
              state.log
                .slice()
                .reverse()
                .slice(0, 6)
                .map((l: Any, i: number) => (
                  <div key={i}>
                    <time>{number(l.t, 1)} s</time>
                    <span>{l.text}</span>
                  </div>
                ))
            ) : (
              <p className="muted">点击执行后，规划与任务事件会显示在这里。</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
function ShiftTrialsRoute() {
  return <ShiftTrials {...useApp()}/>;
}
function FieldPilotRoute() {
  return <FieldPilot {...useApp()}/>;
}
function Experiments() {
  return <ExperimentWorkspace {...useApp()} TelemetryPlot={TelemetryPlot} />;
}
function TelemetryPlot({ rows }: Any) {
  if (!rows?.length) return null;
  const maxT = Math.max(1, rows.at(-1).t),
    maxV = Math.max(0.5, ...rows.map((r: Any) => r.speed));
  const points = rows
    .map(
      (r: Any) => `${50 + (r.t / maxT) * 870},${168 - (r.speed / maxV) * 125}`,
    )
    .join(" ");
  return (
    <section className="plot">
      <h3>速度随时间变化</h3>
      <svg
        viewBox="0 0 960 210"
        role="img"
        aria-label="实际仿真轨迹的速度时间图，速度米每秒、时间秒"
      >
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <path d={"M50 " + (168 - i * 40) + "H920"} stroke="#dfe5eb" />
            <text x="10" y={172 - i * 40}>
              {((maxV * i) / 3).toFixed(1)}
            </text>
          </g>
        ))}
        <path d="M50 25V168H920" fill="none" stroke="#9cabb9" />
        <polyline
          points={points}
          fill="none"
          stroke="#2561bd"
          strokeWidth="2.5"
        />
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <text key={v} x={50 + 870 * v} y="190" textAnchor="middle">
            {(maxT * v).toFixed(1)} s
          </text>
        ))}
        <text x="52" y="17">
          速度 / m/s
        </text>
      </svg>
    </section>
  );
}
function AssetList({ assets, projectId }: Any) {
  const { notify, refresh, user, projects } = useApp();
  const canEdit =
    user.role !== "viewer" &&
    projects.find((p: Any) => p.id === projectId)?.canEdit !== false;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>文件</th>
            <th>格式 / 大小</th>
            <th>完整性</th>
            <th>时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {assets.map((a: Any) => (
            <tr key={a.id}>
              <td>
                <strong>{a.name}</strong>
              </td>
              <td>
                {a.type.toUpperCase()} · {(a.size / 1024 / 1024).toFixed(2)} MB
              </td>
              <td>
                <code title={a.hash}>{a.hash.slice(0, 14)}…</code>
              </td>
              <td>{date(a.createdAt)}</td>
              <td>
                <button
                  className="table-link"
                  onClick={() =>
                    download("/assets/" + a.id + "/file", a.name).catch((e) =>
                      notify(errorText(e)),
                    )
                  }
                >
                  <Download size={16} />
                  下载
                </button>
                {canEdit && (
                  <ConfirmButton
                    onConfirm={async () => {
                      await http.delete("/assets/" + a.id);
                      refresh();
                      notify("资产已删除");
                    }}
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!assets.length && (
        <Empty
          title="还没有项目资产"
          detail="在资产库上传自包含 GLB、PLY、SPLAT 或 JSON 文件。"
          action={
            <Link className="button secondary" to="/assets">
              打开资产库
              <ArrowRight size={16} />
            </Link>
          }
        />
      )}
    </div>
  );
}
function Assets() {
  const { projectId, notify, refresh, user, revision } = useApp();
  const { data: p, error } = useData(
    projectId ? "/projects/" + projectId : "/projects",
    revision,
  );
  const [selected, setSelected] = useState<Any>(null),
    [uploading, setUploading] = useState(false),
    [progress, setProgress] = useState(0),
    [assetError, setError] = useState(""),
    [info, setInfo] = useState<Any>(null);
  const mount = useRef<HTMLDivElement>(null),
    renderer = useRef<Any>(null),
    fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setSelected(null);
  }, [projectId]);
  async function upload(file: File) {
    if (!projectId) {
      notify("请先创建并选择一个项目");
      return;
    }
    setUploading(true);
    setProgress(0);
    setError("");
    const f = new FormData();
    f.append("file", file);
    try {
      await http.post("/projects/" + projectId + "/assets", f, {
        timeout: 120000,
        onUploadProgress: (e) =>
          setProgress(Math.round((e.loaded / (e.total || 1)) * 100)),
      });
      refresh();
      notify("文件已校验并保存到项目资产库");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  useEffect(() => {
    if (!selected || !mount.current) return;
    let cancelled = false;
    setInfo(null);
    setError("");
    Promise.all([
      import(/* @vite-ignore */ assetModulePath),
      selected.sample
        ? fetch(selected.url).then((r) => r.arrayBuffer())
        : http
            .get("/assets/" + selected.id + "/file", {
              responseType: "arraybuffer",
            })
            .then((r) => r.data),
    ])
      .then(async ([m, b]) => {
        if (cancelled) return;
        const r = await m.createAssetView(mount.current, b, selected.name);
        if (cancelled) r.dispose();
        else {
          renderer.current = r;
          setInfo(r.info);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(errorText(e));
      });
    return () => {
      cancelled = true;
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, [selected]);
  const samples = [
    {
      name: "SheenChair.glb",
      url: "/assets/SheenChair.glb",
      type: "GLB",
      description: "Khronos / Wayfair 开放材质样例 · CC0",
    },
    {
      name: "room-points.ply",
      url: "/assets/room-points.ply",
      type: "PLY",
      description: "程序生成的空间点云样例",
    },
    {
      name: "room-gaussians.splat",
      url: "/assets/room-gaussians.splat",
      type: "3DGS",
      description: "程序生成的真实高斯格式；不是照片训练结果",
    },
  ];
  return (
    <div className="page">
      <Heading
        title="三维资产库"
        description="上传、校验、查看和下载。资产按项目保存，并记录 SHA-256。"
      >
        <input
          ref={fileInput}
          className="sr-only"
          type="file"
          accept=".glb,.ply,.splat,.json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) upload(f);
          }}
        />
        <button
          className="primary"
          disabled={uploading || user.role === "viewer" || p?.canEdit === false}
          onClick={() => fileInput.current?.click()}
        >
          <Upload size={17} />
          {uploading ? "上传中 " + progress + "%" : "上传资产"}
        </button>
      </Heading>
      <ErrorLine error={error || assetError} />
      <div className="asset-overview">
        <section className="sample-list">
          <h2>内置开放样例</h2>
          {samples.map((s) => (
            <button
              className={
                "sample-row " + (selected?.name === s.name ? "selected" : "")
              }
              key={s.name}
              onClick={() => setSelected({ ...s, sample: true })}
            >
              <Box size={24} />
              <div>
                <strong>{s.name}</strong>
                <small>{s.description}</small>
              </div>
              <span>{s.type}</span>
              <ChevronRight size={16} />
            </button>
          ))}
          <p className="muted">
            文件原生单位保留。未标定资产不能直接声称米制尺寸；上传模型不会自动变成仿真碰撞环境。
          </p>
        </section>
        <section className="asset-viewer">
          <div className="section-heading">
            <h2>{selected?.name || "资产预览"}</h2>
            {renderer.current && (
              <button
                className="icon"
                aria-label="导出资产画面"
                onClick={() => {
                  const a = document.createElement("a");
                  a.href = renderer.current.snapshot();
                  a.download = "RelVerify3D-asset.png";
                  a.click();
                }}
              >
                <Camera size={18} />
              </button>
            )}
          </div>
          <div className="asset-canvas" ref={mount}>
            {!selected && (
              <div className="asset-placeholder">
                <Box size={48} />
                <p>选择一个内置样例或项目资产</p>
              </div>
            )}
          </div>
          {info && (
            <div className="asset-dimensions">
              <span>
                原生尺寸 X/Y/Z：
                {info.size.map((v: number) => number(v, 3)).join(" / ")}
              </span>
              <span>单位需标定 · {info.type.toUpperCase()}</span>
            </div>
          )}
        </section>
      </div>
      <section>
        <div className="section-heading">
          <h2>当前项目资产</h2>
          <span>单文件最大 40 MB · 自包含模型</span>
        </div>
        {p?.assets && (
          <div className="asset-quick-select">
            {p.assets
              .filter((a: Any) => a.type !== "json")
              .map((a: Any) => (
                <button
                  className="secondary"
                  key={a.id}
                  onClick={() => setSelected(a)}
                >
                  <Box size={16} />
                  {a.name}
                  <Eye size={15} />
                </button>
              ))}
          </div>
        )}
        {p?.assets ? (
          <AssetList assets={p.assets} projectId={projectId} />
        ) : (
          <Empty
            title="选择一个项目"
            detail="资产必须关联到项目，先创建项目或从顶部切换当前项目。"
          />
        )}
      </section>
      <section className="boundary-note">
        <ShieldCheck size={22} />
        <p>
          上传文件由服务端按格式校验，随机命名保存；访问和删除均检查项目权限。PLY
          / SPLAT 的加载仍需浏览器具备 WebGL 能力。所有导入数据须有合法来源。
        </p>
      </section>
    </div>
  );
}
function DataLab() {
  const { notify } = useApp(),
    { data: catalog, error } = useData("/catalog"),
    { data: r } = useData("/training"),
    { data: ordering } = useData("/benchmarks/ordering");
  const [tab, setTab] = useState("datasets"),
    [filter, setFilter] = useState("全部"),
    [query, setQuery] = useState("");
  return (
    <div className="page">
      <Heading
        title="数据与模型"
        description="区分已安装资源、真实训练记录和待接入数据集。"
      >
        <a className="button secondary" href="/data/cost-model.json" download>
          <Download size={16} />
          导出模型权重
        </a>
      </Heading>
      <div className="tabs" role="tablist">
        {[
          ["datasets", "数据资源"],
          ["training", "模型与训练"],
          ["ordering", "排序基准"],
          ["protocol", "研究协议"],
        ].map(([k, n]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
          >
            {n}
          </button>
        ))}
      </div>
      <ErrorLine error={error} />
      {tab === "datasets" && (
        <>
          <div className="list-toolbar">
            <div className="input-search">
              <Search size={17} />
              <input
                aria-label="搜索数据集"
                placeholder="搜索数据集或用途"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <select
              aria-label="数据集领域"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {[
                "全部",
                "导航",
                "三维空间",
                "机器人",
                "无人车",
                "无人机",
                "机械臂",
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </div>
          <div className="table-wrap">
            <table className="dataset-table">
              <thead>
                <tr>
                  <th>数据资源</th>
                  <th>领域</th>
                  <th>接入状态</th>
                  <th>用途与许可</th>
                  <th>官方入口</th>
                </tr>
              </thead>
              <tbody>
                {catalog?.datasets
                  .filter(
                    (d: Any) =>
                      (filter === "全部" || d.domain === filter) &&
                      (d.name + d.description + d.use)
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                  )
                  .map((d: Any) => (
                    <tr key={d.id}>
                      <td>
                        <strong>{d.name}</strong>
                        <small>{d.description}</small>
                      </td>
                      <td>{d.domain}</td>
                      <td>
                        <span
                          className={
                            "badge " +
                            (d.status === "installed" ? "completed" : "catalog")
                          }
                        >
                          <i />
                          {d.status === "installed"
                            ? "已安装并训练"
                            : "已检索 · 待接入"}
                        </span>
                        <small>{d.size}</small>
                      </td>
                      <td>
                        {d.use}
                        <small>{d.license}</small>
                      </td>
                      <td>
                        <a
                          className="table-link"
                          target="_blank"
                          rel="noreferrer"
                          href={d.url}
                        >
                          官方资源
                          <ExternalLink size={14} />
                        </a>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="boundary-note">
            <Database size={22} />
            <p>
              目前只有 BARN
              数据实际下载并参与本地训练。其他数据集是经过分类的官方接入入口，需要遵守许可与访问条件；软件没有把资源链接当成已训练成果。
            </p>
          </div>
        </>
      )}
      {tab === "training" &&
        (r ? (
          <>
            <div className="training-intro">
              <div>
                <h2>BARN 路径成本模型</h2>
                <p>
                  12 个几何与占据特征，32 / 16 隐藏单元，输出路径距离。CPU
                  全批量 Adam 训练，独立地图划分。
                </p>
                <div className="training-facts">
                  <span>40 / 10 / 10 张训练、验证、测试地图</span>
                  <span>
                    {Object.values(r.counts)
                      .reduce((a: Any, b: Any) => a + b, 0)
                      .toLocaleString()}{" "}
                    对起终点
                  </span>
                  <span>400 轮 · 验证集选第 {r.selectedEpoch} 轮</span>
                </div>
                <a
                  className="button secondary"
                  download
                  href="/data/training-report.json"
                >
                  <FileJson size={16} />
                  下载完整训练记录
                </a>
              </div>
              <table>
                <caption>留出测试集 · {r.counts.test} 条路线</caption>
                <thead>
                  <tr>
                    <th>预测方法</th>
                    <th>MAE / m</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>直线距离基线</td>
                    <td>{number(r.metrics.test.euclideanMAE_m, 3)}</td>
                  </tr>
                  <tr>
                    <td>训练后 MLP</td>
                    <td>{number(r.metrics.test.modelMAE_m, 3)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <TrainingPlot report={r} />
            <section className="research-protocol">
              <h2>这个结果能说明什么</h2>
              <p>
                当前记录对应一次固定种子的合成地图距离回归实验。模型改善路径成本预测误差；导航成功、跨场景迁移和真实机器人性能需要单独验证。
              </p>
              <p>
                训练脚本、原始世界、投影地图、样本、地图划分和权重随项目提供。运行{" "}
                <code>npm run train</code> 可在安装 NumPy 的 Python
                环境中重做训练；训练文件写入模型数据目录，需重启服务重新载入。
              </p>
              <Link className="button primary" to="/simulate?domain=barn">
                在 BARN 场景中比较策略
                <ArrowRight size={16} />
              </Link>
            </section>
          </>
        ) : (
          <Loading />
        ))}
      {tab === "ordering" &&
        (ordering ? <OrderingBenchmark report={ordering} /> : <Loading />)}
      {tab === "protocol" && <ResearchProtocol />}
    </div>
  );
}
function OrderingBenchmark({ report: r }: Any) {
  const s = r.summary,
    max = Math.max(
      ...r.records.flatMap((v: Any) => [
        v.greedyExecution.distance,
        v.optimalExecution.distance,
      ]),
    );
  return (
    <>
      <section className="training-intro">
        <div>
          <h2>任务顺序 · 规划与执行分开评估</h2>
          <p>
            固定仓储地图，24 个种子，每组 4 个任务点。逐点规划成本贪心与
            Held–Karp 整体顺序在相同设备、间距与任务下运行。
          </p>
          <div className="training-facts">
            <span>50 ms 固定步长</span>
            <span>安全间距 0.12 m</span>
            <span>无移动障碍</span>
          </div>
          <p className="muted">
            历史固定基准，保留原始结果。4.1 已修正候选搜索成本统计；比较当前效率请在三维工作区重新提交策略对照。
          </p>
          <button
            className="secondary"
            onClick={() =>
              downloadJSON(r, "RelVerify3D-ordering-benchmark.json")
            }
          >
            <Download size={16} />
            下载种子、任务与结果
          </button>
        </div>
        <table>
          <caption>24 组实际引擎结果</caption>
          <tbody>
            <tr>
              <th>规划矩阵平均路程</th>
              <td>
                {number(s.staticGreedyMean_m)} → {number(s.staticOptimalMean_m)}{" "}
                m
              </td>
            </tr>
            <tr>
              <th>规划成本严格改善</th>
              <td>
                {s.staticImproved} / {s.episodes} 组
              </td>
            </tr>
            <tr>
              <th>两种执行均完成</th>
              <td>
                {s.bothExecutedCompleted} / {s.episodes} 组
              </td>
            </tr>
            <tr>
              <th>平均执行路程差</th>
              <td>{number(s.meanExecutionDifference_m, 3)} m</td>
            </tr>
          </tbody>
        </table>
      </section>
      <section className="plot">
        <div className="section-heading">
          <h2>每组实际执行路程</h2>
          <div className="plot-legend">
            <span>
              <i />
              逐点贪心
            </span>
            <span>
              <i />
              整体顺序
            </span>
          </div>
        </div>
        <svg
          viewBox="0 0 960 275"
          role="img"
          aria-label="24组任务两种策略的实际执行路程，单位米"
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <path d={"M55 " + (210 - i * 43) + "H935"} stroke="#dfe5eb" />
              <text x="12" y={215 - i * 43}>
                {number((max * i) / 4, 0)}
              </text>
            </g>
          ))}
          {r.records.map((v: Any, i: number) => (
            <g key={v.seed}>
              <rect
                x={62 + i * 36}
                y={210 - (v.greedyExecution.distance / max) * 172}
                width="11"
                height={(v.greedyExecution.distance / max) * 172}
                fill="#2561bd"
              />
              <rect
                x={74 + i * 36}
                y={210 - (v.optimalExecution.distance / max) * 172}
                width="11"
                height={(v.optimalExecution.distance / max) * 172}
                fill="#aa742d"
              />
              <text x={74 + i * 36} y="234" textAnchor="middle">
                {i + 1}
              </text>
            </g>
          ))}
          <text x="58" y="18">
            执行路程 / m
          </text>
          <text x="400" y="264">
            任务组（种子 1001–1024）
          </text>
        </svg>
        <p>
          相同路程也是有效结果。柱图使用实际运动轨迹累计路程，包含转向与终点容差；与规划矩阵成本不同。
        </p>
      </section>
      <section className="research-protocol">
        <h2>结果边界与修复记录</h2>
        <p>
          整体顺序只对已计算的有向静态规划成本矩阵保证最优，不能推出连续空间、动态世界或执行控制全局最优。这
          24 组来自一个合成仓储环境，不能代替跨地图、跨领域或硬件验证。
        </p>
        <p>
          验收中种子 1003
          暴露拐角距离采样漏检，已改为线段与轴对齐障碍包络的解析距离检查，并加入回归测试。修复前后的原始报告保存在
          reports 目录。环境仍使用简化包络与理想运动学。
        </p>
      </section>
    </>
  );
}
function TrainingPlot({ report: r }: Any) {
  const max = Math.max(
    ...r.curves.flatMap((v: Any) => [v.trainMAE, v.validationMAE]),
  );
  return (
    <section className="plot">
      <div className="section-heading">
        <h2>实际训练曲线</h2>
        <div className="plot-legend">
          <span>
            <i />
            训练
          </span>
          <span>
            <i />
            验证
          </span>
        </div>
      </div>
      <svg
        viewBox="0 0 960 255"
        role="img"
        aria-label="实际 400 轮模型训练和验证平均绝对误差，单位米"
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <path d={"M60 " + (205 - i * 43) + "H925"} stroke="#dfe5eb" />
            <text x="8" y={210 - i * 43}>
              {((max * i) / 4).toFixed(2)}
            </text>
          </g>
        ))}
        <path d="M60 25V205H925" stroke="#9cabb9" fill="none" />
        {["trainMAE", "validationMAE"].map((k, i) => (
          <polyline
            key={k}
            points={r.curves
              .map(
                (v: Any) =>
                  `${60 + (v.epoch / 400) * 865},${205 - (v[k] / max) * 172}`,
              )
              .join(" ")}
            stroke={i ? "#aa742d" : "#2561bd"}
            strokeWidth="2.5"
            fill="none"
          />
        ))}
        {[0, 100, 200, 300, 400].map((v) => (
          <text key={v} x={60 + (v / 400) * 865} y="230" textAnchor="middle">
            {v}
          </text>
        ))}
        <text x="65" y="17">
          MAE / m
        </text>
        <text x="440" y="252">
          训练轮次
        </text>
      </svg>
      <p>
        固定种子 {r.seed}。测试集不参与模型选择。地图级成对自举改进区间：
        {r.testMapPairedImprovementCI_m
          .map((v: number) => number(v, 3))
          .join(" – ")}{" "}
        m。
      </p>
    </section>
  );
}
function ResearchProtocol() {
  return (
    <section className="research-protocol">
      <h2>从演示到可投稿的研究</h2>
      <p>
        平台提供实验执行与证据管理基础。科研结论仍然需要预先定义问题、明确基线、复现实验和独立评估。
      </p>
      <ol>
        <li>
          <strong>冻结研究问题：</strong>
          在相同任务点、设备和环境下，整体任务排序能否减少执行路程？动态场景中的代价是什么？
        </li>
        <li>
          <strong>定义基线：</strong>直线贪心、逐点精确成本、整体任务顺序、BARN
          学习成本。机械臂与车辆不共用不适用的排序假设。
        </li>
        <li>
          <strong>固定配置：</strong>保存场景并冻结任务点、速度、安全间距、地图
          ID 和移动障碍设置。每次实验导出完整配置。
        </li>
        <li>
          <strong>评价多个指标：</strong>
          任务完成状态、路程、模拟时间、规划耗时、扩展节点和规划包络碰撞。空值保持“未建模”。
        </li>
        <li>
          <strong>做重复与留出：</strong>
          不同地图、起点和任务分布；记录随机种子。数据按地图划分，避免同场景泄漏。
        </li>
        <li>
          <strong>报告限制：</strong>
          已知几何、理想运动学与单一动态障碍不同于真实传感器和控制。不要把展示质量当作仿真准确度。
        </li>
      </ol>
      <div className="boundary-note">
        <ShieldCheck size={20} />
        <p>
          软件不会自动保证论文创新性或录用。每个结果必须对应可追溯记录，并说明算法的适用范围。
        </p>
      </div>
    </section>
  );
}
function SettingsPage() {
  const {
    user,
    notify,
    refresh,
    workspace,
    setWorkspace,
    revision,
    testMode,
    returnUrl,
  } = useApp();
  const [tab, setTab] = useState("account"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const { data: activity } = useData("/activity", revision);
  return (
    <div className="page">
      <Heading
        title="设置与管理"
        description="账号、成员权限、工作空间和操作审计。"
      />
      <div className="tabs">
        {[
          ["account", testMode ? "测试空间" : "我的账号"],
          ...(user.role === "admin"
            ? [
                ["members", "成员管理"],
                ["workspace", "系统管理"],
              ]
            : []),
          ["audit", "操作审计"],
        ].map(([k, n]) => (
          <button
            key={k}
            className={tab === k ? "active" : ""}
            onClick={() => setTab(k)}
          >
            {n}
          </button>
        ))}
      </div>
      <ErrorLine error={error} />
      {tab === "account" && (
        <section className="settings-section">
          <div className="account-summary">
            <span className="large-avatar">{user.name.slice(0, 1)}</span>
            <div>
              <h2>{user.name}</h2>
              <p>{user.email}</p>
              <span className="badge">{user.role}</span>
            </div>
          </div>
          {testMode ? (
            <div className="test-space-info">
              <h3>免密码本地测试</h3>
              <p>
                在这里创建的项目、场景和实验独立保存，重新进入后仍可继续。可以测试研究流程与管理界面。
              </p>
              <p className="muted">
                此空间没有账号密码。正式研究请返回账号入口。
              </p>
              <a className="button secondary" href={returnUrl}>
                返回账号入口
                <ArrowRight size={16} />
              </a>
            </div>
          ) : (
            <>
              <h3>修改密码</h3>
              <form
                onSubmit={async (e: Any) => {
                  e.preventDefault();
                  setBusy(true);
                  setError("");
                  try {
                    await authHttp.post("/change-password", {
                      ...Object.fromEntries(new FormData(e.currentTarget)),
                      revokeOtherSessions: true,
                    });
                    e.target.reset();
                    notify("密码已更新，其他会话已注销");
                  } catch (e) {
                    setError(errorText(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Field label="当前密码">
                  <input
                    name="currentPassword"
                    type="password"
                    autoComplete="current-password"
                    required
                  />
                </Field>
                <Field label="新密码" hint="至少 12 个字符。">
                  <input
                    name="newPassword"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    required
                  />
                </Field>
                <button className="primary" disabled={busy}>
                  {busy ? "正在更新…" : "更新密码"}
                </button>
              </form>
              <p className="muted">
                本地版本尚未配置邮箱服务。管理员可按使用手册进行本地密码恢复。
              </p>
            </>
          )}
        </section>
      )}
      {tab === "members" && <Members />}
      {tab === "workspace" && <SystemSettings />}
      {tab === "audit" && (
        <section className="audit-list">
          <div className="section-heading">
            <h2>最近操作</h2>
            <button
              className="secondary"
              onClick={() => downloadJSON(activity, "RelVerify3D-audit.json")}
            >
              <Download size={15} />
              导出审计
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>操作</th>
                  <th>对象</th>
                  <th>操作者</th>
                  <th>时间</th>
                </tr>
              </thead>
              <tbody>
                {activity?.map((a: Any) => (
                  <tr key={a.id}>
                    <td>
                      <code>{a.action}</code>
                    </td>
                    <td>{a.subject}</td>
                    <td>{a.actorName || user.name}</td>
                    <td>{date(a.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
function Members() {
  const { notify, revision, refresh } = useApp(),
    { data: users, error } = useData("/admin/users", revision);
  const [adding, setAdding] = useState(false),
    [busy, setBusy] = useState(false),
    [formError, setError] = useState("");
  return (
    <section>
      <div className="section-heading">
        <h2>工作空间成员</h2>
        <button className="primary" onClick={() => setAdding((v) => !v)}>
          <Plus size={16} />
          创建成员账号
        </button>
      </div>
      <ErrorLine error={error || formError} />
      {adding && (
        <section className="form-section">
          <form
            onSubmit={async (e: Any) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await post(
                  "/admin/users",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                refresh();
                setAdding(false);
                notify("成员账号已创建，请自行安全交付初始密码。");
              } catch (e) {
                setError(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="form-grid">
              <Field label="姓名">
                <input name="name" required maxLength={60} />
              </Field>
              <Field label="邮箱">
                <input name="email" type="email" required />
              </Field>
            </div>
            <Field
              label="初始密码"
              hint="至少 12 个字符，成员可在我的账号中修改。"
            >
              <input
                name="password"
                type="password"
                minLength={12}
                autoComplete="new-password"
                required
              />
            </Field>
            <button className="primary" disabled={busy}>
              {busy ? "正在创建…" : "创建账号"}
            </button>
          </form>
        </section>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>成员</th>
              <th>邮箱</th>
              <th>角色</th>
              <th>加入时间</th>
            </tr>
          </thead>
          <tbody>
            {users?.map((u: Any) => (
              <tr key={u.id}>
                <td>
                  <strong>{u.name}</strong>
                </td>
                <td>{u.email}</td>
                <td>
                  <select
                    aria-label={u.name + "的角色"}
                    value={u.role}
                    onChange={async (e) => {
                      try {
                        await http.patch("/admin/users/" + u.id, {
                          role: e.target.value,
                        });
                        refresh();
                        notify("角色已更新，该成员的现有会话已撤销");
                      } catch (e) {
                        notify(errorText(e));
                      }
                    }}
                  >
                    <option value="admin">管理员</option>
                    <option value="researcher">研究成员</option>
                    <option value="viewer">只读成员</option>
                  </select>
                </td>
                <td>{date(u.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="role-descriptions">
        <p>
          <strong>管理员：</strong>管理全部项目、创建账号、配置角色与系统设置。
        </p>
        <p>
          <strong>研究成员：</strong>创建和管理自己的项目、场景、资产及实验。
        </p>
        <p>
          <strong>只读成员：</strong>
          查看自己拥有的项目与数据，所有写操作由服务端拒绝。
        </p>
      </div>
    </section>
  );
}
function SystemSettings() {
  const { notify, workspace, setWorkspace } = useApp(),
    { data: s, error } = useData("/admin/system", 0, 5000);
  return (
    <section className="system-settings">
      <ErrorLine error={error} />
      <h2>工作空间设置</h2>
      <form
        onSubmit={async (e: Any) => {
          e.preventDefault();
          try {
            const b = Object.fromEntries(new FormData(e.currentTarget));
            await http.put("/admin/settings", b);
            setWorkspace(b.workspaceName);
            notify("工作空间名称已更新");
          } catch (e) {
            notify(errorText(e));
          }
        }}
      >
        <Field label="工作空间名称">
          <input
            name="workspaceName"
            defaultValue={workspace}
            maxLength={60}
            required
          />
        </Field>
        <button className="primary">保存设置</button>
      </form>
      <h2>本地运行状态</h2>
      {s && (
        <dl className="system-status">
          {[
            ["数据库", s.database],
            ["运行环境", s.node],
            ["服务运行时间", number(s.uptime_s, 0) + " s"],
            ["运行任务", s.jobs.active + " / " + s.jobs.maxWorkers],
            ["排队任务", s.jobs.queued],
            ["账号 / 项目", s.counts.users + " / " + s.counts.projects],
            ["资产 / 实验", s.counts.assets + " / " + s.counts.runs],
          ].map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="boundary-note">
        <ShieldCheck size={20} />
        <p>
          默认仅监听本机。若用于公共部署，须配置
          HTTPS、固定域名、备份、邮件服务和部署环境。当前数据保存在
          storage，打包时排除私有数据库和密钥。
        </p>
      </div>
      <button
        className="secondary"
        onClick={() =>
          download("/openapi", "RelVerify3D-openapi.json").catch((e) =>
            notify(errorText(e)),
          )
        }
      >
        <FileJson size={17} />
        下载 OpenAPI 规范
      </button>
    </section>
  );
}
function Help() {
  return (
    <div className="page help-page">
      <Heading
        title="方法与帮助"
        description="使用流程、模型边界、数据来源与开发接口。"
      />
      <section className="quickstart">
        <h2>完成你的第一次实验</h2>
        <ol>
          <li>在项目空间创建项目，填写研究目标。</li>
          <li>从场景库选择环境和设备，进入三维工作区。</li>
          <li>设置任务点、间距和任务顺序，先用浏览器预览检查。</li>
          <li>保存配置，再提交服务端实验。</li>
          <li>在实验记录中查看结果、回放轨迹，导出完整 JSON。</li>
          <li>选择 2–5 次条件一致的实验，查看并导出对照。</li>
        </ol>
      </section>
      <div className="help-columns">
        <section>
          <h2>三维操作</h2>
          <dl>
            <div>
              <dt>旋转 / 缩放</dt>
              <dd>拖动鼠标 / 滚动滚轮</dd>
            </div>
            <div>
              <dt>检查实体</dt>
              <dd>点击设备、目标或物体；右侧显示坐标与渲染尺寸</dd>
            </div>
            <div>
              <dt>表面测距</dt>
              <dd>开启尺子工具，连续选择两处表面</dd>
            </div>
            <div>
              <dt>定位相机</dt>
              <dd>总览、俯视、跟随或聚焦选中物体</dd>
            </div>
            <div>
              <dt>参考系</dt>
              <dd>局部坐标、米制、Y 向上。资产原生单位须另行标定</dd>
            </div>
          </dl>
        </section>
        <section>
          <h2>引擎与算法</h2>
          <p>
            二叉堆 A*、连续包络检查、动态窗口控制、车辆 Hybrid A*
            与自行车运动学、机械臂解析 IK/FK。新增 Held–Karp
            任务顺序优化，在静态规划路径成本矩阵上寻找最短开放任务序列。
          </p>
          <p>
            整体顺序的静态成本不等于动态执行最优。车辆转向和机械臂工序需要各自约束，不套用无方向点间对称成本模型。
          </p>
          <Link className="text-link" to="/data">
            查看训练和研究协议
            <ArrowRight size={16} />
          </Link>
        </section>
      </div>
      <ResearchProtocol />
      <section className="opensource">
        <h2>开源与设计来源</h2>
        <p>
          React / Vite / Express / SQLite / Axios 构成全栈基础；Better Auth
          管理认证；Three.js、Spark 和 ROBOTIS CAD 负责实际三维展示。React Bits
          组件采用固定提交的 TS-CSS 源码，并加入无动画降级。Anime.js
          用于总览中的单一品牌动态。
        </p>
        <div className="source-links">
          {[
            ["Better Auth", "https://better-auth.com/docs/"],
            ["React Bits", "https://github.com/DavidHDev/react-bits"],
            ["Carbon UI 模式", "https://carbondesignsystem.com/"],
            ["Anime.js", "https://animejs.com/"],
            ["BARN 数据", "https://github.com/Daffan/the-barn-challenge"],
            [
              "PythonRobotics",
              "https://github.com/AtsushiSakai/PythonRobotics",
            ],
          ].map(([n, url]) => (
            <a key={n} href={url} target="_blank" rel="noreferrer">
              {n}
              <ExternalLink size={14} />
            </a>
          ))}
        </div>
        <p>
          总览封面为生成概念图，场景卡片为实际引擎截图，平面图源于几何参数。完整许可、来源、接口文档和恢复步骤保存在项目
          docs 目录。
        </p>
      </section>
    </div>
  );
}
function ProjectMembers({ project: p }: Any) {
  const { user, notify, revision, refresh } = useApp(),
    { data: members } = useData("/projects/" + p.id + "/members", revision),
    { data: users } = useData("/directory");
  const manage =
    p.canManage ??
    (user.role !== "viewer" && (user.role === "admin" || p.owner === user.id));
  return (
    <section>
      <div className="section-heading">
        <h2>项目协作与访问</h2>
      </div>
      <p className="muted">
        项目所有者与管理员拥有管理权限。成员权限由服务端逐次检查。
      </p>
      {manage && (
        <form
          className="member-form"
          onSubmit={async (e: Any) => {
            e.preventDefault();
            try {
              await http.put(
                "/projects/" + p.id + "/members",
                Object.fromEntries(new FormData(e.currentTarget)),
              );
              refresh();
              notify("项目成员权限已保存");
            } catch (e) {
              notify(errorText(e));
            }
          }}
        >
          <Field label="成员">
            <select name="userId" required>
              {users
                ?.filter((u: Any) => u.id !== p.owner)
                .map((u: Any) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {u.email}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="项目权限">
            <select name="permission">
              <option value="viewer">查看项目</option>
              <option value="editor">编辑项目与实验</option>
            </select>
          </Field>
          <button
            className="primary"
            disabled={!users?.some((u: Any) => u.id !== p.owner)}
          >
            保存成员权限
          </button>
        </form>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>成员</th>
              <th>邮箱</th>
              <th>项目权限</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {members?.map((m: Any) => (
              <tr key={m.userId}>
                <td>{m.name}</td>
                <td>{m.email}</td>
                <td>{m.permission === "editor" ? "可编辑" : "可查看"}</td>
                <td>
                  {manage && (
                    <ConfirmButton
                      label="移除"
                      detail="移除此成员的项目访问？"
                      onConfirm={async () => {
                        await http.delete(
                          "/projects/" + p.id + "/members/" + m.userId,
                        );
                        refresh();
                      }}
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!members?.length && (
          <Empty
            title="尚未添加协作成员"
            detail="管理员先创建账号，再在此分配当前项目的访问权限。"
          />
        )}
      </div>
    </section>
  );
}
function Verification() {
  const {projectId, setProjectId, projects, user, notify} = useApp();
  const canEdit = user.role !== "viewer" && projects.some((p: Any) => p.id === projectId && p.canEdit);
  return <Suspense fallback={<Loading/>}><RelationWorkspace projectId={projectId} setProjectId={setProjectId} canEdit={canEdit} notify={notify}/></Suspense>;
}
