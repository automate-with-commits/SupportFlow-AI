export type UserRole = 'OWNER' | 'ADMIN' | 'AGENT';
export type AccountStatus = 'active' | 'suspended';
export type MemberStatus = 'active' | 'invited' | 'disabled';

export type SupportedLanguage = 'English' | 'Spanish' | 'French' | 'German';
export type AssistantTone = 'professional' | 'friendly' | 'concise' | 'empathetic';
export type ResponseLength = 'short' | 'balanced' | 'detailed';

export type KnowledgeCategory =
  | 'FAQs'
  | 'Business Information'
  | 'Products'
  | 'Services'
  | 'Pricing'
  | 'Refund Policies'
  | 'Shipping Policies'
  | 'Terms and Conditions'
  | 'General Support';

export type ConversationChannel = 'widget' | 'dashboard_test' | 'manual';
export type ConversationMode = 'AI' | 'HUMAN';
export type ConversationStatus = 'open' | 'resolved';
export type MessageSenderType = 'customer' | 'ai' | 'agent' | 'internal_note' | 'system';

export type LeadStatus = 'New' | 'Contacted' | 'Qualified' | 'Converted' | 'Lost';
export type TicketPriority = 'Low' | 'Normal' | 'High' | 'Urgent';
export type TicketStatus = 'Open' | 'In Progress' | 'Waiting for Customer' | 'Resolved' | 'Closed';

export type AutomationTrigger =
  | 'lead_created'
  | 'human_escalation'
  | 'ticket_created'
  | 'conversation_resolved'
  | 'customer_inquiry';

export type AutomationConditionOperator = 'always' | 'equals' | 'contains';

export type AutomationAction =
  | 'notify_owner'
  | 'create_crm_record'
  | 'assign_agent'
  | 'create_escalation'
  | 'record_resolution';

export type NotificationType =
  | 'new_lead'
  | 'new_ticket'
  | 'human_escalation'
  | 'team_invitation'
  | 'automation_failure';

export type PlanTier = 'starter' | 'professional' | 'business';

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = ['English', 'Spanish', 'French', 'German'];

export const KNOWLEDGE_CATEGORIES: KnowledgeCategory[] = [
  'FAQs',
  'Business Information',
  'Products',
  'Services',
  'Pricing',
  'Refund Policies',
  'Shipping Policies',
  'Terms and Conditions',
  'General Support',
];

export const VALIDATION_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  NAME_MAX: 120,
  EMAIL_MAX: 200,
  PHONE_MAX: 50,
  URL_MAX: 300,
  TITLE_MAX: 200,
  SHORT_TEXT_MAX: 500,
  DESCRIPTION_MAX: 2000,
  INSTRUCTIONS_MAX: 4000,
  KB_CONTENT_MAX: 15000,
  DOC_TEXT_MAX: 30000,
  MESSAGE_MAX: 8000,
  LAST_MESSAGE_MAX: 1000,
  MAX_UPLOAD_BYTES: 2 * 1024 * 1024, // 2 MB
} as const;

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  photoUrl?: string;
  defaultWorkspaceId?: string;
  status: AccountStatus;
  isPlatformAdmin?: boolean;
  authProvider?: 'google' | 'password';
  createdAt: string;
  updatedAt: string;
}

export interface Workspace {
  id: string;
  name: string;
  ownerId: string;
  widgetId: string;
  isDemo: boolean;
  onboardingCompleted: boolean;
  onboardingStep: number;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMember {
  uid: string;
  workspaceId: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: MemberStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessSettings {
  workspaceId: string;
  businessName: string;
  businessType?: string;
  websiteUrl?: string;
  description?: string;
  industry?: string;
  businessEmail?: string;
  country?: string;
  supportTopics?: string;
  productsServices?: string;
  policies?: string;
  workingHours?: string;
  contactInfo?: string;
  updatedAt: string;
}

export interface AiAssistantConfig {
  workspaceId: string;
  assistantName: string;
  personality?: string;
  tone: AssistantTone;
  welcomeMessage?: string;
  businessInstructions?: string;
  defaultLanguage: SupportedLanguage;
  supportedLanguages?: SupportedLanguage[];
  escalationRules?: string;
  responseLength: ResponseLength;
  isPublished: boolean;
  updatedAt: string;
}

export interface WidgetConfig {
  workspaceId: string;
  widgetId: string;
  primaryColor: string;
  position: 'bottom-right' | 'bottom-left';
  assistantName: string;
  welcomeMessage?: string;
  buttonStyle?: 'icon-label' | 'circle-icon';
  showBranding?: boolean;
  logoUrl?: string;
  isEnabled: boolean;
  updatedAt: string;
}

export interface SubscriptionRecord {
  workspaceId: string;
  plan: PlanTier;
  status: 'trialing' | 'active' | 'unconfigured';
  trialEndsAt?: string;
  monthlyConversationLimit: number;
  conversationsUsed: number;
  updatedAt: string;
}

export interface KnowledgeEntry {
  id: string;
  workspaceId: string;
  title: string;
  category: KnowledgeCategory;
  content: string;
  status: 'published' | 'draft';
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeDocument {
  id: string;
  workspaceId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText?: string;
  status: 'processed' | 'failed';
  errorMessage?: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  workspaceId: string;
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  channel: ConversationChannel;
  mode: ConversationMode;
  status: ConversationStatus;
  assignedAgentId?: string;
  assignedAgentName?: string;
  lastMessage: string;
  language?: SupportedLanguage;
  firstResponseMs?: number;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  workspaceId: string;
  senderType: MessageSenderType;
  senderName: string;
  content: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  workspaceId: string;
  name: string;
  email?: string;
  phone?: string;
  company?: string;
  source: string;
  notes?: string;
  totalConversations: number;
  firstInteractionAt?: string;
  lastInteractionAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Lead {
  id: string;
  workspaceId: string;
  conversationId?: string;
  customerId?: string;
  name: string;
  email?: string;
  phone?: string;
  company?: string;
  inquiry: string;
  productInterest?: string;
  source: string;
  status: LeadStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicket {
  id: string;
  workspaceId: string;
  ticketNumber: string;
  conversationId?: string;
  customerId?: string;
  customerName: string;
  customerEmail?: string;
  subject: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignedAgentId?: string;
  assignedAgentName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TicketMessage {
  id: string;
  ticketId: string;
  workspaceId: string;
  authorName: string;
  isInternal: boolean;
  content: string;
  createdAt: string;
}

export interface AutomationRule {
  id: string;
  workspaceId: string;
  name: string;
  trigger: AutomationTrigger;
  conditionField?: string;
  conditionOperator: AutomationConditionOperator;
  conditionValue?: string;
  action: AutomationAction;
  actionTarget?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationLog {
  id: string;
  workspaceId: string;
  ruleId: string;
  ruleName: string;
  triggerEvent: string;
  eventKey?: string;
  status: 'succeeded' | 'failed' | 'skipped';
  detail: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  workspaceId: string;
  type: NotificationType;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  workspaceId?: string;
  actorUid: string;
  actorEmail?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  createdAt: string;
}

export interface DemoRequest {
  id: string;
  name: string;
  businessName: string;
  businessEmail: string;
  website?: string;
  message: string;
  status: 'new' | 'reviewed' | 'archived';
  createdAt: string;
}

export const PLAN_CATALOG: Record<
  PlanTier,
  {
    name: string;
    priceMonthly: number;
    audience: string;
    monthlyConversationLimit: number;
    maxTeamMembers: number;
    features: string[];
  }
> = {
  starter: {
    name: 'Starter',
    priceMonthly: 19,
    audience: 'For early-stage businesses',
    monthlyConversationLimit: 500,
    maxTeamMembers: 1,
    features: [
      'One workspace',
      'One AI assistant',
      'Basic knowledge base',
      'Up to 500 conversations/month',
      'Basic lead capture',
      'Website chat widget',
    ],
  },
  professional: {
    name: 'Professional',
    priceMonthly: 49,
    audience: 'For growing support teams',
    monthlyConversationLimit: 2500,
    maxTeamMembers: 5,
    features: [
      'One workspace',
      'Advanced AI assistant & streaming',
      'Up to 2,500 conversations/month',
      'Full Customer CRM',
      'Support ticket system',
      'Rule-based automation engine',
      'Performance analytics',
    ],
  },
  business: {
    name: 'Business',
    priceMonthly: 99,
    audience: 'For scaling operations',
    monthlyConversationLimit: 10000,
    maxTeamMembers: 25,
    features: [
      'Up to 10,000 conversations/month',
      'Up to 25 team members with RBAC',
      'Advanced analytics & CSV exports',
      'Multi-rule automation workflows',
      'Priority support handling',
    ],
  },
};
