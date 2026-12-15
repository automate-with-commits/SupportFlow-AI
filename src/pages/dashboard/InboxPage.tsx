import React, { useMemo, useState } from 'react';
import { Bot, CheckCircle2, Lock, Plus, RotateCcw, Search, Send, UserCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, streamAiResponse } from '../../lib/api';
import {
  saveFirestoreChatMessage,
  saveFirestoreConversation,
  saveFirestoreTicket,
} from '../../lib/firestoreWorkspace';
import type { ChatMessage, Conversation, SupportTicket } from '../../types/domain';

export function InboxPage() {
  const { user, bundle, refreshActiveWorkspace } = useAuth();
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [agentFilter, setAgentFilter] = useState<string>('ALL');

  const [composerMode, setComposerMode] = useState<'reply' | 'internal_note'>('reply');
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Create manual conversation modal
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newFirstMsg, setNewFirstMsg] = useState('');

  const conversations = useMemo(() => {
    if (!bundle) return [];
    return bundle.conversations
      .filter((c) => c.channel !== 'dashboard_test')
      .filter((c) => {
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (agentFilter !== 'ALL') {
          if (agentFilter === 'UNASSIGNED' && c.assignedAgentId) return false;
          if (agentFilter !== 'UNASSIGNED' && c.assignedAgentId !== agentFilter) return false;
        }
        const q = search.trim().toLowerCase();
        if (q && !c.customerName.toLowerCase().includes(q) && !c.lastMessage.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [bundle, statusFilter, agentFilter, search]);

  const activeConv = useMemo(() => {
    if (!conversations.length) return null;
    return conversations.find((c) => c.id === selectedConvId) || conversations[0];
  }, [conversations, selectedConvId]);

  const threadMessages = useMemo(() => {
    if (!bundle || !activeConv) return [];
    return bundle.messages
      .filter((m) => m.conversationId === activeConv.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [bundle, activeConv]);

  const linkedCustomer = useMemo(() => {
    if (!bundle || !activeConv) return null;
    return (
      bundle.customers.find((c) => c.id === activeConv.customerId) ||
      (activeConv.customerEmail
        ? bundle.customers.find((c) => c.email?.toLowerCase() === activeConv.customerEmail?.toLowerCase())
        : null) ||
      null
    );
  }, [bundle, activeConv]);

  const linkedLeads = useMemo(() => {
    if (!bundle || !activeConv) return [];
    return bundle.leads.filter(
      (l) => l.conversationId === activeConv.id || (activeConv.customerId && l.customerId === activeConv.customerId),
    );
  }, [bundle, activeConv]);

  const linkedTickets = useMemo(() => {
    if (!bundle || !activeConv) return [];
    return bundle.tickets.filter(
      (t) => t.conversationId === activeConv.id || (activeConv.customerId && t.customerId === activeConv.customerId),
    );
  }, [bundle, activeConv]);

  if (!bundle || !user) return null;

  const updateConv = async (patch: Record<string, unknown>) => {
    if (!activeConv) return;
    setError('');
    try {
      const res = await apiFetch<{
        mode?: Conversation['mode'];
        status?: Conversation['status'];
        resolvedAt?: string;
        updatedAt?: string;
      }>(`/api/workspaces/${bundle.workspace.id}/conversations/${activeConv.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (user.authProvider === 'google' && !bundle.workspace.isDemo) {
        const assignedMember =
          typeof patch.assignedAgentId === 'string' && patch.assignedAgentId
            ? bundle.members.find((m) => m.uid === patch.assignedAgentId)
            : undefined;
        await saveFirestoreConversation({
          ...activeConv,
          mode: res.mode ?? activeConv.mode,
          status: res.status ?? activeConv.status,
          assignedAgentId:
            patch.assignedAgentId !== undefined
              ? String(patch.assignedAgentId || '') || undefined
              : activeConv.assignedAgentId,
          assignedAgentName:
            patch.assignedAgentId !== undefined
              ? assignedMember?.fullName
              : activeConv.assignedAgentName,
          resolvedAt: res.resolvedAt ?? activeConv.resolvedAt,
          updatedAt: res.updatedAt || new Date().toISOString(),
        });
      }
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update conversation.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !draftText.trim() || sending) return;
    setSending(true);
    setError('');
    try {
      const createdMsg = await apiFetch<ChatMessage>(
        `/api/workspaces/${bundle.workspace.id}/conversations/${activeConv.id}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            senderType: composerMode === 'internal_note' ? 'internal_note' : 'agent',
            senderName: user.fullName,
            content: draftText.trim(),
          }),
        },
      );
      if (user.authProvider === 'google' && !bundle.workspace.isDemo) {
        await saveFirestoreChatMessage(createdMsg);
        if (composerMode !== 'internal_note') {
          await saveFirestoreConversation({
            ...activeConv,
            lastMessage: createdMsg.content.slice(0, 1000),
            updatedAt: createdMsg.createdAt,
          });
        }
      }
      setDraftText('');
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleGenerateAiReply = async () => {
    if (!activeConv || sending) return;
    if (activeConv.mode === 'HUMAN') {
      setError('Conversation is in HUMAN mode. Restore AI mode before generating an AI reply.');
      return;
    }
    const lastCustIdx = threadMessages.map((m) => m.senderType).lastIndexOf('customer');
    if (lastCustIdx === -1) {
      setError('No customer message found to reply to.');
      return;
    }
    const lastCustMsg = threadMessages[lastCustIdx];
    setSending(true);
    setError('');
    try {
      const { fullText } = await streamAiResponse({
        workspaceId: bundle.workspace.id,
        conversationId: activeConv.id,
        message: lastCustMsg.content,
        history: threadMessages.slice(0, lastCustIdx),
        language: activeConv.language,
        onChunk: () => {},
      });
      const createdAiMsg = await apiFetch<ChatMessage>(
        `/api/workspaces/${bundle.workspace.id}/conversations/${activeConv.id}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            senderType: 'ai',
            senderName: bundle.ai.assistantName,
            content: fullText,
          }),
        },
      );
      if (user.authProvider === 'google' && !bundle.workspace.isDemo) {
        await saveFirestoreChatMessage(createdAiMsg);
        await saveFirestoreConversation({
          ...activeConv,
          lastMessage: createdAiMsg.content.slice(0, 1000),
          updatedAt: createdAiMsg.createdAt,
        });
      }
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI reply failed.');
    } finally {
      setSending(false);
    }
  };

  const handleCreateTicketFromConv = async () => {
    if (!activeConv) return;
    try {
      const createdTicket = await apiFetch<SupportTicket>(`/api/workspaces/${bundle.workspace.id}/tickets`, {
        method: 'POST',
        body: JSON.stringify({
          customerName: activeConv.customerName,
          customerEmail: activeConv.customerEmail,
          conversationId: activeConv.id,
          subject: `Support follow-up: ${activeConv.customerName}`,
          description: activeConv.lastMessage,
          priority: 'Normal',
        }),
      });
      if (user.authProvider === 'google' && !bundle.workspace.isDemo) {
        await saveFirestoreTicket(createdTicket);
      }
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ticket.');
    }
  };

  const handleCreateConv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    try {
      const created = await apiFetch<Conversation & { initialMessageRecord?: ChatMessage }>(
        `/api/workspaces/${bundle.workspace.id}/conversations`,
        {
          method: 'POST',
          body: JSON.stringify({
            customerName: newCustName.trim(),
            customerEmail: newCustEmail.trim() || undefined,
            initialMessage: newFirstMsg.trim() || undefined,
            channel: 'manual',
          }),
        },
      );
      if (user.authProvider === 'google' && !bundle.workspace.isDemo) {
        await saveFirestoreConversation(created);
        if (created.initialMessageRecord) {
          await saveFirestoreChatMessage(created.initialMessageRecord);
        }
      }
      setNewConvOpen(false);
      setNewCustName('');
      setNewCustEmail('');
      setNewFirstMsg('');
      setSelectedConvId(created.id);
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create conversation.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Customer Inbox</h1>
        <button
          type="button"
          onClick={() => setNewConvOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Conversation
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 3-Panel Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden min-h-[640px]">
        {/* LEFT PANEL: Conversation List */}
        <div className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search inbox..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'open' | 'resolved')}
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="all">All Status</option>
                <option value="open">Open</option>
                <option value="resolved">Resolved</option>
              </select>
              <select
                value={agentFilter}
                onChange={(e) => setAgentFilter(e.target.value)}
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="ALL">All Agents</option>
                <option value="UNASSIGNED">Unassigned</option>
                {bundle.members.map((m) => (
                  <option key={m.uid} value={m.uid}>{m.fullName}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No conversations match your filter.
              </div>
            ) : (
              conversations.map((c) => {
                const selected = activeConv?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedConvId(c.id)}
                    className={`w-full text-left p-3.5 space-y-1 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-slate-100 dark:bg-slate-800/80'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {c.customerName}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {c.mode} · {c.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate">{c.lastMessage}</p>
                    <div className="text-[10px] text-slate-400 font-mono">
                      {new Date(c.updatedAt).toLocaleString()}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* CENTER PANEL: Messages & Composer */}
        <div className="lg:col-span-6 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col">
          {activeConv ? (
            <>
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {activeConv.customerName}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {activeConv.channel} · {activeConv.language || 'English'} · Mode:{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">{activeConv.mode}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={activeConv.assignedAgentId || ''}
                    onChange={(e) => {
                      const uid = e.target.value;
                      const m = bundle.members.find((x) => x.uid === uid);
                      updateConv({
                        assignedAgentId: uid || null,
                        assignedAgentName: m?.fullName || null,
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="">Unassigned</option>
                    {bundle.members.map((m) => (
                      <option key={m.uid} value={m.uid}>{m.fullName} ({m.role})</option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => updateConv({ mode: activeConv.mode === 'AI' ? 'HUMAN' : 'AI' })}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      activeConv.mode === 'HUMAN'
                        ? 'bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800'
                        : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {activeConv.mode === 'HUMAN' ? (
                      <>
                        <Bot className="w-3.5 h-3.5" />
                        Restore AI Mode
                      </>
                    ) : (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        Take Over (Human)
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateConv({ status: activeConv.status === 'open' ? 'resolved' : 'open' })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {activeConv.status === 'open' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Resolve
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reopen
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[420px]">
                {threadMessages.map((m) => {
                  if (m.senderType === 'internal_note') {
                    return (
                      <div
                        key={m.id}
                        className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs space-y-1"
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                          <Lock className="w-3 h-3" />
                          Internal Note (Never sent to customer) · {m.senderName}
                        </div>
                        <p className="text-amber-950 dark:text-amber-100 whitespace-pre-wrap">{m.content}</p>
                        <div className="text-[10px] text-amber-700 dark:text-amber-400 font-mono">
                          {new Date(m.createdAt).toLocaleString()}
                        </div>
                      </div>
                    );
                  }
                  if (m.senderType === 'system') {
                    return (
                      <div key={m.id} className="text-center text-xs text-slate-500 py-1">
                        {m.content}
                      </div>
                    );
                  }
                  const isCustomer = m.senderType === 'customer';
                  return (
                    <div
                      key={m.id}
                      className={`max-w-[82%] space-y-1 ${isCustomer ? '' : 'ml-auto text-right'}`}
                    >
                      <div className="text-[11px] text-slate-500">
                        {m.senderName} · {m.senderType === 'ai' ? 'AI Assistant' : m.senderType === 'agent' ? 'Agent' : 'Customer'}
                      </div>
                      <div
                        className={`p-3 rounded-lg text-sm whitespace-pre-wrap text-left ${
                          isCustomer
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                            : 'bg-slate-900 dark:bg-blue-600 text-white'
                        }`}
                      >
                        {m.content}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {new Date(m.createdAt).toLocaleTimeString()}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Reply Composer */}
              <form onSubmit={handleSend} className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 bg-slate-50 dark:bg-slate-900/40">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setComposerMode('reply')}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                        composerMode === 'reply' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Reply to Customer
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerMode('internal_note')}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                        composerMode === 'internal_note' ? 'bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Internal Note
                    </button>
                  </div>

                  {activeConv.mode === 'AI' && (
                    <button
                      type="button"
                      onClick={handleGenerateAiReply}
                      disabled={sending}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Generate AI Reply
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    placeholder={
                      composerMode === 'internal_note'
                        ? 'Write a private internal note for your team...'
                        : 'Write a reply to the customer...'
                    }
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draftText.trim()}
                    className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-slate-500">
              Select a conversation or start a new one to view messages.
            </div>
          )}
        </div>

        {/* RIGHT PANEL: Customer Context */}
        <div className="lg:col-span-3 p-4 space-y-5 overflow-y-auto">
          {activeConv ? (
            <>
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">Customer Profile</div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {linkedCustomer?.name || activeConv.customerName}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  {linkedCustomer?.email || activeConv.customerEmail || 'No email provided'}
                </div>
                {linkedCustomer?.phone && (
                  <div className="text-xs text-slate-600 dark:text-slate-400">{linkedCustomer.phone}</div>
                )}
                {linkedCustomer?.company && (
                  <div className="text-xs text-slate-600 dark:text-slate-400">{linkedCustomer.company}</div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-slate-500">Associated Leads ({linkedLeads.length})</div>
                {linkedLeads.length === 0 ? (
                  <p className="text-xs text-slate-400">No leads associated.</p>
                ) : (
                  linkedLeads.map((l) => (
                    <div key={l.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-0.5">
                      <div className="font-semibold">{l.status}</div>
                      <p className="text-slate-600 dark:text-slate-400">{l.inquiry}</p>
                    </div>
                  ))
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-slate-500">Tickets ({linkedTickets.length})</div>
                  <button
                    type="button"
                    onClick={handleCreateTicketFromConv}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    + Create Ticket
                  </button>
                </div>
                {linkedTickets.length === 0 ? (
                  <p className="text-xs text-slate-400">No tickets linked.</p>
                ) : (
                  linkedTickets.map((t) => (
                    <div key={t.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-0.5">
                      <div className="font-mono font-semibold">{t.ticketNumber} · {t.status}</div>
                      <p className="text-slate-600 dark:text-slate-400">{t.subject}</p>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500">Customer details appear here.</p>
          )}
        </div>
      </div>

      {newConvOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateConv} className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-semibold">Start Customer Conversation</h2>
            <input required value={newCustName} onChange={(e) => setNewCustName(e.target.value)} placeholder="Customer Name *" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            <input type="email" value={newCustEmail} onChange={(e) => setNewCustEmail(e.target.value)} placeholder="Customer Email (optional)" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            <textarea rows={3} value={newFirstMsg} onChange={(e) => setNewFirstMsg(e.target.value)} placeholder="Initial customer message (optional)" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setNewConvOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer">Create</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
