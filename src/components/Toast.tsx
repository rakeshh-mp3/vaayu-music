import React from 'react';
import { useApp } from '../context/AppContext';

export const ToastStack: React.FC = () => {
  const { toasts } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.variant}`}>
          {t.message}
        </div>
      ))}
    </div>
  );
};
