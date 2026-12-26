import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import crypto from "crypto";

dotenv.config();

const dataDir = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
const audioDir = path.join(dataDir, "audio");
const coversDir = path.join(dataDir, "covers");
const secretFile = path.join(dataDir, ".jwt_secret");

for (const dir of [dataDir, audioDir, coversDir]) {
  fs.mkdirSync(dir, { recursive: true });
}

function resolveJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  if (fs.existsSync(secretFile)) {
    const existing = fs.readFileSync(secretFile, "utf8").trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(48).toString("hex");
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

export const config = {
  port: Number(process.env.PORT || 4000),
  host: process.env.HOST || "0.0.0.0",
  nodeEnv: process.env.NODE_ENV || "development",
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || "").replace(/\/+$/, ""),
  dataDir,
  audioDir,
  coversDir,
  dbPath: process.env.SQLITE_PATH || path.join(dataDir, "sangeet-sathi.db"),
  jwtSecret: resolveJwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "30d",
  adminEmail: (process.env.ADMIN_EMAIL || "admin@sangeetsathi.cloud").toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || "SangeetAdmin@2026",
  adminName: process.env.ADMIN_NAME || "Sangeet Sathi Admin",
  // Google Drive OAuth credentials stay STRICTLY on the backend server.
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  googleRedirectUri: process.env.GOOGLE_REDIRECT_URI || "",
  maxPartySize: 4,
};

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(config.googleClientId && config.googleClientSecret && config.googleRedirectUri);
}
