import {fork} from "node:child_process";
import {createServer,connect} from "node:net";
import {createHash} from "node:crypto";
import {createInterface} from "node:readline/promises";
import {credentials,home,windows} from "./credentials.mjs";
import {startStack,inspect,display,LocalError,record} from "./stack.mjs";
import {checkToken} from "./factory-api.mjs";

const action=process.argv[2];
const envToken=process.env.BOUNCE_LAB_API_TOKEN;
delete process.env.BOUNCE_LAB_API_TOKEN;
delete process.env.OPENAI_API_KEY;
const pipe="\\\\.\\pipe\\bounce-lab-"+createHash("sha256").update(home+process.cwd()).digest("hex");
const message=e=>e instanceof LocalError?e.message:"Vérifiez Docker Desktop, les ports, SQLite et le token Windows.";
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
  const server=createServer(socket=>{
    socket.on("error",()=>{});
    socket.setTimeout(5000,()=>socket.destroy());
    socket.once("data",async data=>{
      if(!stack || closing || data.toString()!=="stop\n")return socket.end("occupé");
      socket.setTimeout(0);
      closing=true;
      try{
        await stack.close();
        server.close();
        socket.end("arrêté");
      }catch{closing=false;socket.end("refus");}
    });
  });
  try{
    await new Promise((resolve,reject)=>server.once("error",reject).listen(endpoint,resolve));
  }catch(e){
    if(e.code==="EADDRINUSE")return process.send("existing");
    throw e;
  }
  try{
    stack=await startStack(token,options);
    process.send("ok");
  }catch(e){server.close();throw e;}
}
export async function launch(token,entry=new URL(import.meta.url)){
  return new Promise((resolve,reject)=>{
    const child=fork(entry,["serve"],{detached:true,windowsHide:true,stdio:["ignore","ignore","ignore","ipc"]});
    child.once("error",reject);
    child.once("exit",()=>reject(Error()));
    child.once("message",result=>{
      child.disconnect();
      child.unref();
      if(result==="ok"||result==="existing")resolve();
      else reject(new LocalError(result));
    });
    child.send(token);
  });
}
async function main(){
  if(action==="serve"){
    const token=await new Promise(resolve=>process.once("message",resolve));
    try{await serve(token);}
    catch(e){process.send(message(e));}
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
  if(["save","remove"].includes(action)){
    const rl=createInterface({input:process.stdin,output:process.stdout});
    try{
      const answer=await rl.question((action==="save"?"Lire le presse-papiers et remplacer le token local":"Supprimer le token local")+" ? Tapez OUI puis Entrée. ");
      if(answer!=="OUI")return;
      if(action==="save"){
        const value=windows("$v=Get-Clipboard -Raw; if($v -cnotmatch '^[A-Za-z0-9._~+/-]{32,256}={0,2}\z'){throw 'format'}; [Console]::Write($v)");
        store.save(value);
        console.log("Token protégé. Effacez le presse-papiers et son historique.");
      }else{store.remove();console.log("Token local supprimé.");}
    }finally{rl.close();}
    return;
  }
  const token=store.read()||envToken;
  if(action==="start"){
    if(!token) throw new LocalError("Token absent. Lancez npm run token:save.");
    checkToken(token);
    await launch(token);
  }
  const state=await inspect(token);
  console.log(display(state,token));
  if(action==="start" && (!state.container.running || state.n8n!=="ok" || state.studio!=="ok" || !state.factory?.provider))
    throw new LocalError("Démarrage incomplet. Vérifiez les ports ou le token et relancez status:all.");
}
if(import.meta.main)main().catch(e=>{
  console.error(message(e));
  try{record("stack","échec "+(["save","remove","stop","status","start"].includes(action)?action:"commande"));}catch{}
  process.exitCode=1;
});
