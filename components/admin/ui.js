'use client';

// Shared UI atoms for the Jahid AI admin dashboard.
import React from 'react';

export function Card({ title, children, className = '' }) {
  return (
    <div className={`rounded-xl border border-white/10 bg-[#101a3d]/80 p-5 shadow-lg ${className}`}>
      {title && <h3 className="mb-3 text-sm font-semibold tracking-wide text-slate-300 uppercase">{title}</h3>}
      {children}
    </div>
  );
}

export function Stat({ label, value, sub }) {
  return (
    <Card>
      <div className="text-xs font-medium tracking-wide text-slate-400 uppercase">{label}</div>
      <div className="mt-2 text-2xl font-bold text-white">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-400">{sub}</div>}
    </Card>
  );
}

export function Table({ headers, rows, empty = 'No data' }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-white/10">
      <table className="w-full min-w-[600px] text-left text-sm">
        <thead className="bg-white/5 text-xs uppercase tracking-wide text-slate-400">
          <tr>
            {headers.map((h) => (
              <th key={h} className="px-4 py-3 font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.length === 0 && (
            <tr><td colSpan={headers.length} className="px-4 py-8 text-center text-slate-500">{empty}</td></tr>
          )}
          {rows.map((row, i) => (
            <tr key={i} className="hover:bg-white/[0.03]">
              {row.map((cell, j) => (
                <td key={j} className="px-4 py-3 text-slate-200">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, perPage, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
      <span>{total} total · page {page}/{pages}</span>
      <div className="flex gap-2">
        <button
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className="rounded-lg border border-white/10 px-3 py-1.5 disabled:opacity-30 hover:bg-white/5"
        >
          Prev
        </button>
        <button
          onClick={() => onPage(page + 1)}
          disabled={page >= pages}
          className="rounded-lg border border-white/10 px-3 py-1.5 disabled:opacity-30 hover:bg-white/5"
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function Badge({ tone = 'blue', children }) {
  const tones = {
    blue: 'bg-[#2f6bff]/15 text-[#5b8cff] border-[#2f6bff]/30',
    green: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30',
    red: 'bg-red-500/10 text-red-300 border-red-500/30',
    gray: 'bg-white/5 text-slate-300 border-white/10',
  };
  return (
    <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Loading({ label = 'Loading…' }) {
  return <div className="py-10 text-center text-slate-400">{label}</div>;
}
