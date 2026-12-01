import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Lock, X } from 'lucide-react';
import {
  isSupabaseCloudConfigured,
  signInAccount,
  signUpAccount,
  type HomeLabUserSession,
} from '../data/cloudHomeStore';

interface AuthWelcomeScreenProps {
  onAuthenticated: (session: HomeLabUserSession) => void;
  onClose?: () => void;
  accessDeniedNotice?: string | null;
}

export function AuthWelcomeScreen({
  onAuthenticated,
  onClose,
  accessDeniedNotice,
}: AuthWelcomeScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const cloudMode = isSupabaseCloudConfigured();

  useEffect(() => {
    if (!onClose) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const session =
        mode === 'signup'
          ? await signUpAccount({ email, password, displayName })
          : await signInAccount({ email, password });
      onAuthenticated(session);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to complete sign-in right now. Please check your details and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      aria-label="Home.lab Cloud Sync and Account Sign In"
      aria-modal="true"
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (onClose && e.target === e.currentTarget) onClose();
      }}
      role="dialog"
    >
      <div className="relative w-full max-w-md border border-[var(--studio-border-strong)] bg-[var(--studio-bg)] p-2 my-auto">
        <span className="absolute -top-2 left-4 bg-[var(--studio-bg)] px-2 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--studio-ink-soft)]">
          H-SYNC · Cloud Sync
        </span>

        <div className="border border-[var(--studio-border)] bg-[var(--studio-surface)] p-5 sm:p-6 space-y-5 text-[var(--studio-ink)]">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <svg
                  aria-hidden="true"
                  className="w-6 h-6 shrink-0 text-[var(--studio-ink)]"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="butt"
                  strokeLinejoin="miter"
                  strokeWidth="1.6"
                  viewBox="0 0 24 24"
                >
                  <path d="M2.5 8H21.5" />
                  <path d="M5.8 19.9L12 8.25L18.2 19.9" />
                </svg>
                <div className="flex items-baseline gap-2">
                  <span className="font-display font-bold text-base tracking-[-0.02em] text-[var(--studio-ink)]">
                    Home.lab
                  </span>
                  <span className="font-mono text-[10px] tracking-[0.04em] text-[var(--studio-ink-soft)]">
                    Development Awareness. Lab
                  </span>
                </div>
              </div>
              <h2 className="font-display text-lg font-bold tracking-[-0.03em] text-[var(--studio-ink)]">
                Optional account sync.
              </h2>
              <p className="text-xs text-[var(--studio-ink-muted)] leading-relaxed">
                Your studio work already saves automatically on this device. Sign in or create an
                account for private account-isolated storage and cross-device sync.
              </p>
            </div>

            {onClose && (
              <button
                aria-label="Close Cloud Sync dialog"
                className="h-8 w-8 shrink-0 border border-[var(--studio-border)] bg-transparent text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] hover:border-[var(--studio-border-strong)] flex items-center justify-center cursor-pointer"
                onClick={onClose}
                type="button"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {accessDeniedNotice && (
            <div
              className="border border-[var(--studio-warn)] bg-[var(--studio-warn-bg)] px-3 py-2.5 text-xs text-[var(--studio-ink)] flex items-start gap-2"
              role="alert"
            >
              <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[var(--studio-warn)]" />
              <span>{accessDeniedNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-2 border border-[var(--studio-border)] bg-[var(--studio-surface-2)] text-xs font-mono uppercase tracking-[0.04em]">
            <button
              className={`py-2 cursor-pointer border-r border-[var(--studio-border)] ${
                mode === 'signin'
                  ? 'bg-[var(--studio-ink)] text-[var(--studio-bg)] font-semibold'
                  : 'text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
              }`}
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              type="button"
            >
              Sign in
            </button>
            <button
              className={`py-2 cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[var(--studio-ink)] text-[var(--studio-bg)] font-semibold'
                  : 'text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
              }`}
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              type="button"
            >
              Create account
            </button>
          </div>

          <form className="space-y-4" noValidate onSubmit={handleSubmit}>
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label
                  className="block font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--studio-ink-soft)]"
                  htmlFor="auth-name"
                >
                  Designer or practice name
                </label>
                <input
                  className="w-full border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-3 py-2 text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-soft)] focus:border-[var(--studio-accent)] focus:outline-none"
                  id="auth-name"
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Atelier Melbourne"
                  required
                  type="text"
                  value={displayName}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                className="block font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--studio-ink-soft)]"
                htmlFor="auth-email"
              >
                Email address
              </label>
              <input
                className="w-full border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-3 py-2 text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-soft)] focus:border-[var(--studio-accent)] focus:outline-none"
                id="auth-email"
                onChange={(e) => setEmail(e.target.value)}
                placeholder="architect@practice.com.au"
                required
                type="email"
                value={email}
              />
            </div>

            <div className="space-y-1.5">
              <label
                className="block font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--studio-ink-soft)]"
                htmlFor="auth-password"
              >
                Password
              </label>
              <input
                className="w-full border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-3 py-2 text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-soft)] focus:border-[var(--studio-accent)] focus:outline-none"
                id="auth-password"
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                required
                type="password"
                value={password}
              />
            </div>

            {error && (
              <div
                className="border border-[var(--studio-err)] bg-[var(--studio-err-bg)] px-3 py-2 text-xs text-[var(--studio-err)]"
                role="alert"
              >
                {error}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                className="flex-1 min-h-[40px] bg-[var(--studio-accent)] hover:bg-[var(--studio-accent-hover)] disabled:opacity-60 text-[var(--studio-accent-ink)] font-semibold text-xs uppercase font-mono tracking-[0.04em] cursor-pointer"
                disabled={submitting}
                type="submit"
              >
                {submitting
                  ? mode === 'signup'
                    ? 'Creating account...'
                    : 'Signing in...'
                  : mode === 'signup'
                    ? 'Create private account'
                    : 'Sign in'}
              </button>
              {onClose && (
                <button
                  className="min-h-[40px] px-3.5 border border-[var(--studio-border-strong)] bg-transparent text-xs text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
                  onClick={onClose}
                  type="button"
                >
                  Stay local
                </button>
              )}
            </div>
          </form>

          <div className="pt-3 border-t border-[var(--studio-border)] flex items-center justify-between text-[10px] font-mono text-[var(--studio-ink-soft)]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--studio-ok)]" />
              {cloudMode ? 'Supabase Cloud Auth + RLS' : 'Local Salted Vault'}
            </span>
            <span>AU · METRIC</span>
          </div>
        </div>
      </div>
    </div>
  );
}
