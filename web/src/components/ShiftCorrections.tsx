import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, History, PencilLine } from "lucide-react";
import { isAxiosError } from "axios";
import { downloadJSON, errorText, http, requestKey } from "../api";
import { Pager, ReadState, useRead } from "./ShiftRead";
import type { Trial } from "./ShiftTrials";

type Actual = NonNullable<Trial["actual"]>;
type Snapshot = { actual: Actual; comparison: NonNullable<Trial["comparison"]> };
type Amendment = {
  id: string; trialId: string; projectId: string; version: number; previousVersion: number;
  recordedAt: string; recordedBy: string; reason: string; before: Snapshot; after: Snapshot;
};
type Fields = { actualUnits: string; availableUnits: string; conditions: Actual["conditions"]; deviationNote: string; sourceNote: string };
export type CorrectionDraft = { base: Trial; fields: Fields; reason: string; request?: {signature: string; key: string} };
type EditorProps = { trial: Trial; url: string; draft: CorrectionDraft; update: (next: CorrectionDraft) => void;
  onCancel: () => void; onDone: (trial: Trial) => void };
const stamp = (s: string) => new Date(s).toLocaleString("zh-CN", {hour12:false});
const versionOf = (t: Trial) => t.actualVersion ?? (t.actual ? 1 : 0);
const conditionText = (value: Actual["conditions"]) => value === "matched" ? "与冻结条件一致" : "工况发生变化";
const fieldsOf = (a: Actual): Fields => ({ actualUnits: String(a.actualUnits), availableUnits: String(a.availableUnits),
  conditions: a.conditions, deviationNote: a.deviationNote ?? "", sourceNote: a.sourceNote });
const labels: Record<keyof Fields,string> = { actualUnits:"实际交付（件）",availableUnits:"本班可供交付（件）",
  conditions:"工况",deviationNote:"工况变化说明",sourceNote:"台账来源" };
const keys = Object.keys(labels) as (keyof Fields)[];
function display(key: keyof Fields, value: string) {
  return key === "conditions" ? conditionText(value as Actual["conditions"]) : value || "—";
}
function count(value: string) {
  const n = Number(value);
  return value.trim() !== "" && Number.isSafeInteger(n) && n >= 0 ? n : null;
}
function normalized(fields: Fields): Fields {
  const actual = count(fields.actualUnits), available = count(fields.availableUnits);
  return {...fields, actualUnits:actual === null ? fields.actualUnits : String(actual), availableUnits:available === null ? fields.availableUnits : String(available),
    sourceNote:fields.sourceNote.trim(), deviationNote:fields.deviationNote.trim()};
}
function conclusion(fields: Fields, target: number) {
  const actual = count(fields.actualUnits), available = count(fields.availableUnits);
  if (actual === null || available === null || available < actual) return null;
  const limited = actual === available || available < target;
  return {pass:actual >= target ? "达标" : "未达标", cohort:fields.conditions === "changed" ? "工况变化" : limited ? "供单限制" : "同工况可比"};
}

// Combine each untouched field with the latest ledger. Explicit user edits win only after review.
function mergeAfterReview(draft: CorrectionDraft, latest: Trial): Fields {
  const original = fieldsOf(draft.base.actual!), fresh = fieldsOf(latest.actual!), edited = normalized(draft.fields);
  const chosen = {...draft.fields};
  for (const key of keys) {
    if (original[key] === edited[key]) Object.assign(chosen, {[key]:fresh[key]});
  }
  return chosen;
}

function Changes({before, after, target, headings, all = false}: {
  before: Fields; after: Fields; target: number; headings:[string,string]; all?: boolean
}) {
  const left = conclusion(before,target), right = conclusion(after,target);
  const rows: [string,string,string][] = keys.filter(key => before[key] !== after[key] || (all && key !== "deviationNote"))
    .map(key => [labels[key],display(key,before[key]),display(key,after[key])]);
  rows.push(["目标判定",left?.pass ?? "待核对",right?.pass ?? "待核对"],["统计范围",left?.cohort ?? "待核对",right?.cohort ?? "待核对"]);
  return <table className="st-table st-changes"><caption className="st-sr">{headings.join("与")}的实绩及判定对照</caption>
    <thead><tr><th scope="col">核对项</th><th scope="col">{headings[0]}</th><th scope="col">{headings[1]}</th></tr></thead>
    <tbody>{rows.map(([label,a,b]) => <tr key={label} className={a !== b ? "st-different" : undefined}><th scope="row">{label}</th><td>{a}</td><td>{b}</td></tr>)}</tbody></table>;
}

function CorrectionForm({trial, url, draft, update, onCancel, onDone}: EditorProps) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [conflict,setConflict] = useState(false);
  const [latest,setLatest] = useState<Trial | null>(null), active = useRef<AbortController | null>(null);
  const version = versionOf(draft.base), stale = conflict || version < versionOf(trial);
  const current = fieldsOf(draft.base.actual!), proposed = normalized(draft.fields);
  const actual = count(proposed.actualUnits), available = count(proposed.availableUnits);
  const valid = actual !== null && available !== null && actual <= available && !!proposed.sourceNote &&
    (proposed.conditions === "matched" || !!proposed.deviationNote);
  const changed = keys.some(key => proposed[key] !== current[key]), reason = draft.reason.trim();
  const formHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { formHeading.current?.focus(); return () => active.current?.abort(); }, []);
  function setField(key: keyof Fields, value: string) {
    update({...draft, fields:{...draft.fields,[key]:value}});
    setError("");
  }
  async function fetchLatest() {
    if (active.current) return;
    const ctrl = new AbortController(); active.current = ctrl; setBusy(true); setError("");
    try {
      const {data} = await http.get(url,{signal:ctrl.signal});
      if (!ctrl.signal.aborted) setLatest(data.data);
    } catch(e) { if (!ctrl.signal.aborted) setError(errorText(e)); }
    finally {active.current = null; if (!ctrl.signal.aborted) setBusy(false);}
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || !changed || !reason || stale || active.current) return;
    const body = {...proposed, actualUnits:actual, availableUnits:available, expectedVersion:version, reason};
    const signature = JSON.stringify(body);
    const request = draft.request?.signature === signature ? draft.request : {signature,key:requestKey()};
    update({...draft,request});
    const ctrl = new AbortController(); active.current = ctrl; setBusy(true); setError("");
    try {
      const {data} = await http.post(url + "/corrections",{...body,requestKey:request.key},{signal:ctrl.signal});
      if (!ctrl.signal.aborted) onDone(data.data);
    } catch(e) {
      if (!ctrl.signal.aborted) {
        if (isAxiosError(e) && e.response?.data?.error?.code === "TRIAL_VERSION_CONFLICT") {
          setConflict(true); setLatest(null);
        } else setError(errorText(e));
      }
    } finally {active.current = null; if (!ctrl.signal.aborted) setBusy(false);}
  }
  return <form onSubmit={submit} className="st-form st-correction-form" aria-label="实绩更正">
    <h3 tabIndex={-1} ref={formHeading}>更正实绩 · 基于 v{version}</h3>
    <p className="st-muted">核对现场台账，说明更正依据。提交后生成 v{version+1}，保留原始回填和冻结预测。</p>
    <fieldset disabled={busy}>
      <div className="st-pair">
        <label>{labels.actualUnits}<input name="actualUnits" type="number" min="0" step="1" inputMode="numeric" required value={draft.fields.actualUnits} onChange={e=>setField("actualUnits",e.target.value)}/></label>
        <label>{labels.availableUnits}<input name="availableUnits" type="number" min={actual ?? 0} step="1" inputMode="numeric" required value={draft.fields.availableUnits} onChange={e=>setField("availableUnits",e.target.value)}/></label>
      </div>
      {actual !== null && available !== null && actual > available && <p className="st-error">本班可供交付件数须大于或等于实际交付件数。</p>}
      <label>{labels.conditions}<select aria-label={labels.conditions} name="conditions" value={draft.fields.conditions} onChange={e=>setField("conditions",e.target.value)}>
        <option value="matched">{conditionText("matched")}</option><option value="changed">{conditionText("changed")}</option></select></label>
      {(draft.fields.conditions === "changed" || current.deviationNote || draft.fields.deviationNote) && <label>{draft.fields.conditions === "changed" ? labels.deviationNote : "工况备注（选填）"}<textarea aria-label={draft.fields.conditions === "changed" ? labels.deviationNote : "工况备注（选填）"} name="deviationNote" required={draft.fields.conditions === "changed"} maxLength={240} rows={2} value={draft.fields.deviationNote} onChange={e=>setField("deviationNote",e.target.value)}/></label>}
      <label>{labels.sourceNote}<input name="sourceNote" required maxLength={240} value={draft.fields.sourceNote} onChange={e=>setField("sourceNote",e.target.value)}/></label>
      <label>更正原因<textarea aria-label="更正原因" name="reason" rows={2} required maxLength={240} placeholder="例如，复点发现交接单漏计了两件返库货物" value={draft.reason} onChange={e=>update({...draft,reason:e.target.value})}/></label>
      {changed && !stale && <div className="st-diff"><h4>提交前核对</h4><Changes before={current} after={proposed} target={trial.targetUnits} headings={["已归档 v"+version,"拟提交"]}/></div>}
      {!changed && <p className="st-muted">请先调整需要更正的件数、工况或台账来源。</p>}
      {stale && <div className="st-conflict"><p role="alert">已有新的实绩版本。你的输入已保留，请在提交前核对最新台账。</p>
        {latest ? <><Changes before={fieldsOf(latest.actual!)} after={normalized(mergeAfterReview(draft,latest))} target={trial.targetUnits} headings={["最新 v"+versionOf(latest),"合并后"]} all/>
          <p>未编辑的字段沿用最新版本，已编辑的字段沿用你的输入。</p>
          <button type="button" onClick={() => { update({...draft,base:latest,fields:mergeAfterReview(draft,latest),request:undefined}); setConflict(false); setLatest(null); setError(""); }}>已核对，继续编辑</button></> :
          <button type="button" onClick={fetchLatest}>读取最新版本</button>}
      </div>}
      {error && <p className="st-error" role="alert">{error}</p>}
      <div className="st-correction-actions"><button type="submit" className="st-primary" disabled={!valid || !changed || !reason || stale || busy}>{busy ? "处理中…" : "提交更正"}</button>
        <button type="button" onClick={onCancel}>取消更正</button></div>
    </fieldset>
  </form>;
}

function RevisionRow({entry, target}: {entry: Amendment; target: number}) {
  return <li><div className="st-revision-head"><strong>v{entry.previousVersion} → v{entry.version}</strong>
    <time dateTime={entry.recordedAt}>{stamp(entry.recordedAt)}</time></div>
    <p className="st-revision-reason">{entry.reason}</p>
    <p className="st-muted">操作人 {entry.recordedBy} · 台账 {entry.after.actual.sourceNote}</p>
    <Changes before={fieldsOf(entry.before.actual)} after={fieldsOf(entry.after.actual)} target={target} headings={["更正前","更正后"]}/>
  </li>;
}

export function ShiftCorrections({trial,base,writable,onDone,drafts}: {
  trial: Trial; base: string; writable: boolean; onDone:(t:Trial)=>void; drafts:Map<string,CorrectionDraft>
}) {
  const [draft,setDraft] = useState<CorrectionDraft | null>(()=>drafts.get(trial.id) ?? null);
  const [history,setHistory] = useState(false), [page,setPage] = useState(1);
  const [exporting,setExporting] = useState(false), [error,setError] = useState("");
  const exporter = useRef<AbortController | null>(null), editButton = useRef<HTMLButtonElement>(null);
  const version = versionOf(trial), url = base + "/shift-trials/" + encodeURIComponent(trial.id);
  const historyUrl = url + "/corrections", hasRevisions = version > 1;
  // Prefetch only the boundary pages of a revised trial so its first entry is available for printing.
  const pageUrl = (n: number) => historyUrl + "?page=" + n + "&throughVersion=" + version;
  const firstPage = useRead<Amendment[]>(hasRevisions ? pageUrl(1) : "",version);
  const pages = firstPage.result?.meta?.pages ?? 0;
  const lastPage = useRead<Amendment[]>(pages > 1 ? pageUrl(pages) : "",version);
  const middle = useRead<Amendment[]>(history && page > 1 && page < pages ? pageUrl(page) : "",version);
  const selected = page <= 1 ? firstPage : page === pages ? lastPage : middle;
  const tail = pages > 1 ? lastPage : firstPage;
  const original = version === 1 ? trial.actual : tail.result?.data.find(r=>r.previousVersion === 1)?.before.actual;
  const fresh = !hasRevisions || !firstPage.result || firstPage.result.meta?.total === version-1;
  useEffect(()=>()=>exporter.current?.abort(),[]);
  function storeDraft(next: CorrectionDraft) {drafts.set(trial.id,next); setDraft(next);}
  function clearDraft() {drafts.delete(trial.id); setDraft(null);}
  function start() {if (trial.actual) storeDraft({base:trial,fields:fieldsOf(trial.actual),reason:""});}
  async function exportArchive() {
    if (exporter.current) return;
    const ctrl = new AbortController(); exporter.current = ctrl; setExporting(true); setError("");
    try {
      const all: Amendment[] = [];
      let index = 1, totalPages = 1;
      while (index <= totalPages) {
        const {data} = await http.get<{data:Amendment[];meta:{pages:number;total:number}}>(historyUrl,{params:{page:index,throughVersion:version},signal:ctrl.signal});
        if (data.meta.total !== version-1 || !data.data.length) throw new Error("档案已更新，请刷新班次记录后重新导出。");
        for (const r of data.data) {
          const expected = version-all.length;
          if (r.trialId !== trial.id || r.projectId !== trial.projectId || r.version !== expected || r.previousVersion !== expected-1)
            throw new Error("档案在读取期间发生变更，请刷新班次记录后重新导出。");
          all.push(r);
        }
        totalPages = data.meta.pages; index++;
      }
      if (all.length !== version-1) throw new Error("修订记录不完整，请重新导出。");
      if (!ctrl.signal.aborted) downloadJSON({schema:"relverify3d.shift-trial-history.v1",actualVersion:version,trial,original:all[all.length-1].before,
        corrections:all.reverse()}, "班次修订档案-"+trial.id+"-v"+version+".json");
    } catch(e) {if (!ctrl.signal.aborted) setError(errorText(e));}
    finally {exporter.current=null; if (!ctrl.signal.aborted) setExporting(false);}
  }
  return <section className="st-corrections" aria-label="实绩版本">
    <div className="st-revision-bar"><div><span className="st-version">当前实绩 v{version}</span>
      <span className="st-version-note">{hasRevisions ? "已更正 "+(version-1)+" 次" : "首次回填"}</span></div>
      <div className="st-correction-actions st-noprint">
        <button type="button" aria-expanded={history} aria-controls="st-history" onClick={()=>{setHistory(!history);setPage(1);}}><History size={15}/>修订记录</button>
        {writable && !draft && <button ref={editButton} type="button" onClick={start}><PencilLine size={15}/>更正实绩</button>}
      </div>
    </div>
    <div className="st-noprint">
      {draft && writable && <CorrectionForm trial={trial} url={url} draft={draft} update={storeDraft}
        onCancel={()=>{clearDraft();window.requestAnimationFrame(()=>editButton.current?.focus());}}
        onDone={t=>{clearDraft();onDone(t);}}/>}
      {history && <section id="st-history" aria-label="实绩修订记录" className="st-history">
        <div className="st-heading"><h3>修订记录</h3>{hasRevisions && <button type="button" disabled={exporting} onClick={exportArchive}><Download size={15}/>{exporting ? "正在导出…" : "导出修订档案"}</button>}</div>
        {!fresh ? <p className="st-notice" role="status">已有后续版本。请使用「刷新记录」查看最新台账。</p> :
          !hasRevisions ? <p className="st-muted">目前仅有首次回填记录，尚无更正。</p> :
          selected.result ? <><ol className="st-revision-list">{selected.result.data.map(entry=><RevisionRow key={entry.id} entry={entry} target={trial.targetUnits}/>)}</ol>
            <Pager page={page} pages={pages} setPage={setPage} label="修订记录"/></> :
            <ReadState {...selected} label="正在读取实绩修订记录…"/>}
        {original && <div className="st-original"><strong>v1 · 首次回填</strong>
          <p>{stamp(original.recordedAt)} · {original.recordedBy}</p><p>实绩 {original.actualUnits} 件 / 可供 {original.availableUnits} 件 · {original.sourceNote}</p></div>}
        {error && <p className="st-error" role="alert">{error}</p>}
      </section>}
    </div>
    <div className="st-audit-print"><p>班次档案编号 {trial.id} · 实绩版本 v{version}</p>
      {hasRevisions && (original ? <p>首次回填 v1 · {stamp(original.recordedAt)} · 实绩 {original.actualUnits} 件 / 可供 {original.availableUnits} 件 · {original.sourceNote} · {original.recordedBy}</p> :
        <p>首次回填见本班次修订记录 v2 的更正前档案。</p>)}
      {hasRevisions && firstPage.result?.data[0]?.version === version && <p>本次更正原因 {firstPage.result.data[0].reason} · 操作人 {firstPage.result.data[0].recordedBy}</p>}
    </div>
  </section>;
}
