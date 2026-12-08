import { useState, type FormEvent } from 'react';
import Modal from './ui/Modal.js';
import { setAuthPassword } from '../lib/api.js';
import { clearToken, setToken } from '../lib/auth.js';

interface Props {
  open: boolean;
  authRequired: boolean;
  onClose: () => void;
  onAuthChanged: (authRequired: boolean) => void;
}

type Feedback = { kind: 'error' | 'success'; message: string } | null;

export default function SettingsModal({ open, authRequired, onClose, onAuthChanged }: Props) {
  const [newPassword, setNewPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [saving, setSaving] = useState(false);

  const resetForm = () => {
    setNewPassword('');
    setCurrentPassword('');
    setFeedback(null);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFeedback(null);

    try {
      const result = await setAuthPassword(newPassword, currentPassword || undefined);
      if (!result.success) {
        setFeedback({ kind: 'error', message: result.error?.message ?? 'Failed to update password.' });
        return;
      }

      // Keep this session unlocked: the token mirrors the stored password.
      if (newPassword.length > 0) {
        setToken(newPassword);
      } else {
        clearToken();
      }
      onAuthChanged(newPassword.length > 0);
      setFeedback({
        kind: 'success',
        message: newPassword.length > 0
          ? 'Password protection enabled.'
          : 'Password protection disabled.',
      });
    } catch {
      setFeedback({ kind: 'error', message: 'Network error. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Settings" onClose={() => { resetForm(); onClose(); }}>
      <form onSubmit={handleSave}>
        <h3 className="settings-section-title">Password Protection</h3>
        <p className="settings-status">
          Status:{' '}
          <span className={authRequired ? 'settings-status-on' : 'settings-status-off'}>
            {authRequired ? 'Enabled' : 'Disabled'}
          </span>
        </p>
        <p className="settings-hint">
          {authRequired
            ? 'Enter a new password to replace the current one, or leave it empty and save to disable protection.'
            : 'Set a password to require login on this server. Leave it empty (default) to keep the server open.'}
        </p>
        {authRequired && (
          <input
            className="settings-input"
            type="password"
            placeholder="Current password (optional)"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        )}
        <input
          className="settings-input"
          type="password"
          placeholder="New password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        {feedback && (
          <p className={feedback.kind === 'error' ? 'settings-error' : 'settings-success'}>
            {feedback.message}
          </p>
        )}
        <div className="settings-actions">
          <button
            type="button"
            className="settings-button"
            onClick={() => { resetForm(); onClose(); }}
          >
            Close
          </button>
          <button
            type="submit"
            className="settings-button settings-button-primary"
            disabled={saving}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
