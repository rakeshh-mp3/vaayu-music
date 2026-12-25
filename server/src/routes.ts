import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import * as mm from 'music-metadata';
import { z } from 'zod';
import { COVERS_DIR, UPLOADS_DIR } from './config.js';
import {
  attachOptionalUser,
  clearSessionCookie,
  createSessionToken,
  hasOwner,
  hashPassword,
  publicUser,
  requireAuth,
  requireOwner,
  setSessionCookie,
  verifyPassword,
  type AuthedRequest,
} from './auth.js';
import { db, createId, slugify, type Playlist, type Track } from './db.js';
import {
  clearStoredDriveAuth,
  getDriveAuthUrl,
  getPublicDriveStatus,
  handleOAuthCallback,
  listDriveFolders,
  saveDriveConfig,
  syncDriveLibrary,
} from './drive.js';
import { getActiveRoomsSummary, getPartyRoomInfo } from './party.js';
import { createSignedStreamUrl, handleStreamRequest } from './stream.js';

export const apiRouter = express.Router();

// Store uploaded audio & covers safely with random names
const audioStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.mp3';
    const safeExt = /\.(mp3|m4a|aac|flac|wav|ogg|opus|webm)$/.test(ext) ? ext : '.mp3';
    cb(null, `trk_${crypto.randomBytes(8).toString('hex')}${safeExt}`);
  },
});

const coverStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, COVERS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const safeExt = /\.(jpg|jpeg|png|webp)$/.test(ext) ? ext : '.jpg';
    cb(null, `cov_${crypto.randomBytes(8).toString('hex')}${safeExt}`);
  },
});

const uploadAudio = multer({ storage: audioStorage, limits: { fileSize: 150 * 1024 * 1024 } });
const uploadCover = multer({ storage: coverStorage, limits: { fileSize: 8 * 1024 * 1024 } });

function stripInternalTrackFields(track: Track) {
  const { localFile: _local, driveFileId: _drive, ...rest } = track;
  return {
    ...rest,
    hasDriveLink: Boolean(track.driveFileId),
  };
}

// Serve uploaded/extracted cover artwork
apiRouter.get('/covers/:filename', (req: Request, res: Response) => {
  const safe = path.basename(String(req.params.filename || ''));
  const filePath = path.join(COVERS_DIR, safe);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  res.sendFile(filePath);
});

// Public health & app config
apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true, serverTime: Date.now(), service: 'vaayu-api' });
});

apiRouter.get('/config', attachOptionalUser, (req: AuthedRequest, res: Response) => {
  res.json({
    appName: db.data.settings.appName,
    ads: db.data.settings.ads,
    defaultPartyControlMode: db.data.settings.defaultPartyControlMode,
    allowPublicSignup: db.data.settings.allowPublicSignup,
    needsOwnerSetup: !hasOwner(),
    user: req.user ? publicUser(req.user) : null,
  });
});

// ==================== AUTH ====================

const authSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
  displayName: z.string().min(2).max(48).optional(),
});

apiRouter.post('/auth/setup-owner', (req: Request, res: Response) => {
  if (hasOwner()) {
    res.status(403).json({ error: 'An owner account already exists. Please sign in.' });
    return;
  }
  const parsed = authSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid email and password (min 6 characters).' });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  const now = Date.now();
  const user = {
    id: createId('usr'),
    email,
    displayName: parsed.data.displayName?.trim() || 'Owner Admin',
    passwordHash: hashPassword(parsed.data.password),
    role: 'owner' as const,
    isActive: true,
    favorites: [],
    recentlyPlayed: [],
    createdAt: now,
    lastSeenAt: now,
  };
  db.data.users.push(user);
  db.logAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: 'owner_setup',
    targetType: 'auth',
    targetId: user.id,
    summary: `Initialized owner admin account (${user.email})`,
  });
  db.saveSync();
  const token = createSessionToken(user);
  setSessionCookie(res, token);
  res.status(201).json({ user: publicUser(user), token });
});

apiRouter.post('/auth/register', (req: Request, res: Response) => {
  if (!db.data.settings.allowPublicSignup && hasOwner()) {
    res.status(403).json({ error: 'Public registration is currently disabled by the owner.' });
    return;
  }
  const parsed = authSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid email, name, and password (min 6 characters).' });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  if (db.data.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const now = Date.now();
  const user = {
    id: createId('usr'),
    email,
    displayName: parsed.data.displayName?.trim() || email.split('@')[0],
    passwordHash: hashPassword(parsed.data.password),
    role: 'user' as const,
    isActive: true,
    favorites: [],
    recentlyPlayed: [],
    createdAt: now,
    lastSeenAt: now,
  };
  db.data.users.push(user);
  db.saveSync();
  const token = createSessionToken(user);
  setSessionCookie(res, token);
  res.status(201).json({ user: publicUser(user), token });
});

apiRouter.post('/auth/login', (req: Request, res: Response) => {
  const parsed = authSchema.pick({ email: true, password: true }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email and password.' });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  const user = db.data.users.find((u) => u.email === email && u.isActive);
  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  user.lastSeenAt = Date.now();
  db.save();
  const token = createSessionToken(user);
  setSessionCookie(res, token);
  res.json({ user: publicUser(user), token });
});

apiRouter.post('/auth/logout', (_req: Request, res: Response) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: publicUser(req.user!) });
});

// ==================== CATALOG & SEARCH ====================

apiRouter.get('/catalog', (_req: Request, res: Response) => {
  const categories = [...db.data.categories].sort((a, b) => a.sortOrder - b.sortOrder);
  const tracks = db.data.tracks.map(stripInternalTrackFields);
  const playlists = db.data.playlists.filter((p) => p.isPublic);
  res.json({ categories, tracks, playlists });
});

apiRouter.get('/search', (req: Request, res: Response) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (!q) {
    res.json({ tracks: [], categories: [], playlists: [] });
    return;
  }
  const tracks = db.data.tracks
    .filter((t) => {
      const cat = db.data.categories.find((c) => c.id === t.categoryId);
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        (t.driveFolderPath || '').toLowerCase().includes(q) ||
        (cat?.name.toLowerCase().includes(q) ?? false)
      );
    })
    .map(stripInternalTrackFields);

  const categories = db.data.categories.filter(
    (c) => c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)
  );
  const playlists = db.data.playlists.filter(
    (p) => p.isPublic && (p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q))
  );
  res.json({ tracks, categories, playlists });
});

// ==================== STREAMING & SIGNED URLS ====================

apiRouter.get('/tracks/:trackId/stream-url', attachOptionalUser, (req: AuthedRequest, res: Response) => {
  const track = db.data.tracks.find((t) => t.id === String(req.params.trackId));
  if (!track) {
    res.status(404).json({ error: 'Track not found.' });
    return;
  }
  const uid = req.user?.id || 'guest';
  const signed = createSignedStreamUrl(track.id, uid);
  res.json({
    trackId: track.id,
    url: signed.url,
    downloadUrl: `${signed.url}&download=1`,
    expiresAt: signed.expiresAt,
    mimeType: track.mimeType,
    fileSizeBytes: track.fileSizeBytes,
  });
});

apiRouter.get('/stream/:trackId', (req: Request, res: Response) => {
  void handleStreamRequest(req, res);
});

// ==================== USER LIBRARY (FAVORITES, HISTORY, PLAYLISTS) ====================

apiRouter.post('/library/favorites/:trackId', requireAuth, (req: AuthedRequest, res: Response) => {
  const trackId = String(req.params.trackId);
  if (!db.data.tracks.some((t) => t.id === trackId)) {
    res.status(404).json({ error: 'Track not found.' });
    return;
  }
  const user = req.user!;
  const exists = user.favorites.includes(trackId);
  if (exists) user.favorites = user.favorites.filter((id) => id !== trackId);
  else user.favorites.unshift(trackId);
  db.save();
  res.json({ favorites: user.favorites, isFavorite: !exists });
});

apiRouter.post('/library/recent/:trackId', attachOptionalUser, (req: AuthedRequest, res: Response) => {
  const trackId = String(req.params.trackId);
  if (!db.data.tracks.some((t) => t.id === trackId)) {
    res.status(404).json({ error: 'Track not found.' });
    return;
  }
  if (req.user) {
    req.user.recentlyPlayed = [
      { trackId, playedAt: Date.now() },
      ...req.user.recentlyPlayed.filter((r) => r.trackId !== trackId),
    ].slice(0, 40);
    db.save();
  }
  res.json({ ok: true });
});

apiRouter.get('/playlists', attachOptionalUser, (req: AuthedRequest, res: Response) => {
  const playlists = db.data.playlists.filter((p) => p.isPublic || (req.user && p.ownerId === req.user.id));
  res.json({ playlists });
});

apiRouter.post('/playlists', requireAuth, (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    name: z.string().min(1).max(60),
    description: z.string().max(240).optional(),
    coverUrl: z.string().optional(),
    isPublic: z.boolean().optional(),
    trackIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid playlist details.' });
    return;
  }
  const now = Date.now();
  const isOwner = req.user!.role === 'owner';
  const playlist: Playlist = {
    id: createId('pl'),
    name: parsed.data.name.trim(),
    description: parsed.data.description?.trim() || '',
    coverUrl: parsed.data.coverUrl || '/covers/hindi_midnight.jpg',
    ownerId: req.user!.id,
    isPublic: isOwner ? Boolean(parsed.data.isPublic ?? true) : Boolean(parsed.data.isPublic ?? false),
    trackIds: (parsed.data.trackIds || []).filter((id) => db.data.tracks.some((t) => t.id === id)),
    createdAt: now,
    updatedAt: now,
  };
  db.data.playlists.unshift(playlist);
  db.save();
  res.status(201).json({ playlist });
});

apiRouter.patch('/playlists/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const pl = db.data.playlists.find((p) => p.id === String(req.params.id));
  if (!pl) {
    res.status(404).json({ error: 'Playlist not found.' });
    return;
  }
  if (pl.ownerId !== req.user!.id && req.user!.role !== 'owner') {
    res.status(403).json({ error: 'You cannot edit this playlist.' });
    return;
  }
  if (typeof req.body.name === 'string' && req.body.name.trim()) pl.name = req.body.name.trim();
  if (typeof req.body.description === 'string') pl.description = req.body.description.trim();
  if (typeof req.body.coverUrl === 'string' && req.body.coverUrl) pl.coverUrl = req.body.coverUrl;
  if (typeof req.body.isPublic === 'boolean') pl.isPublic = req.body.isPublic;
  if (Array.isArray(req.body.trackIds)) {
    pl.trackIds = req.body.trackIds.filter((id: unknown) => typeof id === 'string' && db.data.tracks.some((t) => t.id === id));
  }
  pl.updatedAt = Date.now();
  db.save();
  res.json({ playlist: pl });
});

apiRouter.post('/playlists/:id/tracks', requireAuth, (req: AuthedRequest, res: Response) => {
  const pl = db.data.playlists.find((p) => p.id === String(req.params.id));
  if (!pl) {
    res.status(404).json({ error: 'Playlist not found.' });
    return;
  }
  if (pl.ownerId !== req.user!.id && req.user!.role !== 'owner') {
    res.status(403).json({ error: 'You cannot edit this playlist.' });
    return;
  }
  const trackId = String(req.body.trackId || '');
  if (!db.data.tracks.some((t) => t.id === trackId)) {
    res.status(404).json({ error: 'Track not found.' });
    return;
  }
  if (!pl.trackIds.includes(trackId)) pl.trackIds.push(trackId);
  pl.updatedAt = Date.now();
  db.save();
  res.json({ playlist: pl });
});

apiRouter.delete('/playlists/:id/tracks/:trackId', requireAuth, (req: AuthedRequest, res: Response) => {
  const pl = db.data.playlists.find((p) => p.id === String(req.params.id));
  if (!pl) {
    res.status(404).json({ error: 'Playlist not found.' });
    return;
  }
  if (pl.ownerId !== req.user!.id && req.user!.role !== 'owner') {
    res.status(403).json({ error: 'You cannot edit this playlist.' });
    return;
  }
  pl.trackIds = pl.trackIds.filter((id) => id !== String(req.params.trackId));
  pl.updatedAt = Date.now();
  db.save();
  res.json({ playlist: pl });
});

apiRouter.delete('/playlists/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const idx = db.data.playlists.findIndex((p) => p.id === String(req.params.id));
  if (idx === -1) {
    res.status(404).json({ error: 'Playlist not found.' });
    return;
  }
  const pl = db.data.playlists[idx];
  if (pl.ownerId !== req.user!.id && req.user!.role !== 'owner') {
    res.status(403).json({ error: 'You cannot delete this playlist.' });
    return;
  }
  db.data.playlists.splice(idx, 1);
  db.save();
  res.json({ ok: true });
});

// ==================== PARTY ROOM INFO ====================

apiRouter.get('/party/:code', (req: Request, res: Response) => {
  const info = getPartyRoomInfo(String(req.params.code));
  if (!info) {
    res.status(404).json({ error: 'Party room not found.' });
    return;
  }
  res.json({ room: info });
});

// ==================== OWNER-ONLY ADMIN DASHBOARD ====================

apiRouter.get('/admin/stats', requireOwner, (_req: AuthedRequest, res: Response) => {
  const totalPlays = db.data.tracks.reduce((acc, t) => acc + t.playCount, 0);
  const totalDownloads = db.data.tracks.reduce((acc, t) => acc + t.downloadCount, 0);
  const totalStorageBytes = db.data.tracks.reduce((acc, t) => acc + t.fileSizeBytes, 0);
  const activeRooms = getActiveRoomsSummary();

  const categoryBreakdown = db.data.categories.map((cat) => {
    const items = db.data.tracks.filter((t) => t.categoryId === cat.id);
    return {
      categoryId: cat.id,
      name: cat.name,
      contentType: cat.contentType,
      trackCount: items.length,
      plays: items.reduce((s, t) => s + t.playCount, 0),
    };
  });

  const topTracks = [...db.data.tracks]
    .sort((a, b) => b.playCount - a.playCount)
    .slice(0, 6)
    .map(stripInternalTrackFields);

  res.json({
    totals: {
      tracks: db.data.tracks.filter((t) => t.contentType === 'music').length,
      podcasts: db.data.tracks.filter((t) => t.contentType === 'podcast').length,
      categories: db.data.categories.length,
      playlists: db.data.playlists.length,
      users: db.data.users.length,
      plays: totalPlays,
      downloads: totalDownloads,
      storageBytes: totalStorageBytes,
      activePartyRooms: activeRooms.length,
      activePartyListeners: activeRooms.reduce((s, r) => s + r.memberCount, 0),
    },
    categoryBreakdown,
    topTracks,
    activeRooms,
    recentAuditLogs: db.data.auditLogs.slice(0, 30),
  });
});

// --- Google Drive Management ---
apiRouter.get('/admin/drive/status', requireOwner, (_req: AuthedRequest, res: Response) => {
  res.json(getPublicDriveStatus());
});

apiRouter.post('/admin/drive/config', requireOwner, (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    mode: z.enum(['oauth', 'service_account']),
    clientId: z.string().optional(),
    clientSecret: z.string().optional(),
    redirectUri: z.string().optional(),
    refreshToken: z.string().optional(),
    serviceAccountJson: z.string().optional(),
    rootFolderId: z.string().min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid Drive mode and root Folder ID.' });
    return;
  }
  try {
    saveDriveConfig(parsed.data);
    db.logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'drive_config_updated',
      targetType: 'drive',
      targetId: parsed.data.rootFolderId,
      summary: `Updated Google Drive configuration (${parsed.data.mode}, root: ${parsed.data.rootFolderId})`,
    });
    res.json(getPublicDriveStatus());
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save Drive config.' });
  }
});

apiRouter.get('/admin/drive/auth-url', requireOwner, (req: AuthedRequest, res: Response) => {
  try {
    const state = crypto.randomBytes(12).toString('hex');
    const url = getDriveAuthUrl(state);
    res.json({ url });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to generate OAuth URL.' });
  }
});

// OAuth callback (opened in browser redirect)
apiRouter.get('/admin/drive/callback', async (req: Request, res: Response) => {
  const code = String(req.query.code || '');
  if (!code) {
    res.status(400).send('<h3>Missing OAuth authorization code.</h3>');
    return;
  }
  try {
    await handleOAuthCallback(code);
    res.send(`
      <!doctype html>
      <html>
        <body style="background:#04060A;color:#fff;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0;">
          <div style="text-align:center;padding:32px;background:#0E1525;border-radius:16px;border:1px solid #1E293B;">
            <h2 style="color:#0A84FF;margin-top:0;">Google Drive Connected</h2>
            <p>Your Drive tokens are safely stored on the server. You can close this window and return to Vaayu Admin Dashboard to sync your music library.</p>
          </div>
        </body>
      </html>
    `);
  } catch (err) {
    res
      .status(500)
      .send(`<h3>Google Drive connection failed: ${err instanceof Error ? err.message : 'Unknown error'}</h3>`);
  }
});

apiRouter.get('/admin/drive/folders', requireOwner, async (req: AuthedRequest, res: Response) => {
  try {
    const folderId = typeof req.query.parentId === 'string' ? req.query.parentId : undefined;
    const folders = await listDriveFolders(folderId);
    res.json({ folders });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not list Drive folders.' });
  }
});

apiRouter.post('/admin/drive/sync', requireOwner, async (req: AuthedRequest, res: Response) => {
  try {
    const job = await syncDriveLibrary();
    db.logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'drive_sync',
      targetType: 'drive',
      targetId: job.id,
      summary: `Synced Google Drive: ${job.filesAdded} added, ${job.filesUpdated} updated across ${job.foldersFound} folders`,
    });
    res.json({ job, status: getPublicDriveStatus() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Google Drive sync failed.' });
  }
});

apiRouter.delete('/admin/drive/disconnect', requireOwner, (req: AuthedRequest, res: Response) => {
  clearStoredDriveAuth();
  db.logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'drive_disconnect',
    targetType: 'drive',
    targetId: 'drive',
    summary: 'Disconnected Google Drive credentials',
  });
  res.json(getPublicDriveStatus());
});

// --- Categories CRUD ---
apiRouter.post('/admin/categories', requireOwner, (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    name: z.string().min(1).max(48),
    description: z.string().max(240).optional(),
    contentType: z.enum(['music', 'podcast']).default('music'),
    coverUrl: z.string().optional(),
    driveFolderName: z.string().optional(),
    driveFolderId: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid category name and content type.' });
    return;
  }
  const cat = {
    id: createId('cat'),
    name: parsed.data.name.trim(),
    slug: slugify(parsed.data.name) || createId('slug'),
    description: parsed.data.description?.trim() || '',
    contentType: parsed.data.contentType,
    coverUrl:
      parsed.data.coverUrl ||
      (parsed.data.contentType === 'podcast' ? '/covers/podcast_tech.jpg' : '/covers/hindi_midnight.jpg'),
    driveFolderName: parsed.data.driveFolderName?.trim(),
    driveFolderId: parsed.data.driveFolderId?.trim(),
    sortOrder: db.data.categories.length + 1,
    createdAt: Date.now(),
  };
  db.data.categories.push(cat);
  db.logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'category_created',
    targetType: 'category',
    targetId: cat.id,
    summary: `Created category "${cat.name}" (${cat.contentType})`,
  });
  db.save();
  res.status(201).json({ category: cat });
});

apiRouter.delete('/admin/categories/:id', requireOwner, (req: AuthedRequest, res: Response) => {
  const id = String(req.params.id);
  const idx = db.data.categories.findIndex((c) => c.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }
  if (db.data.tracks.some((t) => t.categoryId === id)) {
    res.status(400).json({ error: 'Move or delete songs inside this category before removing it.' });
    return;
  }
  const [removed] = db.data.categories.splice(idx, 1);
  db.logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'category_deleted',
    targetType: 'category',
    targetId: id,
    summary: `Deleted category "${removed.name}"`,
  });
  db.save();
  res.json({ ok: true });
});

// --- Cover Image Upload ---
apiRouter.post('/admin/upload-cover', requireOwner, uploadCover.single('cover'), (req: AuthedRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'No cover image file received.' });
    return;
  }
  res.status(201).json({ coverUrl: `/api/covers/${req.file.filename}` });
});

// --- Audio Track / Podcast Upload ---
apiRouter.post('/admin/tracks/upload', requireOwner, uploadAudio.single('audio'), async (req: AuthedRequest, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'No audio file received.' });
    return;
  }
  try {
    const filePath = req.file.path;
    const categoryId = String(req.body.categoryId || db.data.categories[0]?.id || 'cat_hindi');
    const cat = db.data.categories.find((c) => c.id === categoryId);
    let parsedMeta: { title?: string; artist?: string; album?: string; year?: number; durationSec?: number; coverUrl?: string } = {};
    try {
      const mmData = await mm.parseFile(filePath);
      const pic = mmData.common.picture?.[0];
      let extractedCover: string | undefined;
      if (pic && pic.data.length) {
        const ext = pic.format.includes('png') ? 'png' : 'jpg';
        const coverName = `emb_${crypto.randomBytes(6).toString('hex')}.${ext}`;
        fs.writeFileSync(path.join(COVERS_DIR, coverName), pic.data);
        extractedCover = `/api/covers/${coverName}`;
      }
      parsedMeta = {
        title: mmData.common.title,
        artist: mmData.common.artist,
        album: mmData.common.album,
        year: mmData.common.year,
        durationSec: mmData.format.duration ? Math.round(mmData.format.duration) : undefined,
        coverUrl: extractedCover,
      };
    } catch {
      // Fallback gracefully if file has minimal headers
    }

    const baseName = req.file.originalname.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
    const contentType = req.body.contentType === 'podcast' ? 'podcast' : cat?.contentType || 'music';
    const track: Track = {
      id: createId('trk'),
      title: String(req.body.title || '').trim() || parsedMeta.title || baseName,
      artist: String(req.body.artist || '').trim() || parsedMeta.artist || 'Vaayu Artist',
      album: String(req.body.album || '').trim() || parsedMeta.album || cat?.name || 'Uploads',
      categoryId: cat?.id || categoryId,
      contentType,
      source: 'local',
      localFile: req.file.filename,
      driveFolderPath: cat?.driveFolderName || cat?.name || 'Uploads',
      mimeType: req.file.mimetype || 'audio/mpeg',
      fileSizeBytes: req.file.size,
      durationSec: parsedMeta.durationSec || Number(req.body.durationSec || 180),
      coverUrl: String(req.body.coverUrl || '').trim() || parsedMeta.coverUrl || cat?.coverUrl || '/covers/hindi_midnight.jpg',
      year: parsedMeta.year || new Date().getFullYear(),
      description: String(req.body.description || '').trim(),
      playCount: 0,
      downloadCount: 0,
      isFeatured: req.body.isFeatured === 'true',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    db.data.tracks.unshift(track);
    db.logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'track_uploaded',
      targetType: 'track',
      targetId: track.id,
      summary: `Uploaded "${track.title}" (${track.contentType})`,
    });
    db.save();
    res.status(201).json({ track: stripInternalTrackFields(track) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to process uploaded audio.' });
  }
});

apiRouter.patch('/admin/tracks/:id', requireOwner, (req: AuthedRequest, res: Response) => {
  const track = db.data.tracks.find((t) => t.id === String(req.params.id));
  if (!track) {
    res.status(404).json({ error: 'Track not found.' });
    return;
  }
  if (typeof req.body.title === 'string' && req.body.title.trim()) track.title = req.body.title.trim();
  if (typeof req.body.artist === 'string' && req.body.artist.trim()) track.artist = req.body.artist.trim();
  if (typeof req.body.album === 'string') track.album = req.body.album.trim();
  if (typeof req.body.coverUrl === 'string' && req.body.coverUrl.trim()) track.coverUrl = req.body.coverUrl.trim();
  if (typeof req.body.categoryId === 'string' && db.data.categories.some((c) => c.id === req.body.categoryId)) {
    track.categoryId = req.body.categoryId;
  }
  if (req.body.contentType === 'music' || req.body.contentType === 'podcast') track.contentType = req.body.contentType;
  if (typeof req.body.isFeatured === 'boolean') track.isFeatured = req.body.isFeatured;
  if (typeof req.body.description === 'string') track.description = req.body.description;
  track.updatedAt = Date.now();

  db.logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'track_updated',
    targetType: 'track',
    targetId: track.id,
    summary: `Updated "${track.title}"`,
  });
  db.save();
  res.json({ track: stripInternalTrackFields(track) });
});

apiRouter.delete('/admin/tracks/:id', requireOwner, (req: AuthedRequest, res: Response) => {
  const id = String(req.params.id);
  const idx = db.data.tracks.findIndex((t) => t.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Track not found.' });
    return;
  }
  const [removed] = db.data.tracks.splice(idx, 1);
  // Remove references from playlists & user lists
  for (const pl of db.data.playlists) {
    pl.trackIds = pl.trackIds.filter((tid) => tid !== id);
  }
  for (const u of db.data.users) {
    u.favorites = u.favorites.filter((tid) => tid !== id);
    u.recentlyPlayed = u.recentlyPlayed.filter((r) => r.trackId !== id);
  }
  if (removed.source === 'local' && removed.localFile) {
    const uploadedPath = path.join(UPLOADS_DIR, path.basename(removed.localFile));
    if (fs.existsSync(uploadedPath)) fs.unlinkSync(uploadedPath);
  }
  db.logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'track_deleted',
    targetType: 'track',
    targetId: id,
    summary: `Deleted "${removed.title}"`,
  });
  db.save();
  res.json({ ok: true });
});

// --- App & Ads Settings ---
apiRouter.get('/admin/settings', requireOwner, (_req: AuthedRequest, res: Response) => {
  res.json({ settings: db.data.settings });
});

apiRouter.patch('/admin/settings', requireOwner, (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    appName: z.string().min(1).max(40).optional(),
    allowPublicSignup: z.boolean().optional(),
    defaultPartyControlMode: z.enum(['host_only', 'collaborative']).optional(),
    ads: z
      .object({
        enabled: z.boolean(),
        sponsorName: z.string().max(60),
        headline: z.string().max(100),
        description: z.string().max(240),
        ctaLabel: z.string().max(40),
        ctaUrl: z.string().max(240),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  if (parsed.data.appName) db.data.settings.appName = parsed.data.appName;
  if (typeof parsed.data.allowPublicSignup === 'boolean') {
    db.data.settings.allowPublicSignup = parsed.data.allowPublicSignup;
  }
  if (parsed.data.defaultPartyControlMode) {
    db.data.settings.defaultPartyControlMode = parsed.data.defaultPartyControlMode;
  }
  if (parsed.data.ads) {
    db.data.settings.ads = parsed.data.ads;
  }
  db.logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    action: 'settings_updated',
    targetType: 'settings',
    targetId: 'global',
    summary: `Updated app settings (ads: ${db.data.settings.ads.enabled ? 'enabled' : 'disabled'})`,
  });
  db.saveSync();
  res.json({ settings: db.data.settings });
});
