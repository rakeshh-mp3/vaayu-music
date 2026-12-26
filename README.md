# SANGEET SATHI – Android Music Streaming App & Cloud Backend

**SANGEET SATHI** is an Android-first native music streaming application (Kotlin, Jetpack Compose, Material 3, Media3 ExoPlayer & `MediaSessionService`) connected to a standalone **Node.js + Express + TypeScript** cloud backend with REST APIs, HTTP Byte-Range audio streaming, WebSocket Music Party Mode, and server-side Google Drive integration.

---

## Architecture

```
Android APK (Kotlin + Jetpack Compose + Media3 ExoPlayer)
  ├── Background playback, media notification & lock-screen controls
  ├── Offline downloads (app-private storage, automatic offline fallback)
  ├── Real-time WebSocket Party Mode client (2–4 phones, 6-char room code)
  └── Admin Dashboard (stats, catalog, manual ads, users, Google Drive sync)
          │
          │  HTTPS REST + WSS WebSockets (no localhost dependency)
          ▼
Standalone Cloud Backend (Node.js 22 + Express + TypeScript + ws)
  ├── /api/auth/*      Scrypt password hashing + JWT + RBAC (user / admin)
  ├── /api/home        Featured, Categories, Albums, Artists, Recommendations, Ads
  ├── /api/stream/:id  HTTP 206 Byte-Range audio proxy (Cloud Volume & Google Drive)
  ├── /api/cover/:id   PNG album covers for player & Android lock-screen art
  ├── /api/library/*   Cloud-synced Favourites, Recently Played & Playlists CRUD
  ├── /api/party/*     Create/Join room REST + /ws/party WebSocket sync server
  ├── /api/admin/*     Role-protected stats, songs, categories, users, ads, GDrive
  └── Persistent Data  SQLite (WAL mode) + audio/cover storage volume (/app/data)
```

---

## Project Layout

- `android/` — Native Android app (signed release APK builds to `android/app/build/outputs/apk/release/app-release.apk`)
- `backend/` — Standalone cloud backend (`Dockerfile`, `render.yaml`, `railway.json`, `.env.example`, smoke test)

---

## 1. Deploy the Cloud Backend (Independent of Your PC)

Choose any cloud host below so the Android app works 24/7 even when your computer is turned off:

### Option A: Render (includes persistent disk blueprint)
1. Push `sangeet-sathi/backend` to a GitHub repository.
2. On Render, click **New → Blueprint** and select `backend/render.yaml`.
3. Set environment variables:
   - `ADMIN_EMAIL` (e.g. `admin@sangeetsathi.cloud`)
   - `ADMIN_PASSWORD` (strong password)
   - `PUBLIC_BASE_URL` (your deployed `https://...onrender.com` URL)
4. Verify `GET https://<your-url>/api/health` returns `{ "status": "ok" }`.

### Option B: Railway
1. Connect the repo root as `backend/` (uses `railway.json` + `Dockerfile`).
2. Attach a persistent volume mounted at `/app/data`.
3. Configure the environment variables from `backend/.env.example`.

### Option C: Google Cloud Run / Docker VPS
```bash
cd backend
docker build -t sangeet-sathi-backend .
docker run -d --name sangeet-sathi -p 4000:4000 \
  -v sangeet-data:/app/data \
  --env-file .env \
  sangeet-sathi-backend
```

> **Note:** On first boot, the backend automatically seeds 5 categories (*Hindi Songs*, *Bhojpuri Songs*, *English Songs*, *Regional Songs*, *Podcasts*), 14 playable audio tracks with PNG album covers, 2 featured playlists, 1 active manual ad, and the admin account so the app is immediately testable before importing your own MP3 library.

---

## 2. Configure Google Drive Integration (Server-Side Only)

**Google OAuth credentials are NEVER embedded in the Android APK.** All Drive tokens remain strictly on the backend server.

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the **Google Drive API**.
2. Configure the OAuth consent screen and create an **OAuth 2.0 Client ID (Web application)**.
3. Add the Authorized Redirect URI:
   ```
   https://<your-cloud-backend-url>/api/admin/gdrive/callback
   ```
4. Set these environment variables on your cloud backend:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_REDIRECT_URI=https://<your-cloud-backend-url>/api/admin/gdrive/callback`
5. In the Android app:
   - Log in as **Admin** → **Profile** → **Admin Dashboard** → **GDrive** tab.
   - Tap **Connect Drive** to complete Google OAuth in the browser.
   - Return to the app, tap **Load Folders**, pick your music folder, and tap **Sync**.
   - Audio files named `Artist - Album - Title.mp3` (or `Artist - Title.mp3`) are automatically parsed with metadata and streamed securely through `/api/stream/:id` with HTTP Range seeking.

---

## 3. Connect & Rebuild the Android APK

You can point the pre-built APK to your live cloud backend in two ways:

1. **Directly inside the app (no rebuild needed):**
   - On the Sign-In screen (or **Profile → Cloud Data Centre Endpoint**), tap **Edit**, paste your live `https://...` backend URL, tap **Test Connection**, and save.
2. **Baked into a new APK build:**
   ```bash
   cd android
   gradle assembleRelease -PCLOUD_API_URL=https://your-live-backend.example.com
   ```

The signed APK is output to:
```
android/app/build/outputs/apk/release/app-release.apk
```

---

## 4. Install & Test on a Real Android Phone

1. Transfer `app-release.apk` to your Android phone (USB, Drive, or messaging).
2. Enable **Install from Unknown Sources** for your file manager when prompted and install **SANGEET SATHI**.
3. Open the app, grant **Notifications** permission (Android 13+) for the media notification and lock-screen controls.
4. Test checklist:
   - Sign in or register a new cloud account (admin default from env: `ADMIN_EMAIL` / `ADMIN_PASSWORD`).
   - Play a song, lock the phone → verify background audio, notification shade controls, and lock-screen play/pause/next/previous/seek.
   - Tap the download icon → disconnect Wi-Fi/mobile data → play the song from **Library → Downloads**.
   - Open **Music Party Mode** on 2–4 Android phones: Phone A taps **Create Party Room**, Phones B–D enter the 6-character code and tap **Join** → verify play, pause, seek, and track switches sync live.
   - Log in as Admin → open **Admin Dashboard** to inspect stats, feature/delete tracks, add categories, publish manual ads, manage user roles, and sync Google Drive.

---

## 5. Run Backend Tests Locally

```bash
cd backend
npm install
npm run build
PORT=4199 DATA_DIR=/tmp/ss-test node dist/index.js &
TEST_BASE_URL=http://127.0.0.1:4199 npm run test:smoke
```
