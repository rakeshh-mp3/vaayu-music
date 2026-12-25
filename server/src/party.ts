import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { db } from './db.js';

export const MAX_PARTY_DEVICES = 4;
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export interface PartyMember {
  deviceId: string;
  userId: string;
  displayName: string;
  platform: 'web' | 'android';
  isHost: boolean;
  isReady: boolean;
  rttMs: number;
  driftMs: number;
  joinedAt: number;
  ws: WebSocket;
}

export interface PartyPlayback {
  trackId: string | null;
  state: 'idle' | 'buffering' | 'playing' | 'paused';
  anchorPositionMs: number;
  anchorServerTimeMs: number;
  playbackRate: number;
  seq: number;
}

export interface PartyQueueItem {
  itemId: string;
  trackId: string;
  addedBy: string;
  addedAt: number;
}

export interface PartyRoom {
  code: string;
  hostDeviceId: string;
  controlMode: 'host_only' | 'collaborative';
  createdAt: number;
  updatedAt: number;
  members: Map<string, PartyMember>;
  playback: PartyPlayback;
  queue: PartyQueueItem[];
}

const rooms = new Map<string, PartyRoom>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function serializeRoom(room: PartyRoom) {
  return {
    code: room.code,
    hostDeviceId: room.hostDeviceId,
    controlMode: room.controlMode,
    maxDevices: MAX_PARTY_DEVICES,
    serverNow: Date.now(),
    playback: room.playback,
    queue: room.queue,
    members: Array.from(room.members.values()).map((m) => ({
      deviceId: m.deviceId,
      userId: m.userId,
      displayName: m.displayName,
      platform: m.platform,
      isHost: m.isHost,
      isReady: m.isReady,
      rttMs: m.rttMs,
      driftMs: m.driftMs,
      joinedAt: m.joinedAt,
    })),
  };
}

function safeSend(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(room: PartyRoom, payload: unknown): void {
  const raw = JSON.stringify(payload);
  for (const member of room.members.values()) {
    if (member.ws.readyState === WebSocket.OPEN) {
      member.ws.send(raw);
    }
  }
}

function broadcastRoomState(room: PartyRoom): void {
  room.updatedAt = Date.now();
  broadcast(room, { type: 'room_state', room: serializeRoom(room) });
}

function currentPositionMs(p: PartyPlayback, now = Date.now()): number {
  if (p.state !== 'playing') return p.anchorPositionMs;
  const elapsed = Math.max(0, now - p.anchorServerTimeMs);
  return Math.max(0, p.anchorPositionMs + elapsed * p.playbackRate);
}

function canControl(room: PartyRoom, deviceId: string): boolean {
  return room.controlMode === 'collaborative' || room.hostDeviceId === deviceId;
}

export function getActiveRoomsSummary() {
  return Array.from(rooms.values()).map((r) => ({
    code: r.code,
    memberCount: r.members.size,
    maxDevices: MAX_PARTY_DEVICES,
    state: r.playback.state,
    trackId: r.playback.trackId,
    controlMode: r.controlMode,
    createdAt: r.createdAt,
  }));
}

export function getPartyRoomInfo(code: string) {
  const room = rooms.get(code.trim().toUpperCase());
  if (!room) return null;
  return {
    code: room.code,
    memberCount: room.members.size,
    maxDevices: MAX_PARTY_DEVICES,
    isFull: room.members.size >= MAX_PARTY_DEVICES,
    controlMode: room.controlMode,
  };
}

function removeMemberFromRoom(room: PartyRoom, deviceId: string): void {
  const member = room.members.get(deviceId);
  if (!member) return;
  room.members.delete(deviceId);

  if (room.members.size === 0) {
    rooms.delete(room.code);
    return;
  }

  // Host failover to the oldest connected device
  if (room.hostDeviceId === deviceId) {
    const nextHost = Array.from(room.members.values()).sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (nextHost) {
      for (const m of room.members.values()) m.isHost = false;
      nextHost.isHost = true;
      room.hostDeviceId = nextHost.deviceId;
      broadcast(room, {
        type: 'toast',
        message: `${nextHost.displayName} is now the party host.`,
      });
    }
  }
  broadcastRoomState(room);
}

export function attachPartyWebSocket(server: HttpServer): void {
  const wss = new WebSocketServer({ server, path: '/ws/party' });

  wss.on('connection', (ws: WebSocket) => {
    let activeRoom: PartyRoom | null = null;
    let activeDeviceId: string | null = null;

    ws.on('message', (rawBuf) => {
      let msg: Record<string, any>;
      try {
        msg = JSON.parse(rawBuf.toString());
      } catch {
        safeSend(ws, { type: 'error', code: 'BAD_JSON', message: 'Invalid WebSocket JSON payload.' });
        return;
      }

      const type = String(msg.type || '');

      // Fast NTP-style clock sync ping/pong
      if (type === 'ping') {
        safeSend(ws, {
          type: 'pong',
          clientSentAt: msg.clientSentAt,
          serverTime: Date.now(),
        });
        return;
      }

      if (type === 'create_room') {
        if (activeRoom && activeDeviceId) {
          removeMemberFromRoom(activeRoom, activeDeviceId);
        }
        const code = generateRoomCode();
        const deviceId = String(msg.deviceId || `dev_${crypto.randomBytes(4).toString('hex')}`);
        const now = Date.now();
        const trackId = msg.initialTrackId && db.data.tracks.some((t) => t.id === msg.initialTrackId) ? String(msg.initialTrackId) : null;

        const room: PartyRoom = {
          code,
          hostDeviceId: deviceId,
          controlMode:
            msg.controlMode === 'collaborative' || msg.controlMode === 'host_only'
              ? msg.controlMode
              : db.data.settings.defaultPartyControlMode,
          createdAt: now,
          updatedAt: now,
          members: new Map(),
          playback: {
            trackId,
            state: trackId && msg.initialPlaying ? 'playing' : 'paused',
            anchorPositionMs: Number(msg.initialPositionMs || 0),
            anchorServerTimeMs: now,
            playbackRate: 1.0,
            seq: 1,
          },
          queue: Array.isArray(msg.initialQueue)
            ? msg.initialQueue
                .filter((id: unknown) => typeof id === 'string' && db.data.tracks.some((t) => t.id === id))
                .slice(0, 50)
                .map((id: string) => ({
                  itemId: `q_${crypto.randomBytes(4).toString('hex')}`,
                  trackId: id,
                  addedBy: String(msg.displayName || 'Host'),
                  addedAt: now,
                }))
            : [],
        };

        room.members.set(deviceId, {
          deviceId,
          userId: String(msg.userId || 'guest'),
          displayName: String(msg.displayName || 'Host Device').slice(0, 32),
          platform: msg.platform === 'android' ? 'android' : 'web',
          isHost: true,
          isReady: true,
          rttMs: 0,
          driftMs: 0,
          joinedAt: now,
          ws,
        });

        rooms.set(code, room);
        activeRoom = room;
        activeDeviceId = deviceId;
        safeSend(ws, { type: 'joined', code, deviceId, isHost: true, room: serializeRoom(room) });
        return;
      }

      if (type === 'join_room') {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          safeSend(ws, { type: 'error', code: 'ROOM_NOT_FOUND', message: `Party room "${code}" was not found or has ended.` });
          return;
        }
        const deviceId = String(msg.deviceId || `dev_${crypto.randomBytes(4).toString('hex')}`);

        // Allow same deviceId to rejoin smoothly after network drop
        const isRejoin = room.members.has(deviceId);
        if (!isRejoin && room.members.size >= MAX_PARTY_DEVICES) {
          safeSend(ws, {
            type: 'error',
            code: 'ROOM_FULL',
            message: `This party room is full (max ${MAX_PARTY_DEVICES} devices).`,
          });
          return;
        }

        if (activeRoom && activeDeviceId && (activeRoom.code !== code || activeDeviceId !== deviceId)) {
          removeMemberFromRoom(activeRoom, activeDeviceId);
        }

        const existing = room.members.get(deviceId);
        const now = Date.now();
        room.members.set(deviceId, {
          deviceId,
          userId: String(msg.userId || existing?.userId || 'guest'),
          displayName: String(msg.displayName || existing?.displayName || `Guest ${room.members.size + 1}`).slice(0, 32),
          platform: msg.platform === 'android' ? 'android' : 'web',
          isHost: existing ? existing.isHost : false,
          isReady: true,
          rttMs: existing?.rttMs || 0,
          driftMs: 0,
          joinedAt: existing?.joinedAt || now,
          ws,
        });

        activeRoom = room;
        activeDeviceId = deviceId;
        safeSend(ws, {
          type: 'joined',
          code: room.code,
          deviceId,
          isHost: room.hostDeviceId === deviceId,
          room: serializeRoom(room),
        });
        broadcastRoomState(room);
        return;
      }

      if (!activeRoom || !activeDeviceId) {
        safeSend(ws, { type: 'error', code: 'NOT_IN_ROOM', message: 'Join or create a party room first.' });
        return;
      }

      const room = activeRoom;
      const member = room.members.get(activeDeviceId);
      if (!member) return;

      if (type === 'leave_room') {
        removeMemberFromRoom(room, activeDeviceId);
        activeRoom = null;
        activeDeviceId = null;
        safeSend(ws, { type: 'left' });
        return;
      }

      if (type === 'telemetry') {
        if (typeof msg.rttMs === 'number' && Number.isFinite(msg.rttMs)) member.rttMs = Math.max(0, Math.round(msg.rttMs));
        if (typeof msg.driftMs === 'number' && Number.isFinite(msg.driftMs)) member.driftMs = Math.round(msg.driftMs);
        if (typeof msg.isReady === 'boolean') member.isReady = msg.isReady;
        broadcastRoomState(room);
        return;
      }

      // Queue additions allowed for all members (collaborative discovery)
      if (type === 'queue_add') {
        const trackId = String(msg.trackId || '');
        if (!db.data.tracks.some((t) => t.id === trackId)) return;
        room.queue.push({
          itemId: `q_${crypto.randomBytes(4).toString('hex')}`,
          trackId,
          addedBy: member.displayName,
          addedAt: Date.now(),
        });
        broadcastRoomState(room);
        return;
      }

      if (type === 'queue_remove') {
        if (!canControl(room, activeDeviceId)) {
          safeSend(ws, { type: 'error', code: 'HOST_ONLY', message: 'Only the host can remove queued songs.' });
          return;
        }
        room.queue = room.queue.filter((q) => q.itemId !== String(msg.itemId || ''));
        broadcastRoomState(room);
        return;
      }

      if (type === 'set_control_mode') {
        if (room.hostDeviceId !== activeDeviceId) {
          safeSend(ws, { type: 'error', code: 'HOST_ONLY', message: 'Only the host can change control permissions.' });
          return;
        }
        room.controlMode = msg.controlMode === 'collaborative' ? 'collaborative' : 'host_only';
        broadcastRoomState(room);
        return;
      }

      if (type === 'transfer_host') {
        if (room.hostDeviceId !== activeDeviceId) return;
        const target = room.members.get(String(msg.targetDeviceId || ''));
        if (!target) return;
        for (const m of room.members.values()) m.isHost = false;
        target.isHost = true;
        room.hostDeviceId = target.deviceId;
        broadcast(room, { type: 'toast', message: `${target.displayName} is now the host.` });
        broadcastRoomState(room);
        return;
      }

      if (type === 'kick') {
        if (room.hostDeviceId !== activeDeviceId) return;
        const targetId = String(msg.targetDeviceId || '');
        if (targetId === activeDeviceId) return;
        const target = room.members.get(targetId);
        if (target) {
          safeSend(target.ws, { type: 'kicked', message: 'You were removed from the party room by the host.' });
          removeMemberFromRoom(room, targetId);
        }
        return;
      }

      // Playback controls strictly guarded by host/controlMode
      if (['set_track', 'play', 'pause', 'seek', 'next', 'prev'].includes(type)) {
        if (!canControl(room, activeDeviceId)) {
          safeSend(ws, { type: 'error', code: 'HOST_ONLY', message: 'Only the host can control playback.' });
          return;
        }

        const now = Date.now();
        // Schedule start slightly ahead so all 2-4 devices begin together cleanly
        const SYNC_LEAD_MS = 500;

        if (type === 'set_track') {
          const trackId = String(msg.trackId || '');
          if (!db.data.tracks.some((t) => t.id === trackId)) return;
          room.playback = {
            trackId,
            state: 'playing',
            anchorPositionMs: 0,
            anchorServerTimeMs: now + SYNC_LEAD_MS,
            playbackRate: 1.0,
            seq: room.playback.seq + 1,
          };
          broadcast(room, { type: 'sync_command', action: 'set_track', room: serializeRoom(room) });
          return;
        }

        if (type === 'play') {
          const pos = typeof msg.positionMs === 'number' ? Math.max(0, msg.positionMs) : currentPositionMs(room.playback, now);
          room.playback = {
            ...room.playback,
            state: 'playing',
            anchorPositionMs: pos,
            anchorServerTimeMs: now + SYNC_LEAD_MS,
            seq: room.playback.seq + 1,
          };
          broadcast(room, { type: 'sync_command', action: 'play', room: serializeRoom(room) });
          return;
        }

        if (type === 'pause') {
          const pos = typeof msg.positionMs === 'number' ? Math.max(0, msg.positionMs) : currentPositionMs(room.playback, now);
          room.playback = {
            ...room.playback,
            state: 'paused',
            anchorPositionMs: pos,
            anchorServerTimeMs: now,
            seq: room.playback.seq + 1,
          };
          broadcast(room, { type: 'sync_command', action: 'pause', room: serializeRoom(room) });
          return;
        }

        if (type === 'seek') {
          const pos = Math.max(0, Number(msg.positionMs || 0));
          room.playback = {
            ...room.playback,
            anchorPositionMs: pos,
            anchorServerTimeMs: room.playback.state === 'playing' ? now + 260 : now,
            seq: room.playback.seq + 1,
          };
          broadcast(room, { type: 'sync_command', action: 'seek', room: serializeRoom(room) });
          return;
        }

        if (type === 'next') {
          let nextTrackId: string | null = null;
          if (room.queue.length > 0) {
            const first = room.queue.shift()!;
            nextTrackId = first.trackId;
          } else if (db.data.tracks.length > 0) {
            const idx = db.data.tracks.findIndex((t) => t.id === room.playback.trackId);
            nextTrackId = db.data.tracks[(idx + 1) % db.data.tracks.length].id;
          }
          if (nextTrackId) {
            room.playback = {
              trackId: nextTrackId,
              state: 'playing',
              anchorPositionMs: 0,
              anchorServerTimeMs: now + SYNC_LEAD_MS,
              playbackRate: 1.0,
              seq: room.playback.seq + 1,
            };
            broadcast(room, { type: 'sync_command', action: 'next', room: serializeRoom(room) });
          }
          return;
        }

        if (type === 'prev') {
          if (db.data.tracks.length > 0) {
            const idx = db.data.tracks.findIndex((t) => t.id === room.playback.trackId);
            const prevIdx = idx <= 0 ? db.data.tracks.length - 1 : idx - 1;
            room.playback = {
              trackId: db.data.tracks[prevIdx].id,
              state: 'playing',
              anchorPositionMs: 0,
              anchorServerTimeMs: now + SYNC_LEAD_MS,
              playbackRate: 1.0,
              seq: room.playback.seq + 1,
            };
            broadcast(room, { type: 'sync_command', action: 'prev', room: serializeRoom(room) });
          }
        }
      }
    });

    ws.on('close', () => {
      if (activeRoom && activeDeviceId) {
        removeMemberFromRoom(activeRoom, activeDeviceId);
      }
    });
  });

  console.log('[party] WebSocket server attached at /ws/party');
}
