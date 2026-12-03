// Advice uses the current belief map only. Simulated observations are acquired
// by advanceSession after the operator selects a viewpoint.
import { VIEWS, currentViewIds } from './engine.js';
import {viewSensor,MIN_VISIBLE_FRACTION} from './relation-sensor.js';

export function suggestEvidenceViews(session, verdict) {
  const unseen = new Set(verdict.unseen);
  const dependencies = session.beliefs.filter(o => unseen.has(o.id));
  if (!dependencies.length) return [];
  const origin = VIEWS.find(v => v.id === session.used.at(-1))?.pos || [0,3.5];
  const used=currentViewIds(session);
  return VIEWS.filter(view => !used.includes(view.id)).map(view => {
    const measure = viewSensor(session.beliefs,view);
    const visible = dependencies.map(object => ({object, fraction:measure(object)}))
      .filter(item => item.fraction >= MIN_VISIBLE_FRACTION);
    return { view, expected:visible.map(item=>({id:item.object.id,label:item.object.label})),
      confidenceSum:visible.reduce((n,item)=>n+item.fraction,0),
      distance:Math.hypot(view.pos[0]-origin[0],view.pos[1]-origin[1]) };
  }).sort((a,b) => b.expected.length-a.expected.length || b.confidenceSum-a.confidenceSum || a.distance-b.distance);
}
