import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SERVER_ROOT = path.resolve(__dirname, '..');
export const PROJECT_ROOT = path.resolve(SERVER_ROOT, '..');
export const DATA_DIR = path.join(SERVER_ROOT, 'data');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
export const COVERS_DIR = path.join(DATA_DIR, 'covers');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const PUBLIC_COVERS_DIR = path.join(PROJECT_ROOT, 'public', 'covers');
export const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
export const DB_PATH = path.join(DATA_DIR, 'db.json');
export const DRIVE_AUTH_PATH = path.join(DATA_DIR, 'drive-auth.json');
const SECRET_KEY_PATH = path.join(DATA_DIR, 'secret.key');

for (const dir of [DATA_DIR, MEDIA_DIR, COVERS_DIR, UPLOADS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

function loadOrCreateSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 24) {
    return process.env.SESSION_SECRET.trim();
  }
  if (fs.existsSync(SECRET_KEY_PATH)) {
    const existing = fs.readFileSync(SECRET_KEY_PATH, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(SECRET_KEY_PATH, generated, { mode: 0o600 });
  return generated;
}

export const CONFIG = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  sessionSecret: loadOrCreateSecret(),
  corsOrigins: (
    process.env.CORS_ORIGINS ||
    'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4000,http://127.0.0.1:4000,https://localhost,capacitor://localhost,http://localhost'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  ownerEmail: process.env.OWNER_EMAIL?.trim().toLowerCase() || '',
  ownerPassword: process.env.OWNER_PASSWORD || '',
  ownerName: process.env.OWNER_NAME?.trim() || 'Owner',
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID?.trim() || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || '',
    redirectUri: process.env.GOOGLE_REDIRECT_URI?.trim() || 'http://localhost:4000/api/admin/drive/callback',
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN?.trim() || '',
    rootFolderId: process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID?.trim() || '',
    serviceAccountJson: process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() || '',
  },
};
