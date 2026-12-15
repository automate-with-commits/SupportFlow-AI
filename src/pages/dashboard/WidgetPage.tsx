import React, { useEffect, useState } from 'react';
import { Check, Code2, Copy, ExternalLink, MessageSquare, Send, UserCheck, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import { saveFirestoreWorkspaceSettings } from '../../lib/firestoreWorkspace';
import type { WidgetConfig } from '../../types/domain';

export function WidgetPage() {
  const { user, bundle, refreshActiveWorkspace } = useAuth();
  const [form, setForm] = useState<WidgetConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Live embedded widget preview state
  const [previewOpen, setPreviewOpen] = useState(true);
  const [previewConvId, setPreviewConvId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'AI' | 'HUMAN'>('AI');
  const [previewMessages, setPreviewMessages] = useState<Array<{ sender: string; text: string; type: 'bot' | 'user' | 'sys' }>>([]);
  const [previewInput, setPreviewInput] = useState('');
  const [previewBusy, setPreviewBusy] = useState(false);

  useEffect(() => {
    if (bundle) {
      setForm(bundle.widget);
      setPreviewMessages([
        {
          sender: bundle.widget.assistantName || bundle.ai.assistantName,
          text: bundle.widget.welcomeMessage || bundle.ai.welcomeMessage || 'Hello! How can we help you today?',
          type: 'bot',
        },
      ]);
      setPreviewConvId(null);
      setPreviewMode('AI');
    }
  }, [bundle?.workspace.id, bundle?.widget.updatedAt]);

  if (!bundle || !form) return null;
  const canEdit = bundle.role === 'OWNER' || bundle.role === 'ADMIN';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const embedCode = `<script src="${origin}/widget.js" data-widget-id="${bundle.widget.widgetId}"></script>`;
  const externalTestUrl = `/widget-test.html?widgetId=${encodeURIComponent(bundle.widget.widgetId)}`;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/workspaces/${bundle.workspace.id}/settings`, {
        method: 'PUT',
        body: JSON.stringify({ widget: form }),
      });
      if (user?.authProvider === 'google') {
        await saveFirestoreWorkspaceSettings({
          workspaceId: bundle.workspace.id,
          widget: form,
        });
      }
      await refreshActiveWorkspace();
      setNotice('Widget customization saved and published to live embed script.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save widget settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice('Select and copy the embed snippet manually.');
    }
  };

  const sendPreviewMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = previewInput.trim();
    if (!text || previewBusy) return;
    setPreviewInput('');
    setPreviewMessages((prev) => [...prev, { sender: 'You', text, type: 'user' }]);
    setPreviewBusy(true);
    try {
      const res = await fetch('/api/widget/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          widgetId: bundle.widget.widgetId,
          conversationId: previewConvId || undefined,
          message: text,
          customerName: 'Widget Preview Visitor',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPreviewMessages((prev) => [
          ...prev,
          { sender: 'System', text: data.error || 'Unable to process message.', type: 'sys' },
        ]);
      } else {
        setPreviewConvId(data.conversationId);
        setPreviewMode(data.mode);
        if (data.reply) {
          setPreviewMessages((prev) => [
            ...prev,
            { sender: form.assistantName || 'Assistant', text: data.reply, type: 'bot' },
          ]);
        } else if (data.mode === 'HUMAN') {
          setPreviewMessages((prev) => [
            ...prev,
            { sender: 'System', text: 'Conversation is in HUMAN mode. AI replies are paused.', type: 'sys' },
          ]);
        }
        await refreshActiveWorkspace();
      }
    } catch {
      setPreviewMessages((prev) => [
        ...prev,
        { sender: 'System', text: 'Network error communicating with widget API.', type: 'sys' },
      ]);
    } finally {
      setPreviewBusy(false);
    }
  };

  const triggerPreviewHandoff = async () => {
    if (previewBusy) return;
    setPreviewBusy(true);
    setError('');
    try {
      const res = await fetch('/api/widget/handoff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          widgetId: bundle.widget.widgetId,
          conversationId: previewConvId || undefined,
          customerName: 'Widget Preview Visitor',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data?.error || 'Unable to request human handoff.';
        setError(msg);
        setPreviewMessages((prev) => [...prev, { sender: 'System', text: msg, type: 'sys' }]);
        return;
      }
      setPreviewConvId(data.conversationId);
      setPreviewMode('HUMAN');
      setPreviewMessages((prev) => [
        ...prev,
        { sender: 'System', text: 'Human agent requested. AI responses paused and inbox notified.', type: 'sys' },
      ]);
      await refreshActiveWorkspace();
    } catch {
      setPreviewMessages((prev) => [
        ...prev,
        { sender: 'System', text: 'Network error requesting human handoff.', type: 'sys' },
      ]);
    } finally {
      setPreviewBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Website Chat Widget</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Customize your isolated embeddable chat widget, copy the script snippet, and test live visitor conversations.
          </p>
        </div>
        <a
          href={externalTestUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Open External Test Page
        </a>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Embed Code Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Code2 className="w-4 h-4 text-blue-600" />
            <span>Embed Installation Snippet</span>
          </div>
          <span className="text-xs font-mono text-slate-500">Widget ID: {bundle.widget.widgetId}</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Paste this snippet before the closing <code className="font-mono">&lt;/body&gt;</code> tag on any website. Visitors interact exclusively with {bundle.business.businessName}'s AI and Knowledge Base.
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <pre className="flex-1 p-3 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto">
            {embedCode}
          </pre>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy Snippet'}
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        {/* Customization Form */}
        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-bold">Appearance & Behavior</h2>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={form.isEnabled}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, isEnabled: e.target.checked })}
                className="rounded border-slate-300"
              />
              Widget Enabled
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Assistant Header Name</label>
              <input
                value={form.assistantName}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, assistantName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Brand Accent Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form.primaryColor}
                  disabled={!canEdit}
                  onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                  className="h-9 w-12 rounded border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer"
                />
                <input
                  value={form.primaryColor}
                  disabled={!canEdit}
                  onChange={(e) => setForm({ ...form, primaryColor: e.target.value })}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Screen Position</label>
              <select
                value={form.position}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, position: e.target.value as WidgetConfig['position'] })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="bottom-right">Bottom Right</option>
                <option value="bottom-left">Bottom Left</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Launcher Style</label>
              <select
                value={form.buttonStyle || 'icon-label'}
                disabled={!canEdit}
                onChange={(e) => setForm({ ...form, buttonStyle: e.target.value as WidgetConfig['buttonStyle'] })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="icon-label">Chat Button + Label</option>
                <option value="circle-icon">Compact Circle Icon</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Welcome Message</label>
            <textarea
              rows={2}
              value={form.welcomeMessage || ''}
              disabled={!canEdit}
              onChange={(e) => setForm({ ...form, welcomeMessage: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={form.showBranding !== false}
              disabled={!canEdit}
              onChange={(e) => setForm({ ...form, showBranding: e.target.checked })}
            />
            Show "Powered by SupportFlow AI" footer in widget
          </label>

          {canEdit && (
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold cursor-pointer"
            >
              {saving ? 'Saving Widget Settings...' : 'Save & Publish Widget'}
            </button>
          )}
        </form>

        {/* Interactive Embedded Preview */}
        <div className="bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-5 min-h-[480px] flex flex-col justify-between relative overflow-hidden">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-semibold">Live Widget Preview ({form.position})</span>
            <span>Mode: {previewMode}</span>
          </div>

          <div className={`mt-4 flex flex-col ${form.position === 'bottom-left' ? 'items-start' : 'items-end'} gap-3`}>
            {previewOpen && (
              <div className="w-full max-w-[340px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden flex flex-col">
                <div
                  className="px-4 py-3 text-white flex items-center justify-between"
                  style={{ backgroundColor: form.primaryColor || '#0F172A' }}
                >
                  <div>
                    <div className="text-sm font-bold">{form.assistantName || 'Support Assistant'}</div>
                    <div className="text-[11px] opacity-85">
                      {previewMode === 'HUMAN' ? 'Human support requested' : 'Automated AI Support'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(false)}
                    className="p-1 rounded hover:bg-white/15 cursor-pointer"
                    aria-label="Minimize preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-3.5 h-64 overflow-y-auto space-y-2.5 bg-slate-50 dark:bg-slate-950/60">
                  {previewMessages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`flex ${
                        m.type === 'user' ? 'justify-end' : m.type === 'sys' ? 'justify-center' : 'justify-start'
                      }`}
                    >
                      <div
                        className={`max-w-[85%] px-3 py-2 rounded-xl text-xs leading-relaxed ${
                          m.type === 'user'
                            ? 'text-white'
                            : m.type === 'sys'
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-[11px]'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                        }`}
                        style={m.type === 'user' ? { backgroundColor: form.primaryColor || '#0F172A' } : undefined}
                      >
                        {m.text}
                      </div>
                    </div>
                  ))}
                  {previewBusy && <div className="text-xs text-slate-400">Thinking...</div>}
                </div>

                <div className="px-3 pt-2 pb-1 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={triggerPreviewHandoff}
                    disabled={previewBusy || previewMode === 'HUMAN'}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40 cursor-pointer"
                  >
                    <UserCheck className="w-3 h-3" />
                    Talk to Human
                  </button>
                  {form.showBranding !== false && (
                    <span className="text-[10px] text-slate-400">Powered by SupportFlow AI</span>
                  )}
                </div>

                <form onSubmit={sendPreviewMessage} className="p-2.5 bg-white dark:bg-slate-900 flex gap-2">
                  <input
                    value={previewInput}
                    onChange={(e) => setPreviewInput(e.target.value)}
                    placeholder="Test a visitor message..."
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={previewBusy || !previewInput.trim()}
                    className="px-3 py-1.5 rounded-lg text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: form.primaryColor || '#0F172A' }}
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            )}

            <button
              type="button"
              onClick={() => setPreviewOpen((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-white text-xs font-semibold shadow-lg cursor-pointer"
              style={{ backgroundColor: form.primaryColor || '#0F172A' }}
            >
              <MessageSquare className="w-4 h-4" />
              {form.buttonStyle !== 'circle-icon' && <span>Chat with {form.assistantName || 'Support'}</span>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
