import React, { useMemo, useState } from 'react';
import { Lock, Plus, Search, Send, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import { saveFirestoreTicket, saveFirestoreTicketMessage } from '../../lib/firestoreWorkspace';
import type { SupportTicket, TicketMessage, TicketPriority, TicketStatus } from '../../types/domain';

const PRIORITIES: TicketPriority[] = ['Low', 'Normal', 'High', 'Urgent'];
const STATUSES: TicketStatus[] = ['Open', 'In Progress', 'Waiting for Customer', 'Resolved', 'Closed'];

export function TicketsPage() {
  const { user, bundle, refreshActiveWorkspace } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TicketStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | TicketPriority>('ALL');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('Normal');

  const [replyText, setReplyText] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const tickets = useMemo(() => {
    if (!bundle) return [];
    const q = search.trim().toLowerCase();
    return bundle.tickets
      .filter((t) => {
        if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
        if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
        if (
          q &&
          !t.ticketNumber.toLowerCase().includes(q) &&
          !t.subject.toLowerCase().includes(q) &&
          !t.customerName.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [bundle, search, statusFilter, priorityFilter]);

  const activeTicket: SupportTicket | null = useMemo(() => {
    if (!tickets.length) return null;
    return tickets.find((t) => t.id === selectedTicketId) || tickets[0];
  }, [tickets, selectedTicketId]);

  const ticketTimeline = useMemo(() => {
    if (!bundle || !activeTicket) return [];
    return bundle.ticketMessages
      .filter((m) => m.ticketId === activeTicket.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [bundle, activeTicket]);

  if (!bundle) return null;

  const updateTicket = async (
    ticketId: string,
    patch: {
      status?: TicketStatus;
      priority?: TicketPriority;
      assignedAgentId?: string;
      assignedAgentName?: string;
    },
  ) => {
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ updatedAt: string }>(`/api/workspaces/${bundle.workspace.id}/tickets/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
        const existingTicket = bundle.tickets.find((t) => t.id === ticketId);
        if (existingTicket) {
          await saveFirestoreTicket({
            ...existingTicket,
            status: patch.status ?? existingTicket.status,
            priority: patch.priority ?? existingTicket.priority,
            assignedAgentId: patch.assignedAgentId !== undefined ? patch.assignedAgentId || undefined : existingTicket.assignedAgentId,
            assignedAgentName: patch.assignedAgentName !== undefined ? patch.assignedAgentName || undefined : existingTicket.assignedAgentName,
            updatedAt: res.updatedAt || new Date().toISOString(),
          });
        }
      }
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ticket.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !subject.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await apiFetch<SupportTicket>(`/api/workspaces/${bundle.workspace.id}/tickets`, {
        method: 'POST',
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim() || undefined,
          subject: subject.trim(),
          description: description.trim() || subject.trim(),
          priority,
        }),
      });
      if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
        await saveFirestoreTicket(created);
      }
      setCustomerName('');
      setCustomerEmail('');
      setSubject('');
      setDescription('');
      setPriority('Normal');
      setCreateOpen(false);
      await refreshActiveWorkspace();
      setSelectedTicketId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ticket.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const createdMsg = await apiFetch<TicketMessage>(
        `/api/workspaces/${bundle.workspace.id}/tickets/${activeTicket.id}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            content: replyText.trim(),
            isInternal,
          }),
        },
      );
      if (user?.authProvider === 'google' && !bundle.workspace.isDemo) {
        await saveFirestoreTicketMessage(createdMsg);
      }
      setReplyText('');
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post ticket update.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Support Tickets</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Track escalated issues, manage priorities, assign team members, and document internal resolution notes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Ticket
        </button>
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
            placeholder="Search ticket #, subject, or customer"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TicketStatus)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="ALL">All Statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | TicketPriority)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="ALL">All Priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      <div className="grid lg:grid-cols-[360px_1fr] gap-6 items-start">
        {/* Ticket Queue */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
          {tickets.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No support tickets match the selected filters.
            </div>
          ) : (
            tickets.map((t) => {
              const selected = activeTicket?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedTicketId(t.id)}
                  className={`w-full text-left p-4 space-y-1.5 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-blue-50/70 dark:bg-blue-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                      {t.ticketNumber}
                    </span>
                    <span
                      className={`font-semibold ${
                        t.priority === 'Urgent'
                          ? 'text-red-600 dark:text-red-400'
                          : t.priority === 'High'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-500'
                      }`}
                    >
                      {t.priority}
                    </span>
                  </div>
                  <div className="text-sm font-semibold truncate">{t.subject}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                    <span className="truncate">{t.customerName}</span>
                    <span>{t.status}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Ticket Detail & Timeline */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          {!activeTicket ? (
            <p className="text-sm text-slate-500 py-12 text-center">
              Select a support ticket from the queue or create a new ticket.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-1">
                  <div className="text-xs font-mono text-slate-500">
                    {activeTicket.ticketNumber} · Created {new Date(activeTicket.createdAt).toLocaleString()}
                  </div>
                  <h2 className="text-xl font-bold">{activeTicket.subject}</h2>
                  <p className="text-xs text-slate-500">
                    Customer: {activeTicket.customerName}
                    {activeTicket.customerEmail ? ` (${activeTicket.customerEmail})` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={activeTicket.status}
                    disabled={busy}
                    onChange={(e) => updateTicket(activeTicket.id, { status: e.target.value as TicketStatus })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                    aria-label="Ticket status"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>

                  <select
                    value={activeTicket.priority}
                    disabled={busy}
                    onChange={(e) => updateTicket(activeTicket.id, { priority: e.target.value as TicketPriority })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                    aria-label="Ticket priority"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>

                  <select
                    value={activeTicket.assignedAgentId || ''}
                    disabled={busy}
                    onChange={(e) => {
                      const uid = e.target.value;
                      const member = bundle.members.find((m) => m.uid === uid);
                      updateTicket(activeTicket.id, {
                        assignedAgentId: uid,
                        assignedAgentName: member?.fullName || '',
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    aria-label="Assigned agent"
                  >
                    <option value="">Unassigned</option>
                    {bundle.members.map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.fullName} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm leading-relaxed">
                {activeTicket.description}
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Activity & Notes ({ticketTimeline.length})
                </h3>
                {ticketTimeline.length === 0 ? (
                  <p className="text-xs text-slate-500">No updates or internal notes added yet.</p>
                ) : (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {ticketTimeline.map((tm) => (
                      <div
                        key={tm.id}
                        className={`p-3 rounded-lg border text-sm space-y-1 ${
                          tm.isInternal
                            ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900'
                            : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold flex items-center gap-1.5">
                            {tm.isInternal && <Lock className="w-3 h-3 text-amber-600" />}
                            {tm.authorName}
                            {tm.isInternal ? ' · Internal Note' : ' · Reply'}
                          </span>
                          <span className="text-slate-400 tabular-nums">
                            {new Date(tm.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                          {tm.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form onSubmit={handleAddMessage} className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setIsInternal(false)}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        !isInternal
                          ? 'bg-slate-900 dark:bg-blue-600 text-white'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Public Update
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsInternal(true)}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer inline-flex items-center gap-1 ${
                        isInternal
                          ? 'bg-amber-600 text-white'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Lock className="w-3 h-3" />
                      Internal Note
                    </button>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={isInternal ? 'Write a private team note...' : 'Write a ticket update or customer response...'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {isInternal ? 'Add Internal Note' : 'Post Update'}
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Create Support Ticket</h3>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Customer Name *</label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Customer Email</label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Subject *</label>
                <input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Order refund request or technical issue"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TicketPriority)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Description</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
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
                  {busy ? 'Creating...' : 'Create Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
