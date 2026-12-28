import { defineConfig } from "vite";

// Temporary WebM files can be exclusively locked by the Windows encoder.
export default defineConfig({
  server: { watch: { ignored: ["**/renders/**"] } },
});
