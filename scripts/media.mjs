import { spawn } from "node:child_process";
import { open } from "node:fs/promises";
import { assertJob } from "./paths.mjs";

// Only fixed, locally installed tools. No command line is interpreted by a shell.
export function run(tool, args, { signal, timeout = 600_000, binaryLimit = 0 } = {}) {
  if (!["ffmpeg", "ffprobe", "git"].includes(tool)) throw Error("Programme non autorisé");
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, {
      shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "", stderr = "", failure;
    const chunks = [];
    let bytes = 0;
    if (!binaryLimit) child.stdout.setEncoding("utf8");
    child.stdout.on("data", chunk => {
      if (!binaryLimit) stdout += chunk;
      else if ((bytes += chunk.length) <= binaryLimit) chunks.push(chunk);
      else if (!failure) {
        failure = Error(tool + " a dépassé la taille de sortie autorisée");
        abort();
      }
    });
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr = (stderr + chunk).slice(-8192); });
    const abort = () => child.kill("SIGKILL");
    const timer = setTimeout(() => {
      failure = Error(tool + " a dépassé le délai autorisé");
      abort();
    }, timeout);
    signal?.addEventListener("abort", abort, { once: true });
    child.on("error", err => { failure = err; });
    child.once("close", code => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (signal?.aborted) reject(signal.reason);
      else if (failure) reject(failure);
      else if (code !== 0) reject(Error(tool + " (" + code + ") " + stderr.trim()));
      else resolve(binaryLimit ? Buffer.concat(chunks) : stdout.trim());
    });
  });
}

export async function toolsInfo(signal) {
  const versions = {};
  for (const name of ["ffmpeg", "ffprobe"]) {
    versions[name] = (await run(name, ["-version"], { signal })).split(/\r?\n/)[0];
  }
  const encoders = await run("ffmpeg", ["-hide_banner", "-encoders"], { signal });
  for (const codec of ["libx264", "aac"]) {
    if (!new RegExp("\\s" + codec + "\\s").test(encoders)) throw Error("Encodeur requis absent — " + codec);
  }
  return { ...versions, nvencListed: /\sh264_nvenc\s/.test(encoders) };
}

const base = ["-nostdin", "-hide_banner", "-loglevel", "error", "-xerror"];

export async function convert(source, job, config, { cpu, nvencListed, signal, log = console.log } = {}) {
  await assertJob(job);
  const { fps } = config.export;
  const attempts = [];
  for (const encoder of cpu || !nvencListed ? ["libx264"] : ["h264_nvenc", "libx264"]) {
    const path = job + "/" + encoder + ".mp4";
    const options = encoder === "libx264"
      ? ["-preset", "fast", "-crf", "18"]
      : ["-preset", "p5", "-rc", "vbr", "-cq", "19", "-b:v", "0"];
    const args = [...base, "-n", "-protocol_whitelist", "file", "-f", "matroska", "-i", source,
      "-map", "0:v:0", "-map", "0:a:0", "-c:v", encoder, ...options,
      "-pix_fmt", "yuv420p", "-r", String(fps), "-fps_mode", "cfr",
      "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", String(config.duration),
      "-movflags", "+faststart", path];
    log("Conversion MP4 — " + encoder);
    const start = performance.now();
    try {
      await run("ffmpeg", args, { signal });
      attempts.push({ encoder, ms: performance.now() - start, success: true });
      return { path, encoder, options, attempts };
    } catch (error) {
      signal?.throwIfAborted();
      if (encoder !== "h264_nvenc" || error.code === "ENOENT") throw error;
      const reason = error.message.split(/\r?\n/).slice(0, 2).join(" ");
      attempts.push({ encoder, ms: performance.now() - start, success: false, reason });
      log("NVENC en échec, repli CPU — " + reason);
    }
  }
}

async function fastStart(path) {
  const file = await open(path, "r");
  try {
    const { size } = await file.stat();
    const header = Buffer.alloc(16);
    for (let offset = 0; offset + 8 <= size;) {
      const { bytesRead } = await file.read(header, 0, 16, offset);
      if (bytesRead < 8) break;
      const type = header.toString("ascii", 4, 8);
      if (type === "mdat") return false;
      if (type === "moov") return true;
      let length = header.readUInt32BE();
      if (length === 1 && bytesRead === 16) length = Number(header.readBigUInt64BE(8));
      if (length < 8 || !Number.isSafeInteger(length)) break;
      offset += length;
    }
    return false;
  } finally { await file.close(); }
}

export function checkStreams(info, config) {
  const { width, height, fps } = config.export;
  const video = info.streams.find(s => s.codec_type === "video");
  const audio = info.streams.find(s => s.codec_type === "audio");
  const rate = value => {
    const [n, d] = String(value).split("/");
    return Number(n) / Number(d);
  };
  const requireMatch = (ok, field) => { if (!ok) throw Error("MP4 invalide — " + field); };
  requireMatch(info.format.format_name.split(",").includes("mp4"), "conteneur");
  requireMatch(video?.codec_name === "h264" && video.pix_fmt === "yuv420p", "H.264 yuv420p");
  requireMatch(audio?.codec_name === "aac" && +audio.sample_rate === 48000 && audio.channels === 2, "AAC stéréo");
  requireMatch(video.width === width && video.height === height, "dimensions");
  requireMatch(rate(video.avg_frame_rate) === fps && rate(video.r_frame_rate) === fps, "cadence");
  for (const count of [video.nb_frames, video.nb_read_frames]) {
    if (count != null && count !== "N/A") requireMatch(+count === config.duration * fps, "nombre d’images");
  }
  for (const track of [info.format, video, audio]) {
    requireMatch(Math.abs(+track.duration - config.duration) <= 0.05, "durée");
    requireMatch(Math.abs(+track.start_time) <= 0.025, "début de piste");
  }
  return { format: info.format, video, audio };
}

export async function validateMP4(path, config, signal) {
  const raw = await run("ffprobe", ["-v", "error", "-count_frames", "-show_entries",
    "format=format_name,duration,start_time,size,bit_rate:stream=codec_type,codec_name,pix_fmt,width,height,r_frame_rate,avg_frame_rate,nb_frames,nb_read_frames,sample_rate,channels,start_time,duration",
    "-of", "json", path], { signal });
  const result = checkStreams(JSON.parse(raw), config);
  if (!await fastStart(path)) throw Error("MP4 sans faststart");
  await run("ffmpeg", [...base, "-i", path, "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"], { signal });
  return { ...result, faststart: true, fullyDecoded: true };
}
