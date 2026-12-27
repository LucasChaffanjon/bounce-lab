import { checkToken, startFactory } from "./factory-api.mjs";

const token = process.env.BOUNCE_LAB_API_TOKEN;
// Do not propagate the credential to Vite, Playwright, Git or FFmpeg.
delete process.env.BOUNCE_LAB_API_TOKEN;
try {
  checkToken(token);
  const service = await startFactory({ token });
  console.log("Bounce Lab Factory — http://127.0.0.1:" + service.port);
  let closing;
  const stop = () => { closing ??= service.close(); };
  for (const name of ["SIGINT", "SIGTERM", "disconnect"]) process.on(name, stop);
} catch (error) {
  console.error("Démarrage impossible — " + error.message);
  process.exitCode = 1;
}
