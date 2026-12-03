import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {installReviewVersions,resolveReviewAnchor} from '../server/shift-review-anchor.mjs';

test('review clock survives page changes, scoped writes invalidate the right anchors, rolled-back writes do not',()=>{
  const dir=mkdtempSync(join(tmpdir(),'rv415-read-snapshot-'));
  const file=join(dir,'test.sqlite'), writer=new DatabaseSync(file), reader=new DatabaseSync(file);
  const time='2026-12-01T03:00:00.000Z', later='2026-12-01T09:00:00.000Z', key='fixture-key';
  const take=(db,pilot,old,group='overdue',project='A')=>resolveReviewAnchor(db,project,pilot,group,old?later:time,old,key);
  const stale=e=>e.code==='REVIEW_SNAPSHOT_STALE' && e.status===409;
  try {
    writer.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE projects(id TEXT PRIMARY KEY);
      CREATE TABLE shift_trials(id TEXT PRIMARY KEY,projectId TEXT REFERENCES projects(id) ON DELETE CASCADE,pilotId TEXT);
      INSERT INTO projects VALUES('A'),('B');
      INSERT INTO shift_trials VALUES('legacy','A','L1')`);
    installReviewVersions(writer);
    const one=take(reader,'L1'), all=take(reader,null);
    assert.deepEqual(take(reader,'L1',one.snapshot),one);
    assert.throws(()=>take(reader,'L1',one.snapshot,'changed'),stale);
    assert.throws(()=>take(reader,'L1',one.snapshot,'overdue','B'),stale);
    assert.throws(()=>take(reader,'L1',one.snapshot.replace('03:','04:')),stale);
    writer.exec("INSERT INTO shift_trials VALUES('other','A','L2')");
    assert.throws(()=>take(reader,null,all.snapshot),stale);
    assert.deepEqual(take(reader,'L1',one.snapshot),one);
    writer.exec("BEGIN; DELETE FROM shift_trials WHERE id='legacy'; ROLLBACK");
    assert.deepEqual(take(reader,'L1',one.snapshot),one);
    reader.exec('BEGIN');
    assert.deepEqual(take(reader,'L1',one.snapshot),one);
    writer.exec("UPDATE shift_trials SET pilotId='L2' WHERE id='legacy'");
    assert.deepEqual(take(reader,'L1',one.snapshot),one);
    reader.exec('COMMIT');
    assert.throws(()=>take(reader,'L1',one.snapshot),stale);
    writer.exec("DELETE FROM projects WHERE id='A'");
    assert.equal(writer.prepare('SELECT count(*) AS n FROM shift_review_versions').get().n,0);
  } finally {reader.close();writer.close();rmSync(dir,{recursive:true,force:true});}
});
