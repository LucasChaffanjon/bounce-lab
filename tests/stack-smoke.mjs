import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {setTimeout as wait} from "node:timers/promises";
import {launch,serve,stop} from "../scripts/stack-cli.mjs";
import {inspect} from "../scripts/stack.mjs";
import {createStore} from "../scripts/creative/store.mjs";

const p={studio:15574,factory:15878,n8n:5678};
const pipe="\\\\.\\pipe\\bounce-lab-smoke-"+process.env.USERNAME;
if(process.argv[2]==="serve"){
  const token=await new Promise(resolve=>process.once("message",resolve));
  await serve(token,{p,store:createStore(":memory:"),reuseOnly:true,log:()=>{},
    worker:async()=>{await wait(4000);throw Error("test");}},pipe);
}else{
  const token=randomUUID();
  const status=()=>inspect(token,undefined,p);
  const before=await status();
  assert.ok(before.container.running);
  assert.equal(before.factory,"arrêté");
  assert.equal(before.studio,"arrêté");
  const start=()=>launch(token,new URL(import.meta.url));
  await start();
  try{
    await start();
    const active=await status();
    assert.equal(active.factory.provider,"mock");
    assert.equal(active.studio,"ok");
    const res=await fetch("http://127.0.0.1:"+p.factory+"/jobs",{method:"POST",
      headers:{authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:await readFile("examples/plinko-fullhd30.json")});
    assert.equal(res.status,202);
    assert.equal(await stop(pipe),"refus");
    console.log("Double démarrage et refus pendant un travail vérifiés.");
  }finally{
    await wait(4500);
    assert.equal(await stop(pipe),"arrêté");
  }
  const after=await status();
  assert.equal(after.factory,"arrêté");
  assert.equal(after.studio,"arrêté");
  assert.deepEqual(after.container,before.container);
  console.log("Arrêt vérifié. Conteneur initial toujours actif.");
}
