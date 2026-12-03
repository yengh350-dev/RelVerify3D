import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {shiftPage,projectOverview} from "../server/project-brief.mjs";
const fixed = new Date("2026-10-31T14:00:00.000Z"), p = {id:"p",name:"交班"};
test("handoff pages share a fixed creation window and preserve ties across record kinds",()=>{
 const db=new DatabaseSync(":memory:");
 try {
  db.exec(`CREATE TABLE runs(id TEXT,projectId TEXT,sourceRunId TEXT,name TEXT,status TEXT,config TEXT,result TEXT,error TEXT,progress REAL,createdAt TEXT,finishedAt TEXT);
    CREATE TABLE scenarios(id TEXT,projectId TEXT,name TEXT,config TEXT,updatedAt TEXT);
    CREATE TABLE relation_checks(id TEXT,projectId TEXT,name TEXT,config TEXT,result TEXT,createdAt TEXT)`);
  const mission=db.prepare("INSERT INTO runs(id,projectId,status,name,config,createdAt) VALUES(?,?,?,?,?,?)"),
    check=db.prepare("INSERT INTO relation_checks VALUES(?,?,?,?,?,?)");
  for(let i=0;i<25;i++){
    const id=String(i).padStart(3,"0"),date="2026-10-31T13:00:00.000Z";
    mission.run(id,"p","cancelled","中断","{}",date);
    check.run(id,"p","净距","{\"budget\":3}",JSON.stringify({outcome:i%2?"no-match":"ambiguous",steps:1}),date);
  }
  mission.run("active","p","running","上班次未完工","{}","2026-10-30T05:00:00.000Z");
  mission.run("foreign","other","failed","别的项目","{}",fixed.toISOString());
  const first=shiftPage(db,p,8,null,fixed);
  assert.equal(first.total,50);assert.equal(first.rows.length,25);assert.ok(first.nextCursor);
  const second=shiftPage(db,p,8,first.nextCursor,new Date(+fixed+5000));
  assert.equal(first.end,second.end);assert.equal(second.nextCursor,null);
  const rows=[...first.rows,...second.rows];
  assert.equal(new Set(rows.map(r=>r.kind+r.id)).size,50);
  assert.ok(rows.every(r=>r.attention===(r.status!=="no-match")));
  assert.throws(()=>shiftPage(db,{id:"other"},8,first.nextCursor,fixed),{code:"INVALID_HANDOFF_CURSOR"});
  assert.throws(()=>shiftPage(db,p,24,first.nextCursor,fixed),{code:"INVALID_HANDOFF_CURSOR"});
  assert.throws(()=>shiftPage(db,p,8,"bad",fixed),{code:"INVALID_HANDOFF_CURSOR"});
  assert.equal(shiftPage(db,p,72,null,fixed).total,51);
  const overview=projectOverview(db,p);
  assert.equal(overview.runs.length,5);assert.equal(overview.counts.runs,26);assert.equal(overview.activeRunId,"active");
 } finally {db.close();}
});

test("a populated pre-lineage database survives startup and repeated migration",async()=>{
 const {mkdtemp,rm}=await import("node:fs/promises"),{tmpdir}=await import("node:os"),{join}=await import("node:path"),{execFileSync}=await import("node:child_process");
 const dir=await mkdtemp(join(tmpdir(),"rv47-upgrade-"));
 try {
  const old=new DatabaseSync(join(dir,"platform.sqlite"));
  old.exec(`CREATE TABLE runs(id TEXT PRIMARY KEY, projectId TEXT NOT NULL, scenarioId TEXT, name TEXT NOT NULL,
   status TEXT NOT NULL,progress REAL NOT NULL DEFAULT 0,config TEXT NOT NULL,result TEXT,error TEXT,createdAt TEXT NOT NULL,finishedAt TEXT);
   INSERT INTO runs(id,projectId,name,status,config,createdAt) VALUES('archive','p','原实验','completed','{}','2026-01-12')`);
  old.close();
  for(let i=0;i<2;i++) execFileSync(process.execPath,["--input-type=module","-e","import {db} from './server/db.mjs'; db.close()"],{env:{...process.env,RV_STORAGE:dir},stdio:"pipe"});
  const db=new DatabaseSync(join(dir,"platform.sqlite"));
  try {
   const archived=db.prepare("SELECT * FROM runs WHERE id='archive'").get();
   assert.equal(archived.name,"原实验");assert.equal(archived.config,"{}");assert.equal(archived.sourceRunId,null);
   assert.equal(db.prepare("PRAGMA table_info(runs)").all().filter(c=>c.name==="sourceRunId").length,1);
  } finally {db.close();}
 } finally {await rm(dir,{recursive:true,force:true});}
});
