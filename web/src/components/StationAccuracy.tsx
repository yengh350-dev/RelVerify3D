import {useId,useMemo,useState} from "react";
import {Link} from "react-router-dom";
import {Download} from "lucide-react";
import {precedingReplayFrame,recordedFrameTimes} from "../../../dist/run-diagnostics.js";
import {assessStations} from "../../../dist/station-accuracy.js";
import {downloadJSON} from "../api";
import "./station-accuracy.css";

const labels = {
  within:"全部站点在半径内", outside:"存在超差站点", partial:"站点测量未齐",
  indeterminate:"存在临界站点，需复测", unavailable:"缺少到站测量", inconsistent:"站点编号不一致",
};
const rowLabels = {within:"半径内", outside:"超差", indeterminate:"临界待复测", missing:"缺测"};
const mm = (n:number|null) => n === null ? "—" : n > 0 && n < .001 ? "<0.001" : n.toLocaleString("zh-CN",{maximumFractionDigits:3});

export default function StationAccuracy({run}:{run:any}) {
  const commanded = run.config.arrivalTolerance_m;
  const [threshold,setThreshold] = useState(String(commanded === undefined ? 50 : commanded*1000));
  const [uncertainty,setUncertainty] = useState("0");
  const description = useId();
  const value = Number(threshold), bound = Number(uncertainty);
  const validRadius = threshold.trim() !== "" && Number.isFinite(value) && value > 0;
  const validBound = uncertainty.trim() !== "" && Number.isFinite(bound) && bound >= 0;
  const frames = useMemo(()=>recordedFrameTimes(run.result.trajectory),[run.result.trajectory]);
  const audit = validRadius && validBound ? assessStations(run.result,value,bound) : null;

  return <details className="station-accuracy"><summary>到站位置精度验收</summary>
    <p>{run.config.device==="arm" ? "测量夹爪执行工序时的运动学末端位置。" : "测量到站时的模型设备参考点。"}误差取实到位置与目标位置的三维直线距离。</p>
    {run.result.stationObservations==null ? <p>这条历史记录未保存到站瞬间的位置。可从原配置复跑以获得测量。</p> : <>
      <div className="station-controls">
        <label>验收半径（mm）<input type="number" step="any" min="0" value={threshold}
          onChange={e=>setThreshold(e.target.value)} aria-invalid={!validRadius}/></label>
        <label>位置误差上界（mm）<input type="number" step="any" min="0" value={uncertainty}
          onChange={e=>setUncertainty(e.target.value)} aria-invalid={!validBound} aria-describedby={description}/></label>
        <button disabled={!audit} className="secondary" onClick={()=>downloadJSON({
          runId:run.id,projectId:run.projectId,engineVersion:run.result.engineVersion,geometryHash:run.result.world?.geometryHash,...audit,
        },"到站位置验收-"+run.id+".json")}><Download size={15}/> 导出位置验收</button>
      </div>
      <p className="muted">{commanded===undefined ? "初始 50 mm 为验收演示值。" : "本实验配置的到站判定半径为 "+commanded*1000+" mm。"}
        <span id={description}> 位置误差上界由你指定，指实到点相对目标的三维位置测量最多偏离多少。填 0 仅按仿真记录判读。</span></p>
      {!validRadius && <p role="alert">请输入大于零的验收半径。</p>}
      {!validBound && <p role="alert">请输入大于或等于零的位置误差上界。</p>}
      {audit && <>
        <p className="station-verdict" role="status"><b>{labels[audit.status as keyof typeof labels]}</b>
          {" · 已测 "+audit.measuredCount+" / "+audit.totalCount+" · 最大偏差 "+mm(audit.max_mm)+" mm · 均方根偏差 "+mm(audit.rms_mm)+" mm"}</p>
        {bound > 0 && <p className="station-interval-note">
          按所填上界：半径内 {audit.withinCount}，超差 {audit.outsideCount}，临界 {audit.indeterminateCount}，缺测 {audit.missingCount}。
          {audit.indeterminateCount > 0 && "临界站点的距离区间同时包含合格和超差位置，需用更小误差上界的测量复核。"}
        </p>}
        <div className="station-table" tabIndex={0} role="region" aria-label="各站位置验收明细"><table>
          <thead><tr><th>站点</th><th>结果</th>{bound>0 && <th>可能距离 / mm</th>}<th>距离 / mm</th>
            <th>时刻 / s</th><th>偏差 X / Y / Z（mm）</th><th>依据</th></tr></thead>
          <tbody>{audit.rows.map((r:any,i:number)=>{
            const frame=r.time_s===null ? null : precedingReplayFrame(frames,r.time_s);
            return <tr key={i}><td>{r.id} · {r.name}</td>
              <td className={"station-result-"+r.status}>{rowLabels[r.status as keyof typeof rowLabels]}</td>
              {bound>0 && <td>{r.lower_mm===null ? "—" : mm(r.lower_mm)+" – "+mm(r.upper_mm)}</td>}
              <td>{mm(r.error_mm)}</td><td>{r.time_s?.toFixed(2)??"—"}</td>
              <td>{r.offset_mm?.map((v:number)=>Number(v.toFixed(3))).join(" / ")??"—"}</td>
              <td>{r.position_m && <details><summary>查看坐标</summary>
                <div>目标 X/Y/Z（m）{r.target_m.join(" / ")}</div>
                <div>实到 X/Y/Z（m）{r.position_m.map((v:number)=>Number(v.toFixed(6))).join(" / ")}</div>
                {bound>0 && <div>判读区间（mm）[{r.lower_mm}, {r.upper_mm}]</div>}
                {frame!==null && <Link to={"/simulate?replay="+encodeURIComponent(run.id)+"&time="+frame}>回放 {frame.toFixed(2)} s 轨迹帧</Link>}
              </details>}</td></tr>;
          })}</tbody>
        </table></div>
      </>}
    </>}
  </details>;
}
