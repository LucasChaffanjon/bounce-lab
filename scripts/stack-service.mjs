import {fork} from "node:child_process";
import {once} from "node:events";
import {startFactory} from "./factory-api.mjs";
import {configuredProvider} from "./factory.mjs";
import {createStudio, LocalError, record} from "./stack.mjs";

const errorCodes = new Set(["EADDRINUSE", "EACCES", "ENOENT", "EPERM", "EPIPE", "ERR_IPC_CHANNEL_CLOSED",
  "ERR_SQLITE_ERROR", "ENOSPC", "ENOMEM"]);
const signals = new Set(["SIGINT", "SIGTERM", "SIGKILL", "SIGHUP", "SIGABRT", "SIGSEGV", "SIGBREAK"]);
const errorCode = error => errorCodes.has(error?.code) ? error.code : "inconnu";

export function journal(log, service, event) {
  try { log(service, event); } catch {}
}

export function watchLifecycle(service, log = record) {
  journal(log, service, "processus pid=" + process.pid);
  process.on("uncaughtExceptionMonitor", (error, origin) => {
    journal(log, service, "erreur fatale " + origin + " code=" + errorCode(error));
  });
  process.on("exit", code => journal(log, service, "sortie Node pid=" + process.pid + " code=" + code));
}

export function forkDetached(entry, action) {
  const env = {...process.env};
  delete env.BOUNCE_LAB_API_TOKEN;
  delete env.OPENAI_API_KEY;
  return fork(entry, [action], {detached:true,windowsHide:true,env,stdio:["ignore","ignore","ignore","ipc"]});
}

export function observeChild(child, name, log) {
  const report = event => journal(log, name, event);
  child.on("error", error => report("erreur processus code=" + errorCode(error)));
  child.on("exit", (code, signal) => {
    report("sortie observée pid=" + child.pid + " code=" + (code ?? "absent") +
      " signal=" + (signal === null ? "absent" : signals.has(signal) ? signal : "inconnu"));
  });
}

export async function launchService(name, settings, log = record, entry = new URL(import.meta.url)) {
  const child = forkDetached(entry, name);
  const report = event => journal(log, name, event);
  observeChild(child, name, log);
  const start = new Promise((resolve, reject) => {
    const disconnected = () => reject(new LocalError("Démarrage " + name + " impossible. Consultez les journaux."));
    child.once("disconnect", disconnected);
    child.once("message", result => {
      child.off("disconnect", disconnected);
      if (result === "ready") resolve();
      else if (result === "provider") reject(new LocalError("Vérifiez le mode ou la clé locale avec npm run openai:key:save."));
      else disconnected();
    });
    child.send(settings, error => { if (error) disconnected(); });
  });
  await start;
  return {
    get exited() { return child.exitCode !== null || child.signalCode !== null; },
    async close() {
      if (this.exited) return;
      if (!child.connected) throw new LocalError("Canal de contrôle " + name + " indisponible.");
      const cancel = new AbortController();
      const options = {signal:cancel.signal};
      try {
        const stopped = Promise.race([
          once(child, "message", options).then(([status]) => {
            if (status === "busy") throw new LocalError("Travail ou recherche en cours. Attendez la fin.");
            throw new LocalError("Arrêt " + name + " impossible. Consultez les journaux.");
          }),
          once(child, "exit", options).then(([code]) => {
            if (code !== 0) throw new LocalError("Sortie inattendue de " + name + ". Consultez les journaux.");
          }),
        ]);
        child.send("stop", error => {
          if (error) {
            report("erreur commande code=" + errorCode(error));
            cancel.abort();
          }
        });
        await stopped;
      } finally {
        cancel.abort();
      }
    },
  };
}

export async function serveService(name, {log = record, factoryOptions} = {}) {
  watchLifecycle(name, log);
  const report = event => journal(log, name, event);
  let stopping = false;
  process.once("disconnect", () => { if (!stopping) report("superviseur déconnecté"); });
  const reply = result => {
    if (process.connected) process.send(result, error => {
      if (error) report("erreur réponse code=" + errorCode(error));
    });
  };
  let failure = "failed";
  try {
    const [{port, token, providerMode}] = await once(process, "message");
    let service;
    if (name === "factory") {
      let provider;
      try { provider = configuredProvider(providerMode); }
      catch (error) { failure = "provider"; throw error; }
      service = await startFactory({token,port,provider,...factoryOptions});
    } else {
      service = await createStudio(port);
    }
    process.on("message", async command => {
      if (command !== "stop" || stopping) return;
      if (service.busy?.()) {
        report("arrêt refusé — activité en cours");
        return reply("busy");
      }
      stopping = true;
      try {
        await service.close();
        report("arrêt normal");
        if (process.connected) process.disconnect();
      } catch (error) {
        stopping = false;
        report("erreur arrêt code=" + errorCode(error));
        reply("failed");
      }
    });
    reply("ready");
  } catch (error) {
    report("erreur démarrage phase=" + failure + " code=" + errorCode(error));
    process.exitCode = 1;
    stopping = true;
    reply(failure);
    if (process.connected) process.disconnect();
  }
}

if (import.meta.main) {
  const name = process.argv[2];
  if (name === "studio" || name === "factory") await serveService(name);
}
