import { missingSavedLinkTokens, savedLinkVariables } from '../shared/saved-links';
import { renderTemplate } from '../shared/template';
import { variablesFor } from './form-utils';
import { sendOutboundEmail } from './mailer';
import { assertOutboundBatchAllowed, paceOutboundAttempt, reserveOutboundAttempt, type OutboundSurface } from './outbound-gate';
import { classifyOutboundFailure } from './outbound-errors';
import type { AppRepository } from './repository';
import { listSavedLinks } from './saved-links';
import type { AttemptSource } from './scheduler';
import type { AppSettings } from './settings';

export async function sendDueCampaignsWithDependencies(
  repository: Pick<
    AppRepository,
    | 'getSetting'
    | 'listReadyScheduledEmailsDue'
    | 'getClassSession'
    | 'getTemplate'
    | 'ensurePendingDeliveries'
    | 'getContact'
    | 'markDeliverySent'
    | 'markDeliveryFailed'
    | 'claimNextPendingDelivery'
    | 'finalizeDeliveryAttemptAccepted'
    | 'finalizeDeliveryAttemptFailed'
    | 'markAcceptedAttemptAuditIncomplete'
    | 'updateDeliveryAttemptSnapshot'
    | 'reserveOutboundRateEvent'
    | 'recordCommunication'
  >,
  settings: Pick<
    AppSettings,
    | 'schedulerEnabled'
    | 'emailTestModeEnabled'
    | 'instructorName'
    | 'outboundKillSwitchEnabled'
    | 'outboundMaxPerMinute'
    | 'outboundMaxPerHour'
    | 'outboundPacingSeconds'
    | 'outboundDirectMaxRecipients'
  >,
  sendEmail = sendOutboundEmail,
  options: { surface?: OutboundSurface } = {}
) {
  if (!settings.schedulerEnabled) return 0;
  if (settings.emailTestModeEnabled) return 0;
  const surface = options.surface ?? 'campaign_auto';
  assertOutboundBatchAllowed({ surface, settings });
  let sent = 0;

  for (const campaign of repository.listReadyScheduledEmailsDue(new Date().toISOString(), { limit: 100 })) {
    const classSession = repository.getClassSession(campaign.classSessionId);
    const template = repository.getTemplate(campaign.templateId);
    repository.ensurePendingDeliveries(campaign.id);

    for (;;) {
      // Read links for every student, so a corrected address applies to the rest of a run.
      const savedLinks = listSavedLinks(repository);
      // Hold before claiming, so a missing link uses no attempts and the email sends once it is saved.
      if (missingSavedLinkTokens(`${template.subject}\n${template.body}`, savedLinks).length) break;
      const delivery = claimNext(repository, campaign.id, surface);
      if (!delivery) break;
      const contact = repository.getContact(delivery.recipientId);
      const variables = { ...savedLinkVariables(savedLinks), ...variablesFor(contact, classSession, settings.instructorName) };
      const subject = renderTemplate(template.subject, variables);
      const body = renderTemplate(template.body, variables);
      sent += await sendDelivery({
        repository,
        campaignId: campaign.id,
        deliveryId: delivery.id,
        attemptId: delivery.attemptId ?? '',
        contact,
        subject,
        body,
        sendEmail,
        gate: { surface, settings }
      });
    }
  }

  return sent;
}

function claimNext(
  repository: Pick<AppRepository, 'claimNextPendingDelivery'> & Partial<Pick<AppRepository, 'claimNextEligibleDelivery'>>,
  campaignId: string,
  surface: OutboundSurface
) {
  return repository.claimNextEligibleDelivery
    ? repository.claimNextEligibleDelivery(campaignId, {
        source: attemptSourceForSurface(surface),
        subject: '',
        body: ''
      })
    : repository.claimNextPendingDelivery(campaignId);
}

function attemptSourceForSurface(surface: OutboundSurface): AttemptSource {
  if (surface === 'mcp_send_due') return 'agent';
  if (surface === 'manual_send_due') return 'manual';
  return 'automatic';
}

interface SendDeliveryContext {
  repository: Pick<
    AppRepository,
    | 'markDeliverySent'
    | 'markDeliveryFailed'
    | 'finalizeDeliveryAttemptAccepted'
    | 'finalizeDeliveryAttemptFailed'
    | 'markAcceptedAttemptAuditIncomplete'
    | 'updateDeliveryAttemptSnapshot'
    | 'reserveOutboundRateEvent'
    | 'recordCommunication'
  >;
  campaignId: string;
  deliveryId: string;
  attemptId: string;
  contact: ReturnType<AppRepository['getContact']>;
  subject: string;
  body: string;
  sendEmail: typeof sendOutboundEmail;
  gate: { surface: OutboundSurface; settings: Parameters<typeof reserveOutboundAttempt>[0]['settings'] };
}

async function sendDelivery(context: SendDeliveryContext) {
  const { repository, campaignId, deliveryId, attemptId, contact, subject, body, sendEmail, gate } = context;
  if (attemptId) repository.updateDeliveryAttemptSnapshot({ attemptId, subject, body });
  let result: Awaited<ReturnType<typeof sendOutboundEmail>>;
  try {
    reserveRate(repository, gate);
    await paceOutboundAttempt(gate);
    result = await sendEmail({ to: contact.email, subject, text: body });
  } catch (error) {
    const classified = classifyOutboundFailure(error);
    if (attemptId) {
      repository.finalizeDeliveryAttemptFailed({
        deliveryId,
        attemptId,
        failureKind: classified.kind,
        failureSummary: classified.summary,
        retryable: classified.retryable
      });
    } else {
      repository.markDeliveryFailed(deliveryId, classified.summary);
    }
    repository.recordCommunication({
      contactId: contact.id,
      channel: 'email',
      source: 'campaign',
      sourceId: campaignId,
      deliveryAttemptId: attemptId || undefined,
      originalRecipient: contact.email,
      effectiveRecipient: contact.email,
      testMode: false,
      subject,
      body,
      status: 'failed',
      errorMessage: classified.summary
    });
    return 0;
  }

  if (!result.testMode) {
    try {
      if (attemptId) repository.finalizeDeliveryAttemptAccepted({ deliveryId, attemptId, providerMessage: result.providerMessage });
      else repository.markDeliverySent(deliveryId, result.providerMessage);
      repository.recordCommunication({
        contactId: contact.id,
        channel: 'email',
        source: 'campaign',
        sourceId: campaignId,
        deliveryAttemptId: attemptId || undefined,
        originalRecipient: result.originalRecipient,
        effectiveRecipient: result.effectiveRecipient,
        testMode: result.testMode,
        subject,
        body: result.finalText,
        status: 'accepted',
        messageId: result.messageId,
        providerMessage: result.providerMessage
      });
    } catch (error) {
      if (attemptId) {
        repository.markAcceptedAttemptAuditIncomplete({
          deliveryId,
          attemptId,
          summary: 'Mail server accepted this send, but local history was not fully recorded.'
        });
      }
      throw error;
    }
  }
  return 1;
}

function reserveRate(
  repository: Partial<Pick<AppRepository, 'reserveOutboundRateEvent'>>,
  gate: { settings: Parameters<typeof reserveOutboundAttempt>[0]['settings']; surface: OutboundSurface }
) {
  if (repository.reserveOutboundRateEvent) {
    repository.reserveOutboundRateEvent({
      maxPerMinute: gate.settings.outboundMaxPerMinute ?? 10,
      maxPerHour: gate.settings.outboundMaxPerHour ?? 50
    });
    return;
  }
  reserveOutboundAttempt(gate);
}
