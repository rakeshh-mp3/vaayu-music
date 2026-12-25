import React, { useEffect, useState } from 'react';
import { CheckCircle2, Server, X } from 'lucide-react';
import { getServerBaseUrl, setServerBaseUrl } from '../api';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';

interface ServerModalProps {
  open: boolean;
  onClose: () => void;
}

export const ServerModal: React.FC<ServerModalProps> = ({ open, onClose }) => {
  const { refreshCatalog, notify } = useApp();
  const { refreshConfig } = useAuth();
  const [urlInput, setUrlInput] = useState('');
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (open) {
      setUrlInput(getServerBaseUrl());
      setStatus(null);
    }
  }, [open]);

  if (!open) return null;

  const normalizeUrl = (raw: string) => {
    let val = raw.trim().replace(/\/+$/, '');
    if (val && !/^https?:\/\//i.test(val)) {
      val = `http://${val}`;
    }
    return val;
  };

  const handleSaveAndTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeUrl(urlInput);
    setTesting(true);
    setStatus(null);
    try {
      const checkUrl = `${clean}/api/health`;
      const res = await fetch(checkUrl, { method: 'GET' });
      if (!res.ok) throw new Error(`Server responded with HTTP ${res.status}`);
      const data = await res.json();
      if (!data?.ok) throw new Error('Unexpected response from server');

      setServerBaseUrl(clean || null);
      setStatus({ ok: true, text: `Connected to ${clean || 'same origin'}!` });
      notify('Backend server URL saved & connected.', 'success');
      await Promise.all([refreshConfig(), refreshCatalog()]);
      window.setTimeout(onClose, 600);
    } catch (err) {
      setStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to reach server.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleClear = async () => {
    setServerBaseUrl(null);
    setUrlInput('');
    setStatus({ ok: true, text: 'Reset to default same-origin server.' });
    await Promise.all([refreshConfig(), refreshCatalog()]);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Server size={20} color="#0a84ff" /> Backend Server URL
            </h2>
            <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              Connect this Android app or browser to your live Vaayu backend (e.g. Cloud Run / Render / Wi-Fi PC IP) for Google Drive streaming &amp; Party Mode.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSaveAndTest(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field">
            <label htmlFor="server-url-input">Server URL</label>
            <input
              id="server-url-input"
              type="text"
              className="input"
              placeholder="https://your-app.run.app or http://192.168.1.5:4000"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
          </div>

          {status && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 12px',
                borderRadius: 10,
                fontSize: '0.84rem',
                background: status.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                color: status.ok ? 'var(--success)' : '#fca5a5',
              }}
            >
              {status.ok && <CheckCircle2 size={16} />}
              <span>{status.text}</span>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn-primary" disabled={testing} style={{ flex: 1 }}>
              {testing ? 'Testing...' : 'Test & Save'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => void handleClear()}>
              Reset
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
