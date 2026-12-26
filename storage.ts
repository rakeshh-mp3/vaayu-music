import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { Request, Response } from "express";
import { config } from "./config";
import { proxyGoogleDriveAudioStream } from "./gdrive";

function safeResolve(baseDir: string, storageKey: string): string | null {
  const cleanKey = path.basename(storageKey);
  const fullPath = path.resolve(baseDir, cleanKey);
  if (!fullPath.startsWith(path.resolve(baseDir) + path.sep)) {
    return null;
  }
  return fullPath;
}

export async function streamSongResponse(
  req: Request,
  res: Response,
  song: {
    source_type: string;
    storage_key: string;
    gdrive_file_id: string | null;
    mime_type: string;
  }
): Promise<void> {
  if (song.source_type === "gdrive" && song.gdrive_file_id) {
    try {
      const upstream = await proxyGoogleDriveAudioStream(
        song.gdrive_file_id,
        req.headers.range
      );
      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status === 404 ? 404 : 502).json({
          error: `Google Drive stream unavailable (${upstream.status})`,
        });
        return;
      }

      res.status(upstream.status);
      const passHeaders = [
        "content-type",
        "content-length",
        "content-range",
        "accept-ranges",
      ];
      for (const h of passHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (!upstream.headers.get("accept-ranges")) {
        res.setHeader("Accept-Ranges", "bytes");
      }
      res.setHeader("Cache-Control", "private, max-age=3600");

      if (!upstream.body) {
        res.end();
        return;
      }
      const nodeStream = Readable.fromWeb(upstream.body as import("stream/web").ReadableStream);
      nodeStream.on("error", () => res.destroy());
      nodeStream.pipe(res);
      return;
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Google Drive streaming error",
      });
      return;
    }
  }

  // Cloud storage volume streaming with full HTTP 206 Byte-Range seeking
  const filePath = safeResolve(config.audioDir, song.storage_key);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: "Audio file not found in cloud storage" });
    return;
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const contentType = song.mime_type || "audio/wav";
  const range = req.headers.range;

  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", "public, max-age=86400");

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match) {
      res.status(416).setHeader("Content-Range", `bytes */${fileSize}`).end();
      return;
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;

    if (isNaN(start) || isNaN(end) || start > end || start >= fileSize) {
      res.status(416).setHeader("Content-Range", `bytes */${fileSize}`).end();
      return;
    }

    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${fileSize}`);
    res.setHeader("Content-Length", String(chunkSize));
    const stream = fs.createReadStream(filePath, { start, end });
    stream.pipe(res);
  } else {
    res.status(200);
    res.setHeader("Content-Length", String(fileSize));
    fs.createReadStream(filePath).pipe(res);
  }
}

export function serveCoverResponse(res: Response, coverKey: string): void {
  const filePath = safeResolve(config.coversDir, coverKey);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: "Cover art not found" });
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === ".jpg" || ext === ".jpeg"
      ? "image/jpeg"
      : ext === ".webp"
        ? "image/webp"
        : "image/png";
  res.setHeader("Content-Type", mime);
  res.setHeader("Cache-Control", "public, max-age=86400");
  fs.createReadStream(filePath).pipe(res);
}
