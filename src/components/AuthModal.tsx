import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';

export const AuthModal: React.FC = () => {
  const {
    authModalOpen,
    authModalMode,
    openAuthModal,
    closeAuthModal,
    login,
    register,
    setupOwner,
    needsOwnerSetup,
    allowPublicSignup,
  } = useAuth();
  const { notify } = useApp();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
  }, [authModalMode, authModalOpen]);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (authModalMode === 'setup-owner') {
        await setupOwner(email, password, displayName || 'Owner Admin');
        notify('Owner Admin account created and signed in.', 'success');
      } else if (authModalMode === 'register') {
        await register(email, password, displayName);
        notify('Account created! Welcome to Vaayu.', 'success');
      } else {
        await login(email, password);
        notify('Signed in successfully.', 'success');
      }
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={closeAuthModal}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {authModalMode === 'setup-owner' && <ShieldCheck size={20} color="#0a84ff" />}
              <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.35rem' }}>
                {authModalMode === 'setup-owner'
                  ? 'Initialize Owner Admin'
                  : authModalMode === 'register'
                    ? 'Create Account'
                    : 'Sign In to Vaayu'}
              </h2>
            </div>
            <p style={{ margin: '6px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {authModalMode === 'setup-owner'
                ? 'First-run setup: this account permanently becomes the protected Owner Admin.'
                : authModalMode === 'register'
                  ? 'Save playlists, favorites, and listening history across devices.'
                  : 'Sync favorites, playlists, and access Admin controls if you are the owner.'}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={closeAuthModal} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {(authModalMode === 'register' || authModalMode === 'setup-owner') && (
            <div className="field">
              <label htmlFor="auth-name">Display Name</label>
              <input
                id="auth-name"
                type="text"
                className="input"
                placeholder={authModalMode === 'setup-owner' ? 'Owner Admin' : 'Your name'}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">Email Address</label>
            <input
              id="auth-email"
              type="email"
              className="input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              className="input"
              placeholder="Minimum 6 characters"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          {error && (
            <div style={{ color: '#fca5a5', background: 'var(--danger-soft)', padding: '10px 12px', borderRadius: 10, fontSize: '0.84rem' }}>
              {error}
            </div>
          )}

          <button id="auth-submit-btn" type="submit" className="btn btn-primary" disabled={submitting} style={{ width: '100%', marginTop: 4 }}>
            {submitting
              ? 'Please wait...'
              : authModalMode === 'setup-owner'
                ? 'Create Owner Account'
                : authModalMode === 'register'
                  ? 'Create Account'
                  : 'Sign In'}
          </button>
        </form>

        <div style={{ marginTop: 18, textAlign: 'center', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          {needsOwnerSetup ? (
            <button
              type="button"
              style={{ color: 'var(--blue-bright)', fontWeight: 600 }}
              onClick={() => openAuthModal(authModalMode === 'setup-owner' ? 'login' : 'setup-owner')}
            >
              {authModalMode === 'setup-owner' ? 'Already have an account? Sign In' : 'Need to set up Owner Admin?'}
            </button>
          ) : authModalMode === 'login' && allowPublicSignup ? (
            <button
              type="button"
              style={{ color: 'var(--blue-bright)', fontWeight: 600 }}
              onClick={() => openAuthModal('register')}
            >
              New here? Create an account
            </button>
          ) : authModalMode === 'register' ? (
            <button
              type="button"
              style={{ color: 'var(--blue-bright)', fontWeight: 600 }}
              onClick={() => openAuthModal('login')}
            >
              Already have an account? Sign In
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
