import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile,readdir,mkdtemp,rmdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {produce} from "../../scripts/production.mjs";
import {createStore} from "../../scripts/creative/store.mjs";
import {compare} from "../../scripts/preflight.mjs";
import {catalog} from "../../scripts/factory-api.mjs";
import {withStudio} from "../../scripts/browser.mjs";
import {credentials} from "../../scripts/credentials.mjs";
import {startStack,inspect,display} from "../../scripts/stack.mjs";
import {createServer} from "node:http";
import {DatabaseSync} from "node:sqlite";

test("réservations 009C conservées, aucune seconde soumission après crash",async()=>{
  const file=join(await mkdtemp(join(tmpdir(),"vault-")),"test.sqlite");
  const db=createStore(file);
  const config=JSON.parse(text);
  try{
    db.save({conceptId:"reserved",mode:"production",game:config.game,config,selection:{}},"mock","2.3.0");
    const raw=new DatabaseSync(file);
    raw.prepare("INSERT INTO vault(id,conceptId,game,seed,merit,candidate) VALUES('v','reserved',?,?,1,?)")
      .run(config.game,config.seed,JSON.stringify({config}));
    raw.close();
    db.recover();
    assert.equal(db.vault.candidate("v").status,"interrupted");
    assert.equal(db.vault.available(),0);
    db.attach("reserved",config,"one");
    db.recover();
    assert.equal(db.job("one").status,"interrupted");
    assert.throws(()=>db.attach("reserved",config,"two"),{status:409});
  }finally{db.close();}
});

test("n8n simulé — seul le conteneur lancé par la session est arrêté",async t=>{
  const db=createStore(":memory:");
  const p={studio:15575,factory:15879,n8n:15679};
  const server=createServer((req,res)=>res.end('{"status":"ok"}'));
  t.after(()=>{server.close();db.close();});
  const actions=[];
  const run=async(op,...args)=>{
    if(op==="info")return "29";
    if(op==="inspect" && args.includes("--type"))return "id "+server.listening+" now";
    if(op==="inspect")return JSON.stringify({"5678/tcp":[{HostIp:"127.0.0.1",HostPort:"5678"}]});
    if(op==="port")return "127.0.0.1:5678";
    actions.push([op,...args]);
    if(op==="start")await new Promise(resolve=>server.listen(p.n8n,"127.0.0.1",resolve));
    if(op==="stop")await new Promise(resolve=>server.close(resolve));
  };
  const stack=await startStack(randomUUID(),{run,p,store:db,log:()=>{}});
  await stack.close();
  assert.deepEqual(actions,[["start","id"],["stop","id"]]);
});

test("DPAPI Windows — rotation, refus, suppression", {skip:process.platform!=="win32"},async()=>{
  const dir=await mkdtemp(join(tmpdir(),"dpapi-"));
  for (const name of ["factory", "openai"]) {
    const store=credentials(dir,name);
    assert.throws(()=>store.save("invalid"));
    for(let i=0;i<2;i++){
      const token=(name==="openai"?"sk-test-":"")+randomUUID();
      store.save(token);
      assert.ok(store.read()===token);
      assert.ok(!(await readFile(join(dir,name+".dpapi"),"utf8")).includes(token));
    }
    store.remove();
    assert.equal(store.read(),undefined);
  }
  await rmdir(dir);
});

test("double lancement, conflit, arrêt sélectif, statut sans fuite",async t=>{
  const token=randomUUID();
  const db=createStore(":memory:");
  const logs=[];
  const n8n=createServer((req,res)=>res.end('{"status":"ok"}'));
  await new Promise(resolve=>n8n.listen(0,"127.0.0.1",resolve));
  t.after(()=>{n8n.close();db.close();});
  const p={studio:15573,factory:15877,n8n:n8n.address().port};
  const calls=[];
  const run=async op=>{
    calls.push(op);
    return {info:"29",inspect:"id true now",port:"127.0.0.1:5678"}[op];
  };
  const options={p,run,store:db,log:(...args)=>logs.push(args)};
  await assert.rejects(startStack(token,{...options,p:{...p,studio:p.n8n}}),/port/);
  const stack=await startStack(token,options);
  try{
    const reused=await startStack(token,options);
    await reused.close();
    const state=await inspect(token,run,p);
    assert.equal(state.studio,"ok");
    assert.deepEqual(state.factory,{jobs:0,plans:0,searches:0,critiques:0,available:0,provider:"mock",providerMode:"mock"});
    await assert.rejects(startStack(token,{...options,providerMode:"openai",startService:assert.fail}),
      /Fournisseur Factory différent/);
    assert.ok(!JSON.stringify([display(state,token),logs]).includes(token));
    await assert.rejects(startStack(randomUUID(),options),/token incompatible/);
    const url="http://127.0.0.1:"+p.factory;
    assert.equal((await fetch(url+"/status")).status,401);
  }finally{await stack.close();}
  const after=await inspect(token,run,p);
  assert.equal(after.factory,"arrêté");
  assert.equal(after.studio,"arrêté");
  assert.equal(after.n8n,"ok");
  assert.ok(calls.every(op=>["info","inspect","port"].includes(op)));
});

const text=await readFile("tests/fixtures/divergence.json","utf8");
test("009C — même configuration, rejet avant encodage",async()=>{
  const base="renders/mission-010a/"+randomUUID();
  let dir;
  await assert.rejects(produce({text,output:base+"/test.mp4",cpu:true,
    signal:AbortSignal.timeout(60000),log:s=>{if(s.startsWith("Diagnostic")) dir=s.split(" — ")[1];}
  }),error=>error.message==="PREFLIGHT_MISMATCH" && !!error.mismatch?.environment && !!error.mismatch.browser);
  assert.deepEqual(await readdir(dir),["failure.json"]);
  const {preflight:p}=JSON.parse(await readFile(join(dir,"failure.json")));
  console.log(p.node.end,p.edge.end,p.ms);
  assert.deepEqual(p.config,JSON.parse(text));
  assert.equal(p.node.end.tick,8664);
  assert.equal(p.edge.end,null);
  assert.equal(JSON.parse(p.environment).node, process.version);
});
test("009C — première différence de position",async()=>{
  const c=JSON.parse(text);
  const e=(await catalog()).simulation(c);
  await withStudio(async(page,version)=>{
    const {createRandom}=await import("../../src/core/random.js");
    const random=createRandom(c.seed);
    const angle=random()*2-1;
    const speed=150+random()*85;
    assert.equal(Math.sin(angle)*speed,e.balls[0].vy);
    const experiment=await page.evaluate(async({c,angle,initial})=>{
      const {games,settingsFrom}=await import("/src/core/config.js");
      const {Engine}=await import("/src/core/engine.js");
      const {simulate}=await import("/src/core/preflight.js");
      const e=new Engine({getContext:()=>null},{...settingsFrom(c),seed:c.seed});
      e.render=()=>{};
      e.setMode(games.find(g=>g.id===c.game));
      const first=e.balls[0].vy;
      initial.forEach((v,i)=>Object.assign(e.balls[i],v));
      return {first,sine:Math.sin(angle),end:simulate(e,c).end};
    },{c,angle,initial:e.balls.map(({vx,vy})=>({vx,vy}))});
    console.log({angle,sine:Math.sin(angle),experiment});
    assert.equal(experiment.sine*speed,experiment.first);
    assert.notEqual(experiment.sine,Math.sin(angle));
    assert.equal(experiment.end.tick,8664);
    const rows=await page.evaluate(async c=>{
      const {games,settingsFrom}=await import("/src/core/config.js");
      const {Engine}=await import("/src/core/engine.js");
      const e=new Engine({getContext:()=>null},{...settingsFrom(c),seed:c.seed});
      e.render=()=>{};
      e.setMode(games.find(g=>g.id===c.game));
      return Array.from({length:255},(_,i)=>{
        if(i)e.update(1/120);
        return e.balls.map(b=>[b.x,b.y,b.vx,b.vy]);
      });
    },c);
    let pos,velocity;
    rows.forEach((row,i)=>{
      if(i)e.update(1/120);
      row.forEach(([x,y,vx,vy],j)=>{
        const b=e.balls[j];
        if(x!==b.x||y!==b.y) pos??=[i,j,x-b.x,y-b.y];
        if(vx!==b.vx||vy!==b.vy) velocity??=[i,j,vx-b.vx,vy-b.vy];
      });
    });
    console.log({version,node:process.version,pos,velocity});
    assert.equal(pos?.[0],254);
  });
});
test("signature, résultat et calendrier obligatoires",()=>{
  const a={signature:5,applied:[{tick:120,speed:0.3}],end:{tick:8000}};
  compare(a,structuredClone(a),a);
  for(const key of Object.keys(a)) assert.throws(()=>compare(a,{...a,[key]:null},a),/MISMATCH/);
  assert.throws(()=>compare(a,a,{...a,applied:[]}),/MISMATCH/);
});
test("reprise SQLite idempotente et conservation des résultats",async()=>{
  const file=join(await mkdtemp(join(tmpdir(),"factory-")),"test.sqlite");
  let db=createStore(file);
  for(const status of ["queued","running","failed","completed"]) db.enqueue({id:status,status,result:42},{});
  db.close();
  db=createStore(file);
  db.recover();
  db.recover();
  for(const id of ["queued","running"]) assert.equal(db.job(id).status,"interrupted");
  for(const id of ["failed","completed"]) assert.deepEqual(db.job(id),{id,status:id,result:42});
  db.close();
});
