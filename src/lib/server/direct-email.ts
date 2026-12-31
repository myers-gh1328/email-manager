import { createHmac } from 'node:crypto';
import { savedLinkVariables, type SavedLink } from '../shared/saved-links';
import { findMissingVariables, listTemplateVariables, renderTemplate } from '../shared/template';
import { getAppSecret } from './app-secret';
import { assertOutboundBatchAllowed, paceOutboundAttempt, reserveOutboundAttempt } from './outbound-gate';
import { classifyOutboundFailure } from './outbound-errors';
import type { AppSettings } from './settings';

interface ContactLike {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  doNotEmail?: boolean;
}

interface DirectEmailRepository {
  getContact(id: string): ContactLike;
  recordCommunication(input: {
    contactId: string;
    channel: 'email';
    source: 'direct';
    sourceId?: string;
    originalRecipient?: string;
    effectiveRecipient?: string;
    testMode?: boolean;
    subject: string;
    body: string;
    status: 'accepted' | 'failed';
    messageId?: string;
    providerMessage?: string;
    errorMessage?: string;
  }): unknown;
  beginSendOperation?(input: {
    operationType: 'direct_email';
    sendOperationId: string;
    idempotencyKey: string;
    requestHash: string;
    recipients: Array<{ contactId: string; email: string }>;
  }): { id: string; status: string; resultSummary: string; failureSummary: string };
  getSendOperation?(sendOperationId: string): { id: string; status: string; resultSummary: string; failureSummary: string } | undefined;
  markSendOperationRecipient?(operationId: string, contactId: string, input: { status: 'accepted' | 'failed' | 'unknown'; providerMessage?: string; failureKind?: string; failureSummary?: string }): void;
  finishSendOperation?(operationId: string, input: { sent: number; failed: number }): void;
  reserveOutboundRateEvent?(input: { maxPerMinute: number; maxPerHour: number; nowIso?: string }): void;
}

export interface DirectEmailInput {
  contactIds: string[];
  subject: string;
  body: string;
  instructorName: string;
  savedLinks?: SavedLink[];
  previewToken?: string;
  settings?: Pick<
    AppSettings,
    'outboundKillSwitchEnabled' | 'outboundMaxPerMinute' | 'outboundMaxPerHour' | 'outboundPacingSeconds' | 'outboundDirectMaxRecipients'
  >;
  surface?: 'direct_email' | 'mcp_direct_email';
}

export interface DirectEmailPreview {
  contact: ContactLike;
  subject: string;
  body: string;
  missing: string[];
}

export interface DirectEmailSendResult {
  sent: number;
  failed: number;
  previews: DirectEmailPreview[];
}

type SendEmail = (
  to: string,
  subject: string,
  text: string
) => Promise<string | { providerMessage: string; originalRecipient: string; effectiveRecipient: string; testMode: boolean; finalText: string; messageId?: string }>;

export function previewDirectEmail(repo: DirectEmailRepository, input: DirectEmailInput): DirectEmailPreview[] {
  const uniqueContactIds = [...new Set(input.contactIds)];
  return uniqueContactIds.map((contactId) => {
    const contact = repo.getContact(contactId);
    const variables = { ...savedLinkVariables(input.savedLinks ?? []), ...variablesForContact(contact, input.instructorName) };
    return {
      contact,
      subject: renderTemplate(input.subject, variables),
      body: renderTemplate(input.body, variables),
      missing: [...findMissingVariables(input.subject, variables), ...findMissingVariables(input.body, variables)]
    };
  });
}

export function directEmailPreviewToken(input: Pick<DirectEmailInput, 'contactIds' | 'subject' | 'body' | 'savedLinks'>) {
  const used = new Set(listTemplateVariables(`${input.subject}\n${input.body}`));
  const links = (input.savedLinks ?? []).filter((link) => used.has(link.token)).map((link) => [link.token, link.url]);
  return signedPreviewToken({
    contactIds: [...new Set(input.contactIds)].sort((left, right) => left.localeCompare(right)),
    subject: input.subject,
    body: input.body,
    ...(links.length ? { links } : {})
  });
}

export async function sendDirectEmail(
  repo: DirectEmailRepository,
  sendEmail: SendEmail,
  input: DirectEmailInput
): Promise<DirectEmailSendResult> {
  assertDirectEmailReady(repo, input);
  const previews = previewDirectEmail(repo, input);
  assertDirectEmailBatchAllowed(input, previews);
  assertDirectEmailPreviewsReady(previews);
  const operationId = directEmailOperationId(input);
  const existing = existingDirectEmailResult(repo, operationId, previews);
  if (existing) return existing;
  const operation = repo.beginSendOperation?.({
    operationType: 'direct_email',
    sendOperationId: operationId,
    idempotencyKey: operationId,
    requestHash: operationId,
    recipients: previews.map((preview) => ({ contactId: preview.contact.id, email: preview.contact.email }))
  });

  let sent = 0;
  let failed = 0;
  for (const preview of previews) {
    const accepted = await sendDirectEmailPreview(repo, sendEmail, input, operation?.id ?? '', operationId, preview);
    if (accepted) sent += 1;
    else failed += 1;
  }
  if (operation) repo.finishSendOperation?.(operation.id, { sent, failed });

  return { sent, failed, previews };
}

function assertDirectEmailReady(repo: DirectEmailRepository, input: DirectEmailInput) {
  if (input.previewToken !== directEmailPreviewToken(input)) {
    throw new Error('Preview this exact email before sending.');
  }
  const existingOperation = repo.getSendOperation?.(directEmailOperationId(input));
  if (existingOperation?.status === 'sending') {
    throw new Error('This send is already in progress.');
  }
  if (existingOperation?.status === 'needs_attention') {
    throw new Error(existingOperation.failureSummary || 'This send needs attention before sending again.');
  }
}

function assertDirectEmailBatchAllowed(input: DirectEmailInput, previews: DirectEmailPreview[]) {
  if (!input.settings) return;
  assertOutboundBatchAllowed({ surface: input.surface ?? 'direct_email', settings: input.settings, recipientCount: previews.length });
}

function assertDirectEmailPreviewsReady(previews: DirectEmailPreview[]) {
  if (previews.some((preview) => preview.missing.length > 0)) {
    throw new Error('Resolve missing template variables before sending.');
  }
  const blocked = previews.find((preview) => preview.contact.doNotEmail);
  if (blocked) {
    throw new Error(`${contactName(blocked.contact)} is marked do not email.`);
  }
}

function existingDirectEmailResult(
  repo: DirectEmailRepository,
  operationId: string,
  previews: DirectEmailPreview[]
): DirectEmailSendResult | undefined {
  const existingOperation = repo.getSendOperation?.(operationId);
  if (!existingOperation?.resultSummary) return undefined;
  return { sent: acceptedCount(existingOperation.resultSummary), failed: failedCount(existingOperation.resultSummary), previews };
}

async function sendDirectEmailPreview(
  repo: DirectEmailRepository,
  sendEmail: SendEmail,
  input: DirectEmailInput,
  operationId: string,
  sourceId: string,
  preview: DirectEmailPreview
) {
  let result: Awaited<ReturnType<SendEmail>>;
  try {
    if (input.settings) {
      reserveRate(repo, input.settings);
      await paceOutboundAttempt({ surface: input.surface ?? 'direct_email', settings: input.settings });
    }
    result = await sendEmail(preview.contact.email, preview.subject, preview.body);
  } catch (error) {
    recordFailedDirectEmail(repo, operationId, sourceId, preview, error);
    return false;
  }
  recordAcceptedDirectEmail(repo, operationId, sourceId, preview, result);
  return true;
}

function recordFailedDirectEmail(repo: DirectEmailRepository, operationId: string, sourceId: string, preview: DirectEmailPreview, error: unknown) {
  const classified = classifyOutboundFailure(error);
  repo.markSendOperationRecipient?.(operationId, preview.contact.id, {
    status: 'failed',
    failureKind: classified.kind,
    failureSummary: classified.summary
  });
  repo.recordCommunication({
    contactId: preview.contact.id,
    channel: 'email',
    source: 'direct',
    sourceId,
    originalRecipient: preview.contact.email,
    effectiveRecipient: preview.contact.email,
    testMode: false,
    subject: preview.subject,
    body: preview.body,
    status: 'failed',
    errorMessage: classified.summary
  });
}

function recordAcceptedDirectEmail(
  repo: DirectEmailRepository,
  operationId: string,
  sourceId: string,
  preview: DirectEmailPreview,
  result: Awaited<ReturnType<SendEmail>>
) {
  const normalized = typeof result === 'string' ? { providerMessage: result, finalText: preview.body, testMode: false } : result;
  repo.markSendOperationRecipient?.(operationId, preview.contact.id, { status: 'accepted', providerMessage: normalized.providerMessage });
  repo.recordCommunication({
    contactId: preview.contact.id,
    channel: 'email',
    source: 'direct',
    sourceId,
    originalRecipient: preview.contact.email,
    effectiveRecipient: 'effectiveRecipient' in normalized ? normalized.effectiveRecipient : preview.contact.email,
    testMode: normalized.testMode,
    subject: preview.subject,
    body: normalized.finalText,
    status: 'accepted',
    messageId: 'messageId' in normalized ? normalized.messageId : undefined,
    providerMessage: normalized.providerMessage
  });
}

function reserveRate(repo: DirectEmailRepository, settings: NonNullable<DirectEmailInput['settings']>) {
  if (repo.reserveOutboundRateEvent) {
    repo.reserveOutboundRateEvent({
      maxPerMinute: settings.outboundMaxPerMinute,
      maxPerHour: settings.outboundMaxPerHour
    });
    return;
  }
  reserveOutboundAttempt({ surface: 'direct_email', settings });
}

export function directEmailOperationId(input: Pick<DirectEmailInput, 'contactIds' | 'subject' | 'body' | 'previewToken'>) {
  return signedPreviewToken({
    previewToken: input.previewToken ?? '',
    contactIds: [...new Set(input.contactIds)].sort((left, right) => left.localeCompare(right)),
    subject: input.subject,
    body: input.body
  });
}

function variablesForContact(contact: ContactLike, instructorName: string) {
  return {
    firstName: contact.firstName,
    fullName: contactName(contact),
    instructorName
  };
}

function contactName(contact: ContactLike) {
  return `${contact.firstName} ${contact.lastName}`.trim();
}

function signedPreviewToken(payload: unknown) {
  const serialized = JSON.stringify(payload);
  const signature = createHmac('sha256', previewTokenSecret()).update(serialized).digest('hex');
  return `${signature}.${Buffer.from(serialized).toString('base64url')}`;
}

function acceptedCount(summary: string) {
  return Number(/Accepted (\d+)/.exec(summary)?.[1] ?? 0);
}

function failedCount(summary: string) {
  return Number(/failed (\d+)/i.exec(summary)?.[1] ?? 0);
}

function previewTokenSecret() {
  return getAppSecret();
}
