import { Input, BlobSource, WEBM, VideoSampleSink, AudioSampleSink } from "mediabunny";

// Decode both tracks to exhaustion, not just container metadata.
export async function inspectVideo(blob, fps) {
  const input = new Input({ source: new BlobSource(blob), formats: [WEBM] });
  try {
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    const result = {
      video: await video.getCodec(), audio: await audio.getCodec(),
      duration: await input.computeDuration(), frames: 0, audioBlocks: 0, maxError: 0,
    };
    for await (const frame of new VideoSampleSink(video).samples()) {
      try {
        result.width = frame.displayWidth;
        result.height = frame.displayHeight;
        result.maxError = Math.max(result.maxError, Math.abs(frame.timestamp - result.frames / fps));
        if (result.frames === fps * 2) {
          const canvas = document.createElement("canvas");
          canvas.width = result.width;
          canvas.height = result.height;
          frame.draw(canvas.getContext("2d"), 0, 0);
          result.png = canvas.toDataURL();
          const thumb = document.createElement("canvas");
          thumb.width = 270;
          thumb.height = 480;
          thumb.getContext("2d").drawImage(canvas, 0, 0, 270, 480);
          result.thumb = thumb.toDataURL();
        }
        result.frames++;
      } finally { frame.close(); }
    }
    for await (const block of new AudioSampleSink(audio).samples()) {
      result.audioBlocks++;
      result.audioEnd = block.timestamp + block.duration;
      block.close();
    }
    return result;
  } finally { input.dispose(); }
}
