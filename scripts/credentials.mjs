import {execFileSync} from "node:child_process";
import {join} from "node:path";
import {mkdirSync,writeFileSync,readFileSync,renameSync,unlinkSync,existsSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {checkToken} from "./factory-api.mjs";

export const home=join(process.env.LOCALAPPDATA || ".", "BounceLab");
export function windows(command,input=""){
  // Fixed instructions only. Anonymous pipes, never a secret on the command line.
  try {
    return execFileSync(join(process.env.SystemRoot,"System32","WindowsPowerShell","v1.0","powershell.exe"),
      ["-NoProfile","-NonInteractive","-Command","$ErrorActionPreference='Stop'; "+command],
      {input,encoding:"utf8",stdio:["pipe","pipe","ignore"],windowsHide:true,timeout:15000}).trimEnd();
  } catch {throw Error("Protection Windows indisponible");}
}
export function credentials(directory=home, name="factory"){
  if(process.platform!=="win32" || !process.env.LOCALAPPDATA || !["factory","openai"].includes(name)) throw Error("Windows requis");
  const file=join(directory,name+".dpapi");
  function validate(value){
    if(name==="factory") checkToken(value);
    else if(!/^sk-[A-Za-z0-9_-]{32,512}$/.test(value)) throw Error("Format invalide");
    return value;
  }
  return {
    save(value){
      validate(value);
      const cipher=windows("ConvertTo-SecureString ([Console]::In.ReadToEnd()) -AsPlainText -Force | ConvertFrom-SecureString",value);
      if(!/^[a-f0-9]{100,}$/i.test(cipher)) throw Error("Chiffrement impossible");
      mkdirSync(directory,{recursive:true});
      const tmp=file+"."+randomUUID();
      writeFileSync(tmp,cipher,{flag:"wx"});
      renameSync(tmp,file);
    },
    read(){
      if(!existsSync(file)) return;
      return validate(windows("$s=ConvertTo-SecureString ([Console]::In.ReadToEnd()); [Console]::Write([Net.NetworkCredential]::new('', $s).Password)",readFileSync(file)));
    },
    remove(){if(existsSync(file))unlinkSync(file);}
  };
}
