import { randomUUID, createHash } from "node:crypto";
import { httpError } from "../jobs.mjs";
import { rarity, merit, revisions } from "./editorial.mjs";

const encode = JSON.stringify;
const fingerprint = config => createHash("sha256").update(encode(config)).digest("hex");
const conflict = () => { throw httpError(409, "Seed déjà réservée ou version incompatible"); };
const canonical = value => JSON.stringify(value, (_, v) => v && typeof v === "object" && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(key => [key, v[key]])) : v);
// Include the expected outcome, since preflight can also reject a plan that
// disagrees with two otherwise identical simulations.
const preflightKey = (config, selection) => createHash("sha256").update(canonical({
  config, end: selection?.end ?? null, applied: selection?.applied ?? [],
})).digest("hex");

export function createVault(db, transaction) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS discoveries (
      id TEXT PRIMARY KEY, prefix TEXT UNIQUE, state TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS trials (
      run TEXT, family TEXT, idx INTEGER, game TEXT, seed TEXT, tick INTEGER, ended INTEGER,
      blocked INTEGER, reason TEXT, total REAL, suspense REAL,
      PRIMARY KEY(run,family,idx), UNIQUE(game,seed)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS vault (
      id TEXT PRIMARY KEY, run TEXT, family TEXT, game TEXT, seed TEXT, profile TEXT, engine TEXT,
      revision TEXT, tick INTEGER, total REAL, suspense REAL, rarity REAL, reference INTEGER,
      merit REAL, candidate TEXT, conceptId TEXT UNIQUE, UNIQUE(game,seed)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS vault_run ON vault(run, family);
    CREATE TABLE IF NOT EXISTS dynamic_identity (
      game TEXT, seed TEXT, digest TEXT, PRIMARY KEY(game,seed)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS editorial_scores (
      candidate TEXT, version INTEGER, report TEXT NOT NULL, PRIMARY KEY(candidate,version)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS preflight_failures (
      game TEXT, seed TEXT, signature TEXT, engine TEXT, environment TEXT,
      browser TEXT NOT NULL, jobId TEXT NOT NULL,
      PRIMARY KEY(game,seed,signature,engine,environment)
    ) STRICT, WITHOUT ROWID;
  `);
  db.function("preflight_key", { deterministic: true }, (config, selection) =>
    preflightKey(JSON.parse(config), JSON.parse(selection)));
  const excludeMismatch = `NOT EXISTS (SELECT 1 FROM preflight_failures f
    WHERE f.game=v.game AND f.seed=v.seed AND f.engine=v.engine AND f.environment=?
    AND f.signature=preflight_key(json_extract(v.candidate,'$.config'),json_extract(v.candidate,'$.telemetry')))`;
  const failed = db.prepare(`SELECT 1 FROM preflight_failures
    WHERE game=? AND seed=? AND signature=? AND engine=? AND environment=?`);
  const remember = db.prepare("INSERT OR IGNORE INTO preflight_failures VALUES(?,?,?,?,?,?,?)");
  const save = db.prepare("UPDATE discoveries SET state=? WHERE id=?");
  const record = db.prepare("INSERT INTO trials VALUES(?,?,?,?,?,?,?,?,?,?,?)");
  const keep = db.prepare(`INSERT INTO vault(id,run,family,game,seed,profile,engine,revision,tick,total,suspense,candidate)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);
  const rank = db.prepare("UPDATE vault SET rarity=?,reference=?,merit=? WHERE game=? AND seed=?");
  const status = `CASE WHEN p.status='completed' THEN 'produced' WHEN p.status='failed' THEN 'failed'
    WHEN p.status='interrupted' THEN 'interrupted'
    WHEN p.jobId IS NOT NULL THEN 'submitted' WHEN v.conceptId IS NOT NULL THEN 'selected'
    WHEN v.merit IS NOT NULL THEN 'ready' ELSE 'excluded' END`;
  const join = " FROM vault v LEFT JOIN plans p ON p.conceptId=v.conceptId ";
  const describe = row => ({ ...row, duration: row.tick / 120 });
  function summarize(run, s) {
    // RANGE includes ties, including unfinished simulations at the 87 s boundary.
    const rows = db.prepare(`SELECT *, count(*) OVER (ORDER BY tick DESC RANGE UNBOUNDED PRECEDING) - 1 AS tail
      FROM trials WHERE run=? AND family=? ORDER BY tick DESC,idx`).iterate(run.id, s.id);
    const durations = [0,0,0,0,0,0], scores = [0,0,0,0,0];
    const reasons = {};
    let blocked = 0, eligible = 0, median = 0, window = 0, seen = 0;
    for (const r of rows) {
      const seconds = r.tick / 120;
      durations[r.ended ? [15,30,45,65,88].findIndex(x => seconds < x) : 5]++;
      if (r.ended && seconds >= 65) window++;
      blocked += r.blocked;
      if ([Math.floor((s.n-1)/2), Math.floor(s.n/2)].includes(seen)) {
        if (!r.ended) median = null;
        else if (median !== null) median += seconds / (s.n % 2 ? 1 : 2);
      }
      if (r.reason) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
      else {
        scores[Math.min(4, Math.floor(r.total / 20))]++;
        const rare = rarity(r.tail, s.n - 1);
        const value = merit(s, run.options.profile, r.total, r.suspense, rare);
        if (value !== null) eligible++;
        rank.run(rare, s.n - 1, value, r.game, r.seed);
      }
      seen++;
    }
    return { family: s.id, tested: s.n, valid: s.valid, eligible, durations, median,
      blocked, window, scores, reasons, validRate: s.valid/s.n, windowRate: window/s.n, blockedRate: blocked/s.n };
  }

  return {
    available: () => db.prepare("SELECT count(*) n"+join+"WHERE "+status+"='ready'").get().n,
    families: (engine, environment) => db.prepare(`SELECT v.game,v.family,v.profile,v.run,count(*) available
      FROM vault v WHERE v.engine=? AND v.revision IN (?,?) AND v.conceptId IS NULL AND v.merit IS NOT NULL
      ${environment ? "AND " + excludeMismatch : ""}
      GROUP BY v.game,v.family,v.profile,v.run ORDER BY v.game,v.family,v.profile,v.run`)
        .all(engine, ...revisions, ...(environment ? [environment] : [])),
    preflightFailed(config, expected, engine, environment) {
      return !!environment && !!failed.get(config.game, config.seed, preflightKey(config, expected), engine, environment);
    },
    rememberPreflight(plan, engine, jobId, { environment, browser }) {
      if (!environment || !browser) return;
      const { config, selection } = plan;
      remember.run(config.game, config.seed, preflightKey(config, selection), engine, environment, browser, jobId);
    },
    history: () => db.prepare(`SELECT game,json_extract(plan,'$.selection.profile') profile FROM plans
      WHERE mode='production' AND status='completed' AND json_extract(plan,'$.selection.preview')=0
      ORDER BY rowid DESC LIMIT 50`).all(),
    recent: () => db.prepare("SELECT state FROM discoveries ORDER BY rowid DESC LIMIT 20").all()
      .map(({ state }) => {
        const { id, status, completed, options, decision, error } = JSON.parse(state);
        return { id, status, completed, seed: options.seed, game: options.game, profile: options.profile, decision, error };
      }),
    start(run) {
      const result = db.prepare("INSERT OR IGNORE INTO discoveries VALUES(?,?,?)").run(run.id, run.options.seed, encode(run));
      if (!result.changes) throw httpError(409, "Préfixe déjà exploré, reprendre la recherche existante");
    },
    get: id => JSON.parse(db.prepare("SELECT state FROM discoveries WHERE id=?").get(id)?.state ?? "null"),
    save: run => save.run(encode(run), run.id),
    checkpoint(run, rows) {
      transaction(() => {
        for (const { index, config, reason, score, telemetry: t } of rows) {
          const { game, seed } = config;
          if (!reason && config.physics?.schedule) {
            db.prepare("INSERT INTO dynamic_identity VALUES(?,?,?)").run(game,seed,fingerprint(config));
          }
          const suspense = score ? Math.round(score.suspense * 50) / 10 : null;
          record.run(run.id, run.batch.family, index, game, seed, t.tick, Number(!!t.end),
            Number(t.stillTicks > 720 || t.quietTicks > 2160), reason ?? null, score?.total ?? null, suspense);
          if (!reason) keep.run(randomUUID(), run.id, run.batch.family, game, seed, run.options.profile,
            run.engine, run.revision, t.tick, score.total, suspense, encode({ config, telemetry: t, score }));
        }
        save.run(encode(run), run.id);
      });
    },
    finish(run) {
      transaction(() => {
        run.summary = run.options.strata.map(s => summarize(run, s));
        run.eligible = run.summary.reduce((n,s) => n + s.eligible, 0);
        run.valid = run.summary.reduce((n,s) => n + s.valid, 0);
        run.status = "completed";
        if (!run.eligible) {
          run.error = "NO_VALID_CANDIDATE";
          run.decision = "DEFER";
        } else run.decision = "SHORTLIST";
        save.run(encode(run), run.id);
      });
    },
    list(params, balanced = false, engine, environment) {
      const clauses = [], values = [];
      if (engine !== undefined) {
        clauses.push("v.engine=?", "v.revision IN (?,?)");
        values.push(engine, ...revisions);
      }
      if (environment) {
        clauses.push(excludeMismatch);
        values.push(environment);
      }
      for (const [k,v] of params) {
        if (["limit","offset"].includes(k)) continue;
        if (!["game","family","run","profile","status"].includes(k) || v.length > 80) throw httpError(422,"Filtre invalide");
        clauses.push((k === "status" ? status : "v." + k) + "=?");
        values.push(v);
      }
      const limit = Number(params.get("limit") ?? 20), offset = Number(params.get("offset") ?? 0);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0 ||
          params.size !== new Set(params.keys()).size) throw httpError(422,"Pagination invalide");
      if (!params.has("status")) clauses.push(status + "='ready'");
      const order = balanced ? "row_number() OVER (PARTITION BY v.family ORDER BY v.merit DESC,v.seed), " : "";
      return db.prepare(`SELECT v.id,v.run,v.family,v.game,v.seed,v.profile,v.engine,v.tick,v.total,v.suspense,
        v.rarity,v.reference,v.merit,${status} status` + join + "WHERE " + clauses.join(" AND ") +
        " ORDER BY " + order + "v.merit DESC,v.seed LIMIT ? OFFSET ?").all(...values, limit, offset).map(describe);
    },
    saveScore(id, report) {
      db.prepare("INSERT OR REPLACE INTO editorial_scores VALUES(?,?,?)").run(id,report.score.version,encode(report));
    },
    candidate(id) {
      const row = db.prepare("SELECT v.*,p.jobId,p.result," + status + " status" + join + "WHERE v.id=?").get(id);
      if (!row) throw httpError(404, "Candidat inconnu");
      const { candidate, ...meta } = row;
      const parsed = JSON.parse(candidate);
      const identity=db.prepare("SELECT digest FROM dynamic_identity WHERE game=? AND seed=?").get(row.game,row.seed);
      if ((identity || parsed.config.physics?.schedule) && identity?.digest!==fingerprint(parsed.config)) conflict();
      const report = db.prepare("SELECT report FROM editorial_scores WHERE candidate=? AND version=2").get(id);
      return { ...describe(meta), ...parsed, result: JSON.parse(row.result),
        ...(identity && {configSha256:identity.digest}),
        ...(report && { editorial: JSON.parse(report.report) }) };
    },
    reserve(id, plan, writePlan) {
      transaction(() => {
        if (db.prepare(`SELECT 1 FROM plans WHERE game=? AND jobId IS NOT NULL
          AND json_extract(plan,'$.config.seed')=?`).get(plan.game, plan.seed)) conflict();
        if (!db.prepare("UPDATE vault SET conceptId=? WHERE id=? AND conceptId IS NULL AND merit IS NOT NULL")
          .run(plan.conceptId, id).changes) conflict();
        writePlan();
      });
    },
    guard(config, concept, engine) {
      const v = db.prepare("SELECT conceptId,engine,revision FROM vault WHERE game=? AND seed=?").get(config.game, config.seed);
      if (v && (!concept || v.conceptId !== concept || v.engine !== engine || !revisions.includes(v.revision))) conflict();
    },
  };
}
