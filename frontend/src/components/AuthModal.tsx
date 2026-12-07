import React, { useState } from 'react';
import { LogOut, ShieldCheck, X } from 'lucide-react';
import { api, setAuthToken } from '../services/api';
import type { AuthUser } from '../types/geospatial';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser | null;
  onAuthChange: (user: AuthUser | null) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ open, onClose, user, onAuthChange }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('citizen@aivirtualtwin.local');
  const [password, setPassword] = useState('Citizen@123');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register(fullName, email, password);
      setAuthToken(res.token);
      onAuthChange(res.user);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (role: 'citizen' | 'admin') => {
    setMode('login');
    if (role === 'admin') {
      setEmail('admin@aivirtualtwin.local');
      setPassword('Admin@123');
    } else {
      setEmail('citizen@aivirtualtwin.local');
      setPassword('Citizen@123');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="hud-panel rounded-2xl w-full max-w-md p-6 relative">
        <button onClick={onClose} className="absolute top-4 right-4 text-slate-400 hover:text-white">
          <X className="h-4 w-4" />
        </button>

        {user ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center">
                <ShieldCheck className="h-5 w-5 text-cyan-300" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">{user.fullName}</h3>
                <p className="text-xs text-slate-400">{user.email}</p>
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 text-xs flex justify-between">
              <span className="text-slate-400">Active Clearance Role</span>
              <span className="font-mono uppercase text-cyan-300">{user.role}</span>
            </div>
            <button
              onClick={() => {
                setAuthToken(null);
                onAuthChange(null);
                onClose();
              }}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-rose-500/20 border border-rose-500/40 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/30 transition"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-white">
                {mode === 'login' ? 'Operator & Citizen Sign In' : 'Create Citizen Account'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Authentication enables citizen reporting, infrastructure issue logging, and report verification.
              </p>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => quickFill('citizen')}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900/70 py-1.5 text-[11px] text-slate-300 hover:border-cyan-400/40"
              >
                Demo Citizen
              </button>
              <button
                type="button"
                onClick={() => quickFill('admin')}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-900/70 py-1.5 text-[11px] text-cyan-300 hover:border-cyan-400/40"
              >
                Demo City Admin
              </button>
            </div>

            {mode === 'register' && (
              <input
                required
                placeholder="Full Name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
            )}
            <input
              required
              type="email"
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
            />
            <input
              required
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
            />

            {error && <div className="text-xs text-rose-400">{error}</div>}

            <button
              disabled={loading}
              type="submit"
              className="w-full rounded-xl bg-cyan-500/25 border border-cyan-400/50 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/35 transition disabled:opacity-50"
            >
              {loading ? 'Authenticating...' : mode === 'login' ? 'Sign In' : 'Register'}
            </button>

            <div className="text-center text-xs text-slate-400">
              {mode === 'login' ? (
                <button type="button" onClick={() => setMode('register')} className="text-cyan-400 hover:underline">
                  Need an account? Register
                </button>
              ) : (
                <button type="button" onClick={() => setMode('login')} className="text-cyan-400 hover:underline">
                  Already have an account? Sign In
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
