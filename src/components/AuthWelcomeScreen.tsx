import { useState, type FormEvent } from 'react';
import { CheckCircle2, Compass, Lock, ShieldCheck } from 'lucide-react';
import {
  isSupabaseCloudConfigured,
  signInAccount,
  signUpAccount,
  type HomeLabUserSession,
} from '../data/cloudHomeStore';

interface AuthWelcomeScreenProps {
  onAuthenticated: (session: HomeLabUserSession) => void;
  accessDeniedNotice?: string | null;
}

export function AuthWelcomeScreen({
  onAuthenticated,
  accessDeniedNotice,
}: AuthWelcomeScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signup');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const cloudMode = isSupabaseCloudConfigured();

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
    <div className="min-h-screen drafting-paper-grid text-[var(--studio-ink)] flex flex-col justify-between px-4 py-8 sm:px-8">
      <div className="max-w-5xl w-full mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* Left: Considered Architectural Manifesto */}
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] text-xs font-mono text-[var(--studio-ink-muted)]">
            <Compass className="w-3.5 h-3.5 text-[var(--studio-accent)]" />
            <span>HomeLab. DA · Australian Residential &amp; Townhome CAD Studio</span>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--studio-ink)] leading-[1.15]">
              From studio concept to code-verified home &amp; townhome documentation.
            </h1>
            <p className="text-sm sm:text-base text-[var(--studio-ink-muted)] leading-relaxed max-w-xl">
              Built for the entire residential design lifecycle — from Year 1 concept massing and
              freehand wall drafting to 30-year principal multi-townhome delivery, PBR rendering,
              NCC 2022 compliance, and live Australian estate DAP covenants.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-1">
              <div className="text-[11px] font-mono text-[var(--studio-accent)] font-semibold">
                01 · FREE CAD DESIGN
              </div>
              <div className="text-sm font-semibold">Draw Walls &amp; Cut Openings</div>
              <p className="text-xs text-[var(--studio-ink-muted)]">
                Sketch homes or FRL 60/60/60 townhome rows on real paper grid with live elevations
                &amp; section A–A’.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-1">
              <div className="text-[11px] font-mono text-[var(--studio-accent)] font-semibold">
                02 · STUDIO 3D RENDERS
              </div>
              <div className="text-sm font-semibold">PBR Daylight, Dusk &amp; Clay</div>
              <p className="text-xs text-[var(--studio-ink-muted)]">
                Procedural brick, timber &amp; Colorbond finishes with Australian solstice sun
                studies and PNG capture.
              </p>
            </div>
            <div className="rounded-xl border border-[var(--studio-border)] bg-[var(--studio-surface)] p-4 space-y-1">
              <div className="text-[11px] font-mono text-[var(--studio-accent)] font-semibold">
                03 · CODES &amp; ESTATES
              </div>
              <div className="text-sm font-semibold">8-State NCC &amp; DAP Gate</div>
              <p className="text-xs text-[var(--studio-ink-muted)]">
                Select trading estates or upload guideline PDFs to enforce covenants, ResCode, and
                elemental QS costs.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--studio-ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[var(--studio-ok)]" />
              Strict Private Per-Account Vault
            </span>
            <span className="font-mono text-[11px]">
              DXF · DWG · IFC4 · PDF · devaware-os Bridge
            </span>
          </div>
        </div>

        {/* Right: Clean Architectural Sign-In Card */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-[var(--studio-border-strong)] bg-[var(--studio-surface)] p-6 shadow-sm space-y-5">
            {accessDeniedNotice && (
              <div
                role="alert"
                className="rounded-lg border border-[var(--studio-warn)] bg-[var(--studio-warn-bg)] px-3 py-2.5 text-xs text-[var(--studio-ink)] flex items-start gap-2"
              >
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[var(--studio-warn)]" />
                <span>{accessDeniedNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--studio-surface-2)] border border-[var(--studio-border)] text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`py-2 rounded-md cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-[var(--studio-surface)] text-[var(--studio-ink)] font-semibold shadow-xs'
                    : 'text-[var(--studio-ink-muted)]'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
                className={`py-2 rounded-md cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-[var(--studio-surface)] text-[var(--studio-ink)] font-semibold shadow-xs'
                    : 'text-[var(--studio-ink-muted)]'
                }`}
              >
                Sign In
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {mode === 'signup' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="block text-xs font-medium text-[var(--studio-ink)]">
                    Designer or Practice Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Atelier Melbourne"
                    className="w-full rounded-lg border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-3 py-2.5 text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-soft)] focus:border-[var(--studio-accent)] focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--studio-ink)]">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="architect@practice.com.au"
                  className="w-full rounded-lg border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-3 py-2.5 text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-soft)] focus:border-[var(--studio-accent)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--studio-ink)]">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                  className="w-full rounded-lg border border-[var(--studio-border-strong)] bg-[var(--studio-canvas)] px-3 py-2.5 text-sm text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-soft)] focus:border-[var(--studio-accent)] focus:outline-none"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-[var(--studio-err)] bg-[var(--studio-err-bg)] px-3 py-2 text-xs text-[var(--studio-err)]"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] rounded-lg bg-[var(--studio-accent)] hover:bg-[var(--studio-accent-hover)] disabled:opacity-60 text-[var(--studio-accent-ink)] font-semibold text-sm cursor-pointer"
              >
                {submitting
                  ? mode === 'signup'
                    ? 'Preparing drafting table...'
                    : 'Signing in...'
                  : mode === 'signup'
                    ? 'Open Private Drafting Studio'
                    : 'Sign In to Studio'}
              </button>
            </form>

            <div className="pt-3 border-t border-[var(--studio-border)] flex items-center justify-between text-[11px] text-[var(--studio-ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--studio-ok)]" />
                {cloudMode ? 'Supabase Cloud Auth + RLS Active' : 'Private Persistent Vault Active'}
              </span>
              <span className="font-mono">AU · Metric</span>
            </div>
          </div>
        </div>
      </div>

      <footer className="max-w-5xl w-full mx-auto pt-8 text-center text-xs text-[var(--studio-ink-soft)]">
        HomeLab. DA — Commercial residential &amp; townhome pre-certification studio across all 8
        Australian jurisdictions.
      </footer>
    </div>
  );
}
