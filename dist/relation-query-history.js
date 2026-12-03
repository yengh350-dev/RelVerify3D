import {CATEGORY, RELATIONS, parseQuery} from './engine.js';

// Read only the recorded predicate. Display prose and the parser used today
// cannot establish what an older engine actually executed.
function recordedCondition(q) {
  if (!q || q.frame!=='world-XZ' || !Object.hasOwn(CATEGORY,q.target) || !Array.isArray(q.anchors) ||
      !q.anchors.every(a=>Object.hasOwn(CATEGORY,a)) || !Object.keys(q).every(k=>['text','target','relation','anchors','frame','description','threshold','clauses'].includes(k)))return null;
  const anchors=[...q.anchors].sort();
  if (q.relation==='and') {
    if (!Array.isArray(q.clauses) || q.clauses.length!==2 || q.threshold!==undefined ||
        q.clauses.some(c=>!c || c.target!==q.target || c.relation==='and'))return null;
    const clauses=q.clauses.map(recordedCondition);
    if (clauses.some(c=>!c))return null;
    const references=[...new Set(q.clauses.flatMap(c=>c.anchors))].sort();
    if (JSON.stringify(references)!==JSON.stringify(anchors))return null;
    return {key:JSON.stringify(clauses.map(c=>c.key).sort()),label:clauses.map(c=>c.label).join(' 且 ')};
  }
  if(q.clauses!==undefined || q.relation!=='any' && !Object.hasOwn(RELATIONS,q.relation))return null;
  const arity=q.relation==='any'?0:q.relation==='between'?2:1;
  if(anchors.length!==arity)return null;
  const metric=['gapBelow','gapAtLeast'].includes(q.relation);
  if(metric?!(Number.isFinite(q.threshold)&&q.threshold>0):q.threshold!==undefined)return null;
  const predicate=metric?`外廓净距 ${q.relation==='gapBelow'?'<':'≥'} ${q.threshold} m`:RELATIONS[q.relation]||'任意位置';
  return {key:JSON.stringify([q.frame,q.target,q.relation,anchors,q.threshold??null]),
    label:[CATEGORY[q.target],predicate,...anchors.map(a=>CATEGORY[a])].join(' · ')};
}
export function queryMeaningChange(recorded, text) {
  if(typeof text!=='string' || recorded?.text!==text)return null;
  const before=recordedCondition(recorded);
  if(!before)return null;
  const parsed=parseQuery(text);
  if(parsed.error)return {kind:'unsupported',previous:before.label,current:parsed.error};
  const after=recordedCondition(parsed);
  if(!after || before.key===after.key)return null;
  return {kind:'changed',previous:before.label,current:after.label};
}
