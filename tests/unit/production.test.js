import { expect, test } from "vitest";
import { outputParts } from "../../scripts/paths.mjs";
import { checkStreams, run } from "../../scripts/media.mjs";
import config from "../../examples/plinko-fullhd30.json";

test.each(["../video.mp4", "renders/../secret.mp4", "renders/./video.mp4", "/renders/a.mp4",
  "renders/C:/out.mp4", "renders\\..\\x.mp4", "renders/NUL.mp4", "renders/a.mp4:stream",
  "renders/CON/file.mp4", "renders/out.webm", "out.mp4", "renders/dir./file.mp4",
  "renders/a;echo.mp4", "renders//x.mp4"])("refus du chemin %s", name => {
  expect(() => outputParts(name)).toThrow();
});

test("sous-répertoires et espaces", () => {
  expect(outputParts("renders\\essais\\démo 01.mp4")).toEqual(["renders", "essais", "démo 01.mp4"]);
  expect(() => run("programme-inconnu", [])).toThrow();
});

const timing = { start_time: "0", duration: "5" };
const probe = {
  format: { ...timing, format_name: "mov,mp4" },
  streams: [
    { ...timing, codec_type: "video", codec_name: "h264", pix_fmt: "yuv420p",
      width: 1080, height: 1920, avg_frame_rate: "30/1", r_frame_rate: "30/1", nb_frames: "150" },
    { ...timing, codec_type: "audio", codec_name: "aac", channels: 2, sample_rate: "48000" },
  ],
};

test("FFprobe avec ou sans comptage disponible", () => {
  expect(checkStreams(probe, config).video.nb_frames).toBe("150");
  const data = structuredClone(probe);
  delete data.streams[0].nb_frames;
  expect(checkStreams(data, config).audio.codec_name).toBe("aac");
  data.streams.pop();
  expect(() => checkStreams(data, config)).toThrow(/AAC/);
});

test.each([[0, "codec_name", "vp8"], [1, "codec_name", "opus"], [0, "width", 540],
  [0, "height", 960], [0, "pix_fmt", "yuv444p"], [0, "avg_frame_rate", "60/1"],
  [0, "nb_frames", "149"], [0, "nb_read_frames", "148"], [1, "duration", "4"],
  [1, "start_time", 0.3]])("FFprobe refuse piste %d et %s incorrect", (i, prop, value) => {
  const data = structuredClone(probe);
  data.streams[i][prop] = value;
  expect(() => checkStreams(data, config)).toThrow(/MP4 invalide/);
});
