// Only exceptions occupy these indexes. The tie breakers match the review page and CSV order.
export function installShiftReviewIndexes(db) {
  db.exec(`CREATE INDEX IF NOT EXISTS shift_review_deadline ON shift_trials(
    projectId, json_extract(record,'$.plannedEnd'), createdAt DESC, id DESC
  ) WHERE status='frozen'`);
  const target="json_extract(record,'$.targetUnits')", actual="json_extract(record,'$.actual.actualUnits')";
  for (const [method,field] of [['model','predictedUnits'],['baseline','baselineUnits']]) {
    db.exec(`CREATE INDEX IF NOT EXISTS shift_review_${method}_miss ON shift_trials(
      projectId, ${target}-${actual} DESC, createdAt DESC, id DESC
    ) WHERE status='closed' AND json_extract(record,'$.${field}')>=${target} AND ${actual}<${target}`);
  }
}
