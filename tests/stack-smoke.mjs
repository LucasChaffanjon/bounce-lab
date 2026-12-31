import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {appendFileSync} from "node:fs";
import {mkdtemp,readFile,rmdir,unlink} from "node:fs/promises";
import {createServer} from "node:http";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as wait} from "node:timers/promises";
import {launch,serve,stop} from "../scripts/stack-cli.mjs";
import {inspect} from "../scripts/stack.mjs";
import {launchService,serveService} from "../scripts/stack-service.mjs";
import {createStore} from "../scripts/creative/store.mjs";

const action=process.argv[2];
const simulated=action==="--simulated" || process.env.BOUNCE_STACK_TEST_N8N;
const p={studio:15574,factory:15878,n8n:Number(process.env.BOUNCE_STACK_TEST_N8N)||5678};
const run=simulated?async op=>{
  assert.ok(["info","inspect","port"].includes(op));
  return {info:"test",inspect:"test true now",port:"127.0.0.1:5678"}[op];
}:undefined;
const entry=new URL(import.meta.url);
const log=(name,event)=>appendFileSync(process.env.BOUNCE_STACK_TEST_LOG,name+" "+event+"\n");
const pipe="\\\\.\\pipe\\bounce-lab-smoke-"+process.env.BOUNCE_STACK_TEST_ID;
if(action==="studio" || action==="factory"){
  let jobs=0;
  await serveService(action,{log,factoryOptions:action==="factory"?{
    store:createStore(":memory:"),
    worker:async()=>{
      if(++jobs===2){
        setImmediate(()=>{throw Object.assign(Error(process.env.BOUNCE_STACK_TEST_ID),{code:process.env.BOUNCE_STACK_TEST_ID});});
      }
      await wait(4000);
      throw Error("test");
    },
  }:undefined});
}else if(action==="serve"){
  const token=await new Promise(resolve=>process.once("message",resolve));
  await serve(token,{p,run,reuseOnly:true,log,providerMode:"mock",
    startService:(name,settings)=>launchService(name,settings,log,entry)},pipe);
}else{
  const dir=await mkdtemp(join(tmpdir(),"bounce-stack-"));
  process.env.BOUNCE_STACK_TEST_LOG=join(dir,"stack.log");
  process.env.BOUNCE_STACK_TEST_ID=randomUUID();
  const endpoint="\\\\.\\pipe\\bounce-lab-smoke-"+process.env.BOUNCE_STACK_TEST_ID;
  const n8n=simulated?createServer((req,res)=>res.end('{"status":"ok"}')):null;
  if(n8n){
    await new Promise(resolve=>n8n.listen(0,"127.0.0.1",resolve));
    p.n8n=n8n.address().port;
    process.env.BOUNCE_STACK_TEST_N8N=String(p.n8n);
  }
  const token=randomUUID();
  const status=()=>inspect(token,run,p);
  const start=()=>launch(token,entry,log);
  const submit=async()=>fetch("http://127.0.0.1:"+p.factory+"/jobs",{method:"POST",
    headers:{authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:await readFile("examples/plinko-fullhd30.json"),signal:AbortSignal.timeout(5000)});
  try{
    const before=await status();
    assert.ok(before.container.running);
    assert.equal(before.factory,"arrêté");
    assert.equal(before.studio,"arrêté");
    await start();
    await start();
    const active=await status();
    assert.equal(active.factory.provider,"mock");
    assert.equal(active.studio,"ok");
    assert.equal((await submit()).status,202);
    assert.equal(await stop(endpoint),"refus");
    await wait(4500);
    assert.equal(await stop(endpoint),"arrêté");
    assert.equal((await status()).studio,"arrêté");
    assert.equal((await status()).factory,"arrêté");
    await start();
    assert.equal((await submit()).status,202);
    await wait(4500);
    await submit().catch(()=>{});
    let logs;
    for(let i=0;i<50;i++){
      logs=await readFile(process.env.BOUNCE_STACK_TEST_LOG,"utf8");
      if(/factory sortie observée pid=\d+ code=1 signal=absent/.test(logs))break;
      await wait(100);
    }
    assert.match(logs,/factory sortie observée pid=\d+ code=1 signal=absent/);
    assert.match(logs,/factory erreur fatale uncaughtException code=inconnu/);
    assert.match(logs,/studio arrêt normal/);
    assert.ok(!logs.includes(token) && !logs.includes(process.env.BOUNCE_STACK_TEST_ID));
    const isolated=await status();
    assert.equal(isolated.factory,"arrêté");
    assert.equal(isolated.studio,"ok");
    assert.equal(await stop(endpoint),"arrêté");
    const after=await status();
    assert.equal(after.factory,"arrêté");
    assert.equal(after.studio,"arrêté");
    assert.deepEqual(after.container,before.container);
    console.log("Double démarrage, refus pendant un travail, isolation après un crash et arrêt sélectif vérifiés.");
  }finally{
    try{
      if(await stop(endpoint)==="refus"){await wait(4500);await stop(endpoint);}
    }finally{
      n8n?.close();
      await unlink(process.env.BOUNCE_STACK_TEST_LOG).catch(error=>{if(error.code!=="ENOENT")throw error;});
      await rmdir(dir);
    }
  }
}
