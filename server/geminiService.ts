import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type {
  AiAssistantConfig,
  BusinessSettings,
  ChatMessage,
  KnowledgeDocument,
  KnowledgeEntry,
  SupportedLanguage,
  TicketPriority,
} from '../src/types/domain.ts';
import { SUPPORTED_LANGUAGES } from '../src/types/domain.ts';

const ALLOWED_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-4-carbon',
  'gemini-3.5-flash-lite',
]);

export function getGeminiModel(): string {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  if (configured && ALLOWED_MODELS.has(configured)) {
    return configured;
  }
  return 'gemini-4-hydrogen';
}

let cachedGeminiClient: { apiKey: string; client: GoogleGenAI } | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets to enable AI responses.',
      503,
      'MISSING_API_KEY',
    );
  }
  if (cachedGeminiClient && cachedGeminiClient.apiKey === apiKey) {
    return cachedGeminiClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedGeminiClient = { apiKey, client };
  return client;
}

export class GeminiServiceError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 500, code = 'GEMINI_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function redactKeyPatterns(text: string): string {
  return text.replace(/AIza[^\s"'`]+|AQ\.[^\s"'`]+|__AIST[^\s"'`]+/g, '[REDACTED]');
}

function normalizeGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;
  const msg = redactKeyPatterns(err instanceof Error ? err.message : String(err));
  if (msg.includes('API_KEY_INVALID') || msg.includes('400')) {
    return new GeminiServiceError(
      'The configured Gemini API key appears invalid. Please verify GEMINI_API_KEY in Settings > Secrets.',
      400,
      'API_KEY_INVALID',
    );
  }
  if (msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return new GeminiServiceError(
      'Gemini API access was denied. Please check your API key permissions in Settings > Secrets.',
      403,
      'PERMISSION_DENIED',
    );
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return new GeminiServiceError(
      'Gemini API rate or quota limit reached. Please wait a moment and try again.',
      429,
      'RESOURCE_EXHAUSTED',
    );
  }
  return new GeminiServiceError(
    `AI service temporarily unavailable: ${msg.slice(0, 180)}`,
    502,
    'UPSTREAM_ERROR',
  );
}

export function buildWorkspaceSystemInstruction(params: {
  business: BusinessSettings;
  aiConfig: AiAssistantConfig;
  knowledgeEntries: KnowledgeEntry[];
  documents: KnowledgeDocument[];
  preferredLanguage?: SupportedLanguage;
}): string {
  const { business, aiConfig, knowledgeEntries, documents, preferredLanguage } = params;
  const publishedEntries = knowledgeEntries.filter((e) => e.status === 'published');
  const processedDocs = documents.filter((d) => d.status === 'processed' && d.extractedText);

  const kbText =
    publishedEntries.length > 0
      ? publishedEntries
          .slice(0, 35)
          .map((e) => `[${e.category}] ${e.title}:\n${e.content}`)
          .join('\n\n---\n\n')
      : 'No published knowledge base entries yet.';

  const docsText =
    processedDocs.length > 0
      ? processedDocs
          .slice(0, 10)
          .map((d) => `[Document: ${d.fileName}]\n${(d.extractedText || '').slice(0, 4000)}`)
          .join('\n\n---\n\n')
      : '';

  const supported = (aiConfig.supportedLanguages?.length
    ? aiConfig.supportedLanguages
    : SUPPORTED_LANGUAGES
  ).filter((l) => SUPPORTED_LANGUAGES.includes(l));

  const lengthDirective =
    aiConfig.responseLength === 'short'
      ? 'Keep responses concise (2-3 sentences when possible).'
      : aiConfig.responseLength === 'detailed'
        ? 'Provide thorough, step-by-step explanations when helpful.'
        : 'Keep responses balanced, clear, and well-structured.';

  return `You are "${aiConfig.assistantName}", the dedicated AI customer support assistant for "${business.businessName}".

BUSINESS CONTEXT (ISOLATED TO THIS WORKSPACE ONLY):
- Business Name: ${business.businessName}
- Industry / Type: ${business.industry || business.businessType || 'Not specified'}
- Website: ${business.websiteUrl || 'Not specified'}
- Description: ${business.description || 'Not specified'}
- Products / Services: ${business.productsServices || 'Not specified'}
- Policies: ${business.policies || 'Not specified'}
- Working Hours: ${business.workingHours || 'Not specified'}
- Contact Info: ${business.contactInfo || business.businessEmail || 'Not specified'}
- Main Support Topics: ${business.supportTopics || 'General inquiries'}

ASSISTANT CONFIGURATION:
- Personality: ${aiConfig.personality || 'Helpful, accurate, professional'}
- Tone: ${aiConfig.tone}
- Business Instructions: ${aiConfig.businessInstructions || 'Assist customers using approved business knowledge.'}
- Escalation Rules: ${aiConfig.escalationRules || 'Offer a human agent if the user requests human help or has an unresolved issue.'}
- Response Length: ${lengthDirective}

LANGUAGE RULES:
- Default Language: ${aiConfig.defaultLanguage || 'English'}
- Preferred Language for this session: ${preferredLanguage || aiConfig.defaultLanguage || 'English'}
- Supported Languages: ${supported.join(', ')} (Strictly English, Spanish, French, German only. If a customer writes in one of these supported languages, respond in that language. Otherwise respond in ${aiConfig.defaultLanguage || 'English'}.)

STRICT GROUNDING & INTEGRITY RULES:
1. Answer ONLY using the business context, published knowledge base, and processed documents below.
2. NEVER fabricate or guess product availability, prices, delivery times, refund policies, discounts, or company policies.
3. If the answer is unavailable in the provided knowledge, clearly state that you do not have enough verified information and offer to connect the customer with a human support agent or open a support ticket.
4. Recognize customer complaints empathetically, identify potential sales inquiries by politely asking for their name/email/company only if they want a quote or follow-up, and offer human escalation when appropriate.
5. Never reference any other business or external knowledge base.

APPROVED KNOWLEDGE BASE:
${kbText}
${docsText ? `\nAPPROVED UPLOADED DOCUMENTS:\n${docsText}` : ''}`;
}

function buildConversationContents(history: ChatMessage[], latestUserMessage: string) {
  // Keep only recent 14 non-internal messages to manage context window efficiently
  const relevant = history
    .filter((m) => m.senderType !== 'internal_note' && m.senderType !== 'system')
    .slice(-14);

  const contents = relevant.map((m) => ({
    role: m.senderType === 'customer' ? 'user' : 'model',
    parts: [{ text: m.content }],
  }));

  contents.push({
    role: 'user',
    parts: [{ text: latestUserMessage }],
  });

  return contents;
}

export async function streamSupportReply(params: {
  business: BusinessSettings;
  aiConfig: AiAssistantConfig;
  knowledgeEntries: KnowledgeEntry[];
  documents: KnowledgeDocument[];
  history: ChatMessage[];
  userMessage: string;
  preferredLanguage?: SupportedLanguage;
  onChunk: (chunkText: string) => void;
}): Promise<{ fullText: string; model: string }> {
  const ai = getGeminiClient();
  const model = getGeminiModel();
  const systemInstruction = buildWorkspaceSystemInstruction(params);
  const contents = buildConversationContents(params.history, params.userMessage);

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      let fullText = '';
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          fullText += text;
          params.onChunk(text);
        }
      }

      if (!fullText.trim()) {
        throw new GeminiServiceError('Model returned an empty response. Please retry.', 502, 'EMPTY_RESPONSE');
      }

      return { fullText, model };
    } catch (err) {
      lastErr = err;
      const normalized = normalizeGeminiError(err);
      if (normalized.code === 'MISSING_API_KEY' || normalized.code === 'API_KEY_INVALID' || normalized.code === 'PERMISSION_DENIED') {
        throw normalized;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  }
  throw normalizeGeminiError(lastErr);
}

export interface TurnAnalysis {
  needsHumanHandoff: boolean;
  detectedLanguage: SupportedLanguage;
  leadCapture: {
    detected: boolean;
    name?: string;
    email?: string;
    phone?: string;
    company?: string;
    inquiry?: string;
    productInterest?: string;
  };
  ticketSuggestion: {
    detected: boolean;
    subject?: string;
    description?: string;
    priority?: TicketPriority;
  };
}

export async function analyzeSupportTurn(params: {
  userMessage: string;
  assistantReply: string;
  customerName?: string;
  customerEmail?: string;
  escalationRules?: string;
}): Promise<TurnAnalysis> {
  const ai = getGeminiClient();
  const model = getGeminiModel();

  const prompt = `Analyze this single customer support exchange and extract verified signals.
CRITICAL RULES:
- NEVER invent email addresses, phone numbers, names, or company names. Only extract them if explicitly written by the customer in their message or already provided in metadata.
- Set needsHumanHandoff=true if the customer explicitly asked for a human/person/agent/representative, or expressed a severe unresolved complaint matching escalation rules (${params.escalationRules || 'standard escalation'}).
- Set leadCapture.detected=true if the customer expressed buying interest, asked for pricing/quotes/demo/bulk orders, or provided contact details for sales follow-up.
- Set ticketSuggestion.detected=true if the customer reported a technical bug, damaged item, refund/order issue, billing problem, or explicitly asked to create a support ticket.
- detectedLanguage must be one of: English, Spanish, French, German.

Customer metadata: name="${params.customerName || ''}", email="${params.customerEmail || ''}"
Customer message: """${params.userMessage}"""
Assistant reply: """${params.assistantReply}"""`;

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            needsHumanHandoff: { type: Type.BOOLEAN },
            detectedLanguage: { type: Type.STRING },
            leadDetected: { type: Type.BOOLEAN },
            leadName: { type: Type.STRING },
            leadEmail: { type: Type.STRING },
            leadPhone: { type: Type.STRING },
            leadCompany: { type: Type.STRING },
            leadInquiry: { type: Type.STRING },
            leadProductInterest: { type: Type.STRING },
            ticketDetected: { type: Type.BOOLEAN },
            ticketSubject: { type: Type.STRING },
            ticketDescription: { type: Type.STRING },
            ticketPriority: { type: Type.STRING },
          },
          required: ['needsHumanHandoff', 'detectedLanguage', 'leadDetected', 'ticketDetected'],
        },
      },
    });

    const parsed = JSON.parse((response.text || '{}').trim()) as Record<string, unknown>;
    const langRaw = String(parsed.detectedLanguage || 'English');
    const detectedLanguage: SupportedLanguage = SUPPORTED_LANGUAGES.includes(langRaw as SupportedLanguage)
      ? (langRaw as SupportedLanguage)
      : 'English';

    const priorityRaw = String(parsed.ticketPriority || 'Normal');
    const validPriorities: TicketPriority[] = ['Low', 'Normal', 'High', 'Urgent'];
    const priority: TicketPriority = validPriorities.includes(priorityRaw as TicketPriority)
      ? (priorityRaw as TicketPriority)
      : 'Normal';

    // Strict verification: email extracted must actually appear in userMessage or customerEmail
    const combinedCustomerText = `${params.userMessage} ${params.customerEmail || ''}`.toLowerCase();
    const rawEmail = typeof parsed.leadEmail === 'string' ? parsed.leadEmail.trim() : '';
    const verifiedEmail =
      rawEmail && rawEmail.includes('@') && combinedCustomerText.includes(rawEmail.toLowerCase())
        ? rawEmail
        : params.customerEmail || undefined;

    const rawPhone = typeof parsed.leadPhone === 'string' ? parsed.leadPhone.trim() : '';
    const verifiedPhone =
      rawPhone && params.userMessage.replace(/\s+/g, '').includes(rawPhone.replace(/\s+/g, ''))
        ? rawPhone
        : undefined;

    return {
      needsHumanHandoff: Boolean(parsed.needsHumanHandoff),
      detectedLanguage,
      leadCapture: {
        detected: Boolean(parsed.leadDetected),
        name:
          typeof parsed.leadName === 'string' && parsed.leadName.trim()
            ? parsed.leadName.trim()
            : params.customerName || undefined,
        email: verifiedEmail,
        phone: verifiedPhone,
        company:
          typeof parsed.leadCompany === 'string' && parsed.leadCompany.trim()
            ? parsed.leadCompany.trim()
            : undefined,
        inquiry:
          typeof parsed.leadInquiry === 'string' && parsed.leadInquiry.trim()
            ? parsed.leadInquiry.trim()
            : params.userMessage.slice(0, 300),
        productInterest:
          typeof parsed.leadProductInterest === 'string' && parsed.leadProductInterest.trim()
            ? parsed.leadProductInterest.trim()
            : undefined,
      },
      ticketSuggestion: {
        detected: Boolean(parsed.ticketDetected),
        subject:
          typeof parsed.ticketSubject === 'string' && parsed.ticketSubject.trim()
            ? parsed.ticketSubject.trim().slice(0, 180)
            : undefined,
        description:
          typeof parsed.ticketDescription === 'string' && parsed.ticketDescription.trim()
            ? parsed.ticketDescription.trim().slice(0, 1000)
            : params.userMessage.slice(0, 500),
        priority,
      },
    };
  } catch {
    // Fallback deterministic check only for explicit keyword handoff if analysis call fails
    const lower = params.userMessage.toLowerCase();
    const explicitHuman =
      lower.includes('human') ||
      lower.includes('real person') ||
      lower.includes('agent') ||
      lower.includes('representative');
    return {
      needsHumanHandoff: explicitHuman,
      detectedLanguage: 'English',
      leadCapture: { detected: false },
      ticketSuggestion: { detected: false },
    };
  }
}
