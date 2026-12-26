import path from "path";
import fs from "fs";
import crypto from "crypto";
import { config } from "./config";
import { db } from "./db";
import { hashPassword } from "./auth";
import { generateCoverPng, generateTrackWav, SynthRecipe } from "./mediaAssets";

interface SeedTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  categoryId: string;
  language: string;
  releaseYear: number;
  isFeatured: boolean;
  playCount: number;
  colors: [string, string];
  recipe: SynthRecipe;
}

const SEED_CATEGORIES = [
  {
    id: "cat-hindi",
    name: "Hindi Songs",
    slug: "hindi-songs",
    description: "Bollywood hits, soulful romantic melodies & indie Hindi grooves.",
    accentColor: "#00A3FF",
    sortOrder: 1,
  },
  {
    id: "cat-bhojpuri",
    name: "Bhojpuri Songs",
    slug: "bhojpuri-songs",
    description: "High-energy Bhojpuri beats, festive anthems & folk classics.",
    accentColor: "#2979FF",
    sortOrder: 2,
  },
  {
    id: "cat-english",
    name: "English Songs",
    slug: "english-songs",
    description: "Global pop, electronic chill & late-night synthwave.",
    accentColor: "#00E5FF",
    sortOrder: 3,
  },
  {
    id: "cat-regional",
    name: "Regional Songs",
    slug: "regional-songs",
    description: "Punjabi, Tamil, Telugu, Marathi & Bengali favorites.",
    accentColor: "#536DFE",
    sortOrder: 4,
  },
  {
    id: "cat-podcasts",
    name: "Podcasts",
    slug: "podcasts",
    description: "Tech talks, music stories, motivation & daily briefings.",
    accentColor: "#40C4FF",
    sortOrder: 5,
  },
];

const SEED_TRACKS: SeedTrack[] = [
  {
    id: "song-raat-electric",
    title: "Raat Electric",
    artist: "Aarav Malhotra",
    album: "Midnight Metro",
    categoryId: "cat-hindi",
    language: "Hindi",
    releaseYear: 2026,
    isFeatured: true,
    playCount: 18420,
    colors: ["#00A3FF", "#2962FF"],
    recipe: { durationSec: 26, bpm: 92, rootHz: 220, scaleIntervals: [0, 2, 3, 5, 7, 8, 10], style: "romantic", seed: 1 },
  },
  {
    id: "song-dil-ki-tarang",
    title: "Dil Ki Tarang",
    artist: "Ananya Verma",
    album: "Nile Aasmaan",
    categoryId: "cat-hindi",
    language: "Hindi",
    releaseYear: 2026,
    isFeatured: true,
    playCount: 14210,
    colors: ["#00E5FF", "#1E88E5"],
    recipe: { durationSec: 24, bpm: 84, rootHz: 246.94, scaleIntervals: [0, 2, 4, 5, 7, 9, 11], style: "romantic", seed: 2 },
  },
  {
    id: "song-baarish-neon",
    title: "Baarish & Neon Lights",
    artist: "Kabir Sen",
    album: "Mumbai Rain Tapes",
    categoryId: "cat-hindi",
    language: "Hindi",
    releaseYear: 2025,
    isFeatured: false,
    playCount: 9540,
    colors: ["#2979FF", "#00B0FF"],
    recipe: { durationSec: 22, bpm: 98, rootHz: 196, scaleIntervals: [0, 2, 3, 5, 7, 10], style: "folk", seed: 3 },
  },
  {
    id: "song-banaras-beat",
    title: "Banaras Ghat Beat",
    artist: "Ravi Yadav",
    album: "Purvanchal Pulse",
    categoryId: "cat-bhojpuri",
    language: "Bhojpuri",
    releaseYear: 2026,
    isFeatured: true,
    playCount: 22150,
    colors: ["#00B0FF", "#651FFF"],
    recipe: { durationSec: 25, bpm: 124, rootHz: 261.63, scaleIntervals: [0, 2, 4, 7, 9], style: "bhojpuri", seed: 4 },
  },
  {
    id: "song-patna-party",
    title: "Patna Party Night",
    artist: "Kunal Raj",
    album: "Desi DJ Vol. 4",
    categoryId: "cat-bhojpuri",
    language: "Bhojpuri",
    releaseYear: 2026,
    isFeatured: false,
    playCount: 16890,
    colors: ["#2979FF", "#00E5FF"],
    recipe: { durationSec: 24, bpm: 132, rootHz: 293.66, scaleIntervals: [0, 2, 4, 5, 7, 9], style: "bhojpuri", seed: 5 },
  },
  {
    id: "song-sapna-gaav",
    title: "Gaon Ke Sapne",
    artist: "Priya Pandey",
    album: "Mitti Di Khushboo",
    categoryId: "cat-bhojpuri",
    language: "Bhojpuri",
    releaseYear: 2025,
    isFeatured: false,
    playCount: 8320,
    colors: ["#448AFF", "#00897B"],
    recipe: { durationSec: 23, bpm: 108, rootHz: 233.08, scaleIntervals: [0, 2, 4, 7, 9], style: "folk", seed: 6 },
  },
  {
    id: "song-horizon-drive",
    title: "Horizon Overdrive",
    artist: "Nova Pulse",
    album: "Electric Skies",
    categoryId: "cat-english",
    language: "English",
    releaseYear: 2026,
    isFeatured: true,
    playCount: 25400,
    colors: ["#00E5FF", "#3D5AFE"],
    recipe: { durationSec: 26, bpm: 118, rootHz: 220, scaleIntervals: [0, 3, 5, 7, 10], style: "electronic", seed: 7 },
  },
  {
    id: "song-midnight-echo",
    title: "Midnight Echoes",
    artist: "Maya Collins",
    album: "After Hours",
    categoryId: "cat-english",
    language: "English",
    releaseYear: 2026,
    isFeatured: false,
    playCount: 13100,
    colors: ["#00A3FF", "#7C4DFF"],
    recipe: { durationSec: 24, bpm: 104, rootHz: 207.65, scaleIntervals: [0, 2, 3, 5, 7, 8, 10], style: "electronic", seed: 8 },
  },
  {
    id: "song-starlight-run",
    title: "Starlight Runner",
    artist: "Liam & Kai",
    album: "Blue Frequency",
    categoryId: "cat-english",
    language: "English",
    releaseYear: 2025,
    isFeatured: false,
    playCount: 11700,
    colors: ["#40C4FF", "#1A237E"],
    recipe: { durationSec: 23, bpm: 126, rootHz: 246.94, scaleIntervals: [0, 2, 5, 7, 9], style: "electronic", seed: 9 },
  },
  {
    id: "song-chennai-breeze",
    title: "Marina Breeze",
    artist: "Karthik Subramanian",
    album: "Coastal Rhythms",
    categoryId: "cat-regional",
    language: "Tamil",
    releaseYear: 2026,
    isFeatured: true,
    playCount: 15630,
    colors: ["#536DFE", "#00E5FF"],
    recipe: { durationSec: 25, bpm: 96, rootHz: 261.63, scaleIntervals: [0, 1, 4, 5, 7, 8, 11], style: "folk", seed: 10 },
  },
  {
    id: "song-punjab-vibes",
    title: "Amritsar Highway",
    artist: "Harpreet Gill",
    album: "GT Road Stories",
    categoryId: "cat-regional",
    language: "Punjabi",
    releaseYear: 2026,
    isFeatured: false,
    playCount: 19240,
    colors: ["#2979FF", "#00ACC1"],
    recipe: { durationSec: 24, bpm: 120, rootHz: 293.66, scaleIntervals: [0, 2, 4, 7, 9], style: "bhojpuri", seed: 11 },
  },
  {
    id: "song-kolkata-twilight",
    title: "Hooghly Twilight",
    artist: "Ishita Banerjee",
    album: "Bengal Unplugged",
    categoryId: "cat-regional",
    language: "Bengali",
    releaseYear: 2025,
    isFeatured: false,
    playCount: 7940,
    colors: ["#3D5AFE", "#4FC3F7"],
    recipe: { durationSec: 22, bpm: 88, rootHz: 196, scaleIntervals: [0, 2, 4, 7, 9, 11], style: "romantic", seed: 12 },
  },
  {
    id: "pod-future-audio",
    title: "Ep. 14 — Building Cloud Music Apps",
    artist: "Tech Sathi Daily",
    album: "Creator Blueprint",
    categoryId: "cat-podcasts",
    language: "English / Hindi",
    releaseYear: 2026,
    isFeatured: false,
    playCount: 6420,
    colors: ["#40C4FF", "#0D47A1"],
    recipe: { durationSec: 28, bpm: 72, rootHz: 174.61, scaleIntervals: [0, 3, 5, 7, 10], style: "podcast", seed: 13 },
  },
  {
    id: "pod-indie-stories",
    title: "Ep. 09 — Stories Behind Indie Hits",
    artist: "Sur & Kahani",
    album: "Studio Sessions",
    categoryId: "cat-podcasts",
    language: "Hindi",
    releaseYear: 2026,
    isFeatured: false,
    playCount: 5180,
    colors: ["#00B0FF", "#283593"],
    recipe: { durationSec: 26, bpm: 76, rootHz: 196, scaleIntervals: [0, 2, 4, 7, 9], style: "podcast", seed: 14 },
  },
];

export function seedDatabase(): void {
  const now = new Date().toISOString();

  // 1. Seed Admin user if absent
  const existingAdmin = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(config.adminEmail);
  let adminId: string;
  if (!existingAdmin) {
    adminId = "user-admin-root";
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, avatar_color, device_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', '#00A3FF', 1, ?, ?)`
    ).run(adminId, config.adminName, config.adminEmail, hashPassword(config.adminPassword), now, now);
  } else {
    adminId = String(existingAdmin.id);
  }

  // 2. Seed categories
  const insertCat = db.prepare(
    `INSERT OR IGNORE INTO categories (id, name, slug, description, accent_color, sort_order)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const cat of SEED_CATEGORIES) {
    insertCat.run(cat.id, cat.name, cat.slug, cat.description, cat.accentColor, cat.sortOrder);
  }

  // 3. Seed starter playable tracks (only if catalog is empty)
  const songCountRow = db.prepare("SELECT COUNT(*) AS count FROM songs").get();
  const existingCount = Number(songCountRow?.count || 0);
  if (existingCount === 0) {
    const insertSong = db.prepare(
      `INSERT INTO songs (
        id, title, artist, album, category_id, duration_sec, language, release_year,
        source_type, storage_key, gdrive_file_id, mime_type, file_size_bytes,
        cover_key, is_featured, play_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'cloud_storage', ?, NULL, 'audio/wav', ?, ?, ?, ?, ?)`
    );

    for (const track of SEED_TRACKS) {
      const audioKey = `${track.id}.wav`;
      const coverKey = `${track.id}.png`;
      const audioPath = path.join(config.audioDir, audioKey);
      const coverPath = path.join(config.coversDir, coverKey);

      let fileSize = 0;
      if (!fs.existsSync(audioPath)) {
        fileSize = generateTrackWav(audioPath, track.recipe);
      } else {
        fileSize = fs.statSync(audioPath).size;
      }

      if (!fs.existsSync(coverPath)) {
        generateCoverPng(coverPath, track.colors[0], track.colors[1], track.recipe.seed);
      }

      insertSong.run(
        track.id,
        track.title,
        track.artist,
        track.album,
        track.categoryId,
        track.recipe.durationSec,
        track.language,
        track.releaseYear,
        audioKey,
        fileSize,
        coverKey,
        track.isFeatured ? 1 : 0,
        track.playCount,
        now
      );
    }

    // Seed two featured public playlists
    const pl1 = "pl-electric-nights";
    const pl2 = "pl-desi-party";
    db.prepare(
      `INSERT OR IGNORE INTO playlists (id, user_id, name, description, cover_url, is_public, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(pl1, adminId, "Electric Nights", "High-contrast late-night Hindi & English synths.", "/api/cover/song-raat-electric", now, now);
    db.prepare(
      `INSERT OR IGNORE INTO playlists (id, user_id, name, description, cover_url, is_public, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(pl2, adminId, "Desi Party Mix", "Non-stop Bhojpuri, Punjabi & Bollywood dance beats.", "/api/cover/song-banaras-beat", now, now);

    const addPs = db.prepare(
      `INSERT OR IGNORE INTO playlist_songs (playlist_id, song_id, position, added_at) VALUES (?, ?, ?, ?)`
    );
    ["song-raat-electric", "song-horizon-drive", "song-dil-ki-tarang", "song-midnight-echo"].forEach((s, i) =>
      addPs.run(pl1, s, i, now)
    );
    ["song-banaras-beat", "song-patna-party", "song-punjab-vibes", "song-baarish-neon"].forEach((s, i) =>
      addPs.run(pl2, s, i, now)
    );
  }

  // 4. Seed one manual ad banner if none exist
  const adCountRow = db.prepare("SELECT COUNT(*) AS count FROM manual_ads").get();
  if (Number(adCountRow?.count || 0) === 0) {
    db.prepare(
      `INSERT INTO manual_ads (id, title, subtitle, cta_text, cta_url, accent_color, is_active, impressions, clicks, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1420, 96, ?)`
    ).run(
      `ad-${crypto.randomUUID().slice(0, 8)}`,
      "Host a Live Music Party",
      "Sync up to 4 Android phones in real time with a 6-digit party code.",
      "Start Party",
      "sangeetsathi://party",
      "#00A3FF",
      now
    );
  }
}
