import { useState, type FormEvent } from 'react';
import { Building2, CheckCircle2, Lock, ShieldCheck, Sparkles } from 'lucide-react';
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
    <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex flex-col justify-between px-4 py-8 sm:px-6 lg:px-10">
      <div className="max-w-5xl w-full mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Plain-English Studio Value Proposition */}
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-xs text-sky-400 font-mono">
            <Building2 className="w-4 h-4" />
            <span>HomeLab. DA · Australia-Wide Commercial Home Design Studio</span>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white">
              Design code-compliant homes for active Australian estates in minutes.
            </h1>
            <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-2xl">
              Select a trading land estate anywhere across Australia, automatically load its
              Developer Design Guidelines alongside NCC 2022 and state building codes into the AI
              model, import existing DWG, DXF, IFC, or PDF plans, and verify compliance live in 2D
              and 3D.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-1.5">
              <div className="text-xs font-mono text-sky-400">STEP 1</div>
              <div className="text-sm font-semibold text-white">Pick Lot &amp; Trading Estate</div>
              <p className="text-xs text-slate-400">
                Choose from active estates across all 8 states or upload an official DAP Guideline
                PDF.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-1.5">
              <div className="text-xs font-mono text-sky-400">STEP 2</div>
              <div className="text-sm font-semibold text-white">Import or AI-Design</div>
              <p className="text-xs text-slate-400">
                Bring in AutoCAD DXF/DWG, OpenBIM IFC, or PDF floor plans and edit live in 2D &amp;
                3D.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-4 space-y-1.5">
              <div className="text-xs font-mono text-sky-400">STEP 3</div>
              <div className="text-sm font-semibold text-white">Verify &amp; Export Pack</div>
              <p className="text-xs text-slate-400">
                Pass Gate 1 (Estate DAP) &amp; Gate 2 (NCC 2022 + State Code) and export PDF, DXF,
                and IFC4.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Strict Private Per-Account Vault
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-sky-400" />
              Connected to devaware-os (Map Lab. DA · EnviroSim · Feaso OS)
            </span>
          </div>
        </div>

        {/* Right: Clean Sign-Up / Sign-In Card */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-slate-800 bg-[#111827] p-6 shadow-2xl space-y-5">
            {accessDeniedNotice && (
              <div
                role="alert"
                className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2.5 text-xs text-amber-200 flex items-start gap-2"
              >
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{accessDeniedNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0b0f17] border border-slate-800 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`py-2 rounded-md transition cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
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
                className={`py-2 rounded-md transition cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {mode === 'signup' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300">
                    Your Name or Studio
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Bayside Homes Studio"
                    className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
                  Work or Personal Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="designer@studio.com.au"
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 disabled:cursor-not-allowed text-slate-950 font-semibold text-sm transition cursor-pointer"
              >
                {submitting
                  ? mode === 'signup'
                    ? 'Creating private workspace...'
                    : 'Signing in...'
                  : mode === 'signup'
                    ? 'Create Private Studio Account'
                    : 'Sign In to Studio'}
              </button>
            </form>

            <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                {cloudMode
                  ? 'Supabase Cloud Auth + Postgres RLS Active'
                  : 'Private Salted Persistent Vault Active'}
              </span>
              <span className="font-mono">AU · Metric</span>
            </div>
          </div>
        </div>
      </div>

      <footer className="max-w-5xl w-full mx-auto pt-8 text-center text-xs text-slate-500">
        HomeLab. DA provides commercial design &amp; pre-certification guidance across all 8
        Australian states and territories.
      </footer>
    </div>
  );
}
