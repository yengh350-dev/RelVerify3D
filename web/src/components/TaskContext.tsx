import { Link } from "react-router-dom";
import { ArrowLeft, ListTree, RotateCcw } from "lucide-react";
import "../workspace-tasks.css";

export function TaskContext({ task, kind, onReset }: any) {
  const library = "/tasks?kind=" + kind + (task ? "&item=" + encodeURIComponent(task.id) : "");
  if (!task) return <Link className="task-switch" to={library}><ListTree size={16}/>从任务库选择</Link>;
  return <div className="task-context">
    <details>
      <summary><ListTree aria-hidden size={17}/><span>任务简报</span><strong>{task.title}</strong></summary>
      <p>{task.brief}</p><ol>{task.steps.map((step: string) => <li key={step}>{step}</li>)}</ol>
      {task.criteria && <p><b>验收重点</b>　{task.criteria}</p>}
      {onReset && <small className="task-origin-note">简报保留原始工单，实验按当前参数执行。</small>}
      {onReset && <button type="button" className="quiet" onClick={onReset}><RotateCcw size={14}/>恢复此任务的预设参数</button>}
    </details>
    <Link className="task-switch" to={library}><ArrowLeft size={15}/>任务库</Link>
  </div>;
}

export function GoalDependencies({goal, goals, editable, change}: any) {
  const required: string[] = goal.after || [];
  const byId = new Map<string, any>(goals.map((g: any) => [g.id, g]));
  function dependsOnCurrent(id: string, seen = new Set<string>()): boolean {
    if (id === goal.id) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return (byId.get(id)?.after || []).some((prior: string) => dependsOnCurrent(prior, seen));
  }
  return <details className="goal-dependencies">
    <summary>前置任务 <strong>{required.join("、") || "无"}</strong></summary>
    {editable ? <fieldset><legend className="sr-only">{goal.id} 的前置任务</legend>
      {goals.filter((g: any) => g.id !== goal.id).map((g: any) => {
        const checked = required.includes(g.id), cycle = !checked && dependsOnCurrent(g.id);
        return <label key={g.id}><input type="checkbox" checked={checked} disabled={cycle}
          onChange={() => change(goals.map((item: any) => item.id === goal.id
            ? {...item, after: checked ? required.filter(v => v !== g.id) : [...required, g.id]} : item))}/>
          {g.id} · {g.name}{cycle && <small>会形成循环</small>}</label>;
      })}
      {goals.length === 1 && <span>当前只有一个任务点。</span>}
    </fieldset> : <p>{required.map(id => byId.get(id)?.name || id).join("、") || "此任务可直接执行。"}</p>}
  </details>;
}
