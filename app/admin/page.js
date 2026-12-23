'use client';

import dynamic from 'next/dynamic';

// Charts must be client-only (chart.js needs canvas).
const AdminApp = dynamic(() => import('../../components/admin/AdminApp'), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-screen items-center justify-center text-slate-400">
      Loading Jahid AI admin…
    </div>
  ),
});

export default function AdminPage() {
  return <AdminApp />;
}
