import zlib from "zlib";
import fs from "fs";

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = parseInt(clean.length === 6 ? clean : "00A3FF", 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function clamp(v: number, min = 0, max = 255): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

/**
 * Generates a crisp 256x256 PNG album cover with deep OLED black gradients,
 * electric-blue glows, and geometric soundwave rings (compatible with Android
 * Media3 lock-screen notifications & Coil image loader).
 */
export function generateCoverPng(
  filePath: string,
  primaryHex: string,
  secondaryHex: string,
  seedOffset: number
): void {
  const w = 256;
  const h = 256;
  const [r1, g1, b1] = hexToRgb(primaryHex);
  const [r2, g2, b2] = hexToRgb(secondaryHex);

  const raw = Buffer.alloc(h * (1 + w * 3));
  const cx1 = w * (0.28 + ((seedOffset * 17) % 44) / 100);
  const cy1 = h * (0.3 + ((seedOffset * 23) % 40) / 100);
  const cx2 = w * (0.72 - ((seedOffset * 13) % 35) / 100);
  const cy2 = h * (0.7 - ((seedOffset * 19) % 35) / 100);
  const center = w / 2;

  for (let y = 0; y < h; y++) {
    const rowStart = y * (1 + w * 3);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < w; x++) {
      const idx = rowStart + 1 + x * 3;
      const d1 = Math.hypot(x - cx1, y - cy1) / w;
      const d2 = Math.hypot(x - cx2, y - cy2) / w;
      const dc = Math.hypot(x - center, y - center) / w;

      const glow1 = Math.exp(-d1 * d1 * 6.5);
      const glow2 = Math.exp(-d2 * d2 * 7.2);

      // Subtle vinyl / soundwave concentric rings
      const ringFreq = 32 + (seedOffset % 5) * 6;
      const ring = Math.max(0, Math.sin(dc * ringFreq)) * 0.14 * Math.exp(-dc * 1.9);

      // Diagonal equalizer bars accent at bottom
      let eqBoost = 0;
      const barCount = 11;
      const barX = x / w;
      const barIdx = Math.floor(barX * barCount);
      const localX = (barX * barCount) - barIdx;
      if (localX > 0.22 && localX < 0.78 && barIdx >= 1 && barIdx < barCount - 1) {
        const barH = 0.12 + 0.22 * (0.5 + 0.5 * Math.sin(barIdx * 1.7 + seedOffset));
        const yFromBottom = (h - y) / h;
        if (yFromBottom < barH && yFromBottom > 0.05) {
          eqBoost = 0.42 * (1 - yFromBottom / barH * 0.35);
        }
      }

      // Base OLED black-indigo canvas
      const vignette = Math.max(0.25, 1 - dc * 0.95);
      let r = (8 + r1 * glow1 * 0.85 + r2 * glow2 * 0.55 + r1 * ring + r1 * eqBoost) * vignette;
      let g = (11 + g1 * glow1 * 0.85 + g2 * glow2 * 0.55 + g1 * ring + g1 * eqBoost) * vignette;
      let b = (22 + b1 * glow1 * 0.95 + b2 * glow2 * 0.65 + b1 * ring + b2 * eqBoost) * vignette;

      // Crisp inner ring emblem
      const emblemDist = Math.abs(dc - 0.21);
      if (emblemDist < 0.012) {
        const blend = 1 - emblemDist / 0.012;
        r += (220 - r) * blend * 0.85;
        g += (240 - g) * blend * 0.85;
        b += (255 - b) * blend * 0.85;
      }

      raw[idx] = clamp(r);
      raw[idx + 1] = clamp(g);
      raw[idx + 2] = clamp(b);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const compressed = zlib.deflateSync(raw, { level: 6 });
  const png = Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
}

export interface SynthRecipe {
  durationSec: number;
  bpm: number;
  rootHz: number;
  scaleIntervals: number[];
  style: "romantic" | "bhojpuri" | "electronic" | "folk" | "podcast";
  seed: number;
}

/**
 * Generates a real playable stereo-feel 22050Hz 16-bit PCM WAV track
 * with chord pads, warm bassline, melodic lead, and rhythmic pulse so
 * streaming, HTTP Range seeking, offline downloads, and Party Mode work
 * immediately out of the box.
 */
export function generateTrackWav(filePath: string, recipe: SynthRecipe): number {
  const sampleRate = 22050;
  const numChannels = 1;
  const bitsPerSample = 16;
  const totalSamples = sampleRate * recipe.durationSec;
  const dataSize = totalSamples * numChannels * (bitsPerSample / 8);

  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buf.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  const noteFreq = (semis: number) => recipe.rootHz * Math.pow(2, semis / 12);
  const beatDur = 60 / recipe.bpm;
  const chords = [
    [0, 3, 7],
    [5, 8, 12],
    [7, 10, 14],
    [3, 7, 10],
  ];

  // Pseudo-random deterministic melody sequence
  const melodyLen = 16;
  const melody: number[] = [];
  let state = (recipe.seed + 13) * 1103515245;
  for (let i = 0; i < melodyLen; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const pick = state % recipe.scaleIntervals.length;
    melody.push(recipe.scaleIntervals[pick] + (i % 7 === 0 ? 12 : 0));
  }

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beatPos = t / beatDur;
    const beatIdx = Math.floor(beatPos);
    const beatFrac = beatPos - beatIdx;
    const barIdx = Math.floor(beatIdx / 4);
    const chord = chords[barIdx % chords.length];

    // Smooth fade-in and fade-out
    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, (recipe.durationSec - t) / 1.5);
    const masterEnv = fadeIn * fadeOut;

    let sample = 0;

    if (recipe.style === "podcast") {
      // Calm ambient lo-fi studio bed for podcast episodes
      const pad =
        Math.sin(2 * Math.PI * noteFreq(chord[0] - 12) * t) * 0.16 +
        Math.sin(2 * Math.PI * noteFreq(chord[1] - 12) * t) * 0.1 +
        Math.sin(2 * Math.PI * noteFreq(chord[2] - 12) * t) * 0.08;
      const pulse = Math.exp(-beatFrac * 3.5) * Math.sin(2 * Math.PI * noteFreq(12) * t) * 0.07;
      // Gentle rhythmic chime mimicking spoken cadence marker
      const chimeIdx = beatIdx % 8;
      const chime =
        chimeIdx === 0 || chimeIdx === 4
          ? Math.exp(-beatFrac * 5.0) * Math.sin(2 * Math.PI * noteFreq(chord[2]) * t) * 0.11
          : 0;
      sample = (pad + pulse + chime) * (0.75 + 0.15 * Math.sin(t * 0.6));
    } else {
      // Warm pad chord
      const padGain = recipe.style === "romantic" ? 0.11 : 0.08;
      const pad =
        (Math.sin(2 * Math.PI * noteFreq(chord[0]) * t) +
          Math.sin(2 * Math.PI * noteFreq(chord[1]) * t) * 0.75 +
          Math.sin(2 * Math.PI * noteFreq(chord[2]) * t) * 0.65) *
        padGain;

      // Bassline
      const bassHz = noteFreq(chord[0] - 12);
      const bassEnv = recipe.style === "electronic" ? Math.exp(-beatFrac * 2.4) : 0.6 + 0.4 * Math.exp(-beatFrac * 1.8);
      const bass = (Math.sin(2 * Math.PI * bassHz * t) + 0.25 * Math.sin(4 * Math.PI * bassHz * t)) * 0.18 * bassEnv;

      // Lead melody
      const noteStep = Math.floor(beatPos * (recipe.style === "bhojpuri" ? 2 : 1));
      const stepDur = recipe.style === "bhojpuri" ? beatDur / 2 : beatDur;
      const localT = t % stepDur;
      const melHz = noteFreq(melody[noteStep % melody.length]);
      const melEnv = Math.exp(-localT * (recipe.style === "folk" ? 3.2 : 2.3)) * Math.min(1, localT / 0.015);
      const vibrato = recipe.style === "romantic" || recipe.style === "folk" ? 1 + 0.004 * Math.sin(2 * Math.PI * 5.2 * t) : 1;
      const lead =
        (Math.sin(2 * Math.PI * melHz * vibrato * t) +
          0.3 * Math.sin(4 * Math.PI * melHz * vibrato * t) * Math.exp(-localT * 4)) *
        0.24 *
        melEnv;

      // Kick drum / tabla-like thump
      let kick = 0;
      if (recipe.style === "electronic" || recipe.style === "bhojpuri") {
        const kickPitch = 52 + 110 * Math.exp(-beatFrac * 22);
        kick = Math.sin(2 * Math.PI * kickPitch * beatFrac * beatDur) * Math.exp(-beatFrac * 9.5) * 0.28;
      } else if (beatIdx % 2 === 0) {
        const kickPitch = 65 + 75 * Math.exp(-beatFrac * 16);
        kick = Math.sin(2 * Math.PI * kickPitch * beatFrac * beatDur) * Math.exp(-beatFrac * 8.0) * 0.18;
      }

      // Soft hi-hat / shaker texture
      const hatStep = (beatPos * 2) % 1;
      const pseudoNoise = Math.sin(i * 12.9898) * 43758.5453;
      const noise = (pseudoNoise - Math.floor(pseudoNoise)) * 2 - 1;
      const hat = recipe.style === "electronic" || recipe.style === "bhojpuri"
        ? noise * Math.exp(-hatStep * 28) * 0.055
        : noise * Math.exp(-hatStep * 36) * 0.025;

      sample = pad + bass + lead + kick + hat;
    }

    const clipped = Math.max(-0.95, Math.min(0.95, sample * masterEnv));
    buf.writeInt16LE(Math.round(clipped * 32767), 44 + i * 2);
  }

  fs.writeFileSync(filePath, buf);
  return buf.length;
}
