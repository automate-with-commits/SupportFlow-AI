import React, { useEffect, useState } from 'react';
import { Bot, RotateCcw, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, streamAiResponse } from '../../lib/api';
import { saveFirestoreWorkspaceSettings } from '../../lib/firestoreWorkspace';
import {
  SUPPORTED_LANGUAGES,
  type AssistantTone,
  type ResponseLength,
  type SupportedLanguage,
} from '../../types/domain';

interface TestTurn {
  id: string;
  senderType: 'customer' | 'ai';
  senderName: string;
  content: string;
  createdAt: string;
}

export function AiAssistantPage() {
  const { user, bundle, refreshActiveWorkspace } = useAuth();
  const [assistantName, setAssistantName] = useState(bundle?.ai.assistantName || '');
  const [personality, setPersonality] = useState(bundle?.ai.personality || '');
  const [tone, setTone] = useState<AssistantTone>(bundle?.ai.tone || 'professional');
  const [welcomeMessage, setWelcomeMessage] = useState(bundle?.ai.welcomeMessage || '');
  const [businessInstructions, setBusinessInstructions] = useState(bundle?.ai.businessInstructions || '');
  const [defaultLanguage, setDefaultLanguage] = useState<SupportedLanguage>(bundle?.ai.defaultLanguage || 'English');
  const [supportedLanguages, setSupportedLanguages] = useState<SupportedLanguage[]>(
    bundle?.ai.supportedLanguages || ['English', 'Spanish', 'French', 'German'],
  );
  const [escalationRules, setEscalationRules] = useState(bundle?.ai.escalationRules || '');
  const [responseLength, setResponseLength] = useState<ResponseLength>(bundle?.ai.responseLength || 'balanced');
  const [isPublished, setIsPublished] = useState(bundle?.ai.isPublished !== false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [saveErr, setSaveErr] = useState('');

  // Test Chat Panel State (explicitly isolated from customer inbox metrics)
  const [testLang, setTestLang] = useState<SupportedLanguage>(defaultLanguage);
  const [testMessages, setTestMessages] = useState<TestTurn[]>([]);
  const [testInput, setTestInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [testErr, setTestErr] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState('');

  useEffect(() => {
    if (!bundle) return;
    setAssistantName(bundle.ai.assistantName || '');
    setPersonality(bundle.ai.personality || '');
    setTone(bundle.ai.tone || 'professional');
    setWelcomeMessage(bundle.ai.welcomeMessage || '');
    setBusinessInstructions(bundle.ai.businessInstructions || '');
    setDefaultLanguage(bundle.ai.defaultLanguage || 'English');
    setSupportedLanguages(bundle.ai.supportedLanguages || ['English', 'Spanish', 'French', 'German']);
    setEscalationRules(bundle.ai.escalationRules || '');
    setResponseLength(bundle.ai.responseLength || 'balanced');
    setIsPublished(bundle.ai.isPublished !== false);
  }, [bundle?.workspace.id, bundle?.ai.updatedAt]);

  useEffect(() => {
    if (!bundle) return;
    setTestLang(bundle.ai.defaultLanguage || 'English');
    setTestMessages([]);
    setTestInput('');
    setTestErr('');
    setLastFailedPrompt('');
    setSaveMsg('');
    setSaveErr('');
  }, [bundle?.workspace.id]);

  if (!bundle || !user) return null;
  const canEdit = bundle.role === 'OWNER' || bundle.role === 'ADMIN';

  const toggleLanguage = (lang: SupportedLanguage) => {
    setSupportedLanguages((prev) => {
      if (prev.includes(lang)) {
        return prev.length > 1 ? prev.filter((l) => l !== lang) : prev;
      }
      return [...prev, lang];
    });
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg('');
    setSaveErr('');
    try {
      const nextAi = {
        ...bundle.ai,
        workspaceId: bundle.workspace.id,
        assistantName: assistantName.trim() || 'Assistant',
        personality,
        tone,
        welcomeMessage,
        businessInstructions,
        defaultLanguage,
        supportedLanguages,
        escalationRules,
        responseLength,
        isPublished,
        updatedAt: new Date().toISOString(),
      };
      await apiFetch(`/api/workspaces/${bundle.workspace.id}/settings`, {
        method: 'PUT',
        body: JSON.stringify({ ai: nextAi }),
      });
      if (user.authProvider === 'google') {
        await saveFirestoreWorkspaceSettings({
          workspaceId: bundle.workspace.id,
          ai: nextAi,
        });
      }
      setSaveMsg('AI assistant configuration saved and synced.');
      await refreshActiveWorkspace();
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setSaving(false);
    }
  };

  const runTestTurn = async (promptText: string) => {
    if (!promptText.trim() || streaming) return;
    setTestErr('');
    setLastFailedPrompt('');
    const userTurn: TestTurn = {
      id: `test_u_${Date.now()}`,
      senderType: 'customer',
      senderName: 'Test Visitor',
      content: promptText.trim(),
      createdAt: new Date().toISOString(),
    };
    const aiTurnId = `test_a_${Date.now()}`;
    const aiPlaceholder: TestTurn = {
      id: aiTurnId,
      senderType: 'ai',
      senderName: assistantName || bundle.ai.assistantName,
      content: '',
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = [...testMessages];
    setTestMessages([...historySnapshot, userTurn, aiPlaceholder]);
    setTestInput('');
    setStreaming(true);

    try {
      await streamAiResponse({
        workspaceId: bundle.workspace.id,
        message: promptText.trim(),
        history: historySnapshot,
        language: testLang,
        isTest: true,
        onChunk: (chunk) => {
          setTestMessages((curr) =>
            curr.map((m) => (m.id === aiTurnId ? { ...m, content: m.content + chunk } : m)),
          );
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI streaming failed.';
      setTestErr(msg);
      setLastFailedPrompt(promptText.trim());
      setTestMessages((curr) => curr.filter((m) => m.id !== aiTurnId));
    } finally {
      setStreaming(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">AI Assistant Configuration</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Customize your workspace&apos;s grounded Gemini assistant and test live streaming replies before publishing.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Settings Form */}
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Assistant Behavior & Rules</h2>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
              />
              Published
            </label>
          </div>

          {saveMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
              {saveMsg}
            </div>
          )}
          {saveErr && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {saveErr}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium">Assistant Name</span>
              <input disabled={!canEdit} value={assistantName} onChange={(e) => setAssistantName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium">Response Tone</span>
              <select disabled={!canEdit} value={tone} onChange={(e) => setTone(e.target.value as AssistantTone)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="concise">Concise</option>
                <option value="empathetic">Empathetic</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium">Default Language</span>
              <select disabled={!canEdit} value={defaultLanguage} onChange={(e) => setDefaultLanguage(e.target.value as SupportedLanguage)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium">Response Length</span>
              <select disabled={!canEdit} value={responseLength} onChange={(e) => setResponseLength(e.target.value as ResponseLength)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                <option value="short">Short (2-3 sentences)</option>
                <option value="balanced">Balanced</option>
                <option value="detailed">Detailed</option>
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium block">Supported Languages</span>
            <div className="flex flex-wrap gap-3">
              {SUPPORTED_LANGUAGES.map((lang) => (
                <label key={lang} className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={supportedLanguages.includes(lang)}
                    onChange={() => toggleLanguage(lang)}
                  />
                  {lang}
                </label>
              ))}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium">Personality</span>
            <input disabled={!canEdit} value={personality} onChange={(e) => setPersonality(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium">Welcome Message</span>
            <input disabled={!canEdit} value={welcomeMessage} onChange={(e) => setWelcomeMessage(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium">Business Instructions</span>
            <textarea disabled={!canEdit} rows={4} value={businessInstructions} onChange={(e) => setBusinessInstructions(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium">Human Escalation Rules</span>
            <textarea disabled={!canEdit} rows={3} value={escalationRules} onChange={(e) => setEscalationRules(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          </label>

          <div className="text-xs text-slate-500 dark:text-slate-400">
            Active knowledge sources: <span className="font-mono font-semibold">{bundle.knowledgeEntries.filter((k) => k.status === 'published').length}</span> published entries · <span className="font-mono font-semibold">{bundle.documents.filter((d) => d.status === 'processed').length}</span> processed documents.
          </div>

          {canEdit && (
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Assistant Configuration'}
            </button>
          )}
        </form>

        {/* Isolated Test Chat Panel */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col h-[640px] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/60">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-blue-600" />
              <div>
                <div className="text-sm font-semibold">Live Test Chat</div>
                <div className="text-[11px] text-slate-500">Isolated from real customer conversations</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={testLang}
                onChange={(e) => setTestLang(e.target.value as SupportedLanguage)}
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setTestMessages([]);
                  setTestErr('');
                }}
                className="p-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="Clear test chat"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {testMessages.length === 0 && (
              <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800 text-sm text-slate-700 dark:text-slate-200 max-w-[85%]">
                {welcomeMessage || bundle.ai.welcomeMessage || 'Hello! Ask me a question to test your knowledge base.'}
              </div>
            )}
            {testMessages.map((m) => (
              <div
                key={m.id}
                className={`p-3 rounded-lg text-sm whitespace-pre-wrap max-w-[88%] ${
                  m.senderType === 'customer'
                    ? 'ml-auto bg-slate-900 dark:bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                }`}
              >
                {m.content || (streaming ? 'Thinking...' : '')}
              </div>
            ))}
          </div>

          {testErr && (
            <div className="mx-4 mb-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
              <span>{testErr}</span>
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => runTestTurn(lastFailedPrompt)}
                  className="font-semibold underline shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runTestTurn(testInput);
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2"
          >
            <input
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              placeholder="Ask a customer question to test..."
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <button
              type="submit"
              disabled={streaming || !testInput.trim()}
              className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
