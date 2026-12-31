import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const workflowFile = "/tmp/editorial.json";
const image = "n8nio/n8n:3.7.6";
if (process.argv[2] !== "--inside") {
  const mount = (url, target) => ["--mount", "type=bind,source=" + fileURLToPath(url) + ",target=" + target + ",readonly"];
  try {
    const result = await exec("docker", [
      "run", "--rm", "--pull=never", "--network", "none", "--entrypoint", "node",
      "--env", "N8N_DIAGNOSTICS_ENABLED=false", "--env", "N8N_VERSION_NOTIFICATIONS_ENABLED=false",
      ...mount(new URL(import.meta.url), "/tmp/editorial-test.mjs"),
      ...mount(new URL("../workflows/bounce-lab-editorial-production.json", import.meta.url), workflowFile),
      image, "/tmp/editorial-test.mjs", "--inside",
    ], { timeout: 180000 });
    process.stdout.write(result.stdout);
  } catch (error) {
    process.stderr.write((error.stdout ?? "") + (error.stderr ?? error.message));
    process.exitCode = 1;
  }
} else {
  await testWorkflow();
}

async function testWorkflow() {
  const flow = JSON.parse(await readFile(workflowFile, "utf8"));
  const filters = { game: "triangles", profile: "classic" };
  const presentation = { concept: "pressure", theme: "plum" };
  const candidateId = n => "10121200-0000-4000-8000-" + String(n).padStart(12, "0");
  const scenario = {};
  const server = createServer(async (req, res) => {
    try {
      const body = [];
      for await (const chunk of req) body.push(chunk);
      const input = body.length ? JSON.parse(Buffer.concat(body)) : undefined;
      const reply = (value, status = 200) =>
        res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));
      if (req.url === "/creative/direction") {
        scenario.proposals++;
        return reply({ filters, presentation });
      }
      if (req.url === "/vault/rank") {
        scenario.rankings++;
        assert.deepEqual(input, filters);
        return reply({ items: Array.from({ length: scenario.count }, (_, i) =>
          ({ id: candidateId(i + 1), score: { version: 2, total: 88.1 - i } })) });
      }
      const direct = /^\/vault\/([a-f0-9-]+)\/direct$/.exec(req.url);
      if (direct) {
        assert.deepEqual(input, presentation);
        const n = scenario.directed.push(direct[1]);
        const config = { duration: 68, game: "triangles", seed: "seed-" + n };
        const plan = { name: "Under Pressure", conceptId: "concept-" + n, game: config.game, seed: config.seed,
          config, preview: false, tiktok: { title: "Under Pressure", description: "Follow the blocks.", hashtags: ["#Physics"] },
          selection: { vaultId: direct[1], presentation: { version: 1, theme: "plum" },
            end: { tick: 7800, label: "ALL BLOCKS CLEARED!" }, scoreV2: { version: 2, total: 89 }, explored: 100, valid: 20 } };
        scenario.plan = plan;
        return reply(plan);
      }
      if (req.url === "/jobs") {
        assert.deepEqual(input, scenario.plan.config);
        assert.equal(req.headers["x-bounce-concept-id"], scenario.plan.conceptId);
        const n = scenario.jobs.push(input.seed);
        return reply({ id: "job-" + n, status: "queued", conceptId: scenario.plan.conceptId }, 202);
      }
      const n = scenario.jobs.length;
      const id = "job-" + n;
      assert.equal(req.url, "/jobs/" + id);
      const { conceptId, selection } = scenario.plan;
      scenario.polls[n] = (scenario.polls[n] ?? 0) + 1;
      if (scenario.polls[n] === 1) return reply({ id, conceptId, status: "running" });
      if (n === scenario.success) {
        return reply({ id, conceptId, status: "completed", result: { verified: true, fullyDecoded: true,
          video: "renders/factory/" + id + ".mp4", manifest: "renders/factory/" + id + ".manifest.json",
          bytes: 100, sha256: "a".repeat(64), outcome: selection.end, resultFrames: 90, totalMs: 42 } });
      }
      return reply({ id, conceptId, status: "failed", error: scenario.error ?? "PREFLIGHT_MISMATCH" });
    } catch (error) {
      scenario.serverError = error;
      res.writeHead(500).end("Fixture HTTP invalide");
    }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  try {
    for (const node of flow.nodes) {
      if (node.type.endsWith(".httpRequest")) {
        node.parameters.url = node.parameters.url.replace("host.docker.internal:8787", "127.0.0.1:" + server.address().port);
        node.parameters.authentication = "none";
        delete node.credentials;
      }
      if (node.type.endsWith(".wait")) node.parameters.amount = 0.01;
    }
    flow.id = "BounceEditorialTest";
    await writeFile("/tmp/editorial-test-flow.json", JSON.stringify(flow));
    await exec("n8n", ["import:workflow", "--input=/tmp/editorial-test-flow.json"]);
    for (const [label, count, attempts, success, error] of [
      ["premier candidat", 3, 1, 1],
      ["repli en ordre", 3, 3, 3],
      ["liste épuisée", 3, 3],
      ["plafond de cinq", 6, 5],
      ["liste vide", 0, 0],
      ["autre erreur", 3, 1, undefined, "RENDER_OUTCOME_MISMATCH"],
    ]) {
      Object.assign(scenario, { count, success, error, proposals: 0, rankings: 0, directed: [], jobs: [], polls: {}, serverError: null });
      const result = await exec("n8n", ["execute", "--id=" + flow.id, "--rawOutput"], {
        timeout: 25000, maxBuffer: 2_000_000,
      }).catch(e => e);
      assert.ifError(scenario.serverError);
      assert.equal(scenario.proposals, 1, result.stdout + result.stderr);
      assert.equal(scenario.rankings, 1);
      assert.deepEqual(scenario.directed, Array.from({ length: attempts }, (_, i) => candidateId(i + 1)),
        (result.stdout + result.stderr).slice(-1800));
      assert.deepEqual(scenario.jobs, Array.from({ length: attempts }, (_, i) => "seed-" + (i + 1)));
      assert.deepEqual(Object.values(scenario.polls), Array(attempts).fill(2));
      const output = result.stdout + result.stderr;
      if (error) {
        assert.ok(result.code);
        assert.ok(output.includes(error));
      } else {
        assert.ok(!result.code, output.slice(-1800));
        const start = output.indexOf("{");
        const execution = JSON.parse(output.slice(start, output.lastIndexOf("}") + 1));
        const data = execution.data ?? execution;
        const terminal = success ? "Résumé" : "Aucun candidat compatible";
        const summary = data.resultData.runData[terminal][0].data.main[0][0].json;
        assert.equal(summary.attempts, attempts);
        if (success) assert.equal(summary.vaultId, candidateId(success));
        else assert.equal(summary.status, "NO_COMPATIBLE_CANDIDATE");
      }
      console.log("n8n Docker — " + label + " — " + attempts + " tentative(s)");
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
}
