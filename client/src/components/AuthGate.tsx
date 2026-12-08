import { useState, type FormEvent } from 'react';
import { verifyLogin } from '../lib/api.js';
import { setToken } from '../lib/auth.js';

interface Props {
  onUnlocked: () => void;
}

export default function AuthGate({ onUnlocked }: Props) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const token = await verifyLogin(password);
      if (token === null) {
        setError('Incorrect password. Please try again.');
        setSubmitting(false);
        return;
      }
      setToken(token);
      onUnlocked();
    } catch {
      setError('Network error. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-gate">
      <form className="auth-card" onSubmit={handleSubmit}>
        <h1 className="auth-title">FileServer</h1>
        <p className="auth-subtitle">This server is protected. Enter the access password to continue.</p>
        <input
          className="auth-input"
          type="password"
          value={password}
          placeholder="Password"
          autoFocus
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="auth-error">{error}</p>}
        <button className="auth-submit" type="submit" disabled={submitting || password.length === 0}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
