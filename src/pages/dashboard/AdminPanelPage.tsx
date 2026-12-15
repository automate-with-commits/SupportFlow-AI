import React, { useCallback, useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface AdminOverview {
  totals: {
    users: number;
    workspaces: number;
    conversations: number;
    leads: number;
    tickets: number;
    demoRequests: number;
  };
  users: Array<{
    uid: string;
    fullName: string;
    email: string;
    defaultWorkspaceId?: string;
    status: 'active' | 'suspended';
    authProvider: string;
    createdAt: string;
  }>;
  workspaces: Array<{
    id: string;
    name: string;
    ownerId: string;
    widgetId: string;
    isDemo: boolean;
    status: 'active' | 'suspended';
    conversationsCount: number;
    createdAt: string;
  }>;
  demoRequests: Array<{
    id: string;
    name: string;
    businessName: string;
    businessEmail: string;
    website?: string;
    message: string;
    status: 'new' | 'reviewed' | 'archived';
    createdAt: string;
  }>;
  auditLogs: Array<{
    id: string;
    workspaceId?: string;
    actorUid: string;
    actorEmail?: string;
    action: string;
    resourceType: string;
    resourceId?: string;
    createdAt: string;
  }>;
}

export function AdminPanelPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load platform admin overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleUserStatus = async (uid: string, nextStatus: 'active' | 'suspended') => {
    setActionError('');
    try {
      await apiFetch(`/api/admin/users/${uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update user status.');
    }
  };

  const toggleWorkspaceStatus = async (wsId: string, nextStatus: 'active' | 'suspended') => {
    setActionError('');
    try {
      await apiFetch(`/api/admin/workspaces/${wsId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update workspace status.');
    }
  };

  const updateDemoRequestStatus = async (reqId: string, status: 'new' | 'reviewed' | 'archived') => {
    setActionError('');
    try {
      await apiFetch(`/api/admin/demo-requests/${reqId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update demo request status.');
    }
  };

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading platform administration overview...</div>;
  }

  if (error || !data) {
    return (
      <div className="p-6 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
        {error || 'Platform admin privileges are required.'}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-600" />
            Platform Administration
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Server-enforced platform console for managing accounts, workspaces, demo inquiries, and security audits.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {actionError && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {actionError}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Users', val: data.totals.users },
          { label: 'Workspaces', val: data.totals.workspaces },
          { label: 'Conversations', val: data.totals.conversations },
          { label: 'Leads', val: data.totals.leads },
          { label: 'Tickets', val: data.totals.tickets },
          { label: 'Demo Requests', val: data.totals.demoRequests },
        ].map((k) => (
          <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500">{k.label}</div>
            <div className="text-2xl font-bold tabular-nums mt-1">{k.val}</div>
          </div>
        ))}
      </div>

      {/* Users Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-bold">
          Registered Accounts ({data.users.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/60 dark:bg-slate-950/40">
              <tr>
                <th className="py-2.5 px-4 font-semibold">User</th>
                <th className="py-2.5 px-4 font-semibold">Provider</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
                <th className="py-2.5 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.users.map((u) => (
                <tr key={u.uid}>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold">{u.fullName}</div>
                    <div className="text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-2.5 px-4">{u.authProvider}</td>
                  <td className="py-2.5 px-4">
                    <span className={u.status === 'active' ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>
                      {u.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleUserStatus(u.uid, u.status === 'active' ? 'suspended' : 'active')}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                    >
                      {u.status === 'active' ? 'Suspend' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Workspaces Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-bold">
          Workspaces ({data.workspaces.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/60 dark:bg-slate-950/40">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Workspace</th>
                <th className="py-2.5 px-4 font-semibold">Type</th>
                <th className="py-2.5 px-4 font-semibold">Conversations</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
                <th className="py-2.5 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.workspaces.map((w) => (
                <tr key={w.id}>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold">{w.name}</div>
                    <div className="font-mono text-slate-400">{w.id}</div>
                  </td>
                  <td className="py-2.5 px-4">
                    {w.isDemo ? 'Demo Workspace' : 'Standard'}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">
                    {w.conversationsCount}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className={w.status === 'active' ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>
                      {w.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleWorkspaceStatus(w.id, w.status === 'active' ? 'suspended' : 'active')}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold cursor-pointer"
                    >
                      {w.status === 'active' ? 'Suspend' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Contact / Demo Requests */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-bold">
          Public Demo & Contact Requests ({data.demoRequests.length})
        </div>
        {data.demoRequests.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">No public demo requests submitted yet.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.demoRequests.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-start justify-between gap-4 text-xs">
                <div className="space-y-1 max-w-2xl">
                  <div className="font-semibold">
                    {r.name} · {r.businessName} ({r.businessEmail})
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{r.message}</p>
                  <div className="text-slate-400 font-mono">{new Date(r.createdAt).toLocaleString()}</div>
                </div>
                <select
                  value={r.status}
                  onChange={(e) => updateDemoRequestStatus(r.id, e.target.value as 'new' | 'reviewed' | 'archived')}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
                >
                  <option value="new">new</option>
                  <option value="reviewed">reviewed</option>
                  <option value="archived">archived</option>
                </select>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit Logs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-bold">
          Recent Security Audit Logs
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/60 dark:bg-slate-950/40">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                <th className="py-2.5 px-4 font-semibold">Actor</th>
                <th className="py-2.5 px-4 font-semibold">Action</th>
                <th className="py-2.5 px-4 font-semibold">Resource</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.auditLogs.slice(0, 30).map((a) => (
                <tr key={a.id}>
                  <td className="py-2 px-4 font-mono text-slate-500 tabular-nums">
                    {new Date(a.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2 px-4">{a.actorEmail || a.actorUid}</td>
                  <td className="py-2 px-4 font-mono">{a.action}</td>
                  <td className="py-2 px-4 text-slate-500">
                    {a.resourceType} {a.resourceId ? `(${a.resourceId})` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
