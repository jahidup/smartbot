'use client';

// Dashboard sections: overview, users, user detail, conversations, models,
// usage/cost, errors, limits, config, broadcast.
import React, { useEffect, useState, useCallback } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line, Bar, Doughnut } from 'react-chartjs-2';
import { Card, Stat, Table, Pagination, Badge, Loading } from './ui';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Tooltip, Legend, Filler);

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { labels: { color: '#94a3b8' } } },
  scales: {
    x: { ticks: { color: '#64748b', maxTicksLimit: 10 }, grid: { color: 'rgba(255,255,255,0.05)' } },
    y: { ticks: { color: '#64748b' }, grid: { color: 'rgba(255,255,255,0.05)' }, beginAtZero: true },
  },
};

async function api(path, opts) {
  const res = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts?.headers || {}) } });
  if (res.status === 401 && !path.includes('/session')) {
    window.dispatchEvent(new Event('admin:unauthorized'));
  }
  return res;
}

/* ------------------------------- Overview ------------------------------- */
export function OverviewSection() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api('/api/admin/overview?days=30').then(async (r) => {
      if (r.ok) setData(await r.json());
      else setErr('Failed to load overview');
    });
  }, []);
  if (err) return <Card>{err}</Card>;
  if (!data) return <Loading />;
  const days = data.daily.map((d) => d.day.slice(5));
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Stat label="Users" value={data.totalUsers} />
        <Stat label="Active (24h)" value={data.activeToday} />
        <Stat label="Messages" value={data.totalMessages} />
        <Stat label="Chats" value={data.totalChats} />
        <Stat label="Tokens" value={data.totalTokens.toLocaleString()} />
        <Stat label="Est. cost" value={`$${data.estimatedCostUsd}`} sub="estimated" />
      </div>
      <Card title="Daily messages (30 days)">
        <div className="h-64">
          <Line
            data={{
              labels: days,
              datasets: [
                { label: 'Messages', data: data.daily.map((d) => d.messages), borderColor: '#5b8cff', backgroundColor: 'rgba(91,140,255,0.15)', fill: true, tension: 0.3 },
                { label: 'Errors', data: data.daily.map((d) => d.errors), borderColor: '#f87171', tension: 0.3 },
              ],
            }}
            options={chartOptions}
          />
        </div>
      </Card>
      <Card title="Requests by model (30 days, estimated)">
        <div className="h-64">
          <Bar
            data={{
              labels: Object.keys(data.models),
              datasets: [{ label: 'Requests', data: Object.values(data.models).map((m) => m.requests), backgroundColor: '#2f6bff' }],
            }}
            options={chartOptions}
          />
        </div>
      </Card>
    </div>
  );
}

/* -------------------------------- Users --------------------------------- */
export function UsersSection({ onOpenUser }) {
  const [state, setState] = useState({ data: null, page: 1, search: '', status: '' });
  const load = useCallback(async (page, search, status) => {
    const r = await api(`/api/admin/users?page=${page}&perPage=20&search=${encodeURIComponent(search)}&status=${status}`);
    if (r.ok) setState({ data: await r.json(), page, search, status });
  }, []);
  useEffect(() => { load(1, '', ''); }, [load]);

  const setSearch = (v) => load(1, v, state.status);
  const doSearch = (e) => { if (e.key === 'Enter') setSearch(e.target.value); };

  if (!state.data) return <Loading />;
  const { items, total, perPage } = state.data;
  return (
    <Card title="Users">
      <div className="mb-4 flex flex-wrap gap-2">
        <input
          defaultValue={state.search}
          onKeyDown={doSearch}
          placeholder="Search ID / username / name…"
          className="w-64 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[#2f6bff]"
        />
        <select
          value={state.status}
          onChange={(e) => load(1, state.search, e.target.value)}
          className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>
      <Table
        headers={['Telegram ID', 'Name', 'Username', 'Model', 'Status', 'Last seen', '']}
        rows={items.map((u) => [
          u.telegramId,
          u.name || '—',
          u.username ? `@${u.username}` : '—',
          <span key="m" className="text-xs text-slate-400">{u.selectedModel}</span>,
          <Badge key="s" tone={u.status === 'active' ? 'green' : 'red'}>{u.status}</Badge>,
          new Date(u.lastSeenAt).toLocaleString(),
          <button key="b" onClick={() => onOpenUser(u.telegramId)} className="rounded-lg border border-[#2f6bff]/40 px-3 py-1 text-xs text-[#5b8cff] hover:bg-[#2f6bff]/10">
            Details
          </button>,
        ])}
      />
      <Pagination page={state.page} perPage={perPage} total={total} onPage={(p) => load(p, state.search, state.status)} />
    </Card>
  );
}

/* ------------------------------ User detail ------------------------------ */
export function UserDetailSection({ telegramId, onBack, onToast }) {
  const [data, setData] = useState(null);
  const load = useCallback(async () => {
    const r = await api(`/api/admin/users/${telegramId}`);
    if (r.ok) setData(await r.json());
  }, [telegramId]);
  useEffect(() => { load(); }, [load]);

  if (!data) return <Loading />;
  const { user, chats, usageDays } = data;
  const toggleBlock = async () => {
    const next = user.status === 'active' ? 'blocked' : 'active';
    const r = await api(`/api/admin/users/${telegramId}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
    if (r.ok) { onToast(`User ${next}`); load(); }
  };
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <button onClick={onBack} className="text-sm text-[#5b8cff] hover:underline">← Back to users</button>
        <button
          onClick={toggleBlock}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${user.status === 'active' ? 'bg-red-500/20 text-red-300' : 'bg-emerald-500/20 text-emerald-300'}`}
        >
          {user.status === 'active' ? 'Block user' : 'Unblock user'}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Telegram ID" value={user.telegramId} />
        <Stat label="Name" value={user.name || '—'} />
        <Stat label="Model" value={user.selectedModel} />
        <Stat label="Status" value={user.status} />
      </div>
      <Card title="Recent chats">
        <Table
          headers={['Title', 'Messages', 'Created', 'Updated']}
          rows={chats.map((c) => [c.title || 'Chat', c.messageCount, new Date(c.createdAt).toLocaleDateString(), new Date(c.updatedAt).toLocaleDateString()])}
          empty="No chats"
        />
      </Card>
      <Card title="Daily usage (30 days)">
        <div className="h-56">
          <Bar
            data={{
              labels: usageDays.map((d) => d.day.slice(5)),
              datasets: [{ label: 'Messages', data: usageDays.map((d) => d.count), backgroundColor: '#2f6bff' }],
            }}
            options={chartOptions}
          />
        </div>
      </Card>
    </div>
  );
}

/* ----------------------------- Conversations ----------------------------- */
export function ConversationsSection() {
  const [state, setState] = useState({ data: null, page: 1, ownerId: '' });
  const [detail, setDetail] = useState(null);
  const load = useCallback(async (page, ownerId) => {
    const r = await api(`/api/admin/conversations?page=${page}&perPage=20&ownerId=${ownerId}`);
    if (r.ok) setState({ data: await r.json(), page, ownerId });
  }, []);
  useEffect(() => { load(1, ''); }, [load]);

  const openChat = async (chatId) => {
    const r = await api(`/api/admin/conversations?chatId=${chatId}`);
    if (r.ok) setDetail(await r.json());
  };

  if (!state.data) return <Loading />;
  return (
    <div className="space-y-6">
      {detail && (
        <Card title={`Conversation: ${detail.chat.title || 'Chat'} (user ${detail.chat.ownerId})`}>
          <button onClick={() => setDetail(null)} className="mb-3 text-sm text-[#5b8cff] hover:underline">← Close</button>
          <div className="max-h-96 space-y-2 overflow-y-auto">
            {detail.messages.map((m, i) => (
              <div key={i} className={`rounded-lg p-3 text-sm ${m.role === 'user' ? 'bg-white/5' : 'bg-[#2f6bff]/10'}`}>
                <div className="mb-1 flex gap-2 text-xs text-slate-400">
                  <span className="font-semibold">{m.role}</span>
                  {m.model && <span>{m.model}</span>}
                  <span>{new Date(m.createdAt).toLocaleString()}</span>
                </div>
                <p className="whitespace-pre-wrap">{m.content}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
      <Card title="Conversations">
        <div className="mb-4">
          <input
            defaultValue={state.ownerId}
            onKeyDown={(e) => { if (e.key === 'Enter') load(1, e.target.value.trim()); }}
            placeholder="Filter by owner Telegram ID…"
            className="w-64 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[#2f6bff]"
          />
        </div>
        <Table
          headers={['Chat ID', 'Owner', 'Title', 'Messages', 'Updated', '']}
          rows={state.data.items.map((c) => [
            <code key="id" className="text-xs">{String(c.id).slice(-8)}</code>,
            c.ownerId,
            c.title || 'Chat',
            c.messageCount,
            new Date(c.updatedAt).toLocaleString(),
            <button key="b" onClick={() => openChat(c.id)} className="rounded-lg border border-[#2f6bff]/40 px-3 py-1 text-xs text-[#5b8cff] hover:bg-[#2f6bff]/10">View</button>,
          ])}
        />
        <Pagination page={state.page} perPage={state.data.perPage} total={state.data.total} onPage={(p) => load(p, state.ownerId)} />
      </Card>
    </div>
  );
}

/* ---------------------------- Models & usage ----------------------------- */
export function ModelsSection() {
  const [data, setData] = useState(null);
  useEffect(() => {
    api('/api/admin/models?days=30').then(async (r) => { if (r.ok) setData(await r.json()); });
  }, []);
  if (!data) return <Loading />;
  const totalReq = data.models.reduce((a, m) => a + m.requests, 0);
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Request share">
          <div className="h-64">
            <Doughnut
              data={{
                labels: data.models.map((m) => m.label),
                datasets: [{ data: data.models.map((m) => m.requests), backgroundColor: ['#2f6bff', '#5b8cff', '#8ab0ff', '#38bdf8', '#a78bfa'] }],
              }}
              options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#94a3b8' } } } }}
            />
          </div>
        </Card>
        <Card title="Errors by model">
          <div className="h-64">
            <Bar
              data={{
                labels: data.models.map((m) => m.label),
                datasets: [{ label: 'Errors', data: data.models.map((m) => m.errors), backgroundColor: '#f87171' }],
              }}
              options={chartOptions}
            />
          </div>
        </Card>
      </div>
      <Card title="Model usage (30 days)">
        <Table
          headers={['Model', 'Requests', 'Prompt tokens', 'Completion tokens', 'Avg latency', 'Errors', 'Est. cost']}
          rows={data.models.map((m) => [
            m.label, m.requests, m.promptTokens.toLocaleString(), m.completionTokens.toLocaleString(),
            `${m.avgLatencyMs} ms`, m.errors, `$${m.estimatedCostUsd}`,
          ])}
          empty="No model usage yet"
        />
        <p className="mt-3 text-xs text-slate-500">Total requests: {totalReq}. Costs are estimates from list pricing.</p>
      </Card>
    </div>
  );
}

export function UsageSection() {
  const [data, setData] = useState(null);
  useEffect(() => {
    api('/api/admin/usage?days=30').then(async (r) => { if (r.ok) setData(await r.json()); });
  }, []);
  if (!data) return <Loading />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Prompt tokens" value={data.tokens.prompt.toLocaleString()} />
        <Stat label="Completion tokens" value={data.tokens.completion.toLocaleString()} />
        <Stat label="Total tokens" value={data.tokens.total.toLocaleString()} />
        <Stat label="Estimated spend" value={`$${data.estimatedCostUsd}`} sub={data.costNote} />
      </div>
      <Card title="Daily token consumption (30 days, estimated)">
        <div className="h-64">
          <Line
            data={{
              labels: data.daily.map((d) => d.day.slice(5)),
              datasets: [
                { label: 'Messages', data: data.daily.map((d) => d.messages), borderColor: '#5b8cff', tension: 0.3 },
                { label: 'Active users', data: data.daily.map((d) => d.activeUsers), borderColor: '#34d399', tension: 0.3 },
              ],
            }}
            options={chartOptions}
          />
        </div>
      </Card>
    </div>
  );
}

/* -------------------------------- Errors --------------------------------- */
export function ErrorsSection() {
  const [state, setState] = useState({ data: null, page: 1 });
  const load = useCallback(async (page) => {
    const r = await api(`/api/admin/errors?page=${page}&perPage=20`);
    if (r.ok) setState({ data: await r.json(), page });
  }, []);
  useEffect(() => { load(1); }, [load]);
  if (!state.data) return <Loading />;
  const d = state.data;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4">
        <Stat label="Failed updates" value={d.total} />
        <Stat label="API errors (30d)" value={d.apiErrors} />
      </div>
      <Card title="Errors by model (30 days)">
        <Table
          headers={['Model', 'Errors']}
          rows={Object.entries(d.errorsByModel).map(([m, c]) => [m, c])}
          empty="No API errors recorded"
        />
      </Card>
      <Card title="Failed updates log">
        <Table
          headers={['Update ID', 'Error', 'At']}
          rows={d.items.map((i) => [
            i.updateId,
            <span key="e" className="text-xs text-red-300">{i.error || '—'}</span>,
            new Date(i.updatedAt).toLocaleString(),
          ])}
          empty="No failed updates"
        />
        <Pagination page={state.page} perPage={d.perPage} total={d.total} onPage={load} />
      </Card>
    </div>
  );
}

/* -------------------------------- Limits --------------------------------- */
export function LimitsSection() {
  const [state, setState] = useState({ data: null, page: 1 });
  const load = useCallback(async (page) => {
    const r = await api(`/api/admin/limits?page=${page}&perPage=20`);
    if (r.ok) setState({ data: await r.json(), page });
  }, []);
  useEffect(() => { load(1); }, [load]);
  if (!state.data) return <Loading />;
  const d = state.data;
  return (
    <div className="space-y-6">
      <Card title="Effective limits (from environment)">
        <Table
          headers={['Setting', 'Value']}
          rows={Object.entries(d.config).map(([k, v]) => [<code key={k} className="text-xs">{k}</code>, String(v)])}
        />
      </Card>
      <Card title={`Today's per-user usage (${d.day} UTC)`}>
        <Table
          headers={['User', 'Used', 'Over limit?']}
          rows={d.items.map((i) => [
            i.ownerId,
            `${i.used} / ${d.config.dailyMessageLimit}`,
            i.overLimit ? <Badge key="o" tone="red">over</Badge> : <Badge key="o" tone="green">ok</Badge>,
          ])}
          empty="No usage today"
        />
        <Pagination page={state.page} perPage={d.perPage} total={d.total} onPage={load} />
      </Card>
    </div>
  );
}

/* -------------------------------- Config --------------------------------- */
export function ConfigSection() {
  const [data, setData] = useState(null);
  useEffect(() => {
    api('/api/admin/config').then(async (r) => { if (r.ok) setData(await r.json()); });
  }, []);
  if (!data) return <Loading />;
  const check = (ok) => (ok ? <Badge tone="green">configured</Badge> : <Badge tone="red">missing</Badge>);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Environment" value={data.environment} />
        <Stat label="Default model" value={data.defaultModel.split('/').pop()} />
        <Stat label="Admins" value={data.adminCount} />
        <Stat label="App URL" value={<span className="text-base">{data.appUrl}</span>} />
      </div>
      <Card title="Integration checks">
        <Table
          headers={['Service', 'Status']}
          rows={[
            ['Telegram bot token', check(data.checks.telegramConfigured)],
            ['OpenRouter API key', check(data.checks.openrouterConfigured)],
            ['Webhook secret', check(data.checks.webhookSecretConfigured)],
            ['MongoDB URI', check(data.checks.mongoConfigured)],
          ]}
        />
      </Card>
      <Card title="Model allowlist (pricing per 1M tokens, USD)">
        <Table
          headers={['Model ID', 'Label', 'Input $/1M', 'Output $/1M']}
          rows={data.models.map((m) => [<code key="i" className="text-xs">{m.id}</code>, m.label, `$${m.inputPer1M}`, `$${m.outputPer1M}`])}
        />
      </Card>
      <Card title="Limits & AI settings">
        <Table
          headers={['Setting', 'Value']}
          rows={[...Object.entries(data.limits), ...Object.entries(data.ai)].map(([k, v]) => [<code key={k} className="text-xs">{k}</code>, String(v)])}
        />
      </Card>
    </div>
  );
}

/* ------------------------------- Broadcast ------------------------------- */
export function BroadcastSection({ onToast }) {
  const [text, setText] = useState('');
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState(null);

  const loadHistory = useCallback(async () => {
    const r = await api('/api/admin/broadcast');
    if (r.ok) setHistory(await r.json());
  }, []);
  useEffect(() => { loadHistory(); }, [loadHistory]);

  const send = async () => {
    setSending(true);
    setResult(null);
    try {
      const r = await api('/api/admin/broadcast', {
        method: 'POST',
        body: JSON.stringify({ text, confirm: true }),
      });
      const j = await r.json();
      if (r.ok) { setResult(j); onToast('Broadcast sent'); setText(''); setPreview(false); loadHistory(); }
      else onToast(j.error || 'Broadcast failed');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card title="New broadcast">
        <textarea
          value={text}
          onChange={(e) => { setText(e.target.value); setPreview(false); }}
          rows={6}
          maxLength={4000}
          placeholder="Announcement text (Telegram HTML allowed: &lt;b&gt;, &lt;i&gt;, &lt;code&gt;)…"
          className="w-full rounded-lg border border-white/10 bg-white/5 p-3 text-sm outline-none focus:border-[#2f6bff]"
        />
        <div className="mt-3 flex items-center gap-3">
          <span className="text-xs text-slate-500">{text.length}/4000</span>
          <button
            onClick={() => setPreview(!preview)}
            disabled={!text.trim()}
            className="rounded-lg border border-white/10 px-4 py-2 text-sm disabled:opacity-30 hover:bg-white/5"
          >
            {preview ? 'Edit' : 'Preview'}
          </button>
          {preview && (
            <button
              onClick={send}
              disabled={sending}
              className="rounded-lg bg-[#2f6bff] px-4 py-2 text-sm font-medium text-white disabled:opacity-40 hover:bg-[#2f6bff]/80"
            >
              {sending ? 'Sending…' : '✅ Confirm & send to all active users'}
            </button>
          )}
        </div>
        {preview && (
          <div className="mt-4 rounded-lg border border-[#2f6bff]/30 bg-[#2f6bff]/10 p-4">
            <div className="mb-2 text-xs font-semibold text-slate-400 uppercase">Preview</div>
            <div className="whitespace-pre-wrap text-sm" dangerouslySetInnerHTML={{ __html: text }} />
          </div>
        )}
        {result && (
          <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm">
            ✅ Sent to {result.sent}/{result.targets} users ({result.failed} failed).
          </div>
        )}
      </Card>
      <Card title="Broadcast history">
        {!history ? <Loading /> : (
          <Table
            headers={['Date', 'Admin', 'Targets', 'Sent', 'Failed', 'Status', 'Text']}
            rows={history.items.map((b) => [
              new Date(b.createdAt).toLocaleString(), b.adminId, b.totalTargets, b.sent, b.failed,
              <Badge key="s" tone={b.status === 'completed' ? 'green' : b.status === 'running' ? 'blue' : 'red'}>{b.status}</Badge>,
              <span key="t" className="text-xs text-slate-400">{b.text.slice(0, 60)}…</span>,
            ])}
            empty="No broadcasts yet"
          />
        )}
      </Card>
    </div>
  );
}
