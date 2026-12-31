import {createServer,connect} from "node:net";
import {createHash} from "node:crypto";
import {emitKeypressEvents} from "node:readline";
import {createInterface} from "node:readline/promises";
import {credentials,home} from "./credentials.mjs";
import {startStack,inspect,display,factoryStatus,LocalError,record} from "./stack.mjs";
import {checkToken} from "./factory-api.mjs";
import {forkDetached,journal,launchService,observeChild,watchLifecycle} from "./stack-service.mjs";

const action=process.argv[2];
const envToken=process.env.BOUNCE_LAB_API_TOKEN;
delete process.env.BOUNCE_LAB_API_TOKEN;
delete process.env.OPENAI_API_KEY;
const pipe="\\\\.\\pipe\\bounce-lab-"+createHash("sha256").update(home+process.cwd()).digest("hex");
const message=e=>e instanceof LocalError?e.message:"Vérifiez Docker Desktop, les ports, SQLite et le token Windows.";
async function maskedInput(label) {
  const input = process.stdin;
  if (!input.isTTY) throw new LocalError("Ouvrez un terminal Windows interactif pour saisir le secret.");
  process.stdout.write(label + " (saisie masquée, Entrée pour valider, Échap pour annuler) : ");
  emitKeypressEvents(input);
  const wasRaw = input.isRaw;
  let handler;
  try {
    input.setRawMode(true);
    input.resume();
    return await new Promise(resolve => {
      let value = "";
      handler = (char, key) => {
        if (key.name === "escape" || key.ctrl && key.name === "c") resolve();
        else if (key.name === "return" || key.name === "enter") resolve(value);
        else if (key.name === "backspace") value = value.slice(0, -1);
        else if (char && /^[ -~]$/.test(char)) {
          if (value.length >= 515) resolve();
          else value += char;
        }
      };
      input.on("keypress", handler);
    });
  } finally {
    if (handler) input.off("keypress", handler);
    input.setRawMode(wasRaw);
    input.pause();
    process.stdout.write("\n");
  }
}
export function stop(endpoint=pipe){
  return new Promise((resolve,reject)=>{
    const client=connect(endpoint,()=>client.write("stop\n"));
    client.setTimeout(45000,()=>client.destroy(Error()));
    client.once("error",e=>e.code==="ENOENT"?resolve("Aucune instance gérée."):reject(e));
    client.once("data",data=>{client.destroy();resolve(data.toString());});
  });
}
export async function serve(token,options,endpoint=pipe){
  let stack,closing=false;
  const log=options?.log??record;
  const notify=result=>{
    if(process.connected)process.send(result,error=>{
      if(error)journal(log,"stack","erreur réponse superviseur");
    });
  };
  const server=createServer(socket=>{
    socket.on("error",()=>{});
    socket.setTimeout(5000,()=>socket.destroy());
    socket.once("data",async data=>{
      if(!stack || closing || data.toString()!=="stop\n")return socket.end("occupé");
      socket.setTimeout(0);
      closing=true;
      try{
        await stack.close();
        journal(log,"stack","arrêt normal du superviseur");
        server.close();
        socket.end("arrêté");
      }catch{
        journal(log,"stack","arrêt refusé");
        closing=false;
        socket.end("refus");
      }
    });
  });
  try{
    await new Promise((resolve,reject)=>server.once("error",reject).listen(endpoint,resolve));
  }catch(e){
    if(e.code==="EADDRINUSE")return notify("existing");
    throw e;
  }
  try{
    stack=await startStack(token,{...options,log:(...args)=>journal(log,...args),
      startService:options?.startService??((name,settings)=>launchService(name,settings,log))});
    notify("ok");
  }catch(e){server.close();throw e;}
}
export async function launch(token,entry=new URL(import.meta.url),log=record){
  return new Promise((resolve,reject)=>{
    const child=forkDetached(entry,"serve");
    observeChild(child,"stack",log);
    child.once("error",reject);
    child.once("exit",()=>reject(Error()));
    child.once("message",result=>{
      if(child.connected)child.disconnect();
      child.unref();
      if(result==="ok"||result==="existing")resolve();
      else reject(new LocalError(result));
    });
    child.send(token,error=>{if(error)reject(error);});
  });
}
async function main(){
  if(action==="serve"){
    watchLifecycle("stack");
    const token=await new Promise(resolve=>process.once("message",resolve));
    const providerMode=process.env.BOUNCE_AI_PROVIDER??"mock";
    try{await serve(token,{providerMode});}
    catch(e){
      journal(record,"stack","échec démarrage superviseur");
      process.exitCode=1;
      if(process.connected)process.send(message(e),error=>{
        if(error)journal(record,"stack","erreur réponse superviseur");
      });
    }
    return;
  }
  if(action==="stop"){
    const result=await stop();
    if(result==="arrêté")console.log("Services gérés arrêtés. Docker Desktop reste disponible.");
    else if(result==="Aucune instance gérée.")console.log(result);
    else throw new LocalError("Arrêt refusé. Vérifiez les travaux en cours et Docker avec npm run status:all.");
    return;
  }
  const store=credentials();
  if(action==="save" || action==="save-openai"){
    const openai=action==="save-openai";
    const value=await maskedInput(openai?"Clé OpenAI à enregistrer":"Token Factory à enregistrer");
    if(!value)return;
    try { (openai?credentials(undefined,"openai"):store).save(value); }
    catch { throw new LocalError("Enregistrement refusé. Vérifiez le format du secret et la protection Windows."); }
    console.log(openai?"Clé OpenAI protégée par DPAPI.":"Token Factory protégé par DPAPI.");
    return;
  }
  if(action==="remove"){
    const rl=createInterface({input:process.stdin,output:process.stdout});
    try{
      const answer=await rl.question("Supprimer le token local ? Tapez OUI puis Entrée. ");
      if(answer!=="OUI")return;
      store.remove();console.log("Token local supprimé.");
    }finally{rl.close();}
    return;
  }
  const token=store.read()||envToken;
  if(action==="probe-openai"){
    const state=await factoryStatus(token);
    if(state?.providerMode!=="openai") throw new LocalError("Factory OpenAI inactive ou inaccessible.");
    if(!state.quota?.usage) throw new LocalError("Registre payant indisponible. Consultez npm run status:all.");
    const response=await fetch("http://127.0.0.1:8787/creative/direction",{
      method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:"{}",redirect:"error",signal:AbortSignal.timeout(100000),
    });
    const result=await response.json();
    if(!response.ok) throw new LocalError("Essai refusé ("+response.status+") — "+result.error);
    console.log(JSON.stringify(result,null,2));
    return;
  }
  if(action==="start"){
    if(!token) throw new LocalError("Token absent. Lancez npm run token:save.");
    checkToken(token);
    await launch(token);
  }
  const state=await inspect(token);
  console.log(display(state,token));
  if(action==="start" && (!state.container.running || state.n8n!=="ok" || state.studio!=="ok" ||
    state.factory?.providerMode!==(process.env.BOUNCE_AI_PROVIDER??"mock")))
    throw new LocalError("Démarrage incomplet. Vérifiez les ports ou le token et relancez status:all.");
}
if(import.meta.main)main().catch(e=>{
  console.error(message(e));
  try{record("stack","échec "+(["save","save-openai","probe-openai","remove","stop","status","start"].includes(action)?action:"commande"));}catch{}
  process.exitCode=1;
});
