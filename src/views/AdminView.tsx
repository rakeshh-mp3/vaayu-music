import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Cloud,
  ExternalLink,
  FolderPlus,
  FolderSync,
  ImagePlus,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import type { AdminStats, DriveStatus } from '../types';
import { formatBytes, formatDuration, formatRelativeTime } from '../utils/format';

export const AdminView: React.FC = () => {
  const { user, needsOwnerSetup, openAuthModal, refreshConfig } = useAuth();
  const { categories, tracks, playlists, refreshCatalog, deletePlaylist, notify } = useApp();

  const [tab, setTab] = useState<'stats' | 'drive' | 'tracks' | 'categories' | 'playlists' | 'ads' | 'logs'>('stats');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [driveStatus, setDriveStatus] = useState<DriveStatus | null>(null);
  const [driveFolders, setDriveFolders] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(false);

  // Drive config form
  const [driveMode, setDriveMode] = useState<'oauth' | 'service_account'>('oauth');
  const [rootFolderId, setRootFolderId] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [refreshToken, setRefreshToken] = useState('');
  const [serviceAccountJson, setServiceAccountJson] = useState('');
  const [syncingDrive, setSyncingDrive] = useState(false);

  // Track Upload form
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadArtist, setUploadArtist] = useState('');
  const [uploadAlbum, setUploadAlbum] = useState('');
  const [uploadCategoryId, setUploadCategoryId] = useState('');
  const [uploadFeatured, setUploadFeatured] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Category form
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catType, setCatType] = useState<'music' | 'podcast'>('music');
  const [catFolder, setCatFolder] = useState('');

  // Ads & Settings form
  const [adsEnabled, setAdsEnabled] = useState(true);
  const [sponsorName, setSponsorName] = useState('');
  const [adHeadline, setAdHeadline] = useState('');
  const [adDesc, setAdDesc] = useState('');
  const [adCtaLabel, setAdCtaLabel] = useState('');
  const [adCtaUrl, setAdCtaUrl] = useState('');
  const [allowSignup, setAllowSignup] = useState(true);

  const loadAdminData = useCallback(async () => {
    if (!user || user.role !== 'owner') return;
    setLoading(true);
    try {
      const [st, dr, cfg] = await Promise.all([
        api.adminGetStats(),
        api.adminDriveStatus(),
        api.adminGetSettings(),
      ]);
      setStats(st);
      setDriveStatus(dr);
      setDriveMode(dr.mode);
      setRootFolderId(dr.rootFolderId || '');

      const s = cfg.settings;
      if (s?.ads) {
        setAdsEnabled(Boolean(s.ads.enabled));
        setSponsorName(s.ads.sponsorName || '');
        setAdHeadline(s.ads.headline || '');
        setAdDesc(s.ads.description || '');
        setAdCtaLabel(s.ads.ctaLabel || '');
        setAdCtaUrl(s.ads.ctaUrl || '');
      }
      if (typeof s?.allowPublicSignup === 'boolean') {
        setAllowSignup(s.allowPublicSignup);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load admin data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, user]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  useEffect(() => {
    if (categories.length > 0 && !uploadCategoryId) {
      setUploadCategoryId(categories[0].id);
    }
  }, [categories, uploadCategoryId]);

  if (!user || user.role !== 'owner') {
    return (
      <div className="empty-state" style={{ maxWidth: 540, margin: '40px auto' }}>
        <ShieldCheck size={42} color="#0a84ff" />
        <h3>{needsOwnerSetup ? 'Initialize Owner Admin Account' : 'Owner-Only Admin Dashboard'}</h3>
        <p>
          {needsOwnerSetup
            ? 'No owner account exists yet. Create your secure Owner Admin account to manage Google Drive, songs, podcasts, categories, and advertisements.'
            : 'This area is restricted to the verified owner account. Sign in with your owner credentials to continue.'}
        </p>
        <button
          id="admin-auth-trigger"
          type="button"
          className="btn btn-primary"
          style={{ marginTop: 16 }}
          onClick={() => openAuthModal(needsOwnerSetup ? 'setup-owner' : 'login')}
        >
          {needsOwnerSetup ? 'Setup Owner Account' : 'Owner Sign In'}
        </button>
      </div>
    );
  }

  const handleSaveDriveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await api.adminSaveDriveConfig({
        mode: driveMode,
        rootFolderId: rootFolderId || 'root',
        clientId: clientId || undefined,
        clientSecret: clientSecret || undefined,
        refreshToken: refreshToken || undefined,
        serviceAccountJson: serviceAccountJson || undefined,
      });
      setDriveStatus(updated);
      setClientSecret('');
      setRefreshToken('');
      setServiceAccountJson('');
      notify('Google Drive configuration saved securely on server.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save Drive config.', 'error');
    }
  };

  const handleStartOAuth = async () => {
    try {
      const { url } = await api.adminGetDriveAuthUrl();
      window.open(url, '_blank', 'noopener,noreferrer');
      notify('Complete Google authorization in the new tab, then click Refresh.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open OAuth consent page.', 'error');
    }
  };

  const handleSyncDrive = async () => {
    setSyncingDrive(true);
    try {
      const res = await api.adminSyncDrive();
      setDriveStatus(res.status);
      await refreshCatalog();
      await loadAdminData();
      notify(`Drive sync complete: +${res.job.filesAdded} added, ${res.job.filesUpdated} updated.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Drive sync failed.', 'error');
    } finally {
      setSyncingDrive(false);
    }
  };

  const handleListFolders = async () => {
    try {
      const res = await api.adminListDriveFolders(rootFolderId || undefined);
      setDriveFolders(res.folders);
      notify(`Found ${res.folders.length} Drive folders.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not fetch Drive folders.', 'error');
    }
  };

  const handleUploadTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile) {
      notify('Select an audio file first.', 'error');
      return;
    }
    setUploading(true);
    try {
      let coverUrl = '';
      if (coverFile) {
        const uploadedCov = await api.adminUploadCover(coverFile);
        coverUrl = uploadedCov.coverUrl;
      }
      const fd = new FormData();
      fd.append('audio', audioFile);
      fd.append('title', uploadTitle);
      fd.append('artist', uploadArtist);
      fd.append('album', uploadAlbum);
      fd.append('categoryId', uploadCategoryId);
      fd.append('isFeatured', String(uploadFeatured));
      if (coverUrl) fd.append('coverUrl', coverUrl);

      await api.adminUploadTrack(fd);
      setAudioFile(null);
      setCoverFile(null);
      setUploadTitle('');
      setUploadArtist('');
      setUploadAlbum('');
      setUploadFeatured(false);
      await refreshCatalog();
      await loadAdminData();
      notify('Track uploaded and published live!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleUpdateCover = async (trackId: string, file: File) => {
    try {
      const { coverUrl } = await api.adminUploadCover(file);
      await api.adminUpdateTrack(trackId, { coverUrl });
      await refreshCatalog();
      notify('Album cover updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update cover.', 'error');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    try {
      await api.adminCreateCategory({
        name: catName.trim(),
        description: catDesc.trim(),
        contentType: catType,
        driveFolderName: catFolder.trim() || catName.trim(),
      });
      setCatName('');
      setCatDesc('');
      setCatFolder('');
      await refreshCatalog();
      await loadAdminData();
      notify('Category added!', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create category.', 'error');
    }
  };

  const handleSaveAds = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.adminUpdateSettings({
        allowPublicSignup: allowSignup,
        ads: {
          enabled: adsEnabled,
          sponsorName,
          headline: adHeadline,
          description: adDesc,
          ctaLabel: adCtaLabel,
          ctaUrl: adCtaUrl,
        },
      });
      await refreshConfig();
      await loadAdminData();
      notify(`Settings saved (Ads ${adsEnabled ? 'enabled' : 'disabled'}).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Owner Admin Dashboard</h1>
          <p className="page-subtitle">
            Manage Google Drive integration, songs, podcasts, categories, playlists, advertisements, and live usage metrics.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadAdminData()} disabled={loading}>
          <RefreshCw size={15} style={loading ? { animation: 'spin 1s linear infinite' } : undefined} /> Refresh
        </button>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'stats' ? 'active' : ''}`} onClick={() => setTab('stats')}>
          <BarChart3 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> Overview
        </button>
        <button type="button" className={`tab-btn ${tab === 'drive' ? 'active' : ''}`} onClick={() => setTab('drive')}>
          <Cloud size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> Google Drive
        </button>
        <button type="button" className={`tab-btn ${tab === 'tracks' ? 'active' : ''}`} onClick={() => setTab('tracks')}>
          <Upload size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> Songs &amp; Podcasts
        </button>
        <button type="button" className={`tab-btn ${tab === 'categories' ? 'active' : ''}`} onClick={() => setTab('categories')}>
          <FolderPlus size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> Categories
        </button>
        <button type="button" className={`tab-btn ${tab === 'playlists' ? 'active' : ''}`} onClick={() => setTab('playlists')}>
          Playlists
        </button>
        <button type="button" className={`tab-btn ${tab === 'ads' ? 'active' : ''}`} onClick={() => setTab('ads')}>
          <Megaphone size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} /> Ads &amp; Settings
        </button>
        <button type="button" className={`tab-btn ${tab === 'logs' ? 'active' : ''}`} onClick={() => setTab('logs')}>
          Audit Logs
        </button>
      </div>

      {/* OVERVIEW / STATS */}
      {tab === 'stats' && stats && (
        <div>
          <div className="stat-grid">
            <div className="stat-card">
              <div className="stat-label">Total Plays</div>
              <div className="stat-value">{stats.totals.plays}</div>
              <div className="stat-meta">{stats.totals.downloads} offline downloads</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Music &amp; Podcasts</div>
              <div className="stat-value">{stats.totals.tracks + stats.totals.podcasts}</div>
              <div className="stat-meta">{stats.totals.tracks} songs · {stats.totals.podcasts} episodes</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Active Party Rooms</div>
              <div className="stat-value">{stats.totals.activePartyRooms}</div>
              <div className="stat-meta">{stats.totals.activePartyListeners} synced listeners</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Registered Users</div>
              <div className="stat-value">{stats.totals.users}</div>
              <div className="stat-meta">{formatBytes(stats.totals.storageBytes)} catalog size</div>
            </div>
          </div>

          <div className="panel-grid">
            <div className="panel">
              <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>Category Breakdown</h3>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Type</th>
                      <th>Items</th>
                      <th>Plays</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.categoryBreakdown.map((c) => (
                      <tr key={c.categoryId}>
                        <td style={{ fontWeight: 600 }}>{c.name}</td>
                        <td><span className="pill-tag">{c.contentType}</span></td>
                        <td>{c.trackCount}</td>
                        <td>{c.plays}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>Top Played Tracks</h3>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Plays</th>
                      <th>Downloads</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.topTracks.map((t) => (
                      <tr key={t.id}>
                        <td style={{ fontWeight: 600 }}>{t.title}</td>
                        <td>{t.playCount}</td>
                        <td>{t.downloadCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GOOGLE DRIVE INTEGRATION */}
      {tab === 'drive' && (
        <div className="panel-grid">
          <div className="panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-display)' }}>Connection Status</h3>
              <span className={`pill-tag ${driveStatus?.connected ? 'green' : 'amber'}`}>
                {driveStatus?.connected ? 'Connected' : 'Not Connected'}
              </span>
            </div>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 0 }}>
              Credentials stay strictly on the server inside <code>server/data/drive-auth.json</code> (mode <code>0600</code>) or environment variables — never sent to browsers or Android apps.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.84rem', marginBottom: 16 }}>
              <div>Account: <strong>{driveStatus?.accountEmail || '—'}</strong></div>
              <div>Root Folder ID: <code>{driveStatus?.rootFolderId || 'Not set'}</code></div>
              <div>Synced Drive Tracks: <strong>{driveStatus?.syncedTracksCount || 0}</strong></div>
              <div>Last Sync: <strong>{driveStatus?.lastSyncAt ? formatRelativeTime(driveStatus.lastSyncAt) : 'Never'}</strong></div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleSyncDrive()}
                disabled={syncingDrive || !driveStatus?.connected}
              >
                <FolderSync size={15} /> {syncingDrive ? 'Syncing...' : 'Sync Drive Folders'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleListFolders()}
                disabled={!driveStatus?.connected}
              >
                Browse Folders
              </button>
              {driveStatus?.hasOAuthClient && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleStartOAuth()}>
                  <ExternalLink size={14} /> Connect OAuth
                </button>
              )}
              {driveStatus?.connected && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={async () => {
                    const st = await api.adminDisconnectDrive();
                    setDriveStatus(st);
                    notify('Google Drive disconnected.', 'info');
                  }}
                >
                  Disconnect
                </button>
              )}
            </div>

            {driveFolders.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
                  Folders found in Drive Root:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {driveFolders.map((f) => (
                    <span key={f.id} className="pill-tag blue">{f.name}</span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="panel">
            <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>Configure Google Drive API</h3>
            <form onSubmit={(e) => void handleSaveDriveConfig(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label>Authentication Mode</label>
                <select className="select" value={driveMode} onChange={(e) => setDriveMode(e.target.value as 'oauth' | 'service_account')}>
                  <option value="oauth">OAuth 2.0 (Personal Google Drive)</option>
                  <option value="service_account">Service Account JSON (Workspace Shared Drive)</option>
                </select>
              </div>
              <div className="field">
                <label>Root Music Folder ID</label>
                <input
                  type="text"
                  className="input"
                  placeholder="Paste Google Drive folder ID (or root)"
                  value={rootFolderId}
                  onChange={(e) => setRootFolderId(e.target.value)}
                  required
                />
              </div>
              {driveMode === 'oauth' ? (
                <>
                  <div className="field">
                    <label>Google Client ID (server-only)</label>
                    <input type="text" className="input" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="xxxx.apps.googleusercontent.com" />
                  </div>
                  <div className="field">
                    <label>Google Client Secret (server-only)</label>
                    <input type="password" className="input" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} placeholder="Leave blank to keep existing" />
                  </div>
                  <div className="field">
                    <label>Refresh Token (optional — or use OAuth button)</label>
                    <input type="password" className="input" value={refreshToken} onChange={(e) => setRefreshToken(e.target.value)} placeholder="Paste offline refresh token" />
                  </div>
                </>
              ) : (
                <div className="field">
                  <label>Service Account JSON</label>
                  <textarea
                    className="textarea"
                    placeholder='{"type":"service_account",...}'
                    value={serviceAccountJson}
                    onChange={(e) => setServiceAccountJson(e.target.value)}
                  />
                </div>
              )}
              <button type="submit" className="btn btn-primary">Save Drive Config</button>
            </form>
          </div>
        </div>
      )}

      {/* SONGS & PODCASTS MANAGER */}
      {tab === 'tracks' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="panel">
            <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>Upload Song or Podcast Episode</h3>
            <form onSubmit={(e) => void handleUploadTrack(e)} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <div className="field">
                <label>Audio File (MP3/M4A/WAV/FLAC)</label>
                <input type="file" accept="audio/*" className="input" onChange={(e) => setAudioFile(e.target.files?.[0] || null)} required />
              </div>
              <div className="field">
                <label>Album Cover (optional)</label>
                <input type="file" accept="image/*" className="input" onChange={(e) => setCoverFile(e.target.files?.[0] || null)} />
              </div>
              <div className="field">
                <label>Title (auto-read from tags if blank)</label>
                <input type="text" className="input" value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} placeholder="Song / episode title" />
              </div>
              <div className="field">
                <label>Artist / Host</label>
                <input type="text" className="input" value={uploadArtist} onChange={(e) => setUploadArtist(e.target.value)} placeholder="Artist name" />
              </div>
              <div className="field">
                <label>Album / Show</label>
                <input type="text" className="input" value={uploadAlbum} onChange={(e) => setUploadAlbum(e.target.value)} placeholder="Album or podcast show" />
              </div>
              <div className="field">
                <label>Category</label>
                <select className="select" value={uploadCategoryId} onChange={(e) => setUploadCategoryId(e.target.value)}>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.contentType})</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  className={`toggle-switch ${uploadFeatured ? 'on' : ''}`}
                  onClick={() => setUploadFeatured((v) => !v)}
                  aria-label="Toggle featured"
                />
                <span style={{ fontSize: '0.86rem' }}>Feature on Home Hero</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button type="submit" className="btn btn-primary" disabled={uploading} style={{ width: '100%' }}>
                  <Upload size={15} /> {uploading ? 'Uploading...' : 'Upload & Publish'}
                </button>
              </div>
            </form>
          </div>

          <div className="panel">
            <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>All Library Tracks ({tracks.length})</h3>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Cover</th>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Source</th>
                    <th>Duration</th>
                    <th>Plays</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tracks.map((t) => {
                    const cat = categories.find((c) => c.id === t.categoryId);
                    return (
                      <tr key={t.id}>
                        <td>
                          <img src={t.coverUrl} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover' }} />
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{t.title}</div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t.artist}</div>
                        </td>
                        <td>{cat?.name || '—'}</td>
                        <td><span className={`pill-tag ${t.source === 'drive' ? 'blue' : ''}`}>{t.source}</span></td>
                        <td>{formatDuration(t.durationSec)}</td>
                        <td>{t.playCount}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }} title="Replace cover image">
                              <ImagePlus size={14} /> Cover
                              <input
                                type="file"
                                accept="image/*"
                                hidden
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) void handleUpdateCover(t.id, f);
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={async () => {
                                await api.adminDeleteTrack(t.id);
                                await refreshCatalog();
                                await loadAdminData();
                                notify(`Deleted "${t.title}".`, 'success');
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CATEGORIES */}
      {tab === 'categories' && (
        <div className="panel-grid">
          <div className="panel">
            <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>Add Category or Podcast Hub</h3>
            <form onSubmit={(e) => void handleCreateCategory(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label>Category Name</label>
                <input type="text" className="input" placeholder="e.g. Bhakti Songs, Punjabi Hits, Tech Podcasts" value={catName} onChange={(e) => setCatName(e.target.value)} required />
              </div>
              <div className="field">
                <label>Content Type</label>
                <select className="select" value={catType} onChange={(e) => setCatType(e.target.value as 'music' | 'podcast')}>
                  <option value="music">Music</option>
                  <option value="podcast">Podcast</option>
                </select>
              </div>
              <div className="field">
                <label>Google Drive Folder Name (auto-mapping)</label>
                <input type="text" className="input" placeholder="Matches Drive subfolder name" value={catFolder} onChange={(e) => setCatFolder(e.target.value)} />
              </div>
              <div className="field">
                <label>Description</label>
                <input type="text" className="input" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} placeholder="Short description" />
              </div>
              <button type="submit" className="btn btn-primary">Add Category</button>
            </form>
          </div>

          <div className="panel">
            <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>Existing Categories ({categories.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {categories.map((c) => {
                const count = tracks.filter((t) => t.categoryId === c.id).length;
                return (
                  <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, borderRadius: 10, background: 'rgba(255,255,255,0.04)' }}>
                    <img src={c.coverUrl} alt="" style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover' }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600 }}>{c.name}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                        {c.contentType} · {count} items · Folder: {c.driveFolderName || '—'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={async () => {
                        try {
                          await api.adminDeleteCategory(c.id);
                          await refreshCatalog();
                          await loadAdminData();
                          notify(`Deleted category "${c.name}".`, 'success');
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Cannot delete category.', 'error');
                        }
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* PLAYLISTS */}
      {tab === 'playlists' && (
        <div className="panel">
          <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>Manage Playlists ({playlists.length})</h3>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Cover</th>
                  <th>Name</th>
                  <th>Tracks</th>
                  <th>Visibility</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {playlists.map((pl) => (
                  <tr key={pl.id}>
                    <td><img src={pl.coverUrl} alt="" style={{ width: 40, height: 40, borderRadius: 8, objectFit: 'cover' }} /></td>
                    <td style={{ fontWeight: 600 }}>{pl.name}</td>
                    <td>{pl.trackIds.length}</td>
                    <td><span className="pill-tag blue">{pl.isPublic ? 'Public' : 'Private'}</span></td>
                    <td>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => void deletePlaylist(pl.id)}>
                        <Trash2 size={14} /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ADS & SETTINGS */}
      {tab === 'ads' && (
        <div className="panel" style={{ maxWidth: 680 }}>
          <h3 style={{ margin: '0 0 16px', fontFamily: 'var(--font-display)' }}>Advertisements &amp; App Controls</h3>
          <form onSubmit={(e) => void handleSaveAds(e)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderRadius: 12, background: 'rgba(255,255,255,0.04)' }}>
              <div>
                <div style={{ fontWeight: 700 }}>Enable Advertisements</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Shows or hides the sponsored banner on Home immediately across all users.
                </div>
              </div>
              <button
                id="toggle-ads-switch"
                type="button"
                className={`toggle-switch ${adsEnabled ? 'on' : ''}`}
                onClick={() => setAdsEnabled((v) => !v)}
                aria-label="Toggle advertisements"
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderRadius: 12, background: 'rgba(255,255,255,0.04)' }}>
              <div>
                <div style={{ fontWeight: 700 }}>Allow Public User Sign-Up</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Disable to keep Vaayu private for your own account only.
                </div>
              </div>
              <button
                type="button"
                className={`toggle-switch ${allowSignup ? 'on' : ''}`}
                onClick={() => setAllowSignup((v) => !v)}
                aria-label="Toggle public signup"
              />
            </div>

            <div className="field">
              <label>Sponsor Name</label>
              <input type="text" className="input" value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} />
            </div>
            <div className="field">
              <label>Banner Headline</label>
              <input type="text" className="input" value={adHeadline} onChange={(e) => setAdHeadline(e.target.value)} />
            </div>
            <div className="field">
              <label>Banner Description</label>
              <textarea className="textarea" value={adDesc} onChange={(e) => setAdDesc(e.target.value)} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="field">
                <label>Button Label</label>
                <input type="text" className="input" value={adCtaLabel} onChange={(e) => setAdCtaLabel(e.target.value)} />
              </div>
              <div className="field">
                <label>Button Link (#party or https://...)</label>
                <input type="text" className="input" value={adCtaUrl} onChange={(e) => setAdCtaUrl(e.target.value)} />
              </div>
            </div>

            <button id="save-ads-btn" type="submit" className="btn btn-primary">
              Save Ads &amp; Settings
            </button>
          </form>
        </div>
      )}

      {/* AUDIT LOGS */}
      {tab === 'logs' && stats && (
        <div className="panel">
          <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)' }}>Security &amp; Admin Audit Trail</h3>
          {stats.recentAuditLogs.length === 0 ? (
            <p style={{ color: 'var(--text-muted)' }}>No admin actions recorded yet.</p>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentAuditLogs.map((l) => (
                    <tr key={l.id}>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{formatRelativeTime(l.createdAt)}</td>
                      <td>{l.actorEmail}</td>
                      <td><span className="pill-tag blue">{l.action}</span></td>
                      <td>{l.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
