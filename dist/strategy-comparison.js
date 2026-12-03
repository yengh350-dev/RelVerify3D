export const comparisonLimit = 5;

const names = {
  listed: '按工单顺序', euclidean: '直线距离排序', exact: '逐点规划成本',
  optimal: '整体任务顺序', learned: 'BARN 学习成本',
};
export function orderingLabel(ordering, device) {
  if (device === 'car' && (ordering === 'exact' || ordering === 'euclidean'))
    return '直线排序与转向规划';
  return names[ordering] ?? ordering;
}

// Called with the edited goals, or the visible world's defaults when no goals were supplied.
export function comparisonOrderings(config, goals) {
  if (config.device === 'arm') return [];
  const completed = new Set();
  const listedFeasible = Array.isArray(goals) && goals.length > 0 && goals.every(goal => {
    if ((goal.after ?? []).some(id => !completed.has(id))) return false;
    completed.add(goal.id);
    return true;
  });
  if (config.ordering === 'listed' && !listedFeasible) return [];
  if (config.device === 'car') {
    if (!listedFeasible) return [];
    // exact and euclidean run the same heading-aware planner after straight-line sorting.
    return config.ordering === 'listed' ? ['listed', 'euclidean'] : [config.ordering, 'listed'];
  }
  const strategies = ['euclidean', 'exact', 'optimal'];
  if (config.domain === 'barn') strategies.push('learned');
  if (config.ordering === 'listed') strategies.unshift('listed');
  return strategies;
}
