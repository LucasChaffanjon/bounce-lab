import path from "node:path";
import { lstat, readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { outputDirectory } from "../paths.mjs";
import { fingerprint, verifyOutcome } from "../production.mjs";
import { checkStreams, run } from "../media.mjs";
import { httpError } from "../jobs.mjs";
import { HZ, observe } from "../../src/core/telemetry.js";
import { gamesEN, winnerText } from "../../src/core/outcome.js";
import { inspect } from "../intelligence/insights.mjs";
import { reject } from "../intelligence/quality.mjs";
import { standardLimits as limits } from "../intelligence/search.mjs";
import { annotationLabels } from "../intelligence/director.mjs";
import { effectMotion } from "../intelligence/effect-motion.mjs";
import { indicator } from "../../src/core/dynamic.js";

export const critiqueJobId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export async function validatedVideo(jobId, store, data, signal) {
  const job = store.job(jobId);
  if (!job) throw httpError(404, "Travail Factory inconnu");
  const result = job.result;
  const base = "renders/factory/" + jobId;
  if (job.status !== "completed" || result?.fullyDecoded !== true || !/^[a-f0-9]{64}$/.test(result.sha256) ||
      result.video !== base + ".mp4" || result.manifest !== base + ".manifest.json") {
    throw httpError(409, "Travail sans MP4 validé");
  }
  try {
    const dir = await outputDirectory("renders/factory");
    const video = path.join(dir, jobId + ".mp4");
    const manifestFile = path.join(dir, jobId + ".manifest.json");
    const [videoStat, manifestStat] = await Promise.all([lstat(video), lstat(manifestFile)]);
    if (!videoStat.isFile() || !manifestStat.isFile() || manifestStat.size > 1024 * 1024 ||
        videoStat.size !== result.bytes) throw Error();
    const manifest = JSON.parse(await readFile(manifestFile, { encoding: "utf8", signal }));
    const { mp4 } = manifest;
    const config = data.validate(JSON.stringify(manifest.config), true);
    if (mp4.file !== result.video || mp4.sha256 !== result.sha256 || mp4.fullyDecoded !== true ||
        mp4.faststart !== true || (manifest.jobId !== undefined && manifest.jobId !== jobId) ||
        Number(mp4.format.size) !== result.bytes || await fingerprint(video, signal) !== result.sha256) throw Error();
    const streams = checkStreams({ format: mp4.format, streams: [mp4.video, mp4.audio] }, config);
    return { video, manifest, config, result, streams, plan: store.planForJob(jobId) };
  } catch {
    signal.throwIfAborted();
    throw httpError(409, "MP4 ou manifeste Factory manquant ou incohérent");
  }
}

export function localEvidence({ manifest, result, config, streams, plan }, data) {
  const { selection, outcome: end } = manifest;
  const problems = [];
  let verified = false;
  if (result.verified === true && manifest.outcomeVerified === true &&
      Number.isInteger(end?.tick) && end.tick > 0 &&
      isDeepStrictEqual(end, result.outcome) && manifest.resultFrames === result.resultFrames) {
    try { verifyOutcome(manifest, selection); verified = true; } catch { /* No verified ending. */ }
  }
  if (!verified) problems.push("NO_VERIFIED_CONCLUSION");
  if (selection?.preview === true || plan?.preview === true) problems.push("PREVIEW");
  if (config.duration < limits.minSeconds + limits.celebration ||
      config.duration > limits.maxVideoSeconds || (verified &&
      (end.tick < limits.minSeconds * HZ || end.tick > limits.maxSeconds * HZ ||
       config.duration !== Math.ceil(end.tick / HZ) + limits.celebration ||
       manifest.resultFrames < limits.celebration * config.export.fps))) problems.push("DURATION");
  const p = manifest.presentation;
  const title = gamesEN[config.game]?.toUpperCase();
  const labelsValid = !p || (title && verified && p.title === title &&
    p.hook === (end.kind === "infection" ? "WHO WILL WIN?" : title) &&
    p.conclusion?.display === winnerText(end) && Array.isArray(p.annotations) &&
    isDeepStrictEqual(p, selection?.presentation) &&
    p.annotations.every(a => Object.hasOwn(annotationLabels, a.type) && a.text === annotationLabels[a.type]));
  if (manifest.locale !== "en" || !labelsValid) problems.push("ENGLISH_UNVERIFIED");
  if (streams.video.width * 16 !== streams.video.height * 9) problems.push("ASPECT");

  const events = [];
  let telemetry, insights;
  if (verified && end.tick <= limits.maxSeconds * HZ && manifest.engineVersion === data.engineVersion) {
    const replay = observe(data.simulation(config), limits.maxSeconds, event => {
      if (["infection", "deactivated", "progress", "checkpoint"].includes(event.type)) events.push(event);
    });
    if (!replay.invalid && isDeepStrictEqual(replay.end, end) && isDeepStrictEqual(replay.applied, manifest.applied)) {
      telemetry = replay;
      insights = inspect(data, config, replay);
      if (reject(replay, limits) === "INACTIVE") problems.push("INACTIVE");
    }
  }
  return { verified, end: verified ? end : null, problems, telemetry, insights,
    events: telemetry ? events : [], applied: verified ? manifest.applied ?? [] : [],
    motion: telemetry && config.physics.schedule ? effectMotion(data, config, end.tick) : [],
    annotations: labelsValid ? p?.annotations ?? [] : [],
    legacy: selection?.score ?? plan?.selection?.score ?? null,
    editorial: selection?.scoreV2 ?? plan?.selection?.scoreV2 ?? null };
}

export function framePlan(config, evidence) {
  const { fps } = config.export;
  const finalFrame = config.duration * fps - 1;
  const frames = new Map();
  const add = (frame, type, details = {}) => {
    frame = Math.max(0, Math.min(finalFrame, frame));
    if (frames.has(frame)) frames.get(frame).moments.push({ type, ...details });
    else if (frames.size < 12) frames.set(frame, { frame, seconds: frame / fps, moments: [{ type, ...details }] });
  };
  const at = (tick, type, details) => add(Math.ceil(tick * fps / HZ), type, { tick, ...details });
  add(0, "opening");
  add(Math.min(fps, Math.floor(finalFrame / 4)), "hook");
  add(finalFrame, "lastFrame");
  if (evidence.end) {
    at(evidence.end.tick, "verifiedConclusion");
    at(evidence.end.tick + HZ, "celebration");
  }
  const effects = new Map();
  for (const { id, type, tick, value } of evidence.applied) {
    if (!effects.has(id)) effects.set(id, { id, type, tick, value });
  }
  const activeEffects = (config.physics?.schedule?.events ?? []).filter(e => effects.get(e.id)?.tick === e.start);
  for (const e of activeEffects) {
    const frame = Math.ceil((e.start + HZ) * fps / HZ);
    const tick = Math.floor(frame * HZ / fps);
    if (tick >= Math.min(e.end, evidence.end?.tick ?? Infinity)) continue;
    const { label, seconds } = indicator({ event: e, value: e.to, tick });
    add(frame, "effectHud", { tick, effectId: e.id, property: e.type, label, secondsLeft: seconds });
  }

  const moments = evidence.insights?.moments ?? [];
  for (const type of ["comeback", "majority"]) {
    const moment = moments.findLast(m => m.type === type);
    if (moment) at(moment.tick, type, { color: moment.color });
  }
  const first = evidence.events[0];
  if (first) at(first.tick, first.type);
  if (activeEffects.length === 1) {
    const [e] = activeEffects;
    at(e.start - HZ / 2, "beforeEffect", { effectId: e.id });
    if (evidence.applied.some(change => change.id === e.id && change.tick === e.end && change.value === e.from)) {
      at(e.end, "effectRestored", { effectId: e.id, value: e.from });
    }
  }
  const important = evidence.events.findLast(e => e.tick < (evidence.end?.tick ?? 0) - HZ);
  if (important && important !== first) at(important.tick, important.type);
  for (const { id, type, tick, value } of effects.values()) at(tick, "physicsChange", { effectId: id, property: type, value });
  for (const annotation of evidence.annotations) at(annotation.tick, "annotation", { label: annotation.text });
  for (const fraction of [0.25, 0.5, 0.75, 0.9, 0.1, 0.35, 0.6, 0.8, 0.2, 0.45, 0.7]) {
    if (frames.size >= 10) break;
    add(Math.round(finalFrame * fraction), "coverage");
  }
  return [...frames.values()].sort((a, b) => a.frame - b.frame)
    .map((frame, i) => ({ id: "F" + (i + 1), ...frame }));
}

export async function extractFrames(video, frames, signal) {
  const images = [];
  for (const { seconds } of frames) {
    const jpeg = await run("ffmpeg", ["-nostdin", "-hide_banner", "-loglevel", "error", "-xerror",
      "-ss", Math.max(0, seconds - 0.00001).toFixed(6), "-protocol_whitelist", "file",
      "-f", "mov", "-i", video, "-map", "0:v:0", "-frames:v", "1",
      "-vf", "scale=540:960:force_original_aspect_ratio=decrease",
      "-c:v", "mjpeg", "-q:v", "4", "-threads", "1", "-f", "image2pipe", "pipe:1"],
    { signal, timeout: 8000, binaryLimit: 256 * 1024 });
    if (jpeg.length < 4 || jpeg.readUInt16BE() !== 0xffd8 || jpeg.readUInt16BE(jpeg.length - 2) !== 0xffd9) {
      throw Error("Image de critique absente");
    }
    images.push(jpeg);
  }
  return images;
}
