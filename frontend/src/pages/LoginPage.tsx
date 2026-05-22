import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Scale, Eye, EyeOff, Sparkles, ShieldCheck, Lock, Activity } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const COMPLIANCE_BADGES = ['PCAOB AS 1215', 'SEC 17a-4', 'AICPA AU-C 530', 'SOC 2 Type II'];

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/');
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 flex items-center justify-center p-4">
      {/* Animated gradient orbs */}
      <div className="absolute top-[-15%] left-[-10%] w-[500px] h-[500px] rounded-full bg-gradient-to-br from-violet-600/40 via-indigo-500/30 to-transparent blur-3xl pointer-events-none animate-pulse" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[600px] h-[600px] rounded-full bg-gradient-to-br from-blue-600/40 via-cyan-500/30 to-transparent blur-3xl pointer-events-none animate-pulse" style={{ animationDuration: '4s' }} />
      <div className="absolute top-[20%] right-[15%] w-[300px] h-[300px] rounded-full bg-gradient-to-br from-fuchsia-500/20 to-transparent blur-3xl pointer-events-none animate-pulse" style={{ animationDuration: '6s' }} />

      {/* Subtle grid overlay */}
      <div
        className="absolute inset-0 opacity-[0.03] pointer-events-none"
        style={{
          backgroundImage: 'linear-gradient(rgba(255,255,255,1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,1) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      <div className="relative w-full max-w-5xl grid lg:grid-cols-2 gap-10 items-center">
        {/* Left — hero pitch */}
        <div className="hidden lg:block text-white space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-400/30 text-violet-200 text-xs font-semibold tracking-wide">
            <Sparkles className="w-3.5 h-3.5" />
            POWERED BY GPT-4.1 · WHISPER v3 · BENFORD
          </div>

          <h1 className="text-5xl font-bold tracking-tight leading-tight">
            The audit platform that <span className="bg-clip-text text-transparent bg-gradient-to-r from-violet-300 via-fuchsia-300 to-cyan-300">never forgets</span>.
          </h1>

          <p className="text-slate-300 text-lg max-w-md leading-relaxed">
            Ingest a year of journal entries in 90 seconds. Detect fraud with Benford-Law chi-square. Draft PCAOB-compliant workpapers. Every action SHA-256 chained and tamper-evident.
          </p>

          {/* Trust metrics */}
          <div className="grid grid-cols-3 gap-4 pt-2">
            {[
              { value: '60%',   label: 'Fieldwork time saved' },
              { value: '92',    label: 'Anomaly rules built-in' },
              { value: 'SHA-256', label: 'Immutable hash chain' },
            ].map(({ value, label }) => (
              <div key={label}>
                <p className="text-2xl font-bold text-white">{value}</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-tight">{label}</p>
              </div>
            ))}
          </div>

          {/* Compliance badges */}
          <div className="flex flex-wrap gap-2 pt-2">
            {COMPLIANCE_BADGES.map((b) => (
              <span key={b} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/5 border border-white/10 text-[11px] text-slate-200 font-mono">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                {b}
              </span>
            ))}
          </div>
        </div>

        {/* Right — login card */}
        <div className="w-full max-w-md mx-auto lg:ml-auto">
          {/* Mobile-only logo */}
          <div className="lg:hidden flex flex-col items-center mb-6">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-500 flex items-center justify-center shadow-xl shadow-violet-500/20">
              <Scale className="w-7 h-7 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-white mt-3">AuditLens AI</h1>
          </div>

          {/* Card */}
          <div className="relative">
            {/* Glow */}
            <div className="absolute -inset-0.5 rounded-2xl bg-gradient-to-br from-violet-500/40 via-blue-500/40 to-cyan-500/40 blur-md opacity-60" />

            <div className="relative bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-white/20 p-8">
              {/* Desktop logo + title */}
              <div className="hidden lg:flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-500 flex items-center justify-center shadow-md">
                  <Scale className="w-5 h-5 text-white" />
                </div>
                <div>
                  <p className="font-bold text-slate-900 text-base leading-tight">AuditLens AI</p>
                  <p className="text-[10px] text-slate-500 uppercase tracking-widest">PCAOB · SEC Compliant</p>
                </div>
                <span className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  All systems online
                </span>
              </div>

              <h2 className="text-xl font-bold text-slate-900 mb-1">Sign in to your account</h2>
              <p className="text-sm text-slate-500 mb-6">Welcome back. Your audit trail is waiting.</p>

              {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-start gap-2">
                  <Lock className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wide">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full border border-slate-200 bg-slate-50/60 rounded-lg px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-violet-500 focus:border-transparent outline-none transition-all"
                    placeholder="auditor@auditlens.test"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wide">Password</label>
                  <div className="relative">
                    <input
                      type={showPw ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full border border-slate-200 bg-slate-50/60 rounded-lg px-3.5 py-2.5 pr-10 text-sm focus:ring-2 focus:ring-violet-500 focus:border-transparent outline-none transition-all"
                      placeholder="••••••••"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(!showPw)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-end -mt-1">
                  <button type="button" className="text-xs font-semibold text-violet-600 hover:text-violet-800">
                    Forgot password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="relative w-full py-2.5 rounded-lg font-semibold text-white text-sm shadow-lg shadow-violet-500/20 transition-all hover:shadow-violet-500/40 disabled:opacity-60 disabled:cursor-not-allowed overflow-hidden"
                >
                  <span className="absolute inset-0 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600" />
                  <span className="absolute inset-0 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-blue-600 opacity-0 hover:opacity-100 transition-opacity" />
                  <span className="relative flex items-center justify-center gap-2">
                    {loading ? (
                      <>
                        <Activity className="w-4 h-4 animate-pulse" /> Signing in…
                      </>
                    ) : (
                      'Sign in'
                    )}
                  </span>
                </button>

                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200" /></div>
                  <div className="relative flex justify-center"><span className="px-3 bg-white text-[10px] text-slate-400 uppercase tracking-widest">or</span></div>
                </div>

                <button type="button" className="w-full py-2.5 border border-slate-200 rounded-lg text-sm text-slate-700 hover:bg-slate-50 transition-colors font-semibold flex items-center justify-center gap-2">
                  <Lock className="w-4 h-4" />
                  Sign in with SSO
                </button>
              </form>

              {/* Compliance footer */}
              <div className="mt-6 pt-5 border-t border-slate-100">
                <div className="flex items-center gap-1.5 justify-center text-[10px] text-slate-500">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                  <span>All access immutably logged · SHA-256 hash chain · 7-day SEC export</span>
                </div>
              </div>
            </div>
          </div>

          {/* Demo creds hint */}
          <p className="text-center text-[11px] text-slate-500 mt-4">
            Demo: <span className="font-mono text-slate-300">auditor@auditlens.test</span> / <span className="font-mono text-slate-300">Auditor123!</span>
          </p>
        </div>
      </div>
    </div>
  );
}
