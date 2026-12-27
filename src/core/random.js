// Seeds are case-sensitive text. Preserve leading zeros for copy/paste.
export function normalizeSeed(value) {
  return String(value ?? "").trim().normalize("NFC");
}

export function generateSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0].toString(10);
}

export function resolveSeed(value) {
  return normalizeSeed(value) || generateSeed();
}

// FNV-1a over UTF-16 code units, then Mulberry32. One closure per stream.
export function createRandom(seed, stream = "physics") {
  const key = stream + ":" + normalizeSeed(seed);
  let state = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    state = Math.imul(state ^ key.charCodeAt(i), 0x01000193);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
