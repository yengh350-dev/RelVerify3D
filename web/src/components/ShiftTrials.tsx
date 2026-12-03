import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CalendarCheck, Download, LockKeyhole, Plus, Printer, Search } from "lucide-react";
import { http, errorText, requestKey, download, downloadJSON } from "../api";
import { Pager, ReadState, useRead } from "./ShiftRead";
import { ShiftCorrections, type CorrectionDraft } from "./ShiftCorrections";
import { ShiftReview, isCohort, reviewLabels, type Cohort } from "./ShiftReview";
import "../shift-trials.css";

type Basis = "nominal" | "conservative";
type PilotEntry = { id: string; name: string; createdAt: string };
type Pilot = PilotEntry & {
  capacity: { inputs: { shiftMinutes: number; targetUnits: number; delayPercent: number }; nominal: { units: number } | null; conservative: { units: number } | null; reason: string }
};
export type Trial = {
  actualVersion?: number;
  id: string; projectId: string; pilotId: string; pilotName: string; runId: string;
  shiftRef: string; plannedStart: string; plannedEnd: string; createdAt: string; status: "frozen" | "closed";
  basis: Basis; predictedUnits: number; baselineUnits: number; baselineSource: string; targetUnits: number; shiftMinutes: number;
  actual: { actualUnits: number; availableUnits: number; sourceNote: string; conditions: "matched" | "changed"; deviationNote: string; recordedAt: string; recordedBy: string } | null;
  comparison: { demandLimited: boolean; modelErrorUnits: number; baselineErrorUnits: number; modelAbsErrorUnits: number; baselineAbsErrorUnits: number;
    modelFalsePass: boolean; baselineFalsePass: boolean; actualMetTarget: boolean } | null;
};
type Accuracy = { mae: number | null; bias: number | null; falsePass: number; falsePassDenominator: number };
type Summary = { total: number; open: number; comparable: number; changed: number; demandLimited: number; overdue: number;
  allRecorded: { count: number; modelFalsePass: number; baselineFalsePass: number };
  model: Accuracy; baseline: Accuracy; modelBetter: number; baselineBetter: number; ties: number };
const fmt = (n: number | null) => n == null ? "—" : n.toLocaleString("zh-CN", {maximumFractionDigits: 2});
const signed = (n: number | null) => n !== null && n > 0 ? "+" + fmt(n) : fmt(n);
const stamp = (time: string) => new Date(time).toLocaleString("zh-CN", {hour12: false});
const modeName: Record<Basis, string> = {nominal: "名义工况", conservative: "耗时上浮工况"};
function statusName(trial: Trial, now: number) {
  if (trial.actual) {
    if (trial.actual.conditions === "changed") return "已回填 · 工况有变";
    return trial.comparison?.demandLimited ? "已回填 · 供单限制" : "已回填 · 可对照";
  }
  if (Date.parse(trial.plannedEnd) <= now) return "已到期 · 待回填";
  return Date.parse(trial.plannedStart) <= now ? "班次进行中" : "预测已冻结";
}

// Keep an unacknowledged operation repeatable after a network interruption while editing the same form.
function useSubmit(path: string, onDone: (trial: Trial) => void) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const intent = useRef({signature: "", key: ""}), active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function send(body: object) {
    if (active.current) return;
    const ctrl = new AbortController(); active.current = ctrl;
    setBusy(true); setError("");
    try {
      const signature = JSON.stringify(body);
      if (intent.current.signature !== signature) intent.current = {signature, key: requestKey()};
      const {data} = await http.post(path, {...body, requestKey: intent.current.key}, {signal: ctrl.signal});
      if (!ctrl.signal.aborted) { intent.current = {signature:"", key:""}; onDone(data.data); }
    } catch(e) {
      if (!ctrl.signal.aborted) setError(errorText(e));
    } finally {
      active.current = null;
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }
  return {send, error, setError, busy};
}

function FreezeForm({base, linkedPilot, onDone, onSource}: {base: string; linkedPilot: string; onDone: (r: Trial) => void; onSource:(s: Pilot | undefined)=>void}) {
  const [pilotId, setPilot] = useState(linkedPilot), [page, setPage] = useState(1);
  const [basis, setBasis] = useState<Basis>("nominal"), [start, setStart] = useState("");
  const list = useRead<PilotEntry[]>(base + "/field-pilots?page=" + page);
  const source = useRead<Pilot>(pilotId ? base + "/field-pilots/" + encodeURIComponent(pilotId) : "");
  const pilot = source.result?.data, prediction = pilot?.capacity[basis];
  useEffect(() => onSource(pilot), [pilot, onSource]);
  const startMs = start && new Date(start).getTime();
  const choices = list.result?.data || [];
  const submit = useSubmit(base + "/shift-trials", onDone);
  async function freeze(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!pilot || !prediction || !startMs || !Number.isFinite(startMs)) return;
    const vals = new FormData(e.currentTarget);
    await submit.send({pilotId: pilot.id, shiftRef: String(vals.get("shiftRef")).trim(), plannedStart: new Date(startMs).toISOString(),
      basis, baselineUnits: Number(vals.get("baselineUnits")), baselineSource: String(vals.get("baselineSource")).trim()});
  }
  return <section className="st-panel" aria-labelledby="st-freeze-title"><h2 id="st-freeze-title"><LockKeyhole size={19}/>登记验证班次</h2>
    <p className="st-muted">开班前锁定平台预测和原方案估算，两者以同一班次的交付件数对账。</p>
    <form onSubmit={freeze} className="st-form"><fieldset disabled={submit.busy}>
      <label>来源评估<select aria-label="来源评估" value={pilotId} required onChange={e => {setPilot(e.target.value);submit.setError("");}}>
        <option value="">选择已归档的班次评估</option>
        {pilotId && !choices.some(p => p.id === pilotId) && <option value={pilotId}>{pilot?.name || "链接中的归档"}</option>}
        {choices.map(p => <option value={p.id} key={p.id}>{p.name} · {stamp(p.createdAt)}</option>)}
      </select></label>
      {!list.result && <ReadState {...list} label="正在读取归档…"/>}
      {!!list.result && !list.result.data.length && <p className="st-muted">此项目尚无归档。<Link to="/field-pilot">先计算并归档一份班次评估</Link></p>}
      <Pager label="来源评估" pages={list.result?.meta?.pages} page={page} setPage={setPage}/>
      {pilotId && !pilot && <ReadState {...source} label="正在核对归档预测…"/>}
      <label>预测依据<select aria-label="预测依据" value={basis} onChange={e => setBasis(e.target.value as Basis)}>
        <option value="nominal">名义工况</option><option value="conservative">耗时上浮工况</option>
      </select></label>
      {pilot && (prediction ? <dl className="st-preview">
        <div><dt>归档预测</dt><dd>{fmt(prediction.units)} <small>件</small></dd></div>
        <div><dt>班次目标</dt><dd>{fmt(pilot.capacity.inputs.targetUnits)} <small>件</small></dd></div>
        <div><dt>归档班长</dt><dd>{fmt(pilot.capacity.inputs.shiftMinutes)} <small>分钟</small></dd></div>
      </dl> : <p role="alert" className="st-error">{pilot.capacity.reason} 请选取有完整产能估算的归档。</p>)}
      <div className="st-pair">
        <label>班次编号<input name="shiftRef" required maxLength={100} placeholder="使用排班表中的唯一编号" /></label>
        <label>计划开班时间<input type="datetime-local" name="plannedStart" step="1" value={start} onChange={e => setStart(e.target.value)} required /></label>
      </div>
      <p className="st-muted">按本机时区 {Intl.DateTimeFormat().resolvedOptions().timeZone} 登记。{typeof startMs === "number" && Number.isFinite(startMs) && pilot && <>预计结束时间为 {stamp(new Date(startMs + pilot.capacity.inputs.shiftMinutes * 60000).toISOString())}。</>}</p>
      <label>原方案预计交付件数<input type="number" inputMode="numeric" min="0" step="1" name="baselineUnits" required placeholder="按当前人工排班或现有工具填写"/></label>
      <label>原方案来源<input name="baselineSource" required maxLength={240} placeholder="例如排班表文件名、版本或计划单号"/></label>
      {submit.error && <p role="alert" className="st-error">{submit.error}</p>}
      <button className="st-primary" type="submit" disabled={!prediction || submit.busy}><LockKeyhole size={16}/>{submit.busy ? "正在冻结…" : "冻结班次预测"}</button>
    </fieldset></form>
  </section>;
}

function ActualForm({base, trial, onDone}: {base: string; trial: Trial; onDone: (r: Trial) => void}) {
  const [conditions, setConditions] = useState(""), [actual, setActual] = useState("");
  const submit = useSubmit(base + "/shift-trials/" + encodeURIComponent(trial.id) + "/actual", onDone);
  function record(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const vals = new FormData(e.currentTarget);
    void submit.send({actualUnits:Number(vals.get("actualUnits")), availableUnits:Number(vals.get("availableUnits")), sourceNote:String(vals.get("sourceNote")).trim(),
      conditions, deviationNote: conditions === "changed" ? String(vals.get("deviationNote")).trim() : ""});
  }
  return <form onSubmit={record} className="st-form st-actual st-noprint"><fieldset disabled={submit.busy}>
    <legend>登记实际交付</legend>
    <p className="st-muted">填写整班交付量。停线、换线或班长变化时，请记录原因。</p>
    <div className="st-pair">
      <label>实际交付件数<input type="number" inputMode="numeric" min="0" step="1" required name="actualUnits" value={actual} onChange={e => setActual(e.target.value)}/></label>
      <label>可供交付件数<input type="number" inputMode="numeric" min={Math.max(0, Number(actual) || 0)} step="1" required name="availableUnits" aria-describedby="st-supply-help"/></label>
    </div><p id="st-supply-help" className="st-muted">计入班初待搬与班内实际释放给这台设备的件数。供单全清或不足目标时，单列核对。</p><div className="st-pair">
      <label>工况对照<select value={conditions} aria-label="工况对照" required onChange={e => setConditions(e.target.value)}>
        <option value="">请选择</option><option value="matched">与冻结条件一致</option><option value="changed">工况发生变化</option>
      </select></label>
    </div>
    <label>台账来源<input name="sourceNote" required maxLength={240} placeholder="填写班次交接单或系统台账记录号"/></label>
    {conditions === "changed" && <label>工况变化说明<textarea required name="deviationNote" maxLength={240} rows={2} placeholder="注明变化、原因与发生时段"/></label>}
    <p className="st-muted">提交后生成实绩 v1。后续更正将另存新版本，并保留首次记录。</p>
    {submit.error && <p role="alert" className="st-error">{submit.error}</p>}
    <button type="submit" className="st-primary" disabled={submit.busy}><CalendarCheck size={16}/>{submit.busy ? "正在回填…" : "提交实际结果"}</button>
  </fieldset></form>;
}

function TrialDetail({trial: t, base, writable, onDone, now, projectName, drafts}: {drafts: Map<string, CorrectionDraft>; trial: Trial; base: string; writable: boolean; onDone:(r:Trial)=>void; now:number; projectName:string}) {
  const a = t.actual, c = t.comparison;
  const archived = "/field-pilot?" + new URLSearchParams({project:t.projectId,archive:t.pilotId});
  return <section className="st-panel st-record" aria-label="班次验收记录">
    <div className="st-record-head"><div><span className="st-project">{projectName}</span><h2>{t.shiftRef}</h2></div>
      <span className="st-state">{statusName(t, now)}</span></div>
    <dl className="st-facts">
      <div><dt>开班 / 计划结束</dt><dd>{stamp(t.plannedStart)}<br/>{stamp(t.plannedEnd)}</dd></div>
      <div><dt>冻结时间</dt><dd>{stamp(t.createdAt)}</dd></div>
      <div><dt>来源评估</dt><dd><Link to={archived}>{t.pilotName}</Link> · {modeName[t.basis]}</dd></div>
      <div><dt>原方案来源</dt><dd>{t.baselineSource}</dd></div>
    </dl>
    <div className="st-comp-title"><h3>交付量核对</h3><span>班次目标 <strong>{fmt(t.targetUnits)} 件</strong></span></div>
    <table className="st-table"><caption className="st-sr">平台与原方案对本班次的预测和实际偏差</caption>
      <thead><tr><th>依据</th><th>交付量（件）</th><th>偏差（件）</th></tr></thead>
      <tbody><tr><th scope="row">平台预测</th><td>{fmt(t.predictedUnits)}</td><td>{signed(c?.modelErrorUnits ?? null)}</td></tr>
        <tr><th scope="row">原方案估算</th><td>{fmt(t.baselineUnits)}</td><td>{signed(c?.baselineErrorUnits ?? null)}</td></tr>
        <tr><th scope="row">本班可供交付</th><td>{fmt(a?.availableUnits ?? null)}</td><td>—</td></tr>
        <tr className="st-measured"><th scope="row">现场实绩</th><td>{fmt(a?.actualUnits ?? null)}</td><td>{a ? (a.actualUnits >= t.targetUnits ? "达标" : "未达标") : "待回填"}</td></tr>
      </tbody></table>
    <p className="st-muted">偏差按预测减实际计算。正值表示高估。</p>
    {a && c && <div className="st-close"><h3>验收结论</h3>
      <p>{a.actualUnits >= t.targetUnits ? "实际交付达到班次目标。" : "实际交付距目标差 " + fmt(t.targetUnits - a.actualUnits) + " 件。"}
        {c.modelFalsePass && "平台预测曾判定达标，实际未达标。"}{c.baselineFalsePass && "原方案曾判定达标，实际未达标。"}</p>
      {c.demandLimited && <p className="st-notice">供单限制 · {a.availableUnits === a.actualUnits ? "本班可供工单已全部交付。" : "本班可供交付件数低于目标。"}保留交付差额，设备的可实现产能仍需用持续供单的班次验证。</p>}
      <dl className="st-facts"><div><dt>台账来源</dt><dd>{a.sourceNote}</dd></div><div><dt>记录时间</dt><dd>{stamp(a.recordedAt)}</dd></div>
        <div><dt>统计范围</dt><dd>{a.conditions === "changed" ? "工况变化，单列于全部回填记录" : c.demandLimited ? "供单限制，单列于全部回填记录" : "计入同工况可比误差和全部回填记录"}</dd></div>
        {a.deviationNote && <div><dt>工况变化说明</dt><dd>{a.deviationNote}</dd></div>}</dl>
    </div>}
    {!a && (now < Date.parse(t.plannedEnd) ? <p className="st-notice">班次结束后可登记实际交付。开放时间为 {stamp(t.plannedEnd)}。</p> :
      writable ? <ActualForm key={t.id} base={base} trial={t} onDone={onDone}/> : <p className="st-notice">待项目编辑成员回填台账。</p>)}
    {a && <ShiftCorrections trial={t} base={base} writable={writable} onDone={onDone} drafts={drafts}/>}
    <footer className="st-actions st-noprint">
      <button type="button" onClick={() => downloadJSON(t, "班次验收-" + t.id + ".json")}><Download size={15}/>导出验收 JSON</button>
      <button type="button" onClick={() => window.print()}><Printer size={15}/>打印验收记录</button>
    </footer>
  </section>;
}

function ProjectSummary({base, pilotId, pilotName, filterPilot, revision, onScope, onReview}: {
  base:string; pilotId?:string; pilotName?:string; filterPilot:string; revision:number;
  onScope:(id:string)=>void; onReview:(group:Cohort)=>void
}) {
  const [downloading, setDownloading] = useState(false), [error, setError] = useState("");
  const scope = filterPilot ? "pilot" : "project";
  const filter = filterPilot ? "?pilotId=" + encodeURIComponent(filterPilot) : "";
  function metric(group:Cohort, value:number) {
    return <button type="button" className="st-metric" aria-label={"查看"+reviewLabels[group]+"班次"} onClick={()=>onReview(group)}>{fmt(value)}</button>;
  }
  const summary = useRead<Summary>(base + "/shift-trial-summary" + filter, revision);
  const stats = summary.result?.data, changes = summary.result?.meta?.corrections;
  async function exportLedger(kind: "trial" | "corrections") {
    setDownloading(true); setError("");
    try { const ledger = kind === "trial"; await download(base + (ledger ? "/shift-trial-ledger.csv" : "/shift-trial-corrections.csv") + filter, (ledger ? "班次验收对账-" : "班次实绩更正-") + (filterPilot || "全项目") + ".csv"); }
    catch(e) {setError(errorText(e));} finally {setDownloading(false);}
  }
  return <section id="st-project-summary" tabIndex={-1} className="st-panel st-summary st-noprint" aria-label="项目验收汇总">
    <div className="st-heading"><h2>验收汇总</h2><div className="st-filter">
      {(pilotId || filterPilot) && <label>统计范围 <select aria-label="统计范围" value={scope} onChange={e => {onScope(e.target.value==="pilot" ? (pilotId || filterPilot) : ""); setError("");}}>
        <option value="project">本项目全部归档</option><option value="pilot">当前来源评估</option></select></label>}
      <button type="button" onClick={()=>onReview("all")}>查看班次清单<ArrowRight size={15}/></button>
      <button type="button" disabled={downloading} onClick={() => exportLedger("trial")}><Download size={15}/>{downloading ? "正在导出…" : "导出班次对账 CSV"}</button>
      {changes && changes.entries > 0 && <button type="button" disabled={downloading} onClick={() => exportLedger("corrections")}><Download size={15}/>导出更正明细 CSV</button>}
    </div></div>
    {!stats ? <ReadState {...summary} label="正在读取班次对账结果…"/> : <>
      <p className="st-statline">{filter ? "当前来源评估" + (pilotName ? "「" + pilotName + "」" : "") : "本项目"}共 <strong>{stats.total}</strong> 班，已回填 <strong>{stats.allRecorded.count}</strong> 班，待回填 <strong>{stats.open}</strong> 班（已到期 {metric("overdue",stats.overdue)} 班）。</p>
      <h3>同工况可比班次 <span>{metric("comparable",stats.comparable)} 班</span></h3>
      <table className="st-table"><caption className="st-sr">按同工况已回填班次比较两种方法</caption>
        <thead><tr><th>指标</th><th>平台预测</th><th>原方案</th></tr></thead>
        <tbody><tr><th>平均绝对误差（件）</th><td>{fmt(stats.model.mae)}</td><td>{fmt(stats.baseline.mae)}</td></tr>
          <tr><th>平均偏差（件）</th><td>{signed(stats.model.bias)}</td><td>{signed(stats.baseline.bias)}</td></tr>
          <tr><th>误判达标 / 预测达标</th><td>{metric("modelFalsePass",stats.model.falsePass)} / {stats.model.falsePassDenominator}</td><td>{metric("baselineFalsePass",stats.baseline.falsePass)} / {stats.baseline.falsePassDenominator}</td></tr></tbody>
      </table>
      <p className="st-muted">{stats.comparable > 0 ? `按绝对误差逐班比较，平台更接近实绩 ${stats.modelBetter} 班，原方案更接近 ${stats.baselineBetter} 班，持平 ${stats.ties} 班。` : "待同工况且供单充足的班次回填后计算误差。"}
        正偏差代表预测高于实际，误判达标指预测达到目标、现场交付不足。</p>
      <p className="st-all">全部回填 <strong>{stats.allRecorded.count} 班</strong>（工况变化 {metric("changed",stats.changed)} 班、同工况供单限制 {metric("demandLimited",stats.demandLimited)} 班、可比 {stats.comparable} 班），平台误判达标 {metric("modelDeliveryMiss",stats.allRecorded.modelFalsePass)} 班，原方案误判达标 {metric("baselineDeliveryMiss",stats.allRecorded.baselineFalsePass)} 班。</p>
      {changes && changes.entries > 0 && <p className="st-revisions-summary">更正台账共 <strong>{changes.entries}</strong> 条，涉及 <strong>{changes.revisedTrials}</strong> 个班次。对照首次回填，<strong>{changes.upgraded}</strong> 班转为达标，<strong>{changes.downgraded}</strong> 班转为未达标。以上汇总按各班当前版本计算。</p>}
    </>}
    {error && <p className="st-error" role="alert">{error}</p>}
  </section>;
}

type Project = { id: string; name: string; canEdit?: boolean };
function Workspace({project, writable, linkedPilot, linkedTrial, lookupRef, creating, navigate}: {
  project: Project; writable: boolean; linkedPilot: string; linkedTrial: string; lookupRef:string; creating: boolean; navigate: (params: Record<string,string>) => void
}) {
  const base = "/projects/" + encodeURIComponent(project.id), [revision, setRevision] = useState(0), [page, setPage] = useState(1);
  const [lookupInput,setLookupInput] = useState(lookupRef);
  useEffect(()=>setLookupInput(lookupRef),[lookupRef]);
  const [query,setQuery] = useSearchParams();
  const groupParam = query.get("review"), group = isCohort(groupParam) ? groupParam : null;
  const reviewTrial = group ? query.get("reviewTrial") : null;
  const reviewPilot = query.get("reviewPilot") || "";
  const rawPage = Number(query.get("reviewPage") || 1);
  const reviewPage = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 1e6 ? rawPage : 1;
  function updateReview(fields:Record<string,string|null>, replace=false) {
    const next = new URLSearchParams(query);
    next.set("project",project.id);
    for (const [k,v] of Object.entries(fields)) {
      if (v) next.set(k,v); else next.delete(k);
    }
    setQuery(next,{replace});
  }
  const lastGroup = useRef(group);
  useEffect(()=>{
    if (!group && lastGroup.current) document.getElementById("st-project-summary")?.focus();
    if (reviewTrial) document.getElementById("st-review-detail-title")?.focus();
    lastGroup.current=group;
  },[group,reviewTrial]);
  const listParams = new URLSearchParams({page:String(lookupRef ? 1 : page)});
  if (lookupRef) listParams.set("shiftRef",lookupRef);
  const list = useRead<Trial[]>(group ? "" : base + "/shift-trials?" + listParams, revision);
  const directId = group ? reviewTrial : lookupRef ? "" : linkedTrial;
  const direct = useRead<Trial>(directId ? base + "/shift-trials/" + encodeURIComponent(directId) : "", revision);
  const selected = directId ? direct.result?.data : list.result?.data[0];
  // Use server time for opening the actuals form, even on a station with a mis-set wall clock.
  const [pulse, setPulse] = useState(0), [sourceForDraft, setSourceForDraft] = useState<Pilot>();
  const clock = direct.clock && (!list.clock || direct.clock.received > list.clock.received) ? direct.clock : list.clock;
  const serverTime = () => clock ? clock.ms + performance.now() - clock.received : Date.now();
  const now = serverTime();
  useEffect(() => {
    const rows = [...(list.result?.data ?? []), ...(selected ? [selected] : [])];
    const deadlines = rows.filter(t => !t.actual).flatMap(t => [Date.parse(t.plannedStart), Date.parse(t.plannedEnd)]).filter(t => t > now);
    const tick = () => setPulse(n => n + 1);
    const timer = deadlines.length ? window.setTimeout(tick, Math.min(2147483647, Math.max(20, Math.min(...deadlines) - serverTime() + 5))) : undefined;
    window.addEventListener("focus", tick);
    return () => {window.clearTimeout(timer); window.removeEventListener("focus", tick);};
  }, [selected, list.result, clock, pulse]);
  const panel = useRef<HTMLDivElement>(null);
  const drafts = useRef(new Map<string, CorrectionDraft>());
  function open(args: Record<string,string>) {
    navigate(args);
    window.requestAnimationFrame(() => panel.current?.focus());
  }
  function find(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const term = lookupInput.normalize("NFKC").trim();
    if (!term) return;
    setPage(1);
    if (term === lookupRef) setRevision(n => n + 1);
    open({shiftRef:term});
  }
  function clearFind() {setPage(1);setLookupInput("");navigate({});}
  function saved(t: Trial) { setPage(1); setRevision(n => n + 1); open(lookupRef ? {shiftRef:lookupRef} : {trial:t.id}); }
  function openGroup(cohort:Cohort) {
    updateReview({review:cohort,reviewPage:null,reviewSnapshot:null,reviewTrial:null,reviewVersion:null});
  }
  function refreshGroup() {
    setRevision(n=>n+1);
    updateReview({reviewPage:null,reviewSnapshot:null,reviewTrial:null,reviewVersion:null});
  }
  if (group && reviewTrial) return <>
    <header className="st-review-detail st-noprint"><button type="button" onClick={()=>updateReview({reviewTrial:null,reviewVersion:null})}><ArrowLeft size={15}/>返回筛选清单</button>
      <h1 id="st-review-detail-title" tabIndex={-1}>班次复核</h1><p>{project.name} ／ 来自「{reviewLabels[group]}」清单</p></header>
    {direct.result && query.has("reviewVersion") && Number(query.get("reviewVersion"))!==(direct.result.data.actualVersion ?? (direct.result.data.actual ? 1 : 0)) &&
      <p className="st-notice st-noprint" role="status">这份清单生成后，现场台账已更新。下方显示当前记录，返回清单后可刷新复核分组。</p>}
    {direct.result ? <TrialDetail key={reviewTrial} trial={direct.result.data} base={base} projectName={project.name} writable={writable}
      now={now} drafts={drafts.current} onDone={()=>setRevision(n=>n+1)}/> : <ReadState {...direct} label="正在读取验收记录…"/>}
  </>;
  if (group) return <ShiftReview key={[group,reviewPilot,reviewPage,revision].join("|")}
    base={base} cohort={group} projectName={project.name} pilotId={reviewPilot} page={reviewPage} snapshot={query.get("reviewSnapshot") || ""}
    onGroup={openGroup} onRefresh={refreshGroup} onPin={snapshot=>updateReview({reviewSnapshot:snapshot},true)}
    onPage={(p,snapshot)=>updateReview({reviewPage:String(p),reviewSnapshot:snapshot})}
    onTrial={(t,snapshot)=>updateReview({reviewTrial:t.id,reviewVersion:String(t.actualVersion ?? (t.actual ? 1 : 0)),reviewSnapshot:snapshot})}
    onBack={()=>updateReview({review:null,reviewPage:null,reviewSnapshot:null,reviewTrial:null,reviewVersion:null})}/>;
  const haveRecord = !creating && !!selected;
  return <>
    <header className="st-title st-noprint"><div><h1>班次验收</h1><p>开班前冻结预测，收班后用同一份现场台账核对平台与原方案。</p></div>
      {writable && !creating && <button type="button" className="st-primary" onClick={() => open({new:"1"})}><Plus size={17}/>登记验证班次</button>}
      {creating && <button type="button" onClick={() => open({})}><ArrowLeft size={16}/>返回验收记录</button>}
    </header>
    {!writable && <p className="st-notice st-noprint">当前项目只读，可查阅、打印和导出验收记录。</p>}
    <div className="st-work">
      <section className="st-panel st-register st-noprint" aria-labelledby="st-list-title">
        <div className="st-heading"><h2 id="st-list-title">班次记录</h2><button type="button" onClick={() => setRevision(n=>n+1)}>刷新记录</button></div>
        <form className="st-lookup" onSubmit={find} aria-label="班次编号查找">
          <label htmlFor="st-lookup-ref">完整班次编号</label>
          <div><input id="st-lookup-ref" name="shiftRef" value={lookupInput} maxLength={100} placeholder="按交接单编号查找" onChange={e=>setLookupInput(e.target.value)}/>
            <button type="submit" disabled={!lookupInput.trim()}><Search size={14}/>查找</button></div>
          {lookupRef && <p><span>当前编号 {lookupRef}</span><button type="button" onClick={clearFind}>清除查找</button></p>}
        </form>
        {list.result ? list.result.data.length ? <ul>{list.result.data.map(t =>
          <li key={t.id}><button type="button" aria-label={"查看班次 " + t.shiftRef} aria-current={haveRecord && t.id === selected?.id ? "true" : undefined} onClick={() => open(lookupRef ? {shiftRef:lookupRef} : {trial:t.id})}>
            <div><strong>{t.shiftRef}</strong><small>{statusName(t,now)}</small></div>
            <span>{stamp(t.plannedStart)}</span><span>{t.pilotName}</span>
          </button></li>)}</ul> : <p className="st-muted">{lookupRef ? "当前项目匹配 0 个班次。" : "当前页暂无登记记录。"}</p> :
          <ReadState {...list} label="正在读取班次记录…"/>}
        <Pager label="班次记录" page={page} pages={list.result?.meta?.pages} setPage={p => {setPage(p); if(linkedTrial) navigate({});}}/>
      </section>
      <div className="st-main" ref={panel} tabIndex={-1}>
        {creating && writable ? <FreezeForm key={linkedPilot} base={base} linkedPilot={linkedPilot} onDone={saved} onSource={setSourceForDraft}/> :
          haveRecord ? <TrialDetail key={selected.id} trial={selected} base={base} projectName={project.name} onDone={saved} writable={writable} now={now} drafts={drafts.current}/> :
          directId || !list.result ? <section className="st-panel"><ReadState {...(directId ? direct : list)} label="正在核对班次资料…"/></section> :
          lookupRef ? <section className="st-panel st-empty" role="status"><Search size={24}/><h2>未找到这个班次</h2><p>当前项目没有编号为「{lookupRef}」的记录，请核对交接单上的完整编号。</p></section> :
          <section className="st-panel st-empty"><CalendarCheck size={28}/><h2>还没有可查看的班次</h2>
            <p>将已归档的评估与即将开工的真实班次绑定，预测与实绩就会在这里形成对照。</p>
            <Link to={"/field-pilot?" + new URLSearchParams({project:project.id})}>查看项目评估归档 <ArrowRight size={15}/></Link>
          </section>}
      </div>
    </div>
    <ProjectSummary base={base} revision={revision + pulse}
      filterPilot={reviewPilot} onScope={id=>updateReview({reviewPilot:id})} onReview={openGroup}
      pilotId={creating ? sourceForDraft?.id : selected?.pilotId} pilotName={creating ? sourceForDraft?.name : selected?.pilotName}/>
  </>;
}

export default function ShiftTrials({projects = [], projectId, setProjectId, user}: {
  projects?: Project[]; projectId?: string; setProjectId?: (id:string)=>void; user?: {role:string}
}) {
  const [query,setQuery] = useSearchParams(), search = query.toString();
  const target = query.get("project"), applied = useRef<string|null>(null);
  const active = projects.find(p => p.id === projectId), allowed = projects.some(p => p.id === target);
  useEffect(() => {
    if (!target || !allowed) { applied.current = null; return; }
    if (applied.current !== search) {
      applied.current = search;
      if (projectId !== target) setProjectId?.(target);
    } else if (projectId !== target) setQuery({}, {replace:true});
  }, [search, target, allowed, projectId]);
  if (target && !allowed && projects.length) return <div className="page st-page"><h1>班次验收</h1><p role="alert">此链接的项目不可用。</p><button onClick={() => setQuery({}, {replace:true})}>返回当前项目</button></div>;
  if (target && allowed && target !== projectId) return <div className="page st-page"><p role="status">正在打开来源项目…</p></div>;
  if (!active) return <div className="page st-page"><h1>班次验收</h1><p>选择项目后可查阅验收记录。</p><Link to="/projects">打开项目空间</Link></div>;
  const canEdit = user?.role !== "viewer" && active.canEdit !== false;
  const pilot = query.get("pilot") || "", trial = query.get("trial") || "";
  return <div className="page st-page"><Workspace key={active.id} project={active} writable={canEdit} linkedPilot={pilot}
    linkedTrial={trial} lookupRef={query.get("shiftRef") || ""} creating={canEdit && !trial && !query.has("shiftRef") && (!!pilot || query.has("new"))} navigate={args => setQuery({project:active.id,...args})}/></div>;
}
