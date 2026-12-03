import {createHmac, timingSafeEqual} from 'node:crypto';

// A read of an unchanged scope costs one primary-key lookup regardless of ledger size.
// Install inside the schema transaction. Existing shifts need no rewrite.
export function installReviewVersions(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS shift_review_versions(
    projectId TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    pilotId TEXT NOT NULL, stamp TEXT NOT NULL, PRIMARY KEY(projectId,pilotId)
  ) WITHOUT ROWID`);
  for (const [event,images] of [['INSERT',['NEW']],['DELETE',['OLD']],['UPDATE',['OLD','NEW']]]) {
    const scopes=images.flatMap(image=>[
      `SELECT ${image}.projectId AS projectId, '' AS pilotId`,
      `SELECT ${image}.projectId, ${image}.pilotId`,
    ]).join(' UNION ');
    // During project deletion, the cascading child delete must not recreate its parent scope.
    db.exec(`CREATE TRIGGER IF NOT EXISTS shift_review_after_${event} AFTER ${event} ON shift_trials BEGIN
      INSERT INTO shift_review_versions(projectId,pilotId,stamp)
      SELECT scope.projectId,scope.pilotId,hex(randomblob(16)) FROM (${scopes}) AS scope
      WHERE EXISTS(SELECT 1 FROM projects p WHERE p.id=scope.projectId)
      ON CONFLICT(projectId,pilotId) DO UPDATE SET stamp=excluded.stamp;
    END`);
  }
}

// Call in the same SQLite read snapshot as the page or CSV iterator. A pinned clock
// keeps naturally expiring deadlines from shifting the list while a user pages through it.
export function resolveReviewAnchor(db,projectId,pilotId,cohort,nowIso,previousToken,key) {
  const scope=pilotId || '';
  const stamp=db.prepare('SELECT stamp FROM shift_review_versions WHERE projectId=? AND pilotId=?').get(projectId,scope)?.stamp ?? 'initial';
  const asOf=previousToken === undefined ? nowIso : previousToken.slice(0,24);
  const input=JSON.stringify(['shift-review-v1',projectId,scope,cohort,asOf,stamp]);
  const signature=createHmac('sha256',key).update(input).digest('base64url');
  const snapshot=asOf+'.'+signature;
  if (previousToken !== undefined) {
    const a=Buffer.from(previousToken), b=Buffer.from(snapshot);
    if (a.length!==b.length || !timingSafeEqual(a,b))
      throw Object.assign(new Error('这份复核清单已变化，请刷新清单并重新核对。'),{status:409,code:'REVIEW_SNAPSHOT_STALE'});
  }
  return {asOf,snapshot};
}
