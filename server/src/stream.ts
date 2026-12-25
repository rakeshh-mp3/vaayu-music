import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { CONFIG, MEDIA_DIR, UPLOADS_DIR } from './config.js';
import { db, type Track } from './db.js';
import { openDriveAudioStream } from './drive.js';

const STREAM_URL_TTL_MS = 1000 * 60 * 30; // 30 minutes

function signStreamParams(trackId: string, exp: number, uid: string): string {
  return crypto
    .createHmac('sha256', CONFIG.sessionSecret)
    .update(`stream:${trackId}:${exp}:${uid}`)
    .digest('base64url');
}

export function createSignedStreamUrl(trackId: string, uid = 'guest'): { url: string; expiresAt: number } {
  const expiresAt = Date.now() + STREAM_URL_TTL_MS;
  const sig = signStreamParams(trackId, expiresAt, uid);
  return {
    url: `/api/stream/${encodeURIComponent(trackId)}?uid=${encodeURIComponent(uid)}&exp=${expiresAt}&sig=${sig}`,
    expiresAt,
  };
}

export function verifyStreamSignature(trackId: string, uid: string, exp: number, sig: string): boolean {
  if (!sig || !exp || exp < Date.now()) return false;
  const expected = signStreamParams(trackId, exp, uid);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function resolveLocalPath(track: Track): string | null {
  if (!track.localFile) return null;
  const safeName = path.basename(track.localFile);
  const inMedia = path.join(MEDIA_DIR, safeName);
  if (fs.existsSync(inMedia)) return inMedia;
  const inUploads = path.join(UPLOADS_DIR, safeName);
  if (fs.existsSync(inUploads)) return inUploads;
  return null;
}

function sanitizeDownloadFilename(track: Track): string {
  const ext = track.mimeType.includes('mpeg')
    ? '.mp3'
    : track.mimeType.includes('mp4') || track.mimeType.includes('aac')
      ? '.m4a'
      : track.mimeType.includes('flac')
        ? '.flac'
        : track.mimeType.includes('ogg')
          ? '.ogg'
          : '.wav';
  const clean = `${track.artist} - ${track.title}`.replace(/[^a-zA-Z0-9._ -]/g, '').trim() || track.id;
  return `${clean}${ext}`;
}

export async function handleStreamRequest(req: Request, res: Response): Promise<void> {
  const trackId = String(req.params.trackId || '');
  const uid = String(req.query.uid || 'guest');
  const exp = Number(req.query.exp || 0);
  const sig = String(req.query.sig || '');
  const isDownload = req.query.download === '1';

  if (!verifyStreamSignature(trackId, uid, exp, sig)) {
    res.status(403).json({ error: 'Stream link is invalid or expired.' });
    return;
  }

  const track = db.data.tracks.find((t) => t.id === trackId);
  if (!track) {
    res.status(404).json({ error: 'Track not found.' });
    return;
  }

  const rangeHeader = req.headers.range;

  // Record downloads once; record stream starts on initial byte range
  if (isDownload) {
    track.downloadCount += 1;
    db.recordPlayEvent({
      trackId: track.id,
      categoryId: track.categoryId,
      userId: uid,
      bytesServed: track.fileSizeBytes,
      source: 'download',
    });
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeDownloadFilename(track)}"`);
  } else if (!rangeHeader || rangeHeader.startsWith('bytes=0-')) {
    track.playCount += 1;
    db.recordPlayEvent({
      trackId: track.id,
      categoryId: track.categoryId,
      userId: uid,
      bytesServed: track.fileSizeBytes,
      source: 'stream',
    });
  }

  // CORS headers for audio element & offline fetch Blob downloads
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=1800');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');

  if (track.source === 'drive' && track.driveFileId) {
    try {
      const upstream = await openDriveAudioStream(track.driveFileId, rangeHeader);
      res.status(upstream.status);
      for (const [k, v] of Object.entries(upstream.headers)) {
        res.setHeader(k, v);
      }
      if (!upstream.headers['content-type']) {
        res.setHeader('Content-Type', track.mimeType || 'audio/mpeg');
      }
     upstream.stream.on('error', (err: Error) => {
        console.error('[stream] Drive stream error:', err);
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      upstream.stream.pipe(res);
      return;
    } catch (err) {
      console.error('[stream] Failed to proxy Drive track:', err);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to stream audio from Google Drive.',
      });
      return;
    }
  }

  // Local media / uploaded track byte-range streaming
  const filePath = resolveLocalPath(track);
  if (!filePath) {
    res.status(404).json({ error: 'Audio file is missing from server storage.' });
    return;
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const contentType = track.mimeType || 'audio/wav';

  if (rangeHeader) {
    const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Length': fileSize,
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
  });
  fs.createReadStream(filePath).pipe(res);
}
