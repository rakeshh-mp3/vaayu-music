# Vaayu Music — Complete App Package (Web + Backend + Android)

## Folder Contents
- `src/` — React + Vite + TypeScript frontend (Deep Black & Electric Blue UI)
- `public/` — PWA manifest, Service Worker, icons, and album covers
- `dist/` — Pre-built production web bundle
- `server/` — Node.js + Express + WebSocket (`ws`) backend & Google Drive API v3 integration
- `android/` — Capacitor Android native project
- `Vaayu-Music.apk` — Ready-to-install compact Android APK (1.5 MB)

## Quick Start on PC
1. Install **Node.js 22 LTS**
2. Open terminal inside this `vaayu/` folder and run:
   ```bash
   npm install
   npm --prefix server install
   npm run build
   npm run server:build
   npm start
   ```
3. Open Chrome at `http://localhost:4000`
4. Click **Setup Owner** (top-right) to create your Owner Admin account.
5. For sample audio playback before connecting Google Drive, unzip `vaayu-sample-audio.zip` into `server/data/media/` (or upload songs via **Admin Panel → Songs & Podcasts** or connect **Google Drive** in **Admin Panel → Google Drive**).
6. To connect Android phone (same Wi-Fi): install `Vaayu-Music.apk`, tap the **Server icon** in top bar, enter `http://YOUR_PC_IP:4000`, and tap **Test & Save**.

## Google Drive OAuth Setup
Copy `server/.env.example` to `server/.env` if configuring via environment variables (never commit `.env`, `server/data/secret.key`, or `server/data/drive-auth.json`).
- Redirect URI (local): `http://localhost:4000/api/admin/drive/callback`
- Scopes: `drive.readonly`, `userinfo.email`
