import React, { useEffect, useMemo, useState } from 'react';
import { Download, MessageSquare, Plus, Search, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import { saveFirestoreCustomer, saveFirestoreLead } from '../../lib/firestoreWorkspace';
import type { Customer, Lead, LeadStatus } from '../../types/domain';

function downloadCsv(filename: string, headers: string[], rows: string[][]) {
  const escape = (v: string) => {
    const raw = String(v || '');
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function CustomersPage() {
  const { user, bundle, refreshActiveWorkspace } = useAuth();
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    setSelectedId(null);
    setError('');
    setNotice('');
  }, [bundle?.workspace.id]);

  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formCompany, setFormCompany] = useState('');
  const [formSource, setFormSource] = useState('Manual Entry');
  const [formNotes, setFormNotes] = useState('');

  const [editNotes, setEditNotes] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCompany, setEditCompany] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const customers = useMemo(() => {
    if (!bundle) return [];
    const q = search.trim().toLowerCase();
    return bundle.customers
      .filter((c) => {
        if (sourceFilter !== 'ALL' && c.source !== sourceFilter) return false;
        if (
          q &&
          !c.name.toLowerCase().includes(q) &&
          !(c.email || '').toLowerCase().includes(q) &&
          !(c.company || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [bundle, search, sourceFilter]);

  const sources = useMemo(() => {
    if (!bundle) return [];
    return Array.from(new Set(bundle.customers.map((c) => c.source)));
  }, [bundle]);

  const selectedCustomer: Customer | null = useMemo(() => {
    if (!customers.length) return null;
    return customers.find((c) => c.id === selectedId) || null;
  }, [customers, selectedId]);

  const customerConvs = useMemo(() => {
    if (!bundle || !selectedCustomer) return [];
    return bundle.conversations.filter(
      (c) =>
        c.customerId === selectedCustomer.id ||
        (selectedCustomer.email && c.customerEmail?.toLowerCase() === selectedCustomer.email.toLowerCase()),
    );
  }, [bundle, selectedCustomer]);

  const customerLeads = useMemo(() => {
    if (!bundle || !selectedCustomer) return [];
    return bundle.leads.filter((l) => l.customerId === selectedCustomer.id);
  }, [bundle, selectedCustomer]);

  const customerTickets = useMemo(() => {
    if (!bundle || !selectedCustomer) return [];
    return bundle.tickets.filter((t) => t.customerId === selectedCustomer.id);
  }, [bundle, selectedCustomer]);

  if (!bundle) return null;
  const canEdit = bundle.role === 'OWNER' || bundle.role === 'ADMIN';

  const openDetails = (c: Customer) => {
    setSelectedId(c.id);
    setEditNotes(c.notes || '');
    setEditPhone(c.phone || '');
    setEditCompany(c.company || '');
    setError('');
    setNotice('');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await apiFetch<Customer>(`/api/workspaces/${bundle.workspace.id}/customers`, {
        method: 'POST',
        body: JSON.stringify({
          name: formName.trim(),
          email: formEmail.trim() || undefined,
          phone: formPhone.trim() || undefined,
          company: formCompany.trim() || undefined,
          source: formSource,
          notes: formNotes.trim() || undefined,
        }),
      });
      if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
        await saveFirestoreCustomer(created);
      }
      setFormName('');
      setFormEmail('');
      setFormPhone('');
      setFormCompany('');
      setFormNotes('');
      setCreateOpen(false);
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save customer.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ updatedAt: string }>(
        `/api/workspaces/${bundle.workspace.id}/customers/${selectedCustomer.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            name: selectedCustomer.name,
            email: selectedCustomer.email,
            phone: editPhone.trim() || undefined,
            company: editCompany.trim() || undefined,
            notes: editNotes,
          }),
        },
      );
      if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
        await saveFirestoreCustomer({
          ...selectedCustomer,
          phone: editPhone.trim() || undefined,
          company: editCompany.trim() || undefined,
          notes: editNotes,
          updatedAt: res.updatedAt || new Date().toISOString(),
        });
      }
      await refreshActiveWorkspace();
      setNotice('Customer record updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update customer.');
    } finally {
      setBusy(false);
    }
  };

  const exportCustomers = () => {
    downloadCsv(
      `customers-${bundle.workspace.id}.csv`,
      ['Name', 'Email', 'Phone', 'Company', 'Source', 'Conversations', 'Last Interaction', 'Notes'],
      customers.map((c) => [
        c.name,
        c.email || '',
        c.phone || '',
        c.company || '',
        c.source,
        String(c.totalConversations),
        c.lastInteractionAt || c.updatedAt,
        c.notes || '',
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customer CRM</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Unified workspace directory deduplicated by email across widget chats, tickets, and manual entries.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCustomers}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Customer
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or company"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="ALL">All Sources ({bundle.customers.length})</option>
          {sources.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="grid lg:grid-cols-[1fr_360px] gap-6 items-start">
        {/* Table */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {customers.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No customers match your current filter. Customers are created automatically when visitors chat or submit tickets.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-950/40">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Customer</th>
                    <th className="py-3 px-4 font-semibold">Company</th>
                    <th className="py-3 px-4 font-semibold">Source</th>
                    <th className="py-3 px-4 font-semibold text-right">Conversations</th>
                    <th className="py-3 px-4 font-semibold text-right">Last Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {customers.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => openDetails(c)}
                      className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                        selectedCustomer?.id === c.id ? 'bg-blue-50/60 dark:bg-blue-950/20' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold">{c.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {c.email || c.phone || 'No contact email'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{c.company || '—'}</td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">{c.source}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{c.totalConversations}</td>
                      <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums">
                        {new Date(c.lastInteractionAt || c.updatedAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Details Panel */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          {!selectedCustomer ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Select a customer row to view their interaction timeline, linked tickets, and CRM notes.
            </p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-bold">{selectedCustomer.name}</h2>
                  <p className="text-xs text-slate-500">
                    {selectedCustomer.email || 'No email'} · {selectedCustomer.source}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <div className="text-lg font-bold tabular-nums">{customerConvs.length}</div>
                  <div className="text-[11px] text-slate-500">Chats</div>
                </div>
                <div>
                  <div className="text-lg font-bold tabular-nums">{customerLeads.length}</div>
                  <div className="text-[11px] text-slate-500">Leads</div>
                </div>
                <div>
                  <div className="text-lg font-bold tabular-nums">{customerTickets.length}</div>
                  <div className="text-[11px] text-slate-500">Tickets</div>
                </div>
              </div>

              <form onSubmit={handleSaveDetails} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Phone</label>
                  <input
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    disabled={!canEdit}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Company</label>
                  <input
                    value={editCompany}
                    onChange={(e) => setEditCompany(e.target.value)}
                    disabled={!canEdit}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">CRM Notes</label>
                  <textarea
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    disabled={!canEdit}
                    placeholder="Account context, product interest, or follow-up notes"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                {notice && <div className="text-xs text-emerald-600 dark:text-emerald-400">{notice}</div>}
                {canEdit && (
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    {busy ? 'Saving...' : 'Save Customer Details'}
                  </button>
                )}
              </form>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-xs font-semibold">Recent Conversations</div>
                {customerConvs.length === 0 ? (
                  <p className="text-xs text-slate-500">No conversations recorded.</p>
                ) : (
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {customerConvs.map((cv) => (
                      <div key={cv.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs space-y-0.5">
                        <div className="font-medium flex justify-between">
                          <span>{cv.channel} · {cv.status}</span>
                          <span className="text-slate-400 tabular-nums">
                            {new Date(cv.updatedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 truncate">{cv.lastMessage}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Add Customer</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Full Name *</label>
                <input
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Email</label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Phone</label>
                  <input
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Company</label>
                  <input
                    value={formCompany}
                    onChange={(e) => setFormCompany(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Source</label>
                  <input
                    value={formSource}
                    onChange={(e) => setFormSource(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const LEAD_STATUSES: LeadStatus[] = ['New', 'Contacted', 'Qualified', 'Converted', 'Lost'];

export function LeadsPage() {
  const { user, bundle, refreshActiveWorkspace } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | LeadStatus>('ALL');
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    setSelectedLeadId(null);
    setError('');
  }, [bundle?.workspace.id]);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [productInterest, setProductInterest] = useState('');
  const [inquiry, setInquiry] = useState('');

  const [editNotes, setEditNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const leads = useMemo(() => {
    if (!bundle) return [];
    const q = search.trim().toLowerCase();
    return bundle.leads
      .filter((l) => {
        if (statusFilter !== 'ALL' && l.status !== statusFilter) return false;
        if (
          q &&
          !l.name.toLowerCase().includes(q) &&
          !(l.email || '').toLowerCase().includes(q) &&
          !l.inquiry.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [bundle, search, statusFilter]);

  const selectedLead: Lead | null = useMemo(() => {
    if (!leads.length) return null;
    return leads.find((l) => l.id === selectedLeadId) || null;
  }, [leads, selectedLeadId]);

  if (!bundle) return null;
  const canEdit = bundle.role === 'OWNER' || bundle.role === 'ADMIN';

  const updateLead = async (leadId: string, patch: { status?: LeadStatus; notes?: string }) => {
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ updatedAt: string }>(`/api/workspaces/${bundle.workspace.id}/leads/${leadId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
        const existingLead = bundle.leads.find((l) => l.id === leadId);
        if (existingLead) {
          await saveFirestoreLead({
            ...existingLead,
            status: patch.status ?? existingLead.status,
            notes: patch.notes ?? existingLead.notes,
            updatedAt: res.updatedAt || new Date().toISOString(),
          });
        }
      }
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update lead.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !inquiry.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await apiFetch<Lead>(`/api/workspaces/${bundle.workspace.id}/leads`, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          company: company.trim() || undefined,
          productInterest: productInterest.trim() || undefined,
          inquiry: inquiry.trim(),
          source: 'Manual Lead',
        }),
      });
      if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
        await saveFirestoreLead(created);
      }
      setName('');
      setEmail('');
      setPhone('');
      setCompany('');
      setProductInterest('');
      setInquiry('');
      setCreateOpen(false);
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create lead.');
    } finally {
      setBusy(false);
    }
  };

  const exportLeads = () => {
    downloadCsv(
      `leads-${bundle.workspace.id}.csv`,
      ['Name', 'Email', 'Phone', 'Company', 'Product Interest', 'Status', 'Source', 'Inquiry', 'Created'],
      leads.map((l) => [
        l.name,
        l.email || '',
        l.phone || '',
        l.company || '',
        l.productInterest || '',
        l.status,
        l.source,
        l.inquiry,
        l.createdAt,
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Lead Capture Pipeline</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sales and demo inquiries captured automatically from customer chat turns or entered manually.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportLeads}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Lead
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search leads by name, email, or inquiry"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | LeadStatus)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="ALL">All Statuses ({bundle.leads.length})</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {leads.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No leads captured yet. When a visitor shares their email or buying interest in chat, SupportFlow automatically records a lead here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-950/40">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Lead</th>
                    <th className="py-3 px-4 font-semibold">Inquiry</th>
                    <th className="py-3 px-4 font-semibold">Source</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Captured</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {leads.map((l) => (
                    <tr
                      key={l.id}
                      onClick={() => {
                        setSelectedLeadId(l.id);
                        setEditNotes(l.notes || '');
                      }}
                      className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                        selectedLead?.id === l.id ? 'bg-blue-50/60 dark:bg-blue-950/20' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold flex items-center gap-1.5">
                          <span>{l.name}</span>
                          {l.conversationId && (
                            <MessageSquare className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-label="Linked to chat conversation" />
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {l.email || l.phone || 'No contact info'}
                          {l.company ? ` · ${l.company}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 max-w-xs truncate">
                        {l.inquiry}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">{l.source}</td>
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        <select
                          value={l.status}
                          disabled={!canEdit || busy}
                          onChange={(e) => updateLead(l.id, { status: e.target.value as LeadStatus })}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                        >
                          {LEAD_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right text-xs text-slate-500 tabular-nums">
                        {new Date(l.createdAt).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          {!selectedLead ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Select a lead to inspect full inquiry context, conversation link, and follow-up notes.
            </p>
          ) : (
            <>
              <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-base font-bold">{selectedLead.name}</h2>
                <p className="text-xs text-slate-500">
                  {selectedLead.email || 'No email'} · {selectedLead.phone || 'No phone'}
                </p>
              </div>
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-slate-700 dark:text-slate-300">Inquiry Summary</div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{selectedLead.inquiry}</p>
                {selectedLead.productInterest && (
                  <p className="text-slate-500 pt-1">Interest: {selectedLead.productInterest}</p>
                )}
                {selectedLead.conversationId && (
                  <p className="text-blue-600 dark:text-blue-400 font-mono text-[11px] pt-1">
                    Linked Conversation: {selectedLead.conversationId}
                  </p>
                )}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="block text-xs font-semibold">Follow-up Notes</label>
                <textarea
                  rows={4}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  disabled={!canEdit}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  placeholder="Qualification notes, budget, next outreach step"
                />
                {canEdit && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateLead(selectedLead.id, { notes: editNotes })}
                    className="w-full py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    {busy ? 'Saving...' : 'Save Notes'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Add Lead</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Contact Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Phone</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Company</label>
                  <input
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Product Interest</label>
                  <input
                    value={productInterest}
                    onChange={(e) => setProductInterest(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Inquiry Details *</label>
                <textarea
                  required
                  rows={3}
                  value={inquiry}
                  onChange={(e) => setInquiry(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {busy ? 'Creating...' : 'Create Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
