# SupportFlow AI

SupportFlow AI is a multi-tenant, text-based **AI Customer Support & Business Automation SaaS** platform built with React, TypeScript, Tailwind CSS, Express, SQLite (`node:sqlite`), Firebase Authentication & Firestore, and the Google `@google/genai` SDK.

---

## Core Capabilities

- **Public SaaS Marketing Website**: Home, Features, Solutions, How It Works, Pricing, Contact / Demo Request (with server validation and anti-spam protections), Login, and Registration.
- **Dual Authentication & Multi-Tenant Workspaces**:
  - Google Sign-In via Firebase Authentication with Cloud Firestore persistence.
  - Business Email & Password authentication backed by `scrypt` password hashing and HMAC Bearer session tokens.
  - Role-Based Access Control (`OWNER`, `ADMIN`, `AGENT`) enforced server-side and in Firestore security rules.
- **5-Step Guided Onboarding Wizard**: Business profile, support offerings, knowledge base setup, AI personality configuration, and launch (resumable anytime).
- **12 Dashboard Operations Modules**:
  - **Overview**: KPI metrics, trial/usage indicator, onboarding banner, and recent activity feed.
  - **Inbox**: 3-panel customer conversation inbox with AI Mode / Human Takeover, agent assignment, and private internal notes.
  - **Customers (CRM)**: Workspace-isolated customer directory deduplicated by email, linked history, CRM notes, and CSV export.
  - **Leads**: Automatic AI lead capture from chat turns, status pipeline (`New` → `Converted`), linked conversation indicator, and CSV export.
  - **Support Tickets**: Priority/status tracking, agent assignment, and public/internal timeline updates.
  - **Knowledge Base**: 9 support categories + `.txt`/`.md`/`.csv`/`.json` document upload (2 MB limit) with honest validation.
  - **Automations**: Deterministic `TRIGGER → CONDITION → ACTION` rule builder, test triggers, and execution logs.
  - **AI Assistant**: Workspace AI settings (name, tone, welcome message, instructions, escalation rules, English/Spanish/French/German support) and streaming SSE Test Chat.
  - **Website Widget**: Brand customization, copyable `<script src=".../widget.js" data-widget-id="...">` embed snippet, `/widget-test.html` simulator, and live preview.
  - **Analytics**: Date-filtered KPIs (AI vs. human split, handoff rate, resolution rate, response latency) and SVG charts.
  - **Team**: OWNER-only invitations, role assignments, and member removal.
  - **Settings & Billing**: Business profile updates, password change, integration status, and subscription usage.
- **Platform Admin Console**: Server-enforced admin panel for inspecting totals, suspending/activating users or workspaces, managing demo requests, and reviewing audit logs.
- **Clearly Labeled Demo Workspace**: One-click resettable `Veloce Commerce [DEMO DATA]` workspace isolated from production data.

---

## Environment Variables

Configure these environment variables (see `.env.example`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for AI chat) | Server-side Gemini API key used exclusively inside `server/geminiService.ts`. |
| `GEMINI_MODEL` | Optional | Overrides the default Gemini model (`gemini-4-hydrogen`). |
| `APP_URL` | Yes (in prod) | Public origin URL used in generated embed widget scripts. |
| `SESSION_SECRET` | Optional (Recommended in prod) | Secret for signing HMAC Bearer session tokens for Email/Password accounts. |
| `EMAIL_PROVIDER_API_KEY` | Optional | Enables transactional password reset & team invitation emails (reports unconfigured when unset). |
| `STRIPE_SECRET_KEY` | Optional | Enables live Stripe billing upgrades (billing changes report unconfigured when unset). |
| `PORT` | Optional | HTTP port for Express + Vite server (defaults to `3000`). |

---

## Local Development & Verification

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Validate Firestore security rules**:
   ```bash
   npx eslint firestore.rules
   ```
3. **Type-check and build**:
   ```bash
   npm run lint
   npm run build
   ```
4. **Start the server (Express + Vite dev middleware on port 3000)**:
   ```bash
   npm run dev
   ```
5. **Production start** (after `npm run build`):
   ```bash
   NODE_ENV=production npm start
   ```

---

## Architecture & Security Notes

- **Workspace Isolation**: Every database query, AI prompt context, knowledge retrieval, and widget endpoint is strictly scoped by `workspaceId` / `widgetId`.
- **AI Mode Stop Rule**: Whenever a conversation transitions to `HUMAN` mode (either via inbox takeover or the widget's *Talk to Human* action), automated AI replies stop immediately for that thread until `AI` mode is restored.
- **No Exposed Secrets**: `GEMINI_API_KEY` never leaves the server, and session tokens for password accounts are kept strictly in memory rather than `localStorage`.
- **Firestore Rules**: Security rules in `firestore.rules` match `firebase-blueprint.json` and enforce tenant membership and owner-only role administration. Review `firestore.rules` carefully before publishing to production users.
