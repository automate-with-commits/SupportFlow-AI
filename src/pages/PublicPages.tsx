import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Globe,
  Inbox,
  LifeBuoy,
  MessageSquare,
  ShieldCheck,
  UserCheck,
  Users,
  Workflow,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface PublicPageProps {
  onNavigate: (path: string) => void;
}

const FEATURES_LIST = [
  {
    icon: Bot,
    title: 'AI Customer Support',
    desc: 'Answers customer questions with streaming Gemini responses grounded strictly in your approved business knowledge base.',
  },
  {
    icon: BookOpen,
    title: 'Knowledge Base',
    desc: 'Organize FAQs, products, services, catalog details, and policies, plus upload text documents for instant grounding.',
  },
  {
    icon: Inbox,
    title: 'Customer Inbox',
    desc: 'Unified three-panel workspace with AI Mode, instant Human Takeover, agent assignment, and private internal notes.',
  },
  {
    icon: Users,
    title: 'Lead Management & CRM',
    desc: 'Automatically capture verified buyer details and inquiries from chats and track qualification stages to conversion.',
  },
  {
    icon: LifeBuoy,
    title: 'Support Tickets',
    desc: 'Detect unresolved issues and convert conversations into prioritized tickets with full audit history and SLAs.',
  },
  {
    icon: Workflow,
    title: 'Workflow Automation',
    desc: 'Rule-based trigger, condition, and action workflows that route tickets, create CRM records, and notify your team.',
  },
  {
    icon: BarChart3,
    title: 'Real-Time Analytics',
    desc: 'Measure AI vs. human handling, resolution rates, response latency, lead capture, and ticket volume from live data.',
  },
  {
    icon: MessageSquare,
    title: 'Website Chat Widget',
    desc: 'Embed a customizable chat widget on any website with a single script tag, complete with language selector and human handoff.',
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: '01. Create your workspace',
    detail: 'Register your business account and launch an isolated workspace with role-based access for owners, admins, and support agents.',
  },
  {
    step: '02. Add business knowledge',
    detail: 'Enter your FAQs, product catalog, refund policies, shipping timelines, or upload reference documents directly into your knowledge base.',
  },
  {
    step: '03. Configure your AI assistant',
    detail: 'Set your assistant persona, tone, supported languages (English, Spanish, French, German), and clear human escalation rules.',
  },
  {
    step: '04. Install your website widget',
    detail: 'Customize your chat launcher colors and welcome greeting, copy your unique script snippet, and embed it on your website.',
  },
  {
    step: '05. Manage conversations and leads',
    detail: 'Monitor live conversations in your inbox, step in seamlessly in Human Mode, resolve support tickets, and export captured leads.',
  },
];

const USE_CASES = [
  {
    sector: 'E-Commerce Businesses',
    headline: 'Resolve shipping, sizing, and return inquiries before checkout drop-off',
    bullets: [
      'Answer delivery window and 30-day return policy questions using verified catalog entries.',
      'Convert bulk order inquiries into qualified CRM leads with verified email capture.',
      'Escalate damaged shipment reports into high-priority support tickets.',
    ],
  },
  {
    sector: 'SaaS Companies',
    headline: 'Deflect repetitive onboarding questions and route technical bugs cleanly',
    bullets: [
      'Guide users through onboarding steps, account permissions, and feature setup 24/7.',
      'Auto-create engineering support tickets when users describe reproducible bugs.',
      'Transfer complex account inquiries directly to human support specialists.',
    ],
  },
  {
    sector: 'Digital Agencies',
    headline: 'Qualify inbound project inquiries and maintain isolated client workspaces',
    bullets: [
      'Keep every client workspace, knowledge base, and CRM strictly isolated.',
      'Capture scope requirements, company name, and contact details from prospective retainers.',
      'Assign qualified leads automatically via rule-based workflows.',
    ],
  },
  {
    sector: 'Service Businesses',
    headline: 'Provide accurate service hours, catalog guidelines, and intake triage',
    bullets: [
      'Share verified working hours, service coverage areas, and consultation terms.',
      'Collect customer contact details without fabricating availability or custom quotes.',
      'Maintain a single CRM history across repeat customer conversations.',
    ],
  },
];

const FAQS = [
  {
    q: 'How does SupportFlow AI prevent the assistant from inventing policies or details?',
    a: 'Every workspace AI assistant runs with strict workspace-isolated system instructions that require grounding in your published knowledge base and uploaded documents. When information is missing, the assistant informs the customer and offers human support.',
  },
  {
    q: 'What happens when a human agent takes over a conversation?',
    a: 'Switching a conversation to Human Mode immediately pauses automatic AI replies on both the dashboard and the embedded website widget until a team member explicitly restores AI Mode.',
  },
  {
    q: 'Can we test the assistant and widget before putting it on our live site?',
    a: 'Yes. The AI Assistant page includes an isolated Test Chat panel separated from real customer metrics, and the Website Widget module provides both a live preview and an external HTML test harness.',
  },
  {
    q: 'Which languages are supported?',
    a: 'SupportFlow AI supports English (default), Spanish, French, and German across both the workspace AI assistant and the embeddable website widget.',
  },
];

function InteractiveProductPreview({ onExploreDemo }: { onExploreDemo: () => void }) {
  const [previewTab, setPreviewTab] = useState<'inbox' | 'crm' | 'automation'>('inbox');
  const [mode, setMode] = useState<'AI' | 'HUMAN'>('AI');

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900/60">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>Workspace Preview</span>
          <span aria-hidden="true">·</span>
          <span>Live Interface Mechanics</span>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
          {(['inbox', 'crm', 'automation'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setPreviewTab(t)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer capitalize whitespace-nowrap shrink-0 ${
                previewTab === t
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t === 'crm' ? 'Leads & CRM' : t}
            </button>
          ))}
        </div>
      </div>

      {previewTab === 'inbox' && (
        <div className="grid grid-cols-1 md:grid-cols-12 min-h-[340px]">
          <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Active Conversations</div>
            <div className="p-3 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1">
              <div className="flex items-center justify-between text-sm font-semibold text-slate-900 dark:text-white">
                <span>Hannah Brooks</span>
                <span className="text-xs font-mono text-blue-600 dark:text-blue-400">{mode}</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                Can we get a quote for 15 Aero Road Helmets?
              </p>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-sm font-medium text-slate-800 dark:text-slate-200">
                <span>Liam OConnor</span>
                <span className="text-xs font-mono text-amber-600 dark:text-amber-400">HUMAN</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Need replacement for cracked strap buckle
              </p>
            </div>
          </div>

          <div className="md:col-span-8 p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">Hannah Brooks</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Website Widget · English · Pacific Cycling Club
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMode((m) => (m === 'AI' ? 'HUMAN' : 'AI'))}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                {mode === 'AI' ? 'Switch to Human Mode' : 'Restore AI Mode'}
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="max-w-md bg-slate-100 dark:bg-slate-800 rounded-lg p-3 text-slate-800 dark:text-slate-200">
                Do you offer fleet discounts if our club orders 15 Aero Road Helmets?
              </div>
              <div className="max-w-md ml-auto bg-slate-900 dark:bg-blue-600 text-white rounded-lg p-3">
                Yes — orders of 10+ Aero Road Helmets qualify for our dedicated fleet fulfillment program. I have logged your inquiry for a custom quote.
              </div>
              {mode === 'HUMAN' && (
                <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                  Human Mode active: automatic AI replies are paused until restored.
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Lead captured automatically from verified customer input
              </span>
              <button
                type="button"
                onClick={onExploreDemo}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Try interactive demo workspace →
              </button>
            </div>
          </div>
        </div>
      )}

      {previewTab === 'crm' && (
        <div className="p-5 overflow-x-auto min-h-[340px]">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
            Sample Lead & CRM Capture Schema (Demo Preview)
          </div>
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-4 font-medium">Lead Name</th>
                <th className="py-2 pr-4 font-medium">Company</th>
                <th className="py-2 pr-4 font-medium">Product Interest</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 font-medium text-right">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">Hannah Brooks</td>
                <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">Pacific Cycling Club</td>
                <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">Aero Road Helmet (15 units)</td>
                <td className="py-3 pr-4 text-blue-600 dark:text-blue-400 font-medium">Qualified</td>
                <td className="py-3 text-right text-slate-500 dark:text-slate-400">AI Chat Capture</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">Martin Weber (Demo)</td>
                <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">Northstar Logistics</td>
                <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">Team Fleet Package (25 units)</td>
                <td className="py-3 pr-4 text-emerald-600 dark:text-emerald-400 font-medium">Contacted</td>
                <td className="py-3 text-right text-slate-500 dark:text-slate-400">Website Widget</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {previewTab === 'automation' && (
        <div className="p-5 space-y-4 min-h-[340px]">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Rule-Based Execution Flow (Trigger → Condition → Action)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">01. Trigger</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Human Support Requested</div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Fires when a customer requests human help or AI detects an escalation rule.
              </p>
            </div>
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">02. Condition</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Workspace Policy Match</div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Evaluates field rules with event-key deduplication to prevent duplicate runs.
              </p>
            </div>
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">03. Action</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">Pause AI & Assign Agent</div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Switches conversation to Human Mode, notifies the owner, and logs execution status.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function HomePage({ onNavigate }: PublicPageProps) {
  const { user, launchDemoWorkspace, startPublicDemoSession } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState('');

  const handleExploreDemo = async () => {
    setDemoError('');
    setDemoLoading(true);
    try {
      if (user) {
        await launchDemoWorkspace();
      } else {
        await startPublicDemoSession();
      }
      onNavigate('/dashboard');
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Unable to launch demo workspace.');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-6 pt-16 pb-20 space-y-12">
        <div className="max-w-3xl space-y-6">
          <div className="text-sm font-medium text-blue-700 dark:text-blue-400">
            Portfolio Demo · AI Customer Support · Lead Capture · Support Tickets · Workflow Automation
          </div>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-slate-900 dark:text-white text-balance leading-[1.1]">
            Customer Support That Works Smarter.
          </h1>
          <p className="text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
            Interactive portfolio demonstration of an AI customer operations platform unifying grounded Gemini responses, human inbox takeover, CRM, ticketing, and embeddable web chat.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <button
              type="button"
              onClick={handleExploreDemo}
              disabled={demoLoading}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {demoLoading ? 'Launching Demo Workspace...' : 'Explore Demo'}
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/features')}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              View Features
            </button>
          </div>
          {demoError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {demoError}
            </div>
          )}
        </div>

        {/* Genuine Interactive Product Preview */}
        <InteractiveProductPreview onExploreDemo={handleExploreDemo} />
      </section>

      {/* Problem & Solution */}
      <section className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 py-20">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-2 gap-12">
          <div className="space-y-4">
            <div className="text-sm font-semibold text-slate-500 dark:text-slate-400">The Problem</div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white text-balance">
              Fragmented inboxes lose sales leads and overwhelm support teams
            </h2>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Growing businesses answer the same policy, product, and shipping questions repeatedly across disconnected forms while high-intent buyer inquiries wait hours for a response. Generic bots frustrate customers when they guess answers or refuse to hand off complex cases.
            </p>
          </div>
          <div className="space-y-4">
            <div className="text-sm font-semibold text-blue-700 dark:text-blue-400">The Solution</div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white text-balance">
              One workspace uniting grounded AI, human handoff, CRM, and tickets
            </h2>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              SupportFlow AI trains an isolated assistant strictly on your verified knowledge base and policies. It resolves routine questions in real time, captures qualified buyer leads directly into your CRM, opens prioritized tickets for issues, and pauses instantly whenever a human agent steps in.
            </p>
          </div>
        </div>
      </section>

      {/* Main Features Bento */}
      <section className="max-w-7xl mx-auto px-6 py-20 space-y-10">
        <div className="max-w-2xl space-y-3">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white text-balance">
            Every operational tool required to run text-based customer support
          </h2>
          <p className="text-slate-600 dark:text-slate-300">
            Built for e-commerce brands, SaaS teams, digital agencies, and service businesses across North America, the UK, Australia, and international markets.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {FEATURES_LIST.map((f, idx) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className={`p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3 ${
                  idx === 0 || idx === 3 ? 'lg:col-span-2' : ''
                }`}
              >
                <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-900 dark:text-blue-400">
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">{f.title}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 py-20">
        <div className="max-w-7xl mx-auto px-6 space-y-10">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">How It Works</h2>
            <p className="text-slate-600 dark:text-slate-300">
              Deploy a workspace-isolated AI customer support operation in five structured steps.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
            {HOW_IT_WORKS_STEPS.map((item) => (
              <div key={item.step} className="space-y-2 pt-4 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{item.step}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Use Cases */}
      <section className="max-w-7xl mx-auto px-6 py-20 space-y-10">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Designed for high-trust customer operations
          </h2>
          <p className="text-slate-600 dark:text-slate-300">
            Tailor your assistant instructions, policies, and automations to your industry.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {USE_CASES.map((uc) => (
            <div
              key={uc.sector}
              className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
            >
              <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">{uc.sector}</div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{uc.headline}</h3>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                {uc.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Portfolio Demo Callout */}
      <section className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 py-20">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-3">
            <div className="text-sm font-semibold text-blue-700 dark:text-blue-400">
              Interactive Portfolio Showcase
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white text-balance">
              Explore the complete Veloce Commerce [DEMO DATA] workspace
            </h2>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Inspect realistic sample customers, AI/Human conversation threads, knowledge base entries, support tickets, rule-based automations, analytics, and the embeddable website widget with zero signup wall.
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-wrap lg:justify-end gap-3">
            <button
              type="button"
              onClick={handleExploreDemo}
              disabled={demoLoading}
              className="px-6 py-3 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
            >
              {demoLoading ? 'Loading Demo...' : 'Explore Demo'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/demo')}
              className="px-6 py-3 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              Demo Overview
            </button>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-4xl mx-auto px-6 py-20 space-y-8">
        <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white text-center">
          Frequently Asked Questions
        </h2>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
          {FAQS.map((item, i) => (
            <div key={item.q} className="p-5">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
                className="w-full flex items-center justify-between gap-4 text-left font-semibold text-slate-900 dark:text-white cursor-pointer"
              >
                <span>{item.q}</span>
                <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${openFaq === i ? 'rotate-180' : ''}`} />
              </button>
              {openFaq === i && (
                <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.a}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Final CTA */}
      <section className="max-w-7xl mx-auto px-6 pb-20">
        <div className="rounded-xl bg-slate-900 dark:bg-slate-900 border border-slate-800 p-10 sm:p-14 flex flex-col md:flex-row items-start md:items-center justify-between gap-8 text-white">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-balance">
              Test SupportFlow AI in action
            </h2>
            <p className="text-slate-300 text-sm sm:text-base">
              Launch the pre-populated demo workspace or reach out to discuss a custom AI customer operations build.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleExploreDemo}
              disabled={demoLoading}
              className="px-6 py-3 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {demoLoading ? 'Launching Demo...' : 'Explore Demo'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="px-6 py-3 rounded-lg border border-slate-700 text-white text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Request a Custom Solution
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export function FeaturesPage({ onNavigate }: PublicPageProps) {
  return (
    <div className="max-w-7xl mx-auto px-6 py-16 space-y-12">
      <div className="max-w-3xl space-y-3">
        <div className="text-sm font-semibold text-blue-700 dark:text-blue-400">Platform Capabilities</div>
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white text-balance">
          Built for end-to-end customer support automation
        </h1>
        <p className="text-slate-600 dark:text-slate-300">
          Every module shares a single workspace-isolated data model so conversations, leads, tickets, and analytics stay synchronized.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {FEATURES_LIST.map((f) => {
          const Icon = f.icon;
          return (
            <div key={f.title} className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-900 dark:text-blue-400">
                <Icon className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{f.title}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{f.desc}</p>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 pt-4">
        <button
          type="button"
          onClick={() => onNavigate('/demo')}
          className="px-6 py-3 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold hover:opacity-90 cursor-pointer"
        >
          Explore Demo
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/contact')}
          className="px-6 py-3 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Request a Custom Solution
        </button>
      </div>
    </div>
  );
}

export function SolutionsPage({ onNavigate }: PublicPageProps) {
  return (
    <div className="max-w-7xl mx-auto px-6 py-16 space-y-12">
      <div className="max-w-3xl space-y-3">
        <div className="text-sm font-semibold text-blue-700 dark:text-blue-400">Industry Solutions</div>
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white text-balance">
          Configured for businesses across international markets
        </h1>
        <p className="text-slate-600 dark:text-slate-300">
          Supporting teams in the United States, United Kingdom, Canada, Australia, and Europe with native English, Spanish, French, and German response capabilities.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {USE_CASES.map((uc) => (
          <div key={uc.sector} className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">{uc.sector}</div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white">{uc.headline}</h2>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
              {uc.bullets.map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Globe className="w-5 h-5 text-blue-600 shrink-0" />
          <div className="text-sm text-slate-700 dark:text-slate-300">
            Need a tailored onboarding review for your team? Speak with our solutions engineering team.
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/contact')}
          className="px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          Contact Us
        </button>
      </div>
    </div>
  );
}

export function HowItWorksPage({ onNavigate }: PublicPageProps) {
  return (
    <div className="max-w-5xl mx-auto px-6 py-16 space-y-12">
      <div className="space-y-3">
        <div className="text-sm font-semibold text-blue-700 dark:text-blue-400">Implementation Workflow</div>
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
          From workspace setup to live website widget
        </h1>
        <p className="text-slate-600 dark:text-slate-300">
          Follow our guided five-step onboarding process to launch verified AI support without writing backend code.
        </p>
      </div>
      <div className="space-y-4">
        {HOW_IT_WORKS_STEPS.map((item) => (
          <div
            key={item.step}
            className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
          >
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{item.step}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.detail}</p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => onNavigate('/demo')}
          className="px-6 py-3 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold cursor-pointer"
        >
          Explore Demo
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/features')}
          className="px-6 py-3 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold cursor-pointer"
        >
          View Features
        </button>
      </div>
    </div>
  );
}

export function LiveDemoPage({ onNavigate }: PublicPageProps) {
  const { user, launchDemoWorkspace, startPublicDemoSession } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLaunchDemo = async () => {
    setError('');
    setLoading(true);
    try {
      if (user) {
        await launchDemoWorkspace();
      } else {
        await startPublicDemoSession();
      }
      onNavigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch demo workspace.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-16 space-y-12">
      <div className="max-w-3xl space-y-4">
        <div className="text-sm font-semibold text-blue-700 dark:text-blue-400">
          Portfolio Demonstration Environment
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white text-balance">
          Explore the interactive SupportFlow AI Demo Workspace
        </h1>
        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
          Experience a complete text-based AI customer support workspace preloaded with clearly labeled demonstration data for Veloce Commerce. No signup or payment is required to explore the dashboard, inbox, CRM, tickets, automations, or website widget.
        </p>
        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleLaunchDemo}
            disabled={loading}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold hover:opacity-90 cursor-pointer"
          >
            {loading ? 'Launching Demo Workspace...' : 'Launch Interactive Demo Dashboard'}
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/contact')}
            className="px-6 py-3 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Request a Custom Solution
          </button>
        </div>
      </div>

      <div className="p-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-sm text-amber-900 dark:text-amber-200">
        <strong>Sample Data Notice:</strong> All preloaded contacts, conversations, leads, and support tickets in the demo workspace belong to <em>Veloce Commerce [DEMO DATA]</em> for demonstration purposes only and do not represent real customers.
      </div>

      <InteractiveProductPreview onExploreDemo={handleLaunchDemo} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          {
            title: 'AI Chat & Human Handoff',
            detail: 'Switch any conversation between AI Mode and Human Mode, send agent replies, add private internal notes, or test live Gemini streaming.',
          },
          {
            title: 'Knowledge Base & Automations',
            detail: 'Inspect structured product/policy entries, upload documents, and trigger deterministic workflow rules with real execution logs.',
          },
          {
            title: 'Embeddable Website Widget',
            detail: 'Customize launcher colors and messages inside the dashboard and test the standalone external HTML widget harness.',
          },
        ].map((card) => (
          <div
            key={card.title}
            className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">{card.title}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{card.detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ContactPage() {
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedId, setSubmittedId] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; id: string }>('/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          name,
          businessName,
          businessEmail,
          website,
          message,
          honeypot,
        }),
      });
      setSubmittedId(res.id);
      setName('');
      setBusinessName('');
      setBusinessEmail('');
      setWebsite('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
      <div className="lg:col-span-5 space-y-6">
        <div className="space-y-3">
          <div className="text-sm font-semibold text-blue-700 dark:text-blue-400">Contact & Demo Request</div>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white text-balance">
            Talk with our team about your support workflow
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Submit your business details to request a guided walkthrough or ask about multi-agent deployment. Submissions are routed directly to our platform operations console.
          </p>
        </div>

        <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
          <img
            src="/src/assets/images/hero_support_workspace_1797265906134.jpg"
            alt="SupportFlow AI operations team workspace"
            referrerPolicy="no-referrer"
            className="w-full h-56 object-cover"
          />
        </div>

        <div className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <span>Strict workspace-level tenant isolation</span>
          </div>
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-blue-600" />
            <span>Built for US, UK, Canada, Australia & EU teams</span>
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8">
        {submittedId ? (
          <div className="space-y-4 py-8 text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 mx-auto flex items-center justify-center">
              <Check className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Request Received</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              Your inquiry (reference <span className="font-mono">{submittedId}</span>) has been recorded in our platform admin queue.
            </p>
            <button
              type="button"
              onClick={() => setSubmittedId('')}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium cursor-pointer"
            >
              Send Another Inquiry
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Request a Demo or Consultation</h2>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            {/* Honeypot anti-spam field */}
            <div className="hidden" aria-hidden="true">
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Full Name *</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  placeholder="Alex Morgan"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Business Name *</span>
                <input
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  placeholder="Northstar Retail Ltd"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Business Email *</span>
                <input
                  required
                  type="email"
                  value={businessEmail}
                  onChange={(e) => setBusinessEmail(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  placeholder="alex@northstarretail.com"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Website URL</span>
                <input
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  placeholder="https://northstarretail.com"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">How can we help? *</span>
              <textarea
                required
                rows={4}
                minLength={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                placeholder="Tell us about your monthly support volume, team size, and goals."
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Submitting...' : 'Submit Demo Request'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
