import {execFile,spawn} from "node:child_process";
import {promisify} from "node:util";
import {setTimeout as wait} from "node:timers/promises";
import {createHmac,randomBytes} from "node:crypto";
import {createServer} from "vite";
import {startFactory,checkToken} from "./factory-api.mjs";
import {join} from "node:path";
import {appendFileSync,mkdirSync,existsSync} from "node:fs";
import {home} from "./credentials.mjs";

const host="127.0.0.1";
const url=port=>"http://"+host+":"+port;
const ports={studio:5173,factory:8787,n8n:5678};
export class LocalError extends Error {}
const fail=message=>{throw new LocalError(message);};
export function record(service,event){
  mkdirSync(home,{recursive:true});
  appendFileSync(join(home,service+".log"),new Date().toISOString()+" "+event+"\n");
}
async function request(port,path,headers={}){
  return fetch(url(port)+path,{headers,redirect:"error",signal:AbortSignal.timeout(2500)});
}
async function probe(name,port,token,retry=true){
  const nonce=randomBytes(32).toString("hex");
  try{
    if(name==="factory"){
      const res=await request(port,"/health",{"x-bounce-nonce":nonce});
      if(!res.ok || res.headers.get("x-bounce-service")!=="factory") return "conflit ou ancienne Factory";
      if(!token || res.headers.get("x-bounce-proof")!==createHmac("sha256",token).update("status:"+nonce).digest("hex")) return "token incompatible";
      const status=await request(port,"/status",{Authorization:"Bearer "+token});
      return status.ok ? await status.json() : "statut inaccessible";
    }
    const res=await request(port,name==="studio"?"/":"/healthz");
    if(!res.ok) return "conflit";
    const valid=name==="studio"?(await res.text()).includes("<title>Bounce Lab Studio</title>"):(await res.json()).status==="ok";
    return valid?"ok":"conflit";
  }catch(e){
    const code=e.cause?.code;
    // Une connexion HTTP réutilisée peut se fermer entre la dernière requête et l'arrêt du service.
    if(retry && (code==="UND_ERR_SOCKET" || code==="ECONNRESET"))return probe(name,port,token,false);
    return code==="ECONNREFUSED"?"arrêté":"conflit";
  }
}
export const factoryStatus = token => probe("factory", ports.factory, token);
const localDesktop=join(process.env.LOCALAPPDATA||".","Programs","DockerDesktop");
const desktop=existsSync(join(localDesktop,"resources","bin","docker.exe"))?localDesktop:
  join(process.env.ProgramFiles||"C:/Program Files","Docker","Docker");
async function docker(...args){
  const {stdout}=await promisify(execFile)(join(desktop,"resources","bin","docker.exe"),
    ["--host","npipe:////./pipe/docker_engine",...args],{windowsHide:true,timeout:30000});
  return stdout.trim();
}
async function info(run){
  if(!await run("info","--format","{{.ServerVersion}}").catch(()=>"")) return {docker:false};
  const line=await run("inspect","--type","container","--format","{{.Id}} {{.State.Running}} {{.State.StartedAt}}","n8n").catch(()=>"");
  const [id,running,since]=line.split(" ");
  return {docker:true,id,running:running==="true",since};
}
async function localMapping(run,id){
  return await run("port",id,"5678/tcp").catch(()=>"")==="127.0.0.1:5678";
}
export async function inspect(token,run=docker,p=ports){
  const [container,studio,factory,n8n]=await Promise.all([info(run),...Object.entries(p).map(([k,v])=>probe(k,v,token))]);
  return {container,studio,factory,n8n};
}
export function display(state,token){
  const {container:c,studio,factory:f,n8n}=state;
  const ok=typeof f==="object" && !!f;
  return [
    "Docker Desktop — "+(c.docker?"prêt":"indisponible"),
    "Conteneur n8n — "+(!c.id?"introuvable":c.running?"actif":"arrêté"),
    "n8n "+url(5678)+" — "+n8n,
    "Studio "+url(5173)+" — "+studio,
    "Factory "+url(8787)+"/health — "+(ok?"ok":f),
    "Token — "+(token?"présent":"absent"),
    "IA — "+(ok && f.providerMode==="openai" && /^[\w.-]{1,80}$/.test(f.provider) ?
      "openai ("+f.provider+")" : ok && f.provider==="mock"?"mock":"inconnue"),
    ...(f?.providerMode==="openai" ? [f.quota?.usage
      ? "Quota IA UTC — "+f.quota.usage.today+"/"+f.quota.limits.daily+" aujourd’hui, "+
        f.quota.usage.calls+"/"+f.quota.limits.monthly+" ce mois, "+
        (f.quota.usage.estimatedUsd+f.quota.usage.reservedUsd).toFixed(6)+"/"+f.quota.limits.budgetUsd+" USD engagés"
      : "Quota IA — registre indisponible, appels bloqués"] : []),
    ...["jobs","searches","plans","critiques","available"].map((k,i)=>["Travaux actifs ou en file","Recherches","Plans en cours","Critiques vidéo en cours","Seed Vault disponible"][i]+" — "+(Number.isInteger(f?.[k])?f[k]:"inconnu"))
  ].join("\n");
}
async function waitFor(test,seconds,message){
  const end=Date.now()+seconds*1000;
  do{
    if(await test())return;
    await wait(1000);
  }while(Date.now()<end);
  fail(message);
}
export async function createStudio(port){
  const studio=await createServer({configFile:false,envFile:false,logLevel:"silent",server:{host,port,strictPort:true}});
  try{
    await studio.listen();
    return studio;
  }catch(error){await studio.close();throw error;}
}
export async function startStack(token,{run=docker,p=ports,log=record,store,worker,reuseOnly=false,
  providerMode, startService}={}){
  checkToken(token);
  let factory,studio,owned;
  async function close(){
    if(factory?.busy?.())fail("Travail ou recherche en cours. Attendez la fin.");
    if(owned && (!factory || factory.exited)){
      const state=await probe("factory",p.factory,token);
      if(state!=="arrêté" && (typeof state!=="object" || state.jobs || state.searches || state.plans || state.critiques))
        fail("Activité Factory inconnue ou en cours.");
    }
    if(factory){if(!factory.exited){await factory.close();log("factory","arrêt");}factory=null;}
    if(studio){if(!studio.exited){await studio.close();log("studio","arrêt");}studio=null;}
    if(owned){
      const c=await info(run);
      if(!c.docker) fail("Docker inaccessible. Vérifiez n8n.");
      if(c.running && c.id===owned.id && c.since===owned.since){
        await run("stop",c.id);
        log("n8n","arrêt");
      }
      owned=null;
    }
  }
  try{
    const state=await inspect(token,run,p);
    for(const [name,port] of Object.entries(p)){
      const s=state[name];
      if(typeof s==="string" && !["ok","arrêté"].includes(s))fail(name+" port "+port+" — "+s+". Vérifiez le service existant.");
    }
    if(providerMode && state.factory!=="arrêté" && state.factory.providerMode!==providerMode)
      fail("Fournisseur Factory différent du mode demandé. Arrêtez la Factory active, puis relancez.");
    if(reuseOnly && !state.container.running)fail("n8n déjà actif requis.");
    if(!state.container.docker){
      const child=spawn(join(desktop,"Docker Desktop.exe"),[],{windowsHide:true,detached:true,stdio:"ignore"});
      await new Promise((resolve,reject)=>child.once("spawn",resolve).once("error",reject));
      child.unref();
      await waitFor(async()=> (await info(run)).docker,120,"Docker Desktop ne répond pas.");
    }
    log("docker","prêt");
    let c=await info(run);
    if(!c.id) fail("Conteneur n8n introuvable. Vérifiez Docker Desktop.");
    if(!c.running){
      if(reuseOnly)fail("n8n arrêté.");
      if(state.n8n!=="arrêté")fail("Port 5678 déjà occupé.");
      const binding=await run("inspect","--format",'{{json .HostConfig.PortBindings}}',c.id);
      const map=JSON.parse(binding)["5678/tcp"];
      if(map?.length!==1 || map[0].HostIp!==host || map[0].HostPort!=="5678")fail("Liaison locale n8n non conforme.");
      await run("start",c.id);
      const started=await info(run);
      if(started.id!==c.id || !started.running)fail("Démarrage n8n impossible.");
      owned=started;
    }
    if(!await localMapping(run,c.id))fail("Vérifiez le port local 5678 de n8n.");
    await waitFor(async()=>await probe("n8n",p.n8n)==="ok",60,"n8n ne répond pas sur 5678.");
    log("n8n",owned?"démarrage":"réutilisé");
    if(state.studio==="arrêté"){
      studio=await (startService?startService("studio",{port:p.studio}):createStudio(p.studio));
    }
    log("studio",studio?"démarrage":"réutilisé");
    if(state.factory==="arrêté")factory=await (startService
      ?startService("factory",{token,port:p.factory,providerMode})
      :startFactory({token,port:p.factory,store,worker}));
    log("factory",factory?(providerMode==="openai"?"démarrage openai":"démarrage mock"):"réutilisée");
    return {close};
  }catch(error){await close();throw error;}
}
