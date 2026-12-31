import { render } from 'svelte/server';
import { describe, expect, test, vi } from 'vitest';
import EmailPreview from '../src/lib/EmailPreview.svelte';
import { commitSendDueCampaignsTool, prepareSendDueCampaignsTool } from '../src/lib/server/agent/tools/campaigns';
import { updateTemplateTool } from '../src/lib/server/agent/tools/templates';
import { buildCampaignEmailPreviews } from '../src/lib/server/campaign-email';
import { directEmailPreviewToken, previewDirectEmail, sendDirectEmail } from '../src/lib/server/direct-email';
import { assertTemplateFieldsExist, createSavedLink, deleteSavedLink, listHeldScheduledEmails, listSavedLinks, updateSavedLink } from '../src/lib/server/saved-links';
import { sendDueCampaignsWithDependencies } from '../src/lib/server/send-due-campaigns';
import { createTestRepository } from './repository-helpers';
import { baseAppSettings } from './settings-helpers';

const form = { name: 'Waiver form', url: 'https://example.com/waiver' };

function accepted({ to, text }: { to: string; text: string }) {
  return Promise.resolve({
    providerMessage: 'ok', originalRecipient: to, effectiveRecipient: to, testMode: false, finalText: text, finalHtml: '', messageId: `<${to}>`
  });
}

function dueEmail(body: string) {
  const repo = createTestRepository();
  const contact = repo.createContact({ firstName: 'Maya', lastName: 'Patel', email: 'maya@example.com' });
  const course = repo.createCourseType({ name: 'First Aid' });
  const session = repo.createClassSession({ courseTypeId: course.id, startsOn: '2026-08-02', location: 'Hall' });
  repo.enrollContact(session.id, contact.id);
  const template = repo.createTemplate({ name: 'Welcome', subject: 'Hi', body });
  const campaign = repo.createCampaign({
    classSessionId: session.id, templateId: template.id, name: 'Welcome', scheduledFor: '2026-01-01T09:00', readyToSend: true
  });
  const send = vi.fn(accepted);
  const run = () =>
    sendDueCampaignsWithDependencies(
      repo,
      baseAppSettings({ schedulerEnabled: true, outboundPacingSeconds: 0 }),
      send as never
    );
  return { repo, session, template, campaign, send, run };
}

describe('saved links', () => {
  test('creates a stable placeholder that survives renaming', () => {
    const repo = createTestRepository();
    expect(createSavedLink(repo, form).token).toBe('waiverFormLink');
    updateSavedLink(repo, 'waiverFormLink', { name: 'Liability waiver', url: 'https://example.com/new' });
    expect(listSavedLinks(repo)).toEqual([{ token: 'waiverFormLink', name: 'Liability waiver', url: 'https://example.com/new' }]);
    expect(createSavedLink(repo, form).token).toBe('waiverForm2Link');
  });

  test('rejects unsafe addresses, duplicate names, and unusable names', () => {
    const repo = createTestRepository();
    createSavedLink(repo, form);
    for (const url of ['javascript:alert(1)', 'example.com/form', '']) {
      expect(() => createSavedLink(repo, { name: 'Other', url })).toThrow('full web address');
    }
    expect(() => createSavedLink(repo, { ...form, name: 'waiver FORM' })).toThrow('already exists');
    expect(() => createSavedLink(repo, { ...form, name: '123' })).toThrow('Start the link name with a letter');
  });

  test('treats unreadable stored data as no links', () => {
    const repo = createTestRepository();
    repo.setSetting('links.saved', '{broken');
    expect(listSavedLinks(repo)).toEqual([]);
  });

  test('does not delete a link that a template uses', () => {
    const { repo, template } = dueEmail('Form: {{ waiverFormLink }}');
    createSavedLink(repo, form);
    expect(() => deleteSavedLink(repo, 'waiverFormLink')).toThrow('Welcome');
    repo.updateTemplate(template.id, { name: 'Welcome', subject: 'Hi', body: 'No form' });
    deleteSavedLink(repo, 'waiverFormLink');
    expect(listSavedLinks(repo)).toEqual([]);
  });

  test('ignores stored links with an unsafe address or a repeated placeholder', () => {
    const repo = createTestRepository();
    const good = { token: 'aLink', name: 'A', url: 'https://example.com/a' };
    repo.setSetting('links.saved', JSON.stringify([good, { ...good, name: 'B' }, { token: 'cLink', name: 'C', url: 'javascript:alert(1)' }]));
    expect(listSavedLinks(repo)).toEqual([good]);
  });

  test('templates accept known fields only, so a misspelled link is never sent blank', () => {
    const repo = createTestRepository();
    createSavedLink(repo, form);
    expect(() => assertTemplateFieldsExist(repo, { subject: '{{courseName}}', body: '{{waiverFormLink}}' })).not.toThrow();
    for (const name of ['waiverFormlink', 'waiverFormLinks', 'waiverFormUrl']) {
      expect(() => assertTemplateFieldsExist(repo, { subject: 'Hi', body: `{{${name}}}` })).toThrow(`{{${name}}}`);
    }
  });

  test('agent tools cannot save a template with an unknown link', () => {
    const { repo, template } = dueEmail('Hello');
    const settings = baseAppSettings({ agentEnabled: true });
    settings.agentPermissions = { ...settings.agentPermissions, viewData: true, editRecords: true };
    const result = updateTemplateTool(repo, template.id, { name: 'Welcome', subject: 'Hi', body: '{{typoLink}}' }, settings);
    expect(result.ok).toBe(false);
    expect(repo.getTemplate(template.id).body).toBe('Hello');
  });

  test('class previews fill in saved links', () => {
    const { repo, session, template } = dueEmail('Form: {{waiverFormLink}}');
    expect(buildCampaignEmailPreviews(repo, session.id, template.id, '')[0].missing).toEqual(['waiverFormLink']);
    createSavedLink(repo, form);
    expect(buildCampaignEmailPreviews(repo, session.id, template.id, '')[0]).toMatchObject({ body: `Form: ${form.url}`, missing: [] });
  });
});

describe('scheduled emails with a missing link', () => {
  test('are held without using an attempt, then send once after the link is saved', async () => {
    const { repo, campaign, send, run } = dueEmail('Form: {{waiverFormLink}}');

    expect(await run()).toBe(0);
    expect(send).not.toHaveBeenCalled();
    expect(repo.listDeliveries(campaign.id)).toMatchObject([{ status: 'pending', attemptCount: 0 }]);
    expect(listHeldScheduledEmails(repo)).toMatchObject([{ id: campaign.id, missingLinks: ['waiverFormLink'] }]);

    createSavedLink(repo, form);
    expect(listHeldScheduledEmails(repo)).toEqual([]);
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].text).toBe(`Form: ${form.url}`);

    repo.setSetting('links.saved', '[]');
    expect(listHeldScheduledEmails(repo)).toEqual([]);
  });

  test('are listed only while someone can still receive them', () => {
    const { repo, campaign, session } = dueEmail('Form: {{waiverFormLink}}');
    const [student] = repo.listEnrollments(session.id);
    expect(repo.listDeliveries(campaign.id)).toEqual([]);
    expect(listHeldScheduledEmails(repo)).toHaveLength(1);

    repo.ensurePendingDeliveries(campaign.id);
    repo.updateContact(student.id, { ...student, doNotEmail: true });
    expect(listHeldScheduledEmails(repo)).toEqual([]);

    repo.updateContact(student.id, { ...student, doNotEmail: false });
    repo.markDeliverySent(repo.listDeliveries(campaign.id)[0].id, 'ok');
    expect(listHeldScheduledEmails(repo)).toEqual([]);
  });

  test('use a corrected address for the rest of a run', async () => {
    const { repo, session, send, run } = dueEmail('{{waiverFormLink}}');
    const second = repo.createContact({ firstName: 'Jo', lastName: 'Kim', email: 'jo@example.com' });
    repo.enrollContact(session.id, second.id);
    createSavedLink(repo, form);
    send.mockImplementationOnce((message) => {
      updateSavedLink(repo, 'waiverFormLink', { ...form, url: 'https://example.com/fixed' });
      return accepted(message);
    });
    expect(await run()).toBe(2);
    expect(send.mock.calls.map(([message]) => message.text)).toEqual([form.url, 'https://example.com/fixed']);
  });

  test('need a new agent confirmation when they stop being held', async () => {
    const { repo } = dueEmail('Form: {{waiverFormLink}}');
    const settings = baseAppSettings({ agentEnabled: true, schedulerEnabled: true });
    settings.agentPermissions = { ...settings.agentPermissions, prepareEmail: true, sendEmail: true };
    const prepared = prepareSendDueCampaignsTool(repo, settings);
    if (!prepared.ok) throw new Error('Expected a prepared confirmation.');
    expect(prepared.data.summary).toBe('Send due scheduled emails (0).');
    expect(prepared.data.review).toMatchObject({ dueScheduledEmails: [], onHoldForMissingLinks: [{ missingLinks: ['waiverFormLink'] }] });

    createSavedLink(repo, form);
    const { approvalId, confirmationText } = prepared.data;
    const result = await commitSendDueCampaignsTool(repo, { approvalId, confirmationText }, settings);
    expect(result.ok ? '' : result.error.code).toBe('approval_changed');
  });

  test('other blank fields still send as before', async () => {
    const { send, run } = dueEmail('Starts at {{classStartTime}}.');
    expect(await run()).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('direct emails with saved links', () => {
  test('need a new preview when a used link changes, but not when an unused one does', async () => {
    const repo = createTestRepository();
    const contact = repo.createContact({ firstName: 'Maya', lastName: 'Patel', email: 'maya@example.com' });
    const link = { token: 'waiverFormLink', ...form };
    const unused = { token: 'mapLink', name: 'Map', url: 'https://example.com/map' };
    const input = { contactIds: [contact.id], subject: 'Form', body: '{{waiverFormLink}}', instructorName: '' };
    const previewToken = directEmailPreviewToken({ ...input, savedLinks: [link, unused] });
    const send = vi.fn(async () => 'ok');

    expect(previewDirectEmail(repo, { ...input, savedLinks: [link] })[0].body).toBe(form.url);
    await expect(
      sendDirectEmail(repo, send, { ...input, previewToken, savedLinks: [{ ...link, url: 'https://example.com/changed' }] })
    ).rejects.toThrow('Preview this exact email before sending.');
    await sendDirectEmail(repo, send, { ...input, previewToken, savedLinks: [link, { ...unused, url: 'https://example.com/other' }] });
    expect(send).toHaveBeenCalledExactlyOnceWith('maya@example.com', 'Form', form.url);
  });
});

describe('email preview', () => {
  const previews = ['Maya', 'Jo'].map((firstName, index) => ({
    contact: { id: String(index), firstName, lastName: 'Kim', email: `${firstName.toLowerCase()}@example.com` },
    subject: `Hi ${firstName}`,
    body: `Hello ${firstName},\n\nSee <b>you</b>.`,
    missing: index ? ['classStartTime'] : []
  }));

  test('shows one student at a time with line breaks, one signature, and problems from every student', () => {
    const { body } = render(EmailPreview, { props: { previews, signature: 'Alex' } });
    expect(body).toContain('Previewing 1 of 2');
    expect(body).toContain('Hello Maya,\n\nSee &lt;b>you&lt;/b>.\n\nAlex');
    expect(body.match(/Alex/g)).toHaveLength(1);
    expect(body).not.toContain('Hello Jo');
    expect(body).toContain('1 email has missing details:');
  });

  test('handles an empty roster', () => {
    expect(render(EmailPreview, { props: { previews: [] } }).body).toContain('No students to preview.');
  });
});
