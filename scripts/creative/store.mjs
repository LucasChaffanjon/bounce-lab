import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { outputDirectory } from "../paths.mjs";
import { httpError } from "../jobs.mjs";
import { createVault } from "../intelligence/vault.mjs";

const unavailable = () => httpError(503, "Compteurs ou historique indisponibles");
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function openStore() {
  const dir = await outputDirectory("renders/creative");
  const file = path.join(dir, "factory.sqlite");
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const stat = await lstat(file + suffix).catch(e => { if (e.code !== "ENOENT") throw e; });
    if (stat && (!stat.isFile() || stat.nlink !== 1)) throw unavailable();
  }
  return createStore(file);
}

export function createStore(file) {
  const db = new DatabaseSync(file, { timeout: 2000, allowExtension: false });
  let vault;
  try {
    db.exec('PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
    db.exec(`
      CREATE TABLE IF NOT EXISTS plans (
        conceptId TEXT PRIMARY KEY, createdAt TEXT, mode TEXT, game TEXT, configId TEXT,
        signature TEXT, plan TEXT, provider TEXT, engineVersion TEXT, jobId TEXT UNIQUE,
        status TEXT, result TEXT, publicationId TEXT, statisticsId TEXT
      ) STRICT;
      CREATE TABLE IF NOT EXISTS factory_jobs(id TEXT PRIMARY KEY, status TEXT, config TEXT, snapshot TEXT) STRICT;
      CREATE TABLE IF NOT EXISTS video_critiques (
        jobId TEXT NOT NULL, version INTEGER NOT NULL, provider TEXT NOT NULL, sha256 TEXT NOT NULL,
        report TEXT NOT NULL, PRIMARY KEY(jobId, version, provider, sha256)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS game_designs (id TEXT PRIMARY KEY, proposal TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS sequences (mode TEXT PRIMARY KEY, next INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS selections (
        searchId TEXT PRIMARY KEY, conceptId TEXT, createdAt TEXT, options TEXT,
        summary TEXT, candidates TEXT
      ) STRICT;
      CREATE TABLE IF NOT EXISTS calls (
        id INTEGER PRIMARY KEY, day TEXT NOT NULL, model TEXT NOT NULL,
        reserved INTEGER NOT NULL CHECK(reserved>=0), input INTEGER, output INTEGER, cost INTEGER
      ) STRICT;
    `);
    vault = createVault(db, transaction);
  } catch (error) { db.close(); throw error; }

  function transaction(action) {
    try {
      db.exec("BEGIN IMMEDIATE");
      const result = action();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      if (db.isOpen && db.isTransaction) db.exec("ROLLBACK");
      if (e.status) throw e;
      throw unavailable();
    }
  }

  function usage(now = new Date()) {
    const day = now.toISOString().slice(0, 10);
    const month = day.slice(0, 7);
    const result = db.prepare(`
      SELECT count(*) calls, count(*) FILTER(WHERE day=?) today, coalesce(sum(input),0) inputTokens,
        coalesce(sum(output),0) outputTokens, coalesce(sum(cost),0) estimated, coalesce(sum(reserved),0) reserved
      FROM calls WHERE substr(day,1,7)=?
    `).get(day, month);
    return { day, month, ...result, estimatedUsd: result.estimated / 1e9, reservedUsd: result.reserved / 1e9 };
  }

  function checkedUsage(now = new Date()) {
    try {
      const { rows, attempts } = db.prepare("SELECT count(*) rows, max(attempts) attempts FROM ledger").get();
      const { n, last } = db.prepare("SELECT count(*) n, max(day) last FROM calls").get();
      const u = usage(now);
      if (rows !== 1 || n !== attempts || last > u.day ||
          ![n, u.today, u.calls, u.estimated, u.reserved].every(n => Number.isSafeInteger(n) && n >= 0)) {
        throw unavailable();
      }
      return u;
    } catch { throw unavailable(); }
  }

  return {
    vault,
    recover() {
      transaction(()=>db.exec(`
        UPDATE factory_jobs SET status='interrupted' WHERE status IN ('queued','running');
        UPDATE plans SET status='interrupted' WHERE (status IS NULL OR status IN ('queued','running'))
          AND (jobId IS NOT NULL OR conceptId IN (SELECT conceptId FROM vault WHERE conceptId IS NOT NULL));
      `));
    },
    job(id) {
      const row=db.prepare("SELECT status,snapshot FROM factory_jobs WHERE id=?").get(id);
      if (!row) {
        const old=db.prepare("SELECT conceptId,status,result FROM plans WHERE jobId=?").get(id);
        if(old?.status) return {id,...old,result:JSON.parse(old.result),progress:{phase:old.status}};
        return;
      }
      const job=JSON.parse(row.snapshot);
      if(row.status==='interrupted') Object.assign(job,{status:row.status,error:"Production interrompue",progress:{phase:row.status}});
      return job;
    },
    enqueue(job,config) {
      db.prepare("INSERT INTO factory_jobs VALUES(?,?,?,?)").run(job.id,job.status,JSON.stringify(config),JSON.stringify(job));
    },
    planForJob(id) {
      const row = db.prepare("SELECT plan FROM plans WHERE jobId=?").get(id);
      return row?.plan ? JSON.parse(row.plan) : undefined;
    },
    critique(jobId, version, provider, sha256) {
      const row = db.prepare("SELECT report FROM video_critiques WHERE jobId=? AND version=? AND provider=? AND sha256=?")
        .get(jobId, version, provider, sha256);
      return row ? JSON.parse(row.report) : undefined;
    },
    saveCritique(report) {
      const { changes } = db.prepare("INSERT INTO video_critiques VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING")
        .run(report.jobId, report.version, report.provider, report.sha256, JSON.stringify(report));
      return changes ? report : this.critique(report.jobId, report.version, report.provider, report.sha256);
    },
    gameDesignEvidence() {
      const scores = db.prepare(`
        SELECT v.game,v.revision,v.total AS legacy,json_extract(e.report,'$.score.total') AS editorial
        FROM vault v LEFT JOIN editorial_scores e ON e.candidate=v.id AND e.version=2
        WHERE v.merit IS NOT NULL ORDER BY v.rowid DESC LIMIT 8
      `).all().map(row => ({ ...row }));
      const critiques = db.prepare(`
        SELECT c.jobId,c.version,c.report,coalesce(json_extract(j.config,'$.game'),p.game) AS game
        FROM video_critiques c LEFT JOIN factory_jobs j ON j.id=c.jobId LEFT JOIN plans p ON p.jobId=c.jobId
        WHERE c.rowid IN (SELECT max(rowid) FROM video_critiques GROUP BY jobId ORDER BY max(rowid) DESC LIMIT 6)
        ORDER BY c.rowid DESC
      `).all().map(({ jobId, version, game, report }) => {
        const { decision, reasons, score, sourceScores, technical, visual } = JSON.parse(report);
        return { jobId, version, game, decision: decision ?? null, score: score?.total ?? null,
          legacy: sourceScores?.legacy?.total ?? null, editorial: sourceScores?.editorial?.total ?? null,
          outcomeVerified: technical?.outcomeVerified ?? null,
          hasVisualReview: Boolean(visual), reasons: (reasons ?? []).map(reason => reason.code)
            .filter(code => /^[A-Z_]{1,40}$/.test(code)).slice(0, 6) };
      });
      return { scores, critiques };
    },
    saveGameDesign(proposal) {
      db.prepare("INSERT INTO game_designs VALUES (?,?)").run(proposal.id, JSON.stringify(proposal));
      return proposal;
    },
    gameDesign(id) {
      const row = db.prepare("SELECT proposal FROM game_designs WHERE id=?").get(id);
      return row && JSON.parse(row.proposal);
    },
    close: () => db.close(),
    usage, checkedUsage,
    // Creation of the paid ledger requires a separate, local operator action.
    initialize() {
      transaction(() => db.exec("CREATE TABLE ledger (attempts INTEGER NOT NULL) STRICT; INSERT INTO ledger VALUES (0)"));
    },
    reserve(policy, amount, now = new Date()) {
      return transaction(() => {
        const u = checkedUsage(now);
        if (!Number.isSafeInteger(amount) || amount <= 0) throw unavailable();
        if (u.today >= policy.daily || u.calls >= policy.monthly ||
            u.estimated + u.reserved + amount > Math.floor(policy.budget * 1e9)) {
          throw httpError(429, "Quota IA ou budget mensuel atteint");
        }
        db.exec("UPDATE ledger SET attempts=attempts+1");
        return db.prepare("INSERT INTO calls(day, model, reserved) VALUES (?, ?, ?)")
          .run(u.day, policy.model, amount).lastInsertRowid;
      });
    },
    settle(id, input, output, cost) {
      transaction(() => {
        const r = db.prepare(`
          UPDATE calls SET input=?, output=?, cost=?, reserved=0 WHERE id=? AND cost IS NULL
        `).run(input, output, cost, id);
        if (r.changes !== 1) throw unavailable();
      });
    },
    context(mode) {
      // Allocate before awaiting the provider, including across simultaneous requests.
      const { sequence } = db.prepare(
        "INSERT INTO sequences VALUES (?, (SELECT count(*) FROM plans WHERE mode=?) + 1) " +
        "ON CONFLICT(mode) DO UPDATE SET next=next+1 RETURNING next-1 AS sequence"
      ).get(mode, mode);
      const recent = db.prepare("SELECT game FROM plans WHERE mode=? ORDER BY rowid DESC LIMIT 5")
        .all(mode).map(p => p.game);
      return { sequence, recent };
    },
    save(plan, provider, engineVersion) {
      const { conceptId, mode, game, config } = plan;
      const signature = digest({ game, physics: config.physics, visual: config.visual, track: config.rhythmTrack });
      db.prepare(`
        INSERT INTO plans(conceptId,createdAt,mode,game,configId,signature,plan,provider,engineVersion)
        VALUES(?,?,?,?,?,?,?,?,?)
      `).run(conceptId, new Date().toISOString(), mode, game, digest(config), signature,
        JSON.stringify(plan), provider, engineVersion);
    },
    draft(id) {
      const row = db.prepare("SELECT plan FROM plans WHERE conceptId=? AND jobId IS NULL").get(id);
      if (!row) throw httpError(409, "Concept inconnu ou utilisé");
      return JSON.parse(row.plan);
    },
    previous(game) {
      return db.prepare("SELECT plan FROM plans WHERE game=? AND mode='production'").all(game)
        .map(row => JSON.parse(row.plan)).filter(p => !p.requiresSearch).map(p => p.config);
    },
    record(searchId, plan, options, report) {
      transaction(() => {
        const { rows, ...summary } = report;
        const candidates = rows.map(row => ({ ...row, configId: digest(row.config),
          decision: row.reason ?? (row.index === report.best?.index ? "BEST_SCORE" : "NOT_SELECTED") }));
        db.prepare("INSERT INTO selections VALUES(?,?,?,?,?,?)")
          .run(searchId, plan.conceptId, new Date().toISOString(), JSON.stringify(options),
            JSON.stringify(summary), JSON.stringify(candidates));
        if (report.best) {
          const c = plan.config;
          const updated = db.prepare("UPDATE plans SET plan=?, configId=?, signature=? WHERE conceptId=? AND jobId IS NULL")
            .run(JSON.stringify(plan), digest(c), digest({ game: c.game, physics: c.physics,
              visual: c.visual, track: c.rhythmTrack }), plan.conceptId);
          if (!updated.changes) throw httpError(409, "Concept déjà soumis");
        }
      });
    },
    attach(conceptId, config, jobId, job={id:jobId,status:"queued",conceptId}) {
      return transaction(() => {
        const row = db.prepare("SELECT plan,jobId FROM plans WHERE conceptId=?").get(conceptId);
        const plan = row && JSON.parse(row.plan);
        const original = plan?.config;
        if (!row || row.jobId || (plan.mode === "production" && !plan.selection) ||
            !isDeepStrictEqual(original, config)) {
          throw httpError(409, "Concept inconnu, déjà utilisé ou configuration modifiée");
        }
        this.enqueue(job,config);
        db.prepare("UPDATE plans SET jobId=?,status='queued' WHERE conceptId=?").run(jobId, conceptId);
        return plan; // keep the same key order for configSha256 in the manifest
      });
    },
    finish(job, mismatch) {
      transaction(()=>{
        db.prepare("UPDATE factory_jobs SET status=?, snapshot=? WHERE id=?").run(job.status,JSON.stringify(job),job.id);
        db.prepare("UPDATE plans SET status=?, result=? WHERE jobId=?")
          .run(job.status, JSON.stringify(job.result), job.id);
        if (job.status === "failed" && job.error === "PREFLIGHT_MISMATCH" && mismatch?.environment) {
          const row = db.prepare("SELECT plan,engineVersion FROM plans WHERE jobId=?").get(job.id);
          if (row) vault.rememberPreflight(JSON.parse(row.plan), row.engineVersion, job.id, mismatch);
        }
      });
    },
    history(limit = 10) {
      return db.prepare("SELECT * FROM plans ORDER BY rowid DESC LIMIT ?").all(limit)
        .map(row => ({ ...row, plan: JSON.parse(row.plan), result: JSON.parse(row.result) }));
    },
  };
}
