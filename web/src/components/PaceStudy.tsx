import {useEffect,useRef,useState} from 'react';
import {Download,Play} from 'lucide-react';
import {downloadJSON,errorText,http} from '../api';
import {stableJSON} from '../run-submission';
import {simulationConfigSnapshot} from '../simulation-draft';
import {candidateSpeeds,verifyPaceReplay} from '../../../dist/pace-study.js';
import '../pace-study.css';

type Row = {speed:number;eligible:boolean;label:string;reasons:string[];facts:{
  completed:string[];simTime_s:number;distance_m:number;minClearance_m:number|null;wait_s:number;overlaps:number|null}};
type Study = {schema:string;config:{speed:number};rows:Row[];fastestSpeeds:number[];bestSpeed:number|null};
const number = (v:number|null,places:number) => v===null ? '未计量' : Number(v.toFixed(places)).toString();

export default function PaceStudy({config,locked,onApply}:{config:any;locked:boolean;onApply:(speed:number)=>void}) {
  const [study,setStudy] = useState<Study|null>(null), [busy,setBusy] = useState(false), [error,setError] = useState('');
  const request = useRef<AbortController|null>(null);
  const input = simulationConfigSnapshot(config);
  const otherSettings = stableJSON({...input,speed:undefined});
  useEffect(() => {setStudy(null);setError('');},[otherSettings]);
  useEffect(() => {setBusy(false);return () => request.current?.abort();},[otherSettings,config.speed]);
  const rows = study?.rows;
  const currentStudy = rows?.some(r => r.speed===config.speed) ? study : null;
  const base = currentStudy?.rows.find(r => r.speed===currentStudy.config.speed);
  const best = currentStudy?.rows.find(r => r.speed===currentStudy.bestSpeed);
  const savedSeconds = base?.eligible && best ? base.facts.simTime_s-best.facts.simTime_s : 0;
  async function inspect() {
    request.current?.abort();
    const controller = new AbortController();request.current=controller;
    setBusy(true);setError('');setStudy(null);
    try {
      const response = await http.post('/simulation/preflight',{mode:'pace',config:input},{signal:controller.signal});
      if (!controller.signal.aborted) setStudy(response.data.data.study);
    } catch (e) {if (!controller.signal.aborted) setError(errorText(e));}
    finally {if (!controller.signal.aborted) setBusy(false);}
  }
  return <section className="pace-study" aria-label="速度试跑">
    <p>用当前工单分别跑完 {candidateSpeeds(config.speed).map((v:number)=>v+'×').join('、')}。比较每档用时和最低净距，使用已应用的工作净距 {config.margin} m 和人员路线。试跑不占用项目实验记录。</p>
    <button type="button" className="secondary" disabled={locked||busy} onClick={inspect}><Play size={14}/>{busy?'正在试跑…':'试跑候选速度'}</button>
    {error && <p role="alert">{error}</p>}
    {currentStudy && <div aria-live="polite" className="pace-results">
      <h4>{currentStudy.bestSpeed===null?'本组没有通过全部建模约束的速度':currentStudy.fastestSpeeds.length>1 ? '并列最短用时：'+currentStudy.fastestSpeeds.map(s=>s+'×').join('、') : '本组通过约束且用时最短：'+currentStudy.bestSpeed+'×'}</h4>
      {savedSeconds>1e-6 && <p>与试跑时的 {base!.speed}× 工单相比，仿真用时减少 {number(savedSeconds,2)} s。</p>}
      <ul>{currentStudy.rows.map(row => <li key={row.speed}>
        <div><strong>{row.speed}×</strong><span>{row.label}</span></div>
        <p>{number(row.facts.simTime_s,2)} s · {number(row.facts.distance_m,2)} m · 最低净距 {number(row.facts.minClearance_m,3)} m</p>
        <small>完成 {row.facts.completed.length} 站 · 等待 {number(row.facts.wait_s,2)} s · 包络重叠 {row.facts.overlaps ?? '未计量'} 次</small>
        {!row.eligible && <p>{row.reasons[0]}</p>}
        {row.eligible && (row.speed===config.speed ? <small>当前工单速度</small> : <button type="button" className="table-link" disabled={locked} onClick={()=>onApply(row.speed)}>采用 {row.speed}×</button>)}
      </li>)}</ul>
      <button type="button" className="secondary" onClick={()=>downloadJSON(currentStudy,'RelVerify3D-速度试跑单.json')}><Download size={14}/>下载试跑单</button>
      <p>提交服务端实验后，可在实验详情导入此单，核对同一速度下的实际仿真记录。用时为仿真秒数。</p>
    </div>}
  </section>;
}

const outcomes: Record<string,string> = {invalid:'文件缺少有效的速度试跑数据',unavailable:'这条实验缺少可核对的执行记录',
  legacyReplay:'指标已核对，历史试跑单或实验未记录采样轨迹指纹', conditions:'执行条件有变化',drift:'相同条件下的执行记录有差异',matched:'试跑与本次执行记录一致'};
export function PaceComparison({run}:{run:any}) {
  const [notice,setNotice] = useState(''), attempt = useRef(0);
  if (!run.result || run.config?.device==='arm') return null;
  async function read(file?:File) {
    if (!file) return;
    const n=++attempt.current;
    if (file.size>256*1024) {setNotice('试跑文件过大，请选择平台导出的 JSON 试跑单。');return;}
    try {
      const check=await verifyPaceReplay(JSON.parse(await file.text()),run);
      if (n===attempt.current) setNotice(outcomes[check.status]+(check.differences.length?' · '+check.differences.join('、'):''));
    } catch {if(n===attempt.current)setNotice('无法解析试跑单，请选择有效的 JSON 文件。');}
  }
  return <details className="pace-compare"><summary>核对开工前速度试跑</summary>
    <p>选择工况校核中导出的试跑单。核对引擎、工单、逐站交接与运行指标，并从已保存的轨迹帧重新计算 SHA-256，逐帧复核位置、姿态和执行状态。轨迹证据覆盖保存的采样时刻。</p>
    <label>选择试跑单<input type="file" accept=".json,application/json" onChange={e=>{const file=e.target.files?.[0];e.target.value='';void read(file);}}/></label>
    {notice && <p role="status">{notice}</p>}
  </details>;
}
