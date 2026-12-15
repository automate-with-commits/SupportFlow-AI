import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileUp, Plus, ArrowLeft, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import {
  saveFirestoreDocument,
  saveFirestoreKnowledgeEntry,
  saveFirestoreWorkspaceSettings,
} from '../lib/firestoreWorkspace';
import {
  KNOWLEDGE_CATEGORIES,
  SUPPORTED_LANGUAGES,
  type AssistantTone,
  type KnowledgeCategory,
  type KnowledgeDocument,
  type KnowledgeEntry,
  type SupportedLanguage,
} from '../types/domain';

interface OnboardingProps {
  onComplete: () => void;
}

export function OnboardingWizard({ onComplete }: OnboardingProps) {
  const { user, bundle, refreshActiveWorkspace } = useAuth();
  const [step, setStep] = useState<number>(bundle?.workspace.onboardingStep || 1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Step 1: Business Info
  const [businessName, setBusinessName] = useState(bundle?.business.businessName || bundle?.workspace.name || '');
  const [businessType, setBusinessType] = useState(bundle?.business.businessType || '');
  const [websiteUrl, setWebsiteUrl] = useState(bundle?.business.websiteUrl || '');
  const [description, setDescription] = useState(bundle?.business.description || '');
  const [industry, setIndustry] = useState(bundle?.business.industry || '');
  const [businessEmail, setBusinessEmail] = useState(bundle?.business.businessEmail || user?.email || '');
  const [country, setCountry] = useState(bundle?.business.country || 'United States');

  // Step 2: Support Info
  const [supportTopics, setSupportTopics] = useState(bundle?.business.supportTopics || '');
  const [productsServices, setProductsServices] = useState(bundle?.business.productsServices || '');
  const [policies, setPolicies] = useState(bundle?.business.policies || '');
  const [workingHours, setWorkingHours] = useState(bundle?.business.workingHours || 'Mon-Fri 9:00 AM - 6:00 PM');
  const [contactInfo, setContactInfo] = useState(bundle?.business.contactInfo || user?.email || '');

  // Step 3: AI Assistant
  const [assistantName, setAssistantName] = useState(bundle?.ai.assistantName || 'Support Assistant');
  const [personality, setPersonality] = useState(bundle?.ai.personality || 'Helpful, accurate, and clear specialist.');
  const [defaultLanguage, setDefaultLanguage] = useState<SupportedLanguage>(bundle?.ai.defaultLanguage || 'English');
  const [tone, setTone] = useState<AssistantTone>(bundle?.ai.tone || 'professional');
  const [welcomeMessage, setWelcomeMessage] = useState(
    bundle?.ai.welcomeMessage || `Hello! Welcome to ${businessName || 'our store'}. How can I help you today?`,
  );
  const [escalationRules, setEscalationRules] = useState(
    bundle?.ai.escalationRules || 'Escalate to a human agent when requested or when policy details are missing.',
  );

  // Step 4: Knowledge Base quick add
  const [kbTitle, setKbTitle] = useState('');
  const [kbCategory, setKbCategory] = useState<KnowledgeCategory>('FAQs');
  const [kbContent, setKbContent] = useState('');
  const [uploadStatus, setUploadStatus] = useState('');

  // Step 5: Widget
  const [primaryColor, setPrimaryColor] = useState(bundle?.widget.primaryColor || '#0F172A');
  const [widgetWelcome, setWidgetWelcome] = useState(bundle?.widget.welcomeMessage || welcomeMessage);
  const [widgetAssistantName, setWidgetAssistantName] = useState(bundle?.widget.assistantName || assistantName);
  const [position, setPosition] = useState<'bottom-right' | 'bottom-left'>(bundle?.widget.position || 'bottom-right');
  const [showBranding, setShowBranding] = useState(bundle?.widget.showBranding !== false);

  useEffect(() => {
    if (!bundle) return;
    setStep(bundle.workspace.onboardingStep || 1);
    setBusinessName(bundle.business.businessName || bundle.workspace.name || '');
    setBusinessType(bundle.business.businessType || '');
    setWebsiteUrl(bundle.business.websiteUrl || '');
    setDescription(bundle.business.description || '');
    setIndustry(bundle.business.industry || '');
    setBusinessEmail(bundle.business.businessEmail || user?.email || '');
    setCountry(bundle.business.country || 'United States');
    setSupportTopics(bundle.business.supportTopics || '');
    setProductsServices(bundle.business.productsServices || '');
    setPolicies(bundle.business.policies || '');
    setWorkingHours(bundle.business.workingHours || 'Mon-Fri 9:00 AM - 6:00 PM');
    setContactInfo(bundle.business.contactInfo || user?.email || '');
    setAssistantName(bundle.ai.assistantName || 'Support Assistant');
    setPersonality(bundle.ai.personality || 'Helpful, accurate, and clear specialist.');
    setDefaultLanguage(bundle.ai.defaultLanguage || 'English');
    setTone(bundle.ai.tone || 'professional');
    setWelcomeMessage(bundle.ai.welcomeMessage || `Hello! Welcome to ${bundle.workspace.name}. How can I help you today?`);
    setEscalationRules(bundle.ai.escalationRules || '');
    setPrimaryColor(bundle.widget.primaryColor || '#0F172A');
    setWidgetWelcome(bundle.widget.welcomeMessage || bundle.ai.welcomeMessage || '');
    setWidgetAssistantName(bundle.widget.assistantName || bundle.ai.assistantName || '');
    setPosition(bundle.widget.position || 'bottom-right');
    setShowBranding(bundle.widget.showBranding !== false);
    setError('');
  }, [bundle?.workspace.id]);

  if (!bundle || !user) return null;

  const persistProgress = async (nextStep: number, completed: boolean) => {
    const trimmedUrl = websiteUrl.trim();
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setError('Website URL must start with http:// or https://');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const nextBusiness = {
        ...bundle.business,
        workspaceId: bundle.workspace.id,
        businessName: businessName.trim() || bundle.workspace.name,
        businessType,
        websiteUrl,
        description,
        industry,
        businessEmail,
        country,
        supportTopics,
        productsServices,
        policies,
        workingHours,
        contactInfo,
        updatedAt: new Date().toISOString(),
      };
      const nextAi = {
        ...bundle.ai,
        workspaceId: bundle.workspace.id,
        assistantName: assistantName.trim() || 'Assistant',
        personality,
        defaultLanguage,
        tone,
        welcomeMessage,
        escalationRules,
        updatedAt: new Date().toISOString(),
      };
      const nextWidget = {
        ...bundle.widget,
        workspaceId: bundle.workspace.id,
        widgetId: bundle.workspace.widgetId,
        primaryColor,
        welcomeMessage: widgetWelcome || welcomeMessage,
        assistantName: widgetAssistantName || assistantName,
        position,
        showBranding,
        updatedAt: new Date().toISOString(),
      };

      await apiFetch(`/api/workspaces/${bundle.workspace.id}/settings`, {
        method: 'PUT',
        body: JSON.stringify({
          workspacePatch: {
            name: nextBusiness.businessName,
            onboardingStep: nextStep,
            onboardingCompleted: completed,
          },
          business: nextBusiness,
          ai: nextAi,
          widget: nextWidget,
        }),
      });

      if (user.authProvider === 'google') {
        await saveFirestoreWorkspaceSettings({
          workspaceId: bundle.workspace.id,
          workspacePatch: {
            name: nextBusiness.businessName,
            onboardingStep: nextStep,
            onboardingCompleted: completed,
          },
          business: nextBusiness,
          ai: nextAi,
          widget: nextWidget,
        });
      }

      await refreshActiveWorkspace();
      if (completed) {
        setStep(6);
      } else {
        setStep(nextStep);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save onboarding progress.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddKbEntry = async () => {
    if (!kbTitle.trim() || !kbContent.trim()) return;
    setSaving(true);
    setError('');
    try {
      const created = await apiFetch<KnowledgeEntry>(`/api/workspaces/${bundle.workspace.id}/kb`, {
        method: 'POST',
        body: JSON.stringify({
          title: kbTitle.trim(),
          category: kbCategory,
          content: kbContent.trim(),
          status: 'published',
        }),
      });
      if (user.authProvider === 'google') {
        await saveFirestoreKnowledgeEntry(created, true);
      }
      setKbTitle('');
      setKbContent('');
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add knowledge entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadStatus('');
    setError('');
    try {
      const textContent = await file.text();
      const res = await apiFetch<{ document: KnowledgeDocument }>(
        `/api/workspaces/${bundle.workspace.id}/kb/upload`,
        {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'text/plain',
            sizeBytes: file.size,
            textContent,
          }),
        },
      );
      if (user.authProvider === 'google') {
        await saveFirestoreDocument(res.document);
      }
      setUploadStatus(`Processed "${file.name}" (${Math.round(file.size / 1024)} KB).`);
      await refreshActiveWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process document.');
    }
  };

  const stepsMeta = [
    'Business Info',
    'Support Details',
    'AI Assistant',
    'Knowledge Base',
    'Widget Setup',
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-10 px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">
              SupportFlow AI Onboarding
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Set up {bundle.workspace.name}
            </h1>
          </div>
          {step <= 5 && (
            <button
              type="button"
              onClick={async () => {
                await persistProgress(step, false);
                onComplete();
              }}
              className="text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Save & Resume Later →
            </button>
          )}
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-5 gap-2">
          {stepsMeta.map((label, idx) => {
            const num = idx + 1;
            const active = step === num;
            const done = step > num;
            return (
              <button
                key={label}
                type="button"
                onClick={() => step <= 5 && setStep(num)}
                className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                    : done
                      ? 'border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500'
                }`}
              >
                <div className="text-xs font-mono">0{num}</div>
                <div className="text-xs font-semibold truncate">{label}</div>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Step 1: Business Information</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Business Name *</span>
                  <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Business Type</span>
                  <input value={businessType} onChange={(e) => setBusinessType(e.target.value)} placeholder="E-commerce, SaaS, Agency, Service" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Website URL</span>
                  <input value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://example.com" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Industry</span>
                  <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="Software, Retail, Consulting" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Business Email</span>
                  <input type="email" value={businessEmail} onChange={(e) => setBusinessEmail(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Country</span>
                  <select value={country} onChange={(e) => setCountry(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                    <option>United States</option>
                    <option>United Kingdom</option>
                    <option>Canada</option>
                    <option>Australia</option>
                    <option>International</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Business Description</span>
                <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Briefly describe what your company sells or provides." className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </label>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Step 2: Customer Support Information</h2>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Main Customer Support Topics</span>
                <input value={supportTopics} onChange={(e) => setSupportTopics(e.target.value)} placeholder="Order status, shipping, returns, product setup" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Products or Services</span>
                <textarea rows={3} value={productsServices} onChange={(e) => setProductsServices(e.target.value)} placeholder="List core products, service offerings, or catalog specifications." className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Business Policies (Refunds, Shipping, SLAs)</span>
                <textarea rows={3} value={policies} onChange={(e) => setPolicies(e.target.value)} placeholder="e.g. 30-day money-back guarantee, standard shipping 3-5 business days." className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Working Hours</span>
                  <input value={workingHours} onChange={(e) => setWorkingHours(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Contact Information</span>
                  <input value={contactInfo} onChange={(e) => setContactInfo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Step 3: AI Assistant Configuration</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Assistant Name</span>
                  <input value={assistantName} onChange={(e) => setAssistantName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Default Language</span>
                  <select value={defaultLanguage} onChange={(e) => setDefaultLanguage(e.target.value as SupportedLanguage)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Response Tone</span>
                  <select value={tone} onChange={(e) => setTone(e.target.value as AssistantTone)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                    <option value="professional">Professional</option>
                    <option value="friendly">Friendly</option>
                    <option value="concise">Concise</option>
                    <option value="empathetic">Empathetic</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Assistant Personality</span>
                  <input value={personality} onChange={(e) => setPersonality(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Welcome Message</span>
                <input value={welcomeMessage} onChange={(e) => setWelcomeMessage(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </label>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Human Escalation Instructions</span>
                <textarea rows={3} value={escalationRules} onChange={(e) => setEscalationRules(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </label>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Step 4: Knowledge Base Setup</h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Add FAQs, product info, or policies, or upload `.txt`, `.md`, `.csv`, `.json` documents.
                </p>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input value={kbTitle} onChange={(e) => setKbTitle(e.target.value)} placeholder="Entry title (e.g., Refund Policy)" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                  <select value={kbCategory} onChange={(e) => setKbCategory(e.target.value as KnowledgeCategory)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                    {KNOWLEDGE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <textarea rows={3} value={kbContent} onChange={(e) => setKbContent(e.target.value)} placeholder="Write the verified answer or policy content..." className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <FileUp className="w-4 h-4" />
                    Upload Document (.txt, .md, .csv, .json)
                    <input type="file" accept=".txt,.md,.csv,.json" onChange={handleFileUpload} className="hidden" />
                  </label>
                  <button
                    type="button"
                    onClick={handleAddKbEntry}
                    disabled={saving || !kbTitle.trim() || !kbContent.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Entry
                  </button>
                </div>
                {uploadStatus && <p className="text-xs text-emerald-600 dark:text-emerald-400">{uploadStatus}</p>}
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400">
                Added entries: <span className="font-mono font-semibold">{bundle.knowledgeEntries.length}</span> · Uploaded documents: <span className="font-mono font-semibold">{bundle.documents.length}</span>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Step 5: Website Widget Configuration</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Primary Color</span>
                  <div className="flex items-center gap-2">
                    <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="h-9 w-12 rounded border border-slate-300 dark:border-slate-700" />
                    <input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono" />
                  </div>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Screen Position</span>
                  <select value={position} onChange={(e) => setPosition(e.target.value as 'bottom-right' | 'bottom-left')} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                    <option value="bottom-right">Bottom Right</option>
                    <option value="bottom-left">Bottom Left</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium">Widget Assistant Name</span>
                  <input value={widgetAssistantName} onChange={(e) => setWidgetAssistantName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </label>
                <label className="flex items-center gap-2 pt-6 cursor-pointer">
                  <input type="checkbox" checked={showBranding} onChange={(e) => setShowBranding(e.target.checked)} className="rounded" />
                  <span className="text-sm font-medium">Show &ldquo;Powered by SupportFlow AI&rdquo; footer</span>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-sm font-medium">Widget Welcome Message</span>
                <input value={widgetWelcome} onChange={(e) => setWidgetWelcome(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </label>
            </div>
          )}

          {step === 6 && (
            <div className="py-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Workspace Ready</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                Your business profile, AI assistant configuration, knowledge base, and embeddable chat widget are saved for <span className="font-semibold text-slate-900 dark:text-white">{businessName}</span>.
              </p>
              <button
                type="button"
                onClick={onComplete}
                className="px-6 py-2.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold cursor-pointer"
              >
                Open Workspace Dashboard
              </button>
            </div>
          )}

          {step <= 5 && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <button
                type="button"
                disabled={step === 1 || saving}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>

              {step < 5 ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistProgress(step + 1, false)}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save & Continue'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistProgress(6, true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Finalizing...' : 'Complete Setup'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
