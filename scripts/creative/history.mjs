import { openStore } from "./store.mjs";

const store = await openStore();
try {
  if (process.argv[2] === "--init") {
    store.initialize();
    console.log("Compteur IA initialisé. Aucun appel effectué.");
  } else {
    console.log(JSON.stringify({ usage: store.usage(), history: store.history() }, null, 2));
  }
} finally { store.close(); }
