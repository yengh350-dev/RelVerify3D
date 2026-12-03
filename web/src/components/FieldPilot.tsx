import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Archive,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Printer,
  Timer,
} from "lucide-react";
import { http, errorText, downloadJSON, requestKey } from "../api";
import "../field-pilot.css";

type Source = { id: string; name: string; device: string };
type Entry = { id: string; name: string; runId: string; createdAt: string };
type Inputs = {
  mode: "repeat" | "single";
  shiftMinutes: number;
  reserveMinutes: number;
  unitsPerOrder: number;
  targetUnits: number;
  resetSeconds: number | null;
  delayPercent: number;
};
type Sample = { orderSeconds: number; resetSeconds?: number };
type Payload = {
  name: string;
  runId: string;
  inputs: Inputs;
  samples: Sample[];
  sourceNote: string;
};
type Estimate = {
  units: number;
  orders: number;
  spareSeconds: number;
  targetSlackSeconds: number | null;
};
type Report = Omit<Payload, "inputs" | "runId"> & {
  id: string | null;
  createdAt: string;
  project: { id: string; name: string };
  run: {
    id: string;
    name: string;
    config?: { device?: string };
    engineVersion: string | null;
    geometryHash: string | null;
  };
  capacity: {
    inputs: Inputs;
    status: string;
    reason: string;
    nominal: Estimate | null;
    conservative: Estimate | null;
    availableSeconds: number;
    orderSeconds: number | null;
    minimumResetSeconds: number | null;
    returnDistance_m: number | null;
    minimumOrderSeconds: number | null;
    targetPace?: {
      maxResetSeconds: number | null;
      maxOrderSeconds: number | null;
    };
    bottleneck: { label: string; secondsPerOrder: number } | null;
  };
  field: {
    count: number;
    status: string;
    reason?: string;
    slowCase: Estimate | null;
    minOrderSeconds: number | null;
    maxOrderSeconds: number | null;
    maxResetSeconds: number | null;
    minDeviationPercent: number | null;
    maxDeviationPercent: number | null;
  };
};
const devices: Record<string, string> = {
  robot: "移动机器人",
  drone: "无人机",
  car: "无人车",
};
const verdicts: Record<string, string> = {
  meets: "慢端仍达标",
  sensitive: "目标对耗时敏感",
  shortfall: "名义产能不足",
  "needs-reset": "待补复位计时",
  ineligible: "实验依据不足",
};
const fmt = (n: number | null, digits = 1) =>
  n == null
    ? "—"
    : n.toLocaleString("zh-CN", { maximumFractionDigits: digits });
const date = (s: string) =>
  new Date(s).toLocaleString("zh-CN", { hour12: false });
const emptyFields = {
  name: "单机班次评估",
  mode: "repeat" as Inputs["mode"],
  shiftMinutes: "480",
  reserveMinutes: "30",
  unitsPerOrder: "1",
  targetUnits: "100",
  resetSeconds: "",
  delayPercent: "10",
  samples: "",
  sourceNote: "",
};


function parseRows(text: string): Sample[] {
  const rows = text
    .split(/\r?\n/)
    .map((s, i) => ({ s: s.trim(), i: i + 1 }))
    .filter((row) => row.s);
  if (rows.length > 50) throw Error("现场计时最多可填 50 行。");
  const number = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
  return rows.map(({ s, i }) => {
    const parts = s.split(/[,，\t]/).map((v) => v.trim());
    if (
      parts.length > 2 ||
      !number.test(parts[0]) ||
      Number(parts[0]) <= 0 ||
      (parts[1] && !number.test(parts[1]))
    )
      throw Error(
        "请检查现场计时第 " +
          i +
          " 行。填写正数的单批秒数和可选的非负复位秒数，以逗号分隔。",
      );
    const values = parts.filter(Boolean).map(Number);
    if (!values.every(Number.isFinite))
      throw Error("现场计时第 " + i + " 行超出有效范围。");
    return {
      orderSeconds: values[0],
      ...(values.length === 2 ? { resetSeconds: values[1] } : {}),
    };
  });
}

function usePage<T>(
  url: string,
  page: number,
  revision: number,
  limit: number,
) {
  const [data, setData] = useState({ items: [] as T[], total: 0, pages: 0 });
  const [state, setState] = useState("loading"),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    setState("loading");
    setError("");
    setData({ items: [], total: 0, pages: 0 });
    http
      .get(url, { params: { page }, signal: ctrl.signal })
      .then(({ data: r }) => {
        if (ctrl.signal.aborted) return;
        setData({
          items: r.data,
          total: r.meta.total,
          pages: r.meta.pages ?? Math.ceil(r.meta.total / limit),
        });
        setState("ready");
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) {
          setError(errorText(e));
          setState("error");
        }
      });
    return () => ctrl.abort();
  }, [url, page, revision, retry, limit]);
  return { ...data, state, error, retry: () => setRetry((n) => n + 1) };
}

function Pages({
  label,
  page,
  pages,
  onChange,
}: {
  label: string;
  page: number;
  pages: number;
  onChange: (n: number) => void;
}) {
  if (pages < 2) return null;
  return (
    <nav className="fp-pages" aria-label={label + "分页"}>
      <button
        type="button"
        aria-label={label + "上一页"}
        disabled={page === 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft size={15} />
      </button>
      <span>
        第 {page} / {pages} 页
      </span>
      <button
        type="button"
        aria-label={label + "下一页"}
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight size={15} />
      </button>
    </nav>
  );
}

function Results({ report, writable }: { report: Report; writable: boolean }) {
  const { capacity: c, field: f } = report,
    input = c.inputs;
  const cases = [
    { name: "名义工况", estimate: c.nominal },
    {
      name: "耗时上浮 " + fmt(input.delayPercent) + "%",
      estimate: c.conservative,
    },
  ];
  if (f.slowCase) cases.push({ name: "现场样本慢端", estimate: f.slowCase });
  const gap = (units: number) =>
    units < input.targetUnits
      ? "缺 " + fmt(input.targetUnits - units, 0) + " 件"
      : units === input.targetUnits
        ? "达到目标"
        : "超 " + fmt(units - input.targetUnits, 0) + " 件";
  return (
    <section
      className="fp-result fp-card"
      aria-label="班次评估结果"
      tabIndex={-1}
      id="field-pilot-result"
    >
      <div className="fp-headrow">
        <span className="fp-mode">
          <ClipboardList size={15} />
          {report.id ? "已归档" : "计算预览"}
        </span>
        <time dateTime={report.createdAt}>{date(report.createdAt)}</time>
      </div>
      <h2>{report.name}</h2>
      <span className={"fp-verdict fp-" + c.status}>
        仿真 · {verdicts[c.status] || c.status}
      </span>
      <p className="fp-reason">{c.reason}</p>
      {f.slowCase && (
        <p className="fp-field-decision">
          <strong>现场样本推算</strong>
          {f.slowCase.units < input.targetUnits
            ? `按这 ${f.count} 组计时的慢端组合，预计比班次目标少 ${fmt(input.targetUnits - f.slowCase.units, 0)} 件。`
            : `这 ${f.count} 组计时的慢端组合可满足班次目标，整班实际交付量仍需核对。`}
        </p>
      )}
      <dl className="fp-ledger">
        <div>
          <dt>项目</dt>
          <dd>{report.project.name}</dd>
        </div>
        <div>
          <dt>正式实验</dt>
          <dd>
            <Link to={"/experiments?run=" + encodeURIComponent(report.run.id)}>
              {report.run.name} ↗
            </Link>
          </dd>
        </div>
        <div>
          <dt>有效作业时间</dt>
          <dd>{fmt(c.availableSeconds / 60)} 分钟</dd>
        </div>
        <div>
          <dt>单批仿真用时</dt>
          <dd>
            {c.orderSeconds == null ? "待复核" : fmt(c.orderSeconds, 2) + " 秒"}
          </dd>
        </div>
      </dl>
      {cases.some((x) => x.estimate) && (
        <div className="fp-outcomes">
          <h3>可交付件数</h3>
          <p>
            班次目标 <strong>{fmt(input.targetUnits, 0)} 件</strong>
          </p>
          {cases.map(
            ({ name, estimate: e }) =>
              e && (
                <div className="fp-case" key={name}>
                  <div>
                    <span>{name}</span>
                    <strong>
                      {fmt(e.units, 0)} <small>件</small>
                    </strong>
                  </div>
                  <div className="fp-meter" aria-hidden="true">
                    <i
                      style={{
                        width:
                          Math.min(100, (100 * e.units) / input.targetUnits) +
                          "%",
                      }}
                    />
                  </div>
                  <div className="fp-case-detail">
                    <span>
                      {fmt(e.orders, 0)} 批 · {gap(e.units)}
                    </span>
                    {e.targetSlackSeconds != null && (
                      <span>
                        {e.targetSlackSeconds >= 0 ? "目标后余量" : "距目标差"}{" "}
                        {fmt(Math.abs(e.targetSlackSeconds) / 60, 2)} 分钟
                      </span>
                    )}
                  </div>
                </div>
              ),
          )}
        </div>
      )}
      <h3>周转口径</h3>
      <dl className="fp-ledger">
        <div>
          <dt>班长 / 预留</dt>
          <dd>
            {fmt(input.shiftMinutes)} / {fmt(input.reserveMinutes)} 分钟
          </dd>
        </div>
        <div>
          <dt>每单交付 / 目标</dt>
          <dd>
            {fmt(input.unitsPerOrder, 0)} / {fmt(input.targetUnits, 0)} 件
          </dd>
        </div>
        <div>
          <dt>班内安排</dt>
          <dd>{input.mode === "single" ? "单次交付" : "重复周转"}</dd>
        </div>
        <div>
          <dt>耗时上浮</dt>
          <dd>{fmt(input.delayPercent)}%</dd>
        </div>
        {input.mode === "repeat" && (
          <>
            <div>
              <dt>批间完整复位</dt>
              <dd>
                {input.resetSeconds == null
                  ? "尚未填写"
                  : fmt(input.resetSeconds, 2) + " 秒"}
              </dd>
            </div>
            {c.minimumResetSeconds != null && (
              <div>
                <dt>直线返程下界</dt>
                <dd>
                  {fmt(c.returnDistance_m, 2)} 米 / 至少{" "}
                  {fmt(Math.ceil(c.minimumResetSeconds * 100) / 100, 2)} 秒
                </dd>
              </div>
            )}
          </>
        )}
        {c.targetPace?.maxResetSeconds != null && (
          <div>
            <dt>达标允许的平均复位上限</dt>
            <dd>
              {fmt(Math.floor(c.targetPace.maxResetSeconds * 10) / 10)} 秒
            </dd>
          </div>
        )}
        {c.targetPace?.maxOrderSeconds != null && (
          <div>
            <dt>达标允许的平均整单上限</dt>
            <dd>
              {fmt(Math.floor(c.targetPace.maxOrderSeconds * 10) / 10)} 秒
            </dd>
          </div>
        )}
        {c.bottleneck && (
          <div>
            <dt>单批占时最长项</dt>
            <dd>
              {c.bottleneck.label} · {fmt(c.bottleneck.secondsPerOrder, 2)} 秒
            </dd>
          </div>
        )}
      </dl>
      <p className="fp-note">
        按一台设备串行执行。第一单从就绪开始，末单交付后结束。耗时上浮同时作用于工单与批间复位；充电、交接等停机时间应计入预留。
      </p>
      <h3>现场核对</h3>
      {f.count === 0 ? (
        <p className="fp-note">
          尚未提供现场计时。当前结论基于实验与班次假设。
        </p>
      ) : (
        <>
          <p className="fp-note">
            {f.count} 组计时 · 工单 {fmt(f.minOrderSeconds, 2)}–
            {fmt(f.maxOrderSeconds, 2)} 秒
            {f.maxResetSeconds != null
              ? " · 最长复位 " + fmt(f.maxResetSeconds, 2) + " 秒"
              : ""}
            。
          </p>
          <p className="fp-note">
            {f.reason ||
              (f.status === "observed"
                ? "现场慢端使用样本中最长工单与最长复位，可来自不同批次。"
                : "实验依据不足，无法换算现场产能。")}
          </p>
          {f.status === "observed" && f.minDeviationPercent != null && f.maxDeviationPercent != null && (
            <p className="fp-note">相对单批仿真耗时的偏差为 {fmt(f.minDeviationPercent)}% 至 {fmt(f.maxDeviationPercent)}%。</p>
          )}
          <p className="fp-source">来源记录 · {report.sourceNote}</p>
          <details className="fp-evidence">
            <summary>查看 {f.count} 组原始计时</summary>
            <table>
              <thead>
                <tr>
                  <th>样本</th>
                  <th>工单（秒）</th>
                  <th>复位（秒）</th>
                </tr>
              </thead>
              <tbody>
                {report.samples.map((s, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{s.orderSeconds}</td>
                    <td>{s.resetSeconds ?? "未提供"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
      {report.id && <p className="fp-record-id">归档编号 {report.id}</p>}
      <div className="fp-actions fp-print-hide">
        {report.id && writable && (c.nominal || c.conservative) && (
          <Link className="fp-trial-link" to={"/shift-trials?" + new URLSearchParams({project: report.project.id, pilot: report.id})}>
            登记验证班次 <ArrowRight size={15}/>
          </Link>
        )}
        <button
          type="button"
          onClick={() =>
            downloadJSON(report, "班次评估-" + (report.id || "预览") + ".json")
          }
        >
          <Download size={15} />
          导出 JSON
        </button>
        <button type="button" onClick={() => window.print()}>
          <Printer size={15} />
          打印报告
        </button>
      </div>
    </section>
  );
}

function PilotEditor({
  projectId,
  linkedRun,
  linkedArchive,
  writable,
}: {
  projectId: string;
  linkedRun: string;
  linkedArchive: string;
  writable: boolean;
}) {
  const scope = "/projects/" + encodeURIComponent(projectId),
    base = scope + "/field-pilots";
  const [sourcePage, setSourcePage] = useState(1),
    [historyPage, setHistoryPage] = useState(1),
    [revision, setRevision] = useState(0);
  const sources = usePage<Source>(scope + "/pilot-runs", sourcePage, 0, 25);
  const history = usePage<Entry>(base, historyPage, revision, 12);
  const [selected, setSelected] = useState<Source | null>(null),
    [linkError, setLinkError] = useState(""),
    [linkLoading, setLinkLoading] = useState(!!linkedRun),
    [linkRetry, setLinkRetry] = useState(0);
  const [fields, setFields] = useState({ ...emptyFields }),
    [report, setReport] = useState<Report | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  const snapshot = useRef<{ body: Payload; key: string } | null>(null),
    operation = useRef<AbortController | null>(null),
    autoSelect = useRef(!linkedRun);
  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    if (!linkedRun) return;
    const ctrl = new AbortController();
    setLinkLoading(true);
    setLinkError("");
    http
      .get(scope + "/pilot-runs", {
        params: { runId: linkedRun },
        signal: ctrl.signal,
      })
      .then(({ data }) => {
        if (ctrl.signal.aborted) return;
        const source = data.data.find((s: Source) => s.id === linkedRun);
        if (source) setSelected(source);
        else
          setLinkError(
            "链接中的实验不在本项目已完成的移动设备工单中，请重新选择来源。",
          );
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setLinkError(errorText(e));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLinkLoading(false);
      });
    return () => ctrl.abort();
  }, [scope, linkedRun, linkRetry]);
  useEffect(() => {
    if (
      autoSelect.current &&
      sources.state === "ready" &&
      sources.items.length
    ) {
      autoSelect.current = false;
      setSelected(sources.items[0]);
    }
  }, [sources.state, sources.items]);
  function edit() {
    operation.current?.abort();
    snapshot.current = null;
    setBusy("");
    setReport(null);
    setError("");
  }
  function change<K extends keyof typeof fields>(
    key: K,
    value: (typeof fields)[K],
  ) {
    edit();
    setFields((v) => ({ ...v, [key]: value }));
  }
  function current(): Payload {
    if (!selected) throw Error("请先选择一份正式实验。");
    if (!fields.name.trim()) throw Error("请填写评估名称。");
    const samples = parseRows(fields.samples);
    if (samples.length && !fields.sourceNote.trim())
      throw Error("请注明现场计时的工位、日期或记录编号。");
    const numeric = (
      key:
        | "shiftMinutes"
        | "reserveMinutes"
        | "unitsPerOrder"
        | "targetUnits"
        | "delayPercent"
        | "resetSeconds",
    ) => {
      if (!fields[key].trim() || !Number.isFinite(Number(fields[key])))
        throw Error("请完整填写班次的数值条件。");
      return Number(fields[key]);
    };
    const inputs: Inputs = {
      mode: fields.mode,
      shiftMinutes: numeric("shiftMinutes"),
      reserveMinutes: numeric("reserveMinutes"),
      unitsPerOrder: numeric("unitsPerOrder"),
      targetUnits: numeric("targetUnits"),
      delayPercent: numeric("delayPercent"),
      resetSeconds:
        fields.mode === "repeat" && fields.resetSeconds.trim()
          ? numeric("resetSeconds")
          : null,
    };
    if (inputs.reserveMinutes > inputs.shiftMinutes)
      throw Error("预留时间不能超过整个班次时长。");
    return {
      name: fields.name.trim(),
      runId: selected.id,
      inputs,
      samples,
      sourceNote: fields.sourceNote.trim(),
    };
  }
  function begin(kind: string) {
    operation.current?.abort();
    const ctrl = new AbortController();
    operation.current = ctrl;
    setBusy(kind);
    setError("");
    return ctrl;
  }
  async function preview(event: FormEvent) {
    event.preventDefault();
    if (!writable || busy) return;
    const ctrl = begin("preview");
    snapshot.current = null;
    setReport(null);
    try {
      const body = current();
      const { data } = await http.post(base + "/preview", body, {
        signal: ctrl.signal,
      });
      if (!ctrl.signal.aborted) {
        snapshot.current = { body, key: requestKey() };
        setReport(data.data);
        focusReport();
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setError(errorText(e));
    } finally {
      if (!ctrl.signal.aborted) setBusy("");
    }
  }
  function focusReport() {
    requestAnimationFrame(() =>
      document.getElementById("field-pilot-result")?.focus(),
    );
  }
  async function archive() {
    const saved = snapshot.current;
    if (!writable || !saved || busy || report?.id) return;
    const ctrl = begin("archive");
    try {
      const { data } = await http.post(
        base,
        { ...saved.body, requestKey: saved.key },
        { signal: ctrl.signal },
      );
      if (!ctrl.signal.aborted) {
        setReport(data.data);
        snapshot.current = null;
        setHistoryPage(1);
        setRevision((n) => n + 1);
        focusReport();
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setError(errorText(e));
    } finally {
      if (!ctrl.signal.aborted) setBusy("");
    }
  }
  async function openRecord(id: string) {
    if (busy) return;
    const ctrl = begin("open");
    try {
      const { data } = await http.get(base + "/" + encodeURIComponent(id), {
        signal: ctrl.signal,
      });
      if (!ctrl.signal.aborted) {
        const saved: Report = data.data,
          i = saved.capacity.inputs;
        snapshot.current = null;
        autoSelect.current = false;
        setSelected({
          id: saved.run.id,
          name: saved.run.name,
          device: saved.run.config?.device || "移动设备",
        });
        setFields({
          name: saved.name,
          mode: i.mode,
          shiftMinutes: String(i.shiftMinutes),
          reserveMinutes: String(i.reserveMinutes),
          unitsPerOrder: String(i.unitsPerOrder),
          targetUnits: String(i.targetUnits),
          resetSeconds: i.resetSeconds == null ? "" : String(i.resetSeconds),
          delayPercent: String(i.delayPercent),
          samples: saved.samples
            .map((s) =>
              [s.orderSeconds, s.resetSeconds]
                .filter((v) => v != null)
                .join(", "),
            )
            .join("\n"),
          sourceNote: saved.sourceNote,
        });
        setLinkError("");
        setReport(saved);
        focusReport();
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setError(errorText(e));
    } finally {
      if (!ctrl.signal.aborted) setBusy("");
    }
  }
  useEffect(() => {
    if (linkedArchive) void openRecord(linkedArchive);
  }, [linkedArchive]);
  useEffect(() => {
    if (error) document.getElementById("fp-request-error")?.focus();
  }, [error]);
  const options =
    selected && !sources.items.some((s) => s.id === selected.id)
      ? [selected, ...sources.items]
      : sources.items;
  const numberInput = (
    key:
      | "shiftMinutes"
      | "reserveMinutes"
      | "unitsPerOrder"
      | "targetUnits"
      | "resetSeconds"
      | "delayPercent",
    label: string,
    min: number,
    max?: number,
    step: "any" | "1" = "any",
  ) => (
    <label>
      {label}
      <input
        type="number"
        inputMode={step === "1" ? "numeric" : "decimal"}
        min={min}
        max={max}
        step={step}
        required={key !== "resetSeconds"}
        value={fields[key]}
        placeholder={key === "resetSeconds" ? "现场测量或工程假设" : undefined}
        onChange={(e) => change(key, e.target.value)}
      />
    </label>
  );
  return (
    <>
      <div className="fp-grid">
        <div className="fp-input-area fp-print-hide">
          {writable ? (
            <form className="fp-card fp-form" onSubmit={preview}>
              <fieldset disabled={!!busy}>
                <legend>工单与班次</legend>
                {report?.id && (
                  <p className="fp-note">
                    已载入归档条件。修改后可重新计算并保存为新评估。
                  </p>
                )}
                <label>
                  来源实验
                  <select
                    aria-label="来源实验"
                    value={selected?.id || ""}
                    disabled={linkLoading}
                    onChange={(e) => {
                      edit();
                      autoSelect.current = false;
                      setLinkError("");
                      setSelected(
                        options.find((s) => s.id === e.target.value) || null,
                      );
                    }}
                    required
                  >
                    <option value="">
                      {sources.state === "loading" || linkLoading
                        ? "正在读取实验…"
                        : "请选择已完成的移动设备实验"}
                    </option>
                    {options.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {devices[s.device] || s.device}
                      </option>
                    ))}
                  </select>
                </label>
                {sources.error && (
                  <p className="fp-error" role="alert">
                    {sources.error}{" "}
                    <button type="button" onClick={sources.retry}>
                      重试实验列表
                    </button>
                  </p>
                )}
                {linkError && (
                  <p className="fp-error" role="alert">
                    {linkError}{" "}
                    <button
                      type="button"
                      onClick={() => setLinkRetry((n) => n + 1)}
                    >
                      重查来源
                    </button>
                  </p>
                )}
                <Pages
                  label="来源实验"
                  pages={sources.pages}
                  page={sourcePage}
                  onChange={setSourcePage}
                />
                {sources.state === "ready" && !sources.total && !selected && (
                  <p className="fp-note">
                    项目中尚无已完成的移动设备实验。
                    <Link to="/simulate?task=wh-crossdock-merge">
                      运行越库工单 <ArrowRight size={13} />
                    </Link>
                  </p>
                )}
                <label>
                  评估名称
                  <input
                    value={fields.name}
                    maxLength={100}
                    required
                    onChange={(e) => change("name", e.target.value)}
                  />
                </label>
                <label>
                  周转模式
                  <select
                    aria-label="周转模式"
                    value={fields.mode}
                    onChange={(e) =>
                      change("mode", e.target.value as Inputs["mode"])
                    }
                  >
                    <option value="repeat">重复周转</option>
                    <option value="single">单次交付</option>
                  </select>
                </label>
                <div className="fp-pairs">
                  {numberInput(
                    "shiftMinutes",
                    "班次时长（分钟）",
                    0.000001,
                    1440,
                  )}
                  {numberInput("reserveMinutes", "预留时间（分钟）", 0, 1440)}
                  {numberInput("unitsPerOrder", "每单件数", 1, 1e8, "1")}
                  {numberInput("targetUnits", "班次目标（件）", 1, 1e8, "1")}
                  {fields.mode === "repeat" &&
                    numberInput("resetSeconds", "批间复位（秒）", 0)}
                  {numberInput("delayPercent", "耗时上浮（%）", 0, 100)}
                </div>
                <p className="fp-note">
                  预填数值为可修改的排班假设。批间复位应包括末站返回、装货并恢复可发车状态的全部时间。
                </p>
                <details className="fp-evidence">
                  <summary>录入现场计时</summary>
                  <p className="fp-note" id="fp-samples-help">
                    每行填一组，依次为完整工单秒数、复位秒数，以逗号分隔。最多
                    50 组。
                  </p>
                  <label>
                    现场计时（秒）
                    <textarea
                      rows={3}
                      value={fields.samples}
                      aria-describedby="fp-samples-help"
                      onChange={(e) => change("samples", e.target.value)}
                    />
                  </label>
                  <label>
                    计时来源
                    <input
                      maxLength={240}
                      value={fields.sourceNote}
                      placeholder="工位、日期或记录编号"
                      onChange={(e) => change("sourceNote", e.target.value)}
                    />
                  </label>
                </details>
                <button
                  className="fp-primary"
                  type="submit"
                  disabled={!selected || linkLoading}
                >
                  {busy === "preview" ? "计算中…" : "计算班次产能"}
                  <ArrowRight size={16} />
                </button>
              </fieldset>
            </form>
          ) : (
            <section className="fp-card">
              <h2>项目只读</h2>
              <p className="fp-note">
                可从下方归档查看已保存的评估及现场依据。
              </p>
            </section>
          )}
        </div>
        <div className="fp-output-area">
          {report ? (
            <>
              <Results report={report} writable={writable} />
              {!report.id && writable && (
                <button
                  type="button"
                  className="fp-save fp-print-hide"
                  disabled={!!busy}
                  onClick={archive}
                >
                  <Archive size={16} />
                  {busy === "archive" ? "正在归档…" : "归档评估"}
                </button>
              )}
            </>
          ) : (
            <section className="fp-await fp-card fp-print-hide">
              <div className="fp-await-image">
                <img
                  src="/assets/engineering/scenes/industrial-warehouse.webp"
                  alt="标准仓储场景的三维仿真视图"
                />
                <span>标准仓储 · 仿真视图</span>
              </div>
              <div>
                <Timer size={22} />
                <h2>{busy === "open" ? "正在打开归档…" : "班次评估结果"}</h2>
                <p>
                  {writable
                    ? "选一份正式工单并输入班次条件，比较名义产能、耗时上浮后的交付量和现场计时。"
                    : "打开一条归档，查看当时使用的工单、参数与结论。"}
                </p>
              </div>
            </section>
          )}
          {error && (
            <p
              id="fp-request-error"
              tabIndex={-1}
              className="fp-error"
              role="alert"
            >
              {error}
            </p>
          )}
        </div>
      </div>
      <section
        className="fp-history fp-card fp-print-hide"
        aria-labelledby="fp-history-title"
      >
        <div className="fp-history-head">
          <h2 id="fp-history-title">
            <Archive size={19} />
            项目评估归档
          </h2>
          {history.state === "ready" && <span>{history.total} 份</span>}
        </div>
        {history.state === "loading" && (
          <p className="fp-note" role="status">
            正在读取归档…
          </p>
        )}
        {history.error && (
          <p className="fp-error" role="alert">
            {history.error}{" "}
            <button type="button" onClick={history.retry}>
              重试归档列表
            </button>
          </p>
        )}
        {history.state === "ready" && !history.total && (
          <p className="fp-note">
            归档后，可在此重新打开当时的条件、原始计时和完整结果。
          </p>
        )}
        {history.items.length > 0 && (
          <ul>
            {history.items.map((h) => (
              <li key={h.id}>
                <button
                  disabled={!!busy}
                  type="button"
                  aria-label={"打开归档 " + h.name}
                  onClick={() => openRecord(h.id)}
                >
                  <span>
                    {report?.id === h.id && <CheckCircle2 size={15} />}
                    <strong>{h.name}</strong>
                  </span>
                  <time dateTime={h.createdAt}>{date(h.createdAt)}</time>
                  <ChevronRight size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Pages
          label="归档"
          pages={history.pages}
          page={historyPage}
          onChange={setHistoryPage}
        />
      </section>
    </>
  );
}

export default function FieldPilot({
  projects = [],
  projectId,
  setProjectId,
  user,
}: any) {
  const [query, setQuery] = useSearchParams(),
    target = query.get("project") || "",
    linked = query.get("run") || "";
  const applied = useRef<{ search: string; project: string } | null>(null),
    search = query.toString();
  const active = projects.find((p: { id: string }) => p.id === projectId);
  const targetAllowed = projects.some((p: { id: string }) => p.id === target);
  useEffect(() => {
    if (!projects.length || !search) {
      applied.current = null;
      return;
    }
    if (applied.current?.search !== search) {
      const scope = target || projectId;
      applied.current = { search, project: scope };
      if (targetAllowed && target !== projectId) setProjectId(target);
    } else if (
      applied.current.project !== projectId &&
      (!target || targetAllowed)
    )
      setQuery({}, { replace: true });
  }, [search, projectId, projects, targetAllowed]);
  const boundId =
    (!target || target === projectId) &&
    (!applied.current ||
      applied.current.search !== search ||
      applied.current.project === projectId)
      ? (query.get("archive") || linked)
      : "";
  const boundArchive = query.get("archive") ? boundId : "";
  const boundRun = boundArchive ? "" : boundId;
  return (
    <div className="page field-pilot">
      <header className="fp-title fp-print-hide">
        <div>
          <h1>班次试点评估</h1>
          <p>从一次搬运实验，核算一台设备在一个班次内能交付多少件。</p>
        </div>
        {active && <Link className="fp-trial-link" to={"/shift-trials?" + new URLSearchParams({project: projectId})}>查看班次验收 <ArrowRight size={15}/></Link>}
      </header>
      {target && !targetAllowed && projects.length > 0 && (
        <p className="fp-error fp-print-hide" role="alert">
          链接中的项目不可用，可从当前项目重新选择来源。
        </p>
      )}
      {active ? (
        <PilotEditor
          key={projectId + "/" + boundRun + "/" + boundArchive}
          projectId={projectId}
          writable={user.role !== "viewer" && active.canEdit !== false}
          linkedArchive={boundArchive}
          linkedRun={boundRun}
        />
      ) : (
        <section className="fp-card">
          <h2>选择试点项目</h2>
          <p className="fp-note">
            在项目空间中建立或选择项目，再核算该项目的班次产能。
          </p>
          <Link to="/projects">
            打开项目空间 <ArrowRight size={15} />
          </Link>
        </section>
      )}
    </div>
  );
}
