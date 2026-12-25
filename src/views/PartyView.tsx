import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  LogOut,
  Monitor,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  SkipForward,
  Smartphone,
  Trash2,
  UserX,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerPartyContext';
import { formatDuration } from '../utils/format';

export const PartyView: React.FC = () => {
  const { user } = useAuth();
  const { tracks, notify } = useApp();
  const {
    partyRoom,
    partyConnected,
    partyReconnecting,
    myDeviceId,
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
    playTrack,
    togglePlay,
    playNext,
    partyQueueAdd,
    partyQueueRemove,
    partySetControlMode,
    partyTransferHost,
    partyKickMember,
    currentTrack,
    isPlaying,
  } = usePlayer();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [joinCode, setJoinCode] = useState('');
  const [controlMode, setControlMode] = useState<'host_only' | 'collaborative'>('host_only');
  const [copied, setCopied] = useState(false);

  // Pre-fill party code if opened via invite URL (?party=CODE)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('party');
    if (code) setJoinCode(code.toUpperCase());
  }, []);

  useEffect(() => {
    if (user?.displayName && !displayName) setDisplayName(user.displayName);
  }, [user?.displayName, displayName]);

  const copyCode = async (withUrl = false) => {
    if (!partyRoom) return;
    const text = withUrl
      ? `${window.location.origin}/?party=${partyRoom.code}`
      : partyRoom.code;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      notify(withUrl ? 'Invite link copied!' : 'Party code copied!', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify('Could not copy automatically. Share code: ' + partyRoom.code, 'info');
    }
  };

  if (!partyRoom) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Music Party Mode</h1>
            <p className="page-subtitle">
              Listen together in tight real-time sync across 2–4 Android or Chrome devices using a unique room code.
            </p>
          </div>
        </div>

        <div className="panel-grid">
          <div className="panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <Radio size={22} color="#0a84ff" />
              <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>
                Create a Party
              </h2>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginTop: 0, marginBottom: 18 }}>
              Generate a unique 6-character code and host synchronized playback for up to 4 phones or Chrome tabs.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="field">
                <label htmlFor="host-name">Your Device Name</label>
                <input
                  id="host-name"
                  type="text"
                  className="input"
                  placeholder="e.g. Aman's Phone"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="control-mode">Control Permissions</label>
                <select
                  id="control-mode"
                  className="select"
                  value={controlMode}
                  onChange={(e) => setControlMode(e.target.value as 'host_only' | 'collaborative')}
                >
                  <option value="host_only">Host controls playback (guests can queue)</option>
                  <option value="collaborative">Collaborative (anyone can control)</option>
                </select>
              </div>

              <button
                id="create-party-btn"
                type="button"
                className="btn btn-primary"
                onClick={() => createPartyRoom(displayName || 'Host Device', controlMode)}
              >
                <Radio size={16} /> Create Party Room
              </button>
            </div>
          </div>

          <div className="panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <Users size={22} color="#56b4ff" />
              <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>
                Join a Party
              </h2>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginTop: 0, marginBottom: 18 }}>
              Enter the 6-character code from the host device to sync your audio immediately.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!joinCode.trim()) return;
                joinPartyRoom(joinCode.trim(), displayName || 'Guest Device');
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div className="field">
                <label htmlFor="guest-name">Your Device Name</label>
                <input
                  id="guest-name"
                  type="text"
                  className="input"
                  placeholder="e.g. Rohan's Chrome"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="party-code-input">Room Code</label>
                <input
                  id="party-code-input"
                  type="text"
                  className="input"
                  placeholder="e.g. K7M4P9"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  style={{ letterSpacing: '0.18em', fontWeight: 700, textTransform: 'uppercase' }}
                  required
                />
              </div>

              <button id="join-party-btn" type="submit" className="btn btn-secondary">
                <Users size={16} /> Join Party Room
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const roomTrack = tracks.find((t) => t.id === partyRoom.playback.trackId) || currentTrack;
  const syncColor = Math.abs(lastDriftMs) < 40 ? 'green' : Math.abs(lastDriftMs) < 160 ? 'amber' : 'red';

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            Live Party Room
            <span className={`pill-tag ${partyConnected ? 'green' : 'amber'}`}>
              {partyReconnecting ? (
                <>
                  <RefreshCw size={12} style={{ animation: 'spin 1s linear infinite' }} /> Reconnecting
                </>
              ) : partyConnected ? (
                'Synced Live'
              ) : (
                'Connecting'
              )}
            </span>
          </h1>
          <p className="page-subtitle">
            {partyRoom.members.length}/{partyRoom.maxDevices} devices connected · RTT {lastRttMs}ms · Drift {lastDriftMs}ms · Clock offset {serverOffsetMs}ms
          </p>
        </div>

        <button type="button" className="btn btn-danger btn-sm" onClick={leavePartyRoom}>
          <LogOut size={15} /> Leave Party
        </button>
      </div>

      <div className="panel" style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 18 }}>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--text-muted)', marginBottom: 8 }}>
              Share Room Code
            </div>
            <div className="party-code-box" id="active-party-code">{partyRoom.code}</div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void copyCode(false)}>
              {copied ? <Check size={15} /> : <Copy size={15} />} Copy Code
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyCode(true)}>
              Copy Invite Link
            </button>
            {isPartyHost && (
              <select
                className="select"
                style={{ width: 'auto', height: 32, padding: '0 10px', fontSize: '0.8rem' }}
                value={partyRoom.controlMode}
                onChange={(e) => partySetControlMode(e.target.value as 'host_only' | 'collaborative')}
              >
                <option value="host_only">Host-only controls</option>
                <option value="collaborative">Everyone can control</option>
              </select>
            )}
          </div>
        </div>
      </div>

      {/* Synced Playback Card */}
      <div className="panel" style={{ marginBottom: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
            <img
              src={roomTrack?.coverUrl || '/covers/hindi_midnight.jpg'}
              alt=""
              style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover' }}
            />
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--blue-bright)', textTransform: 'uppercase' }}>
                <span className={`status-dot ${syncColor}`} style={{ marginRight: 6 }} />
                {partyRoom.playback.state === 'playing' ? 'Synchronized Playback Active' : 'Paused / Waiting'}
              </div>
              <h3 style={{ margin: '4px 0 2px', fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>
                {roomTrack ? roomTrack.title : 'Pick a song below to start'}
              </h3>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {roomTrack ? roomTrack.artist : 'Shared room audio stays aligned across all phones'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!canControlParty}
              onClick={togglePlay}
            >
              {isPlaying && partyRoom.playback.state === 'playing' ? (
                <>
                  <Pause size={15} /> Pause All
                </>
              ) : (
                <>
                  <Play size={15} fill="#fff" /> Play All
                </>
              )}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!canControlParty}
              onClick={playNext}
            >
              <SkipForward size={15} /> Skip
            </button>
          </div>
        </div>

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            Bluetooth Latency Calibration: {latencyOffsetMs >= 0 ? `+${latencyOffsetMs}` : latencyOffsetMs} ms
          </span>
          <input
            type="range"
            min={-250}
            max={250}
            step={5}
            value={latencyOffsetMs}
            onChange={(e) => setLatencyOffsetMs(Number(e.target.value))}
            className="range-slider"
            style={{ maxWidth: 220 }}
          />
          {latencyOffsetMs !== 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLatencyOffsetMs(0)}>
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Connected Devices */}
      <section className="section">
        <div className="section-header">
          <h2 className="section-title">
            Connected Devices ({partyRoom.members.length}/{partyRoom.maxDevices})
          </h2>
        </div>
        <div className="member-grid">
          {partyRoom.members.map((m) => {
            const isMe = m.deviceId === myDeviceId;
            return (
              <div key={m.deviceId} className="member-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.92rem' }}>
                    {m.platform === 'android' ? <Smartphone size={16} color="#56b4ff" /> : <Monitor size={16} color="#56b4ff" />}
                    <span>{m.displayName}{isMe ? ' (You)' : ''}</span>
                  </div>
                  {m.isHost && (
                    <span className="pill-tag blue">
                      <Crown size={12} /> Host
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  <span>RTT: {m.rttMs}ms</span>
                  <span>·</span>
                  <span>Drift: {m.driftMs}ms</span>
                </div>

                {isPartyHost && !isMe && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => partyTransferHost(m.deviceId)}
                    >
                      Make Host
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => partyKickMember(m.deviceId)}
                      aria-label={`Remove ${m.displayName}`}
                    >
                      <UserX size={13} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="panel-grid">
        {/* Shared Queue */}
        <div className="panel">
          <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>
            Shared Queue ({partyRoom.queue.length})
          </h3>
          {partyRoom.queue.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem', margin: 0 }}>
              Shared queue is empty. Add songs from the catalog on the right.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {partyRoom.queue.map((q) => {
                const trk = tracks.find((t) => t.id === q.trackId);
                if (!trk) return null;
                return (
                  <div
                    key={q.itemId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: 8,
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.04)',
                    }}
                  >
                    <img src={trk.coverUrl} alt="" style={{ width: 38, height: 38, borderRadius: 7, objectFit: 'cover' }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="track-title" style={{ fontSize: '0.86rem' }}>{trk.title}</div>
                      <div className="track-artist" style={{ fontSize: '0.74rem' }}>
                        Added by {q.addedBy} · {formatDuration(trk.durationSec)}
                      </div>
                    </div>
                    {canControlParty && (
                      <button type="button" className="icon-btn" onClick={() => partyQueueRemove(q.itemId)}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Add Songs to Party */}
        <div className="panel">
          <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>
            Play or Queue Songs
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 330, overflowY: 'auto' }}>
            {tracks.map((t) => (
              <div
                key={t.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: 8,
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.04)',
                }}
              >
                <img src={t.coverUrl} alt="" style={{ width: 38, height: 38, borderRadius: 7, objectFit: 'cover' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="track-title" style={{ fontSize: '0.86rem' }}>{t.title}</div>
                  <div className="track-artist" style={{ fontSize: '0.74rem' }}>{t.artist}</div>
                </div>
                {canControlParty && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void playTrack(t)}
                  >
                    <Play size={13} fill="#fff" />
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => partyQueueAdd(t.id)}
                  title="Add to Shared Queue"
                >
                  <Plus size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
