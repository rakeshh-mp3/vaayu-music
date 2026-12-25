import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { api, resolveApiUrl, resolveWsUrl } from '../api';
import type { PartyRoomState, Track } from '../types';
import { getOfflinePlayableUrl } from '../utils/offlineStorage';
import { useApp } from './AppContext';
import { useAuth } from './AuthContext';

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerPartyContextValue {
  // Audio player state
  currentTrack: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  isOfflinePlayback: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  queue: Track[];
  fullPlayerOpen: boolean;
  setFullPlayerOpen: (open: boolean) => void;
  playTrack: (track: Track, list?: Track[]) => Promise<void>;
  togglePlay: () => void;
  playNext: () => void;
  playPrev: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (val: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;

  // Party Mode state
  partyConnected: boolean;
  partyReconnecting: boolean;
  partyRoom: PartyRoomState | null;
  myDeviceId: string;
  isPartyHost: boolean;
  canControlParty: boolean;
  serverOffsetMs: number;
  lastRttMs: number;
  lastDriftMs: number;
  latencyOffsetMs: number;
  setLatencyOffsetMs: (ms: number) => void;
  createPartyRoom: (displayName: string, controlMode?: 'host_only' | 'collaborative') => void;
  joinPartyRoom: (code: string, displayName: string) => void;
  leavePartyRoom: () => void;
  partyQueueAdd: (trackId: string) => void;
  partyQueueRemove: (itemId: string) => void;
  partySetControlMode: (mode: 'host_only' | 'collaborative') => void;
  partyTransferHost: (targetDeviceId: string) => void;
  partyKickMember: (targetDeviceId: string) => void;
}

const DEVICE_ID_KEY = 'vaayu_device_id';
const LATENCY_OFFSET_KEY = 'vaayu_latency_offset_ms';

function getOrCreateDeviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = `dev_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return `dev_${Math.random().toString(36).slice(2, 10)}`;
  }
}

const PlayerPartyContext = createContext<PlayerPartyContextValue | null>(null);

export const PlayerPartyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { tracks, downloads, recordRecent, notify } = useApp();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentBlobUrlRef = useRef<string | null>(null);
  const scheduledStartRef = useRef<number | null>(null);

  // Refs for callbacks inside WebSocket & timers
  const tracksRef = useRef<Track[]>(tracks);
  const downloadsRef = useRef(downloads);
  tracksRef.current = tracks;
  downloadsRef.current = downloads;

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isOfflinePlayback, setIsOfflinePlayback] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [queue, setQueue] = useState<Track[]>([]);
  const [fullPlayerOpen, setFullPlayerOpen] = useState(false);

  // Party Mode state
  const myDeviceIdRef = useRef<string>(getOrCreateDeviceId());
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const activePartyJoinRef = useRef<{ code: string; displayName: string } | null>(null);
  const manualLeaveRef = useRef(false);

  const [partyConnected, setPartyConnected] = useState(false);
  const [partyReconnecting, setPartyReconnecting] = useState(false);
  const [partyRoom, setPartyRoom] = useState<PartyRoomState | null>(null);
  const partyRoomRef = useRef<PartyRoomState | null>(null);
  partyRoomRef.current = partyRoom;

  const serverOffsetRef = useRef(0);
  const rttSamplesRef = useRef<Array<{ rtt: number; offset: number }>>([]);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [lastRttMs, setLastRttMs] = useState(0);
  const [lastDriftMs, setLastDriftMs] = useState(0);
  const [latencyOffsetMs, setLatencyOffsetMsState] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(LATENCY_OFFSET_KEY) || 0) || 0;
    } catch {
      return 0;
    }
  });
  const latencyOffsetRef = useRef(latencyOffsetMs);
  latencyOffsetRef.current = latencyOffsetMs;

  const isPartyHost = Boolean(partyRoom && partyRoom.hostDeviceId === myDeviceIdRef.current);
  const canControlParty = Boolean(
    !partyRoom || partyRoom.controlMode === 'collaborative' || isPartyHost
  );

  const setLatencyOffsetMs = useCallback((ms: number) => {
    const clamped = Math.max(-250, Math.min(250, Math.round(ms)));
    setLatencyOffsetMsState(clamped);
    try {
      localStorage.setItem(LATENCY_OFFSET_KEY, String(clamped));
    } catch {
      // Ignore
    }
  }, []);

  // Create persistent HTML5 Audio element once
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audio.preservesPitch = true;
    audio.volume = volume;
    audioRef.current = audio;

    return () => {
      audio.pause();
      if (currentBlobUrlRef.current) {
        URL.revokeObjectURL(currentBlobUrlRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadTrackSource = useCallback(async (track: Track): Promise<void> => {
    const audio = audioRef.current;
    if (!audio) return;
    setIsBuffering(true);

    if (currentBlobUrlRef.current) {
      URL.revokeObjectURL(currentBlobUrlRef.current);
      currentBlobUrlRef.current = null;
    }

    // Prefer offline device storage when available (works without internet!)
    try {
      const offlineUrl = await getOfflinePlayableUrl(track.id);
      if (offlineUrl) {
        if (offlineUrl.startsWith('blob:')) currentBlobUrlRef.current = offlineUrl;
        setIsOfflinePlayback(true);
        audio.src = offlineUrl;
        audio.load();
        return;
      }
    } catch {
      // Fallback to online streaming
    }

    setIsOfflinePlayback(false);
    const signed = await api.getStreamUrl(track.id);
    audio.src = resolveApiUrl(signed.url);
    audio.load();
  }, []);

  const localPlayTrack = useCallback(
    async (track: Track, autoPlay = true, startPosSec = 0) => {
      const audio = audioRef.current;
      if (!audio) return;
      try {
        setCurrentTrack(track);
        setDuration(track.durationSec || 0);
        setCurrentTime(startPosSec);
        recordRecent(track.id);

        await loadTrackSource(track);
        if (startPosSec > 0) {
          await new Promise<void>((resolve) => {
            const onReady = () => {
              audio.removeEventListener('canplay', onReady);
              resolve();
            };
            if (audio.readyState >= 2) resolve();
            else {
              audio.addEventListener('canplay', onReady, { once: true });
              window.setTimeout(resolve, 1800);
            }
          });
          audio.currentTime = Math.min(startPosSec, audio.duration || startPosSec);
        }

        if (autoPlay) {
          await audio.play();
          setIsPlaying(true);
        } else {
          audio.pause();
          setIsPlaying(false);
        }
      } catch (err) {
        setIsPlaying(false);
        const msg = err instanceof Error ? err.message : 'Playback could not start.';
        if (/notallowed|gesture|interact/i.test(msg)) {
          notify('Tap Play to enable audio in Chrome.', 'info');
        } else {
          notify(msg, 'error');
        }
      } finally {
        setIsBuffering(false);
      }
    },
    [loadTrackSource, notify, recordRecent]
  );

  // Apply Party Room anchor state to local Audio element
  const applyPartySyncState = useCallback(
    async (room: PartyRoomState, forceSeek = false) => {
      const audio = audioRef.current;
      if (!audio || !room.playback.trackId) return;
      if (scheduledStartRef.current) {
        window.clearTimeout(scheduledStartRef.current);
        scheduledStartRef.current = null;
      }

      const trackObj =
        tracksRef.current.find((t) => t.id === room.playback.trackId) ||
        downloadsRef.current.find((d) => d.id === room.playback.trackId)?.track;
      if (!trackObj) return;

      const serverNow = Date.now() + serverOffsetRef.current;
      const anchor = room.playback;

      const targetMs =
        anchor.state === 'playing'
          ? Math.max(
              0,
              anchor.anchorPositionMs +
                (serverNow - anchor.anchorServerTimeMs) * anchor.playbackRate -
                latencyOffsetRef.current
            )
          : anchor.anchorPositionMs;

      const needLoad = !currentTrack || currentTrack.id !== trackObj.id;
      if (needLoad) {
        await localPlayTrack(trackObj, false, Math.max(0, targetMs / 1000));
      }

      if (anchor.state === 'paused' || anchor.state === 'idle') {
        audio.pause();
        audio.playbackRate = 1.0;
        if (Math.abs(audio.currentTime * 1000 - anchor.anchorPositionMs) > 120 || forceSeek) {
          audio.currentTime = anchor.anchorPositionMs / 1000;
        }
        setIsPlaying(false);
        return;
      }

      // Scheduled start ahead in future for tight 2-4 phone lock
      const startDelayMs = anchor.anchorServerTimeMs - serverNow;
      if (startDelayMs > 40) {
        audio.currentTime = Math.max(0, (anchor.anchorPositionMs - latencyOffsetRef.current) / 1000);
        audio.playbackRate = 1.0;
        scheduledStartRef.current = window.setTimeout(() => {
          audio.play().then(() => setIsPlaying(true)).catch(() => {
            notify('Tap Play once to enable Party Mode audio.', 'info');
          });
        }, startDelayMs);
      } else {
        const currentMs = audio.currentTime * 1000;
        if (forceSeek || Math.abs(currentMs - targetMs) >= 250) {
          audio.currentTime = targetMs / 1000;
        }
        audio.playbackRate = 1.0;
        audio.play().then(() => setIsPlaying(true)).catch(() => {
          notify('Tap Play once to enable Party Mode audio.', 'info');
        });
      }
    },
    [currentTrack, localPlayTrack, notify]
  );

  // Use ref so WebSocket handler always calls latest sync logic
  const applyPartySyncRef = useRef(applyPartySyncState);
  applyPartySyncRef.current = applyPartySyncState;

  const sendPartyMessage = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(payload));
    return true;
  }, []);

  const connectPartySocket = useCallback(
    (onOpenSend: Record<string, unknown>) => {
      manualLeaveRef.current = false;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }

      const ws = new WebSocket(resolveWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setPartyConnected(true);
        setPartyReconnecting(false);
        reconnectAttemptsRef.current = 0;

        // Fire 3 rapid NTP clock sync pings
        for (let i = 0; i < 3; i++) {
          window.setTimeout(() => {
            sendPartyMessage({ type: 'ping', clientSentAt: Date.now() });
          }, i * 180);
        }
        ws.send(JSON.stringify(onOpenSend));
      };

      ws.onmessage = (event) => {
        let msg: Record<string, any>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'pong') {
          const recv = Date.now();
          const sent = Number(msg.clientSentAt || recv);
          const serverTime = Number(msg.serverTime || recv);
          const rtt = Math.max(0, recv - sent);
          const offset = serverTime - (sent + rtt / 2);
          rttSamplesRef.current = [...rttSamplesRef.current.slice(-6), { rtt, offset }];
          // Pick sample with lowest RTT for highest clock accuracy
          const best = [...rttSamplesRef.current].sort((a, b) => a.rtt - b.rtt)[0];
          serverOffsetRef.current = best.offset;
          setServerOffsetMs(Math.round(best.offset));
          setLastRttMs(Math.round(best.rtt));
          return;
        }

        if (msg.type === 'joined') {
          const room = msg.room as PartyRoomState;
          setPartyRoom(room);
          activePartyJoinRef.current = {
            code: room.code,
            displayName: String(onOpenSend.displayName || user?.displayName || 'Listener'),
          };
          notify(
            msg.isHost
              ? `Party created! Share code ${room.code}`
              : `Joined Party ${room.code} (${room.members.length}/${room.maxDevices} devices)`,
            'success'
          );
          if (room.playback.trackId) {
            void applyPartySyncRef.current(room, true);
          }
          return;
        }

        if (msg.type === 'room_state') {
          setPartyRoom(msg.room as PartyRoomState);
          return;
        }

        if (msg.type === 'sync_command') {
          const room = msg.room as PartyRoomState;
          setPartyRoom(room);
          void applyPartySyncRef.current(room, msg.action === 'seek' || msg.action === 'set_track');
          return;
        }

        if (msg.type === 'toast' && msg.message) {
          notify(String(msg.message), 'info');
          return;
        }

        if (msg.type === 'kicked') {
          manualLeaveRef.current = true;
          activePartyJoinRef.current = null;
          setPartyRoom(null);
          notify(String(msg.message || 'Removed from party.'), 'error');
          ws.close();
          return;
        }

        if (msg.type === 'error' && msg.message) {
          notify(String(msg.message), 'error');
        }
      };

      ws.onclose = () => {
        setPartyConnected(false);
        if (!manualLeaveRef.current && activePartyJoinRef.current) {
          setPartyReconnecting(true);
          const delay = Math.min(8000, 1000 * Math.pow(1.6, reconnectAttemptsRef.current));
          reconnectAttemptsRef.current += 1;
          reconnectTimerRef.current = window.setTimeout(() => {
            if (!activePartyJoinRef.current) return;
            connectPartySocket({
              type: 'join_room',
              code: activePartyJoinRef.current.code,
              deviceId: myDeviceIdRef.current,
              userId: user?.id || 'guest',
              displayName: activePartyJoinRef.current.displayName,
              platform: Capacitor.isNativePlatform() ? 'android' : 'web',
            });
          }, delay);
        }
      };
    },
    [notify, sendPartyMessage, user?.displayName, user?.id]
  );

  // Periodic clock ping + 3-tier drift correction while inside a Party Room
  useEffect(() => {
    if (!partyRoom) return;

    const pingInterval = window.setInterval(() => {
      sendPartyMessage({ type: 'ping', clientSentAt: Date.now() });
    }, 6000);

    const driftInterval = window.setInterval(() => {
      const audio = audioRef.current;
      const room = partyRoomRef.current;
      if (!audio || !room || room.playback.state !== 'playing' || audio.paused) return;

      const serverNow = Date.now() + serverOffsetRef.current;
      const targetMs =
        room.playback.anchorPositionMs +
        (serverNow - room.playback.anchorServerTimeMs) * room.playback.playbackRate -
        latencyOffsetRef.current;
      if (serverNow < room.playback.anchorServerTimeMs) return;

      const actualMs = audio.currentTime * 1000;
      const drift = actualMs - targetMs;
      setLastDriftMs(Math.round(drift));

      const absDrift = Math.abs(drift);
      if (absDrift < 40) {
        if (audio.playbackRate !== 1.0) audio.playbackRate = 1.0;
      } else if (absDrift < 250) {
        // Gentle pitch-preserved speed nudge
        audio.playbackRate = drift > 0 ? 0.97 : 1.03;
      } else {
        // Hard snap when drift exceeds 250ms
        audio.currentTime = Math.max(0, targetMs / 1000);
        audio.playbackRate = 1.0;
      }
    }, 750);

    const telemetryInterval = window.setInterval(() => {
      sendPartyMessage({
        type: 'telemetry',
        rttMs: lastRttMs,
        driftMs: lastDriftMs,
        isReady: true,
      });
    }, 3000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && partyRoomRef.current?.playback.state === 'playing') {
        void applyPartySyncRef.current(partyRoomRef.current, true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(pingInterval);
      window.clearInterval(driftInterval);
      window.clearInterval(telemetryInterval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [partyRoom, sendPartyMessage, lastRttMs, lastDriftMs]);

  // Party public actions
  const createPartyRoom = useCallback(
    (displayName: string, controlMode: 'host_only' | 'collaborative' = 'host_only') => {
      connectPartySocket({
        type: 'create_room',
        deviceId: myDeviceIdRef.current,
        userId: user?.id || 'guest',
        displayName: displayName.trim() || user?.displayName || 'Host',
        platform: Capacitor.isNativePlatform() ? 'android' : 'web',
        controlMode,
        initialTrackId: currentTrack?.id || null,
        initialPlaying: isPlaying,
        initialPositionMs: currentTime * 1000,
        initialQueue: queue.map((t) => t.id),
      });
    },
    [connectPartySocket, currentTime, currentTrack?.id, isPlaying, queue, user?.displayName, user?.id]
  );

  const joinPartyRoom = useCallback(
    (code: string, displayName: string) => {
      connectPartySocket({
        type: 'join_room',
        code: code.trim().toUpperCase(),
        deviceId: myDeviceIdRef.current,
        userId: user?.id || 'guest',
        displayName: displayName.trim() || user?.displayName || 'Guest',
        platform: Capacitor.isNativePlatform() ? 'android' : 'web',
      });
    },
    [connectPartySocket, user?.displayName, user?.id]
  );

  const leavePartyRoom = useCallback(() => {
    manualLeaveRef.current = true;
    activePartyJoinRef.current = null;
    if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
    sendPartyMessage({ type: 'leave_room' });
    wsRef.current?.close();
    wsRef.current = null;
    setPartyRoom(null);
    setPartyConnected(false);
    setPartyReconnecting(false);
    if (audioRef.current) audioRef.current.playbackRate = 1.0;
    notify('Left party room.', 'info');
  }, [notify, sendPartyMessage]);

  const partyQueueAdd = useCallback(
    (trackId: string) => {
      if (sendPartyMessage({ type: 'queue_add', trackId })) {
        notify('Added song to shared Party queue.', 'success');
      }
    },
    [notify, sendPartyMessage]
  );

  const partyQueueRemove = useCallback(
    (itemId: string) => {
      sendPartyMessage({ type: 'queue_remove', itemId });
    },
    [sendPartyMessage]
  );

  const partySetControlMode = useCallback(
    (mode: 'host_only' | 'collaborative') => {
      sendPartyMessage({ type: 'set_control_mode', controlMode: mode });
    },
    [sendPartyMessage]
  );

  const partyTransferHost = useCallback(
    (targetDeviceId: string) => {
      sendPartyMessage({ type: 'transfer_host', targetDeviceId });
    },
    [sendPartyMessage]
  );

  const partyKickMember = useCallback(
    (targetDeviceId: string) => {
      sendPartyMessage({ type: 'kick', targetDeviceId });
    },
    [sendPartyMessage]
  );

  // Unified player controls (route through Party server when inside a room!)
  const playTrack = useCallback(
    async (track: Track, list?: Track[]) => {
      if (list) setQueue(list.filter((t) => t.id !== track.id));
      if (partyRoomRef.current) {
        if (!canControlParty) {
          partyQueueAdd(track.id);
          return;
        }
        sendPartyMessage({ type: 'set_track', trackId: track.id });
        return;
      }
      await localPlayTrack(track, true, 0);
    },
    [canControlParty, localPlayTrack, partyQueueAdd, sendPartyMessage]
  );

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!currentTrack) {
      if (tracks.length > 0) void playTrack(tracks[0], tracks);
      return;
    }

    if (partyRoomRef.current) {
      if (!canControlParty) {
        notify('Only the Party Host can pause or resume playback.', 'info');
        return;
      }
      sendPartyMessage({
        type: partyRoomRef.current.playback.state === 'playing' ? 'pause' : 'play',
        positionMs: Math.round(audio.currentTime * 1000),
      });
      return;
    }

    if (audio.paused) {
      audio.play().then(() => setIsPlaying(true)).catch(() => undefined);
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [canControlParty, currentTrack, notify, playTrack, sendPartyMessage, tracks]);

  const playNext = useCallback(() => {
    if (partyRoomRef.current) {
      if (!canControlParty) {
        notify('Only the Party Host can skip tracks.', 'info');
        return;
      }
      sendPartyMessage({ type: 'next' });
      return;
    }

    if (repeat === 'one' && currentTrack) {
      void localPlayTrack(currentTrack, true, 0);
      return;
    }
    if (queue.length > 0) {
      const idx = shuffle ? Math.floor(Math.random() * queue.length) : 0;
      const next = queue[idx];
      setQueue((prev) => prev.filter((_, i) => i !== idx));
      void localPlayTrack(next, true, 0);
      return;
    }
    if (tracks.length > 0) {
      const curIdx = tracks.findIndex((t) => t.id === currentTrack?.id);
      if (curIdx === tracks.length - 1 && repeat === 'off') {
        setIsPlaying(false);
        return;
      }
      const nextIdx = shuffle
        ? Math.floor(Math.random() * tracks.length)
        : (curIdx + 1) % tracks.length;
      void localPlayTrack(tracks[nextIdx], true, 0);
    }
  }, [canControlParty, currentTrack, localPlayTrack, notify, queue, repeat, sendPartyMessage, shuffle, tracks]);

  const playPrev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3 && !partyRoomRef.current) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (partyRoomRef.current) {
      if (!canControlParty) {
        notify('Only the Party Host can change tracks.', 'info');
        return;
      }
      sendPartyMessage({ type: 'prev' });
      return;
    }
    if (tracks.length > 0) {
      const curIdx = tracks.findIndex((t) => t.id === currentTrack?.id);
      const prevIdx = curIdx <= 0 ? tracks.length - 1 : curIdx - 1;
      void localPlayTrack(tracks[prevIdx], true, 0);
    }
  }, [canControlParty, currentTrack?.id, localPlayTrack, notify, sendPartyMessage, tracks]);

  const seekTo = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const safe = Math.max(0, Math.min(seconds, duration || seconds));
      if (partyRoomRef.current) {
        if (!canControlParty) {
          notify('Only the Party Host can seek in Party Mode.', 'info');
          return;
        }
        sendPartyMessage({ type: 'seek', positionMs: Math.round(safe * 1000) });
        return;
      }
      audio.currentTime = safe;
      setCurrentTime(safe);
    },
    [canControlParty, duration, notify, sendPartyMessage]
  );

  const setVolume = useCallback((val: number) => {
    const v = Math.max(0, Math.min(1, val));
    setVolumeState(v);
    setMuted(v === 0);
    if (audioRef.current) {
      audioRef.current.volume = v;
      audioRef.current.muted = v === 0;
    }
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (audioRef.current) audioRef.current.muted = next;
      return next;
    });
  }, []);

  const toggleShuffle = useCallback(() => setShuffle((p) => !p), []);
  const cycleRepeat = useCallback(
    () => setRepeat((p) => (p === 'off' ? 'all' : p === 'all' ? 'one' : 'off')),
    []
  );

  const addToQueue = useCallback(
    (track: Track) => {
      if (partyRoomRef.current) {
        partyQueueAdd(track.id);
        return;
      }
      setQueue((prev) => [...prev, track]);
      notify(`Added "${track.title}" to queue.`, 'success');
    },
    [notify, partyQueueAdd]
  );

  const removeFromQueue = useCallback((index: number) => {
    setQueue((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const clearQueue = useCallback(() => setQueue([]), []);

  // Wire HTML5 Audio events + Media Session API for lock screen & headset controls
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onLoadedMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) setDuration(audio.duration);
    };
    const onWaiting = () => setIsBuffering(true);
    const onCanPlay = () => setIsBuffering(false);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      if (!partyRoomRef.current || isPartyHost) {
        playNext();
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMeta);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMeta);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
    };
  }, [isPartyHost, playNext]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artwork: [{ src: resolveApiUrl(currentTrack.coverUrl), sizes: '512x512', type: 'image/jpeg' }],
    });
    navigator.mediaSession.setActionHandler('play', () => togglePlay());
    navigator.mediaSession.setActionHandler('pause', () => togglePlay());
    navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
    navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') seekTo(details.seekTime);
    });
  }, [currentTrack, playNext, playPrev, seekTo, togglePlay]);

  return (
    <PlayerPartyContext.Provider
      value={{
        currentTrack,
        isPlaying,
        isBuffering,
        isOfflinePlayback,
        currentTime,
        duration,
        volume,
        muted,
        shuffle,
        repeat,
        queue,
        fullPlayerOpen,
        setFullPlayerOpen,
        playTrack,
        togglePlay,
        playNext,
        playPrev,
        seekTo,
        setVolume,
        toggleMute,
        toggleShuffle,
        cycleRepeat,
        addToQueue,
        removeFromQueue,
        clearQueue,
        partyConnected,
        partyReconnecting,
        partyRoom,
        myDeviceId: myDeviceIdRef.current,
        isPartyHost,
        canControlParty,
        serverOffsetMs,
        lastRttMs,
        lastDriftMs,
        latencyOffsetMs,
        setLatencyOffsetMs,
        createPartyRoom,
        joinPartyRoom,
        leavePartyRoom,
        partyQueueAdd,
        partyQueueRemove,
        partySetControlMode,
        partyTransferHost,
        partyKickMember,
      }}
    >
      {children}
    </PlayerPartyContext.Provider>
  );
};

export function usePlayer() {
  const ctx = useContext(PlayerPartyContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerPartyProvider');
  return ctx;
}
