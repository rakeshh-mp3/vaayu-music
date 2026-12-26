import crypto from "crypto";
import { Server as HttpServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { config } from "./config";
import { db, getSongById, resolveBaseUrl } from "./db";
import { verifyToken } from "./auth";
import { PartyParticipant, PartyState } from "./types";

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  name: string;
  avatarColor: string;
}

interface LiveRoom {
  code: string;
  hostUserId: string;
  maxParticipants: number;
  clients: Map<string, ConnectedClient>;
  currentSongId: string | null;
  isPlaying: boolean;
  positionMs: number;
  updatedAtMs: number;
  queueIds: string[];
  createdAt: string;
  baseUrl: string;
}

const rooms = new Map<string, LiveRoom>();

function generatePartyCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return rooms.has(code) ? generatePartyCode() : code;
}

function effectivePositionMs(room: LiveRoom): number {
  if (!room.isPlaying) return room.positionMs;
  const elapsed = Math.max(0, Date.now() - room.updatedAtMs);
  return room.positionMs + elapsed;
}

function serializeRoom(room: LiveRoom, baseUrl?: string): PartyState {
  const effectiveBase = resolveBaseUrl(baseUrl || room.baseUrl);
  const participants: PartyParticipant[] = Array.from(room.clients.values()).map((c) => ({
    userId: c.userId,
    name: c.name,
    avatarColor: c.avatarColor,
    isHost: c.userId === room.hostUserId,
    joinedAt: room.createdAt,
  }));

  return {
    code: room.code,
    hostUserId: room.hostUserId,
    maxParticipants: room.maxParticipants,
    participants,
    currentSongId: room.currentSongId,
    currentSong: room.currentSongId ? getSongById(room.currentSongId, effectiveBase) : null,
    isPlaying: room.isPlaying,
    positionMs: effectivePositionMs(room),
    updatedAtMs: Date.now(),
    queueIds: room.queueIds,
    createdAt: room.createdAt,
  };
}

function persistRoom(room: LiveRoom): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO party_rooms (code, host_user_id, max_participants, current_song_id, is_playing, position_ms, queue_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET
       host_user_id = excluded.host_user_id,
       current_song_id = excluded.current_song_id,
       is_playing = excluded.is_playing,
       position_ms = excluded.position_ms,
       queue_json = excluded.queue_json,
       updated_at = excluded.updated_at`
  ).run(
    room.code,
    room.hostUserId,
    room.maxParticipants,
    room.currentSongId,
    room.isPlaying ? 1 : 0,
    room.positionMs,
    JSON.stringify(room.queueIds),
    room.createdAt,
    now
  );
}

function broadcast(room: LiveRoom, payload: Record<string, unknown>, excludeUserId?: string): void {
  const raw = JSON.stringify(payload);
  for (const [uid, client] of room.clients) {
    if (excludeUserId && uid === excludeUserId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

export function createPartyRoom(
  hostUserId: string,
  initialSongId: string | null,
  queueIds: string[],
  baseUrl: string
): PartyState {
  const code = generatePartyCode();
  const now = new Date().toISOString();
  const room: LiveRoom = {
    code,
    hostUserId,
    maxParticipants: config.maxPartySize,
    clients: new Map(),
    currentSongId: initialSongId,
    isPlaying: false,
    positionMs: 0,
    updatedAtMs: Date.now(),
    queueIds: queueIds.slice(0, 50),
    createdAt: now,
    baseUrl,
  };
  rooms.set(code, room);
  persistRoom(room);
  return serializeRoom(room, baseUrl);
}

export function getPartyRoom(code: string, baseUrl: string): PartyState | null {
  const normalized = code.trim().toUpperCase();
  let room = rooms.get(normalized);
  if (!room) {
    const row = db.prepare("SELECT * FROM party_rooms WHERE code = ?").get(normalized);
    if (!row) return null;
    room = {
      code: String(row.code),
      hostUserId: String(row.host_user_id),
      maxParticipants: Number(row.max_participants || config.maxPartySize),
      clients: new Map(),
      currentSongId: row.current_song_id ? String(row.current_song_id) : null,
      isPlaying: Number(row.is_playing || 0) === 1,
      positionMs: Number(row.position_ms || 0),
      updatedAtMs: Date.now(),
      queueIds: JSON.parse(String(row.queue_json || "[]")),
      createdAt: String(row.created_at),
      baseUrl,
    };
    rooms.set(normalized, room);
  }
  return serializeRoom(room, baseUrl);
}

export function getActivePartyRoomCount(): number {
  return rooms.size;
}

export function attachPartyWebSocketServer(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server, path: "/ws/party" });

  wss.on("connection", (ws, req) => {
    try {
      const urlObj = new URL(req.url || "/ws/party", `http://${req.headers.host || "localhost"}`);
      const code = (urlObj.searchParams.get("code") || "").trim().toUpperCase();
      const token = (urlObj.searchParams.get("token") || "").trim();

      if (!code || !token) {
        ws.send(JSON.stringify({ type: "error", message: "Room code and auth token are required" }));
        ws.close(1008, "Missing credentials");
        return;
      }

      const payload = verifyToken(token);
      const protocol = req.headers["x-forwarded-proto"] === "https" ? "https" : "http";
      const baseUrl = resolveBaseUrl(`${protocol}://${req.headers.host || "localhost"}`);

      // Hydrate room if persisted in DB
      if (!rooms.has(code)) {
        const hydrated = getPartyRoom(code, baseUrl);
        if (!hydrated) {
          ws.send(JSON.stringify({ type: "error", message: `Party room ${code} not found` }));
          ws.close(1008, "Room not found");
          return;
        }
      }

      const room = rooms.get(code)!;
      room.baseUrl = baseUrl;

      // Enforce 2-4 Android phone cap (max 4 unique connected users)
      if (!room.clients.has(payload.sub) && room.clients.size >= room.maxParticipants) {
        ws.send(
          JSON.stringify({
            type: "error",
            message: `Party room is full (maximum ${room.maxParticipants} phones).`,
          })
        );
        ws.close(1008, "Room full");
        return;
      }

      const userRow = db.prepare("SELECT avatar_color, name FROM users WHERE id = ?").get(payload.sub);
      const client: ConnectedClient = {
        ws,
        userId: payload.sub,
        name: userRow?.name ? String(userRow.name) : payload.name,
        avatarColor: userRow?.avatar_color ? String(userRow.avatar_color) : "#00A3FF",
      };

      // Replace previous socket if user reconnects
      const prev = room.clients.get(payload.sub);
      if (prev && prev.ws !== ws && prev.ws.readyState === WebSocket.OPEN) {
        prev.ws.close(1000, "Reconnected from another session");
      }

      room.clients.set(payload.sub, client);

      // Send authoritative state snapshot to joined client
      ws.send(
        JSON.stringify({
          type: "state",
          state: serializeRoom(room, baseUrl),
          serverTimeMs: Date.now(),
        })
      );

      // Notify other phones
      broadcast(
        room,
        {
          type: "participant_joined",
          participant: {
            userId: client.userId,
            name: client.name,
            avatarColor: client.avatarColor,
            isHost: client.userId === room.hostUserId,
          },
          state: serializeRoom(room, baseUrl),
        },
        payload.sub
      );

      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as {
            type: string;
            songId?: string;
            positionMs?: number;
            isPlaying?: boolean;
            queueIds?: string[];
          };

          switch (msg.type) {
            case "play": {
              room.isPlaying = true;
              if (typeof msg.positionMs === "number") room.positionMs = Math.max(0, msg.positionMs);
              if (msg.songId) room.currentSongId = msg.songId;
              room.updatedAtMs = Date.now();
              persistRoom(room);
              broadcast(room, {
                type: "sync",
                action: "play",
                byUser: client.name,
                state: serializeRoom(room, baseUrl),
                serverTimeMs: Date.now(),
              });
              break;
            }
            case "pause": {
              room.positionMs =
                typeof msg.positionMs === "number" ? Math.max(0, msg.positionMs) : effectivePositionMs(room);
              room.isPlaying = false;
              room.updatedAtMs = Date.now();
              persistRoom(room);
              broadcast(room, {
                type: "sync",
                action: "pause",
                byUser: client.name,
                state: serializeRoom(room, baseUrl),
                serverTimeMs: Date.now(),
              });
              break;
            }
            case "seek": {
              room.positionMs = Math.max(0, Number(msg.positionMs || 0));
              room.updatedAtMs = Date.now();
              persistRoom(room);
              broadcast(room, {
                type: "sync",
                action: "seek",
                byUser: client.name,
                state: serializeRoom(room, baseUrl),
                serverTimeMs: Date.now(),
              });
              break;
            }
            case "track": {
              if (!msg.songId) break;
              room.currentSongId = msg.songId;
              room.positionMs = 0;
              room.isPlaying = msg.isPlaying !== undefined ? msg.isPlaying : true;
              room.updatedAtMs = Date.now();
              if (Array.isArray(msg.queueIds)) {
                room.queueIds = msg.queueIds.slice(0, 50);
              }
              persistRoom(room);
              broadcast(room, {
                type: "sync",
                action: "track",
                byUser: client.name,
                state: serializeRoom(room, baseUrl),
                serverTimeMs: Date.now(),
              });
              break;
            }
            case "queue": {
              if (Array.isArray(msg.queueIds)) {
                room.queueIds = msg.queueIds.slice(0, 50);
                persistRoom(room);
                broadcast(room, {
                  type: "sync",
                  action: "queue",
                  byUser: client.name,
                  state: serializeRoom(room, baseUrl),
                  serverTimeMs: Date.now(),
                });
              }
              break;
            }
            case "ping": {
              ws.send(
                JSON.stringify({
                  type: "pong",
                  serverTimeMs: Date.now(),
                  positionMs: effectivePositionMs(room),
                  isPlaying: room.isPlaying,
                })
              );
              break;
            }
            default:
              break;
          }
        } catch {
          ws.send(JSON.stringify({ type: "error", message: "Invalid party message payload" }));
        }
      });

      ws.on("close", () => {
        const current = room.clients.get(payload.sub);
        if (current && current.ws === ws) {
          room.clients.delete(payload.sub);
          broadcast(room, {
            type: "participant_left",
            userId: payload.sub,
            name: client.name,
            state: serializeRoom(room, baseUrl),
          });
        }
      });
    } catch {
      ws.send(JSON.stringify({ type: "error", message: "Unauthorized WebSocket connection" }));
      ws.close(1008, "Unauthorized");
    }
  });

  return wss;
}
