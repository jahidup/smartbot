'use client';

// Jahid AI admin app shell: login (Telegram ID + one-time code), nav, sections.
import React, { useEffect, useState } from 'react';
import {
  OverviewSection,
  UsersSection,
  UserDetailSection,
  ConversationsSection,
  ModelsSection,
  UsageSection,
  ErrorsSection,
  LimitsSection,
  ConfigSection,
  BroadcastSection,
} from './sections';

const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: '📊' },
  { id: 'users', label: 'Users', icon: '👥' },
  { id: 'conversations', label: 'Conversations', icon: '💬' },
  { id: 'models', label: 'Model usage', icon: '🤖' },
  { id: 'usage', label: 'Tokens & cost', icon: '🪙' },
  { id: 'errors', label: 'Error logs', icon: '🚨' },
  { id: 'limits', label: 'Rate limits', icon: '🚦' },
  { id: 'config', label: 'Configuration', icon: '⚙️' },
  { id: 'broadcast', label: 'Broadcast', icon: '📢' },
];

function Login({ onLogin }) {
  const [telegramId, setTelegramId] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('id');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/admin/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telegramId, ...(step === 'code' ? { code } : {}) }),
      });
      const j = await res.json();
      if (j.step === 'code_sent') {
        setStep('code');
      } else if (res.ok && j.ok) {
        onLogin(j.adminId);
      } else {
        setError(j.error || 'Login failed');
      }
    } catch {
      setError('Network error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#101a3d]/80 p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <div className="mb-1 text-2xl font-bold tracking-tight text-white">
            Jahid <span className="text-[#5b8cff]">AI</span>
          </div>
          <div className="text-sm text-slate-400">Admin dashboard — secure login</div>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400 uppercase">Telegram ID (numeric)</label>
            <input
              value={telegramId}
              onChange={(e) => setTelegramId(e.target.value.replace(/\D/g, ''))}
              inputMode="numeric"
              placeholder="e.g. 123456789"
              className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none focus:border-[#2f6bff]"
              required
            />
          </div>
          {step === 'code' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400 uppercase">One-time code (sent via bot DM)</label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                placeholder="6-digit code"
                className="w-full rounded-lg border border-white/10 bg-white/5 px-4 py-3 text-sm tracking-widest outline-none focus:border-[#2f6bff]"
                required
              />
              <p className="mt-2 text-xs text-slate-500">
                Code sent to your Telegram. Check the bot DM (valid 10 minutes). Send /start to the bot first if you never have.
              </p>
            </div>
          )}
          {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#2f6bff] py-3 text-sm font-semibold text-white hover:bg-[#2f6bff]/80 disabled:opacity-40"
          >
            {busy ? 'Please wait…' : step === 'id' ? 'Send login code' : 'Log in'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function AdminApp() {
  const [auth, setAuth] = useState(null); // null=unknown, false=logged out
  const [section, setSection] = useState('overview');
  const [openUser, setOpenUser] = useState(null);
  const [toast, setToast] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    fetch('/api/admin/session')
      .then((r) => (r.ok ? r.json() : { authenticated: false }))
      .then((j) => setAuth(j.authenticated));
    const onUnauth = () => setAuth(false);
    window.addEventListener('admin:unauthorized', onUnauth);
    return () => window.removeEventListener('admin:unauthorized', onUnauth);
  }, []);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const logout = async () => {
    await fetch('/api/admin/session', { method: 'DELETE' });
    setAuth(false);
  };

  if (auth === null) {
    return <div className="flex min-h-screen items-center justify-center text-slate-400">Checking session…</div>;
  }
  if (!auth) return <Login onLogin={() => setAuth(true)} />;

  const renderSection = () => {
    if (section === 'users' && openUser) {
      return <UserDetailSection telegramId={openUser} onBack={() => setOpenUser(null)} onToast={showToast} />;
    }
    switch (section) {
      case 'overview': return <OverviewSection />;
      case 'users': return <UsersSection onOpenUser={setOpenUser} />;
      case 'conversations': return <ConversationsSection />;
      case 'models': return <ModelsSection />;
      case 'usage': return <UsageSection />;
      case 'errors': return <ErrorsSection />;
      case 'limits': return <LimitsSection />;
      case 'config': return <ConfigSection />;
      case 'broadcast': return <BroadcastSection onToast={showToast} />;
      default: return <OverviewSection />;
    }
  };

  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 border-r border-white/10 bg-[#0d1533] transition-transform lg:static lg:translate-x-0 ${
          menuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="border-b border-white/10 px-5 py-5">
          <div className="text-xl font-bold tracking-tight text-white">
            Jahid <span className="text-[#5b8cff]">AI</span>
          </div>
          <div className="text-xs text-slate-500">Admin dashboard</div>
        </div>
        <nav className="space-y-1 p-3">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              onClick={() => { setSection(s.id); setOpenUser(null); setMenuOpen(false); }}
              className={`w-full rounded-lg px-3 py-2.5 text-left text-sm transition ${
                section === s.id
                  ? 'bg-[#2f6bff]/15 font-medium text-[#5b8cff]'
                  : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              <span className="mr-2">{s.icon}</span>{s.label}
            </button>
          ))}
        </nav>
        <div className="absolute bottom-0 w-full border-t border-white/10 p-3">
          <button onClick={logout} className="w-full rounded-lg px-3 py-2 text-left text-sm text-slate-400 hover:bg-white/5">
            ⏻ Log out
          </button>
        </div>
      </aside>
      {menuOpen && (
        <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setMenuOpen(false)} />
      )}

      {/* Main */}
      <main className="min-w-0 flex-1 p-4 lg:p-8">
        <div className="mb-6 flex items-center justify-between">
          <button onClick={() => setMenuOpen(true)} className="rounded-lg border border-white/10 px-3 py-2 text-sm lg:hidden">☰</button>
          <h1 className="text-lg font-semibold text-white capitalize">
            {openUser && section === 'users' ? 'User detail' : SECTIONS.find((s) => s.id === section)?.label}
          </h1>
        </div>
        {renderSection()}
      </main>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-[#2f6bff] px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
